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

describe('runVirtualBoxVmGuestReadyFromZero live self-test crash proof', () => {
  it('fails closed before kickoff when the live fiducial surface crashes', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-vm-live-self-test-crash-'));
    const attemptId = 'vihs-vm-guest-ready-from-zero-live-self-test-crash';
    const kickoffImpl = vi.fn();

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId
      },
      {
        now: new Date('2026-04-11T07:40:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(tempRoot),
        startVmAttemptOperatorControlSurfaceImpl: vi.fn((options: Record<string, unknown>) => {
          fs.mkdirSync(path.dirname(options.statePath as string), { recursive: true });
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
                controlSessionState: 'start-accepted',
                authoritativeOutcome: 'pending',
                startAcceptedAtUtc: '2026-04-11T07:40:05.000Z',
                operatorPromptEligible: true,
                surfaceStatus: 'ready',
                surfaceReadyAtUtc: '2026-04-11T07:40:01.000Z',
                surfaceLastSeenAliveAtUtc: '2026-04-11T07:40:01.000Z'
              },
              null,
              2
            )}\n`,
            'utf8'
          );
          fs.writeFileSync(
            readyReceiptPath,
            `${JSON.stringify({ readyAtUtc: '2026-04-11T07:40:01.000Z' }, null, 2)}\n`,
            'utf8'
          );
          fs.writeFileSync(
            heartbeatPath,
            `${JSON.stringify({ lastSeenAliveAtUtc: '2026-04-11T07:40:01.000Z' }, null, 2)}\n`,
            'utf8'
          );
          return {
            schemaVersion: 'vm-operator-control-surface-session-v1',
            attemptId,
            processId: 7070,
            statePath: options.statePath,
            startRequestPath: options.startRequestPath,
            stopRequestPath: options.stopRequestPath,
            abortRequestPath: options.abortRequestPath,
            sessionReceiptPath: options.sessionReceiptPath,
            readyReceiptPath,
            heartbeatPath,
            crashReceiptPath: path.join(surfaceDirectory, 'vm-operator-control-surface-crash.json'),
            countdownSeconds: 5
          };
        }),
        waitForVmOperatorControlSurfaceReadyImpl: vi.fn(),
        waitForVmOperatorStartAcceptanceImpl: vi.fn(),
        startReviewCaptureWindowsHostCalibrationSurfaceImpl: vi.fn(() => {
          throw new Error('fiducial-surface-unhandled-exception');
        }),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: kickoffImpl
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.readyStatus).toBe('poisoned');
    expect(receipt.nonAuthoritativeReasons).toEqual([
      'fiducial-surface-unhandled-exception'
    ]);
    expect(receipt.lowerLayerLiveSelfTest).toMatchObject({
      gateStatus: 'blocked'
    });
    expect(kickoffImpl).not.toHaveBeenCalled();
  });
});
