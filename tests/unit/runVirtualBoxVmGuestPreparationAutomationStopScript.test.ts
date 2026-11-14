import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  runVirtualBoxVmGuestPreparationProcedureLane
} = require('../../scripts/runVirtualBoxVmGuestPreparationProcedureLane.js');

function buildGuestPreparationProfile(
  profilePath = '/tmp/vihs-vm-guest-preparation-procedure-profile.json'
) {
  return {
    profilePath,
    procedureId: 'vi-history-suite.virtualbox-vm-guest-preparation',
    procedureLabel: 'VIHS VirtualBox VM guest preparation',
    procedureKind: 'virtualbox-vm-guest-preparation',
    description: 'vm guest preparation lane',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
    fixture: {
      fixtureId: 'vi-history-suite',
      fixtureRepoSlug: 'svelderrainruiz/vi-history-suite'
    },
    fixtureArtifactRoots: {
      vmGuestPreparationAttemptRoot: '/tmp/vm-review-capture/guest-preparation-attempts'
    },
    attemptIdPrefix: 'vihs-vm-guest-preparation',
    defaults: {
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      waitTimeoutMs: 7200000,
      pollIntervalMs: 15000,
      installTimeoutMs: 1800000
    },
    guestPreparation: {
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      readinessReceiptSchema: 'virtualbox-vm-guest-ready-receipt-v1',
      extensionMarketplaceItemName: 'svelderrainruiz.vi-history-suite',
      extensionMarketplaceUrl:
        'https://marketplace.visualstudio.com/items?itemName=svelderrainruiz.vi-history-suite',
      readyProcedureProfilePath:
        '/tmp/virtualbox-vm-guest-review-capture.procedure-profile.json',
      codeInstallChannel: 'snap-classic'
    },
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    }
  };
}

function buildStopRequest() {
  return {
    schemaVersion: 'vm-operator-control-request-v1',
    requestType: 'stop',
    requestedAtUtc: '2026-04-12T19:06:30.000Z',
    sourceControlId: 'off-target-stop-control'
  };
}

function buildKickoffReceipt(operatorControl: Record<string, unknown>) {
  return {
    schemaVersion: 'virtualbox-vm-guest-kickoff-procedure-lane-v1',
    authorityStatus: 'authoritative',
    kickoffStatus: 'launched',
    attemptId: 'vihs-vm-guest-kickoff-smoke',
    vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
    vmName: 'vi-history-suite-ubuntu-24.04.4',
    operatorControl,
    files: {
      receiptPath: '/tmp/virtualbox-vm-guest-kickoff-receipt.json'
    }
  };
}

describe('runVirtualBoxVmGuestPreparationAutomationStop script', () => {
  it('interrupts the governed desktop fallback when operator stop arrives and retains partial desktop-replay evidence', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-stop-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    const operatorControlRoot = path.join(tempRoot, 'operator-control');
    const statePath = path.join(operatorControlRoot, 'vm-operator-control-state.json');
    const stopRequestPath = path.join(operatorControlRoot, 'requests', 'stop-request.json');
    const abortRequestPath = path.join(operatorControlRoot, 'requests', 'abort-request.json');
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.mkdirSync(path.dirname(stopRequestPath), { recursive: true });
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');
    fs.writeFileSync(
      statePath,
      `${JSON.stringify(
        {
          schemaVersion: 'vm-operator-control-state-v1',
          controlSessionState: 'capture-live',
          authoritativeOutcome: 'pending',
          finalStopDisposition: null
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    let guestProbeCount = 0;
    let screenshotCount = 0;
    const runVBoxManageImpl = vi.fn((_command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return {
          status: 0,
          stdout: 'name="vi-history-suite-ubuntu-24.04.4"\nVMState="running"\n',
          stderr: ''
        };
      }
      return {
        status: guestProbeCount >= 0 && args[0] === 'guestcontrol' && args[2] === 'run' ? 1 : 0,
        stdout: '',
        stderr:
          args[0] === 'guestcontrol' && args[2] === 'run'
            ? (guestProbeCount += 1, 'The guest execution service is not ready (yet)')
            : ''
      };
    });

    const receipt = runVirtualBoxVmGuestPreparationProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-preparation-procedure-profile.json',
        outputRoot: tempRoot,
        guestPasswordFile,
        kickoffReceiptPath: '/tmp/virtualbox-vm-guest-kickoff-receipt.json'
      },
      {
        now: new Date('2026-04-12T19:05:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestPreparationProfile(),
        loadKickoffReceiptImpl: () =>
          buildKickoffReceipt({
            statePath,
            stopRequestPath,
            abortRequestPath
          }),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        translateAnyPathToWindowsImpl: (value: string) => value.replace(/\//g, '\\'),
        runVBoxManageImpl,
        moveWindowToPrimaryImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 9999
        }),
        capturePrimaryMonitorScreenshotImpl: (_vmName: string, outputPath: string) => {
          screenshotCount += 1;
          if (screenshotCount === 1) {
            fs.writeFileSync(stopRequestPath, `${JSON.stringify(buildStopRequest(), null, 2)}\n`, 'utf8');
          }
          return {
            OutputPath: outputPath,
            CaptureSurface: 'primary-monitor',
            ScreenPrimary: true
          };
        },
        readWindowsImageOcrImpl: () => ({
          text: 'Activities Terminal Files Ubuntu',
          width: 1920,
          height: 1080,
          lines: []
        }),
        sendHostKeysImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Keys: '^%t'
        }),
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.nonAuthoritativeReasons).toEqual(
      expect.arrayContaining(['operator-control-stop-requested-during-preparation-desktop-fallback'])
    );
    expect(receipt.desktopFallbackReceipt).toMatchObject({
      status: 'interrupted',
      actorPath: 'desktop-replay',
      failureReason: 'operator-control-stop-requested-during-preparation-desktop-fallback'
    });
    expect(receipt.preparationActions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          stepId: 'desktop-fallback-open-terminal',
          actorPath: 'desktop-replay',
          status: 'interrupted'
        })
      ])
    );
    expect(receipt.cleanup.destroyResult.status).toBe('destroyed');
    expect(JSON.parse(fs.readFileSync(statePath, 'utf8'))).toMatchObject({
      controlSessionState: 'stop-requested',
      finalStopDisposition: null,
      authoritativeOutcome: 'pending'
    });
    expect(fs.existsSync(stopRequestPath)).toBe(false);
    expect(fs.existsSync(receipt.files.desktopFallbackReceiptPath)).toBe(true);
  });
});
