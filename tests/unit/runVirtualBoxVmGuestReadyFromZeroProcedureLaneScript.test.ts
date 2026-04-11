import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseArgs,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestReadyFromZeroProcedureLane
} = require('../../scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js');

function buildReadyFromZeroProfile(
  profilePath = '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json'
) {
  return {
    profilePath,
    procedureId: 'vi-history-suite.virtualbox-vm-guest-ready-from-zero',
    procedureLabel: 'VIHS VirtualBox VM guest ready from zero',
    procedureKind: 'virtualbox-vm-guest-ready-from-zero',
    description: 'zero-lineage guest ready lane',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
    fixture: {
      fixtureId: 'vi-history-suite',
      fixtureRepoSlug: 'svelderrainruiz/vi-history-suite'
    },
    fixtureArtifactRoots: {
      vmGuestReadyReceiptRoot: '/tmp/vm-review-capture/guest-ready-receipts'
    },
    attemptIdPrefix: 'vihs-vm-guest-ready-from-zero',
    defaults: {
      targetFps: 12,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      seedPort: 3080,
      guestHost: '10.0.2.2',
      guestPasswordFile: '/tmp/vihs-password.txt',
      waitTimeoutMs: 1800000,
      pollIntervalMs: 15000,
      installTimeoutMs: 1800000
    },
    zeroLineageReady: {
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      kickoffProcedureProfilePath: '/tmp/virtualbox-vm-guest-kickoff.procedure-profile.json',
      preparationProcedureProfilePath: '/tmp/virtualbox-vm-guest-preparation.procedure-profile.json'
    },
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    }
  };
}

describe('runVirtualBoxVmGuestReadyFromZeroProcedureLane script', () => {
  it('derives the governed ready-from-zero defaults from the procedure profile', () => {
    const parsed = parseArgs([
      '--procedure-profile',
      '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-11T06:00:00.000Z'),
      loadProcedureProfileImpl: () => buildReadyFromZeroProfile()
    });

    expect(options.attemptId).toBe('vihs-vm-guest-ready-from-zero-20260411-060000z');
    expect(options.outputRoot).toBe('/tmp/vm-review-capture/guest-ready-receipts');
    expect(options.outputDirectory).toBe(
      '/tmp/vm-review-capture/guest-ready-receipts/vihs-vm-guest-ready-from-zero-20260411-060000z'
    );
    expect(options.targetFps).toBe(12);
    expect(options.seedPort).toBe(3080);
    expect(options.waitTimeoutMs).toBe(1800000);
  });

  it('retains one authoritative combined receipt when kickoff and preparation both succeed', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-ready-from-zero-'));
    const kickoffReceiptPath = path.join(tempRoot, 'kickoff', 'kickoff-receipt.json');

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId: 'vihs-vm-guest-ready-from-zero-smoke'
      },
      {
        now: new Date('2026-04-11T06:05:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: vi.fn(async () => ({
          files: { receiptPath: kickoffReceiptPath },
          authorityStatus: 'authoritative',
          kickoffStatus: 'launched',
          attemptId: 'vihs-vm-guest-ready-from-zero-smoke',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'kickoff-output'),
          kickoffDirectory: path.join(tempRoot, 'kickoff')
        })),
        runVirtualBoxVmGuestPreparationProcedureLaneImpl: vi.fn(() => ({
          files: { receiptPath: path.join(tempRoot, 'prep', 'prep-receipt.json') },
          authorityStatus: 'authoritative',
          preparationStatus: 'prepared',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'prep-output'),
          guestReadyReceipt: {
            guestReadyReceiptPath: path.join(tempRoot, 'ready', 'virtualbox-vm-guest-ready-receipt.json'),
            authorityStatus: 'authoritative',
            vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
            vmName: 'vi-history-suite-ubuntu-24.04.4',
            guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
            installedExtensionId: 'svelderrainruiz.vi-history-suite',
            capturedAt: '2026-04-11T06:08:00.000Z'
          }
        }))
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.readyStatus).toBe('ready');
    expect(receipt.kickoff?.kickoffStatus).toBe('launched');
    expect(receipt.preparation?.preparationStatus).toBe('prepared');
    expect(receipt.guestReadyReceipt?.authorityStatus).toBe('authoritative');
  });

  it('fails closed before preparation when kickoff is non-authoritative', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-ready-from-zero-fail-'));
    const prepImpl = vi.fn();

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId: 'vihs-vm-guest-ready-from-zero-fail'
      },
      {
        now: new Date('2026-04-11T06:10:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: vi.fn(async () => ({
          files: { receiptPath: path.join(tempRoot, 'kickoff', 'kickoff-receipt.json') },
          authorityStatus: 'non-authoritative',
          kickoffStatus: 'poisoned',
          attemptId: 'vihs-vm-guest-ready-from-zero-fail',
          nonAuthoritativeReasons: ['kickoff failed']
        })),
        runVirtualBoxVmGuestPreparationProcedureLaneImpl: prepImpl
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.readyStatus).toBe('poisoned');
    expect(receipt.nonAuthoritativeReasons[0]).toContain('kickoff-not-authoritative');
    expect(prepImpl).not.toHaveBeenCalled();
  });
});
