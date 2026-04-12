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

describe('runVirtualBoxVmGuestReadyFromZero operator-control crash receipt', () => {
  it('fails closed with retained crash evidence before the operator is prompted', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-vm-operator-crash-'));
    const attemptId = 'vihs-vm-guest-ready-from-zero-operator-crash';
    const kickoffImpl = vi.fn();

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId
      },
      {
        now: new Date('2026-04-11T08:20:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(tempRoot),
        startVmAttemptOperatorControlSurfaceImpl: vi.fn((options: Record<string, unknown>) => {
          const surfaceDirectory = path.join(path.dirname(options.statePath as string), 'surface');
          const crashReceiptPath = path.join(
            surfaceDirectory,
            'vm-operator-control-surface-crash.json'
          );
          fs.mkdirSync(surfaceDirectory, { recursive: true });
          fs.writeFileSync(
            options.statePath as string,
            `${JSON.stringify(
              {
                schemaVersion: 'vm-operator-control-state-v1',
                controlSessionState: 'armed',
                authoritativeOutcome: 'pending',
                surfaceStatus: 'launching',
                operatorPromptEligible: false
              },
              null,
              2
            )}\n`,
            'utf8'
          );
          fs.writeFileSync(
            crashReceiptPath,
            `${JSON.stringify(
              {
                schemaVersion: 'vm-operator-control-surface-crash-v1',
                crashedAtUtc: '2026-04-11T08:20:01.000Z',
                processId: 6161,
                failureClass: 'ui-thread-exception',
                surfacePhase: 'pre-ready',
                message: 'countdownRemainingSeconds null parse failed',
                stackTrace: 'stack-line-1'
              },
              null,
              2
            )}\n`,
            'utf8'
          );
          return {
            schemaVersion: 'vm-operator-control-surface-session-v1',
            attemptId,
            processId: 6161,
            statePath: options.statePath,
            sessionReceiptPath: options.sessionReceiptPath,
            readyReceiptPath: path.join(surfaceDirectory, 'vm-operator-control-surface-ready.json'),
            heartbeatPath: path.join(surfaceDirectory, 'vm-operator-control-surface-heartbeat.json'),
            crashReceiptPath,
            startRequestPath: options.startRequestPath,
            stopRequestPath: options.stopRequestPath,
            abortRequestPath: options.abortRequestPath,
            countdownSeconds: 5
          };
        }),
        isWindowsProcessAliveImpl: vi.fn(() => true),
        sleepImpl: vi.fn(),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: kickoffImpl
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.readyStatus).toBe('poisoned');
    expect(receipt.nonAuthoritativeReasons[0]).toContain(
      'operator-control-surface-crashed-before-ready'
    );
    expect(receipt.nonAuthoritativeReasons[0]).toContain(
      'countdownRemainingSeconds null parse failed'
    );
    expect(receipt.operatorControl).toMatchObject({
      surfaceStatus: 'crashed',
      surfaceCrashAtUtc: '2026-04-11T08:20:01.000Z',
      operatorPromptEligible: false
    });
    expect(kickoffImpl).not.toHaveBeenCalled();

    expect(
      JSON.parse(fs.readFileSync(receipt.operatorControl.crashReceiptPath, 'utf8'))
    ).toMatchObject({
      failureClass: 'ui-thread-exception',
      surfacePhase: 'pre-ready',
      message: 'countdownRemainingSeconds null parse failed'
    });
  });
});
