import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  runVirtualBoxVmGuestReadyFromZeroProcedureLane
} = require('../../scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js');

function buildReadyFromZeroProfile(
  outputRoot: string,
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
      vmGuestReadyReceiptRoot: outputRoot
    },
    attemptIdPrefix: 'vihs-vm-guest-ready-from-zero',
    defaults: {
      targetFps: 12,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      seedPort: 3080,
      guestHost: '10.0.2.2',
      guestPasswordFile: '/tmp/vihs-password.txt',
      waitTimeoutMs: 7200000,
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
      requiresSecondaryMonitorForObservation: true,
      operatorControl: {
        requireStartGateBeforeKickoff: true,
        countdownSeconds: 5,
        startAcceptanceTimeoutMs: 7200000,
        surfaceReadyTimeoutMs: 15000,
        heartbeatStaleAfterMs: 5000,
        targetMonitorControlId: 'target-monitor-start-control',
        offTargetStopControlId: 'off-target-stop-control',
        emergencyAbortHotkey: 'Ctrl+Shift+F12'
      }
    }
  };
}

describe('runVirtualBoxVmGuestReadyFromZero operator-control heartbeat', () => {
  it('fails closed when the operator-control heartbeat is stale while waiting in armed', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-vm-operator-heartbeat-'));
    const attemptId = 'vihs-vm-guest-ready-from-zero-operator-heartbeat';
    const kickoffImpl = vi.fn();

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId
      },
      {
        now: new Date('2026-04-11T08:30:00.000Z'),
        nowMsImpl: vi.fn(() => Date.parse('2026-04-11T08:30:07.000Z')),
        sleepImpl: vi.fn(),
        isWindowsProcessAliveImpl: vi.fn(() => true),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(tempRoot),
        startVmAttemptOperatorControlSurfaceImpl: vi.fn((options: Record<string, unknown>) => {
          const surfaceDirectory = path.join(path.dirname(options.statePath as string), 'surface');
          const readyReceiptPath = path.join(
            surfaceDirectory,
            'vm-operator-control-surface-ready.json'
          );
          const heartbeatPath = path.join(
            surfaceDirectory,
            'vm-operator-control-surface-heartbeat.json'
          );
          fs.mkdirSync(surfaceDirectory, { recursive: true });
          fs.writeFileSync(
            options.statePath as string,
            `${JSON.stringify(
              {
                schemaVersion: 'vm-operator-control-state-v1',
                controlSessionState: 'armed',
                authoritativeOutcome: 'pending',
                operatorPromptEligible: true,
                surfaceStatus: 'running',
                surfaceReadyAtUtc: '2026-04-11T08:30:01.000Z',
                surfaceLastSeenAliveAtUtc: '2026-04-11T08:30:01.000Z'
              },
              null,
              2
            )}\n`,
            'utf8'
          );
          fs.writeFileSync(
            readyReceiptPath,
            `${JSON.stringify({ readyAtUtc: '2026-04-11T08:30:01.000Z' }, null, 2)}\n`,
            'utf8'
          );
          fs.writeFileSync(
            heartbeatPath,
            `${JSON.stringify({ lastSeenAliveAtUtc: '2026-04-11T08:30:01.000Z' }, null, 2)}\n`,
            'utf8'
          );
          return {
            schemaVersion: 'vm-operator-control-surface-session-v1',
            attemptId,
            processId: 7171,
            statePath: options.statePath,
            sessionReceiptPath: options.sessionReceiptPath,
            readyReceiptPath,
            heartbeatPath,
            crashReceiptPath: path.join(surfaceDirectory, 'vm-operator-control-surface-crash.json'),
            startRequestPath: options.startRequestPath,
            stopRequestPath: options.stopRequestPath,
            abortRequestPath: options.abortRequestPath,
            countdownSeconds: 5
          };
        }),
        waitForVmOperatorControlSurfaceReadyImpl: vi.fn(),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: kickoffImpl
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.readyStatus).toBe('poisoned');
    expect(receipt.nonAuthoritativeReasons).toContain(
      'operator-control-heartbeat-stale-during-armed'
    );
    expect(receipt.operatorControl).toMatchObject({
      surfaceStatus: 'running',
      operatorPromptEligible: false
    });
    expect(kickoffImpl).not.toHaveBeenCalled();

    expect(
      JSON.parse(fs.readFileSync(receipt.operatorControl.statePath, 'utf8'))
    ).toMatchObject({
      controlSessionState: 'failed-closed',
      operatorPromptEligible: false,
      surfaceLastSeenAliveAtUtc: '2026-04-11T08:30:01.000Z'
    });
  });
});
