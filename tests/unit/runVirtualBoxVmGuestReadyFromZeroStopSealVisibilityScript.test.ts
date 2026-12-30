import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  runVirtualBoxVmGuestReadyFromZeroProcedureLane
} = require('../../scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  updateVmLiveProgressState
} = require('../../scripts/vmLiveProgressState.js');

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

function buildOperatorControlAndLiveSelfTestDeps(tempRoot: string) {
  const writeLiveSelfTestFiles = () => {
    const liveSelfTestDirectory = path.join(tempRoot, 'lower-layer-live-self-test');
    const stopwatchTimingValidationDirectory = path.join(
      liveSelfTestDirectory,
      'stopwatch-timing-validation'
    );
    fs.mkdirSync(stopwatchTimingValidationDirectory, { recursive: true });
    fs.writeFileSync(
      path.join(liveSelfTestDirectory, 'live-fiducial-receipt.json'),
      `${JSON.stringify({ receiptStatus: 'completed' }, null, 2)}\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(liveSelfTestDirectory, 'live-stopwatch-receipt.json'),
      `${JSON.stringify({ receiptStatus: 'completed' }, null, 2)}\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(stopwatchTimingValidationDirectory, 'image-derived-stopwatch-progression.json'),
      '{}\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(stopwatchTimingValidationDirectory, 'short-packet-timing-evidence.json'),
      '{}\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(stopwatchTimingValidationDirectory, 'long-packet-timing-evidence.json'),
      '{}\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(stopwatchTimingValidationDirectory, 'live-stopwatch-timing-validation-receipt.json'),
      `${JSON.stringify(
        {
          receiptStatus: 'authoritative',
          enforcementStatus: 'fail-closed-before-kickoff',
          observedWindowMilliseconds: 12000,
          validationOutcome: {
            authorityStatus: 'authoritative'
          },
          evidencePaths: {
            imageDerivedStopwatchProgressionPath: path.join(
              stopwatchTimingValidationDirectory,
              'image-derived-stopwatch-progression.json'
            ),
            shortPacketTimingEvidencePath: path.join(
              stopwatchTimingValidationDirectory,
              'short-packet-timing-evidence.json'
            ),
            longPacketTimingEvidencePath: path.join(
              stopwatchTimingValidationDirectory,
              'long-packet-timing-evidence.json'
            )
          },
          blockingReasons: []
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(liveSelfTestDirectory, 'live-self-test-gate.json'),
      `${JSON.stringify(
        {
          gateStatus: 'authoritative',
          priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane',
          preKickoffSequence: [
            { id: 'operator-control-start-accepted', status: 'completed' },
            { id: 'live-fiducial', status: 'completed' },
            { id: 'live-stopwatch', status: 'completed' },
            { id: 'zero-lineage-kickoff', status: 'pending' }
          ]
        },
        null,
        2
      )}\n`,
      'utf8'
    );
  };

  return {
    startVmAttemptOperatorControlSurfaceImpl: vi.fn((options: Record<string, unknown>) => {
      const surfaceDirectory = path.join(path.dirname(options.statePath as string), 'surface');
      const readyReceiptPath = path.join(surfaceDirectory, 'vm-operator-control-surface-ready.json');
      const heartbeatPath = path.join(surfaceDirectory, 'vm-operator-control-surface-heartbeat.json');
      fs.mkdirSync(surfaceDirectory, { recursive: true });
      fs.writeFileSync(
        options.statePath as string,
        `${JSON.stringify(
          {
            schemaVersion: 'vm-operator-control-state-v1',
            controlSessionState: 'armed',
            authoritativeOutcome: 'pending',
            operatorPromptEligible: true,
            surfaceStatus: 'ready',
            surfaceReadyAtUtc: '2026-04-11T06:05:01.000Z',
            surfaceLastSeenAliveAtUtc: '2026-04-11T06:05:01.000Z'
          },
          null,
          2
        )}\n`,
        'utf8'
      );
      fs.writeFileSync(
        readyReceiptPath,
        `${JSON.stringify(
          {
            readyAtUtc: '2026-04-11T06:05:01.000Z',
            startControlEnabled: true
          },
          null,
          2
        )}\n`,
        'utf8'
      );
      fs.writeFileSync(
        heartbeatPath,
        `${JSON.stringify({ lastSeenAliveAtUtc: '2026-04-11T06:05:01.000Z' }, null, 2)}\n`,
        'utf8'
      );
      return {
        schemaVersion: 'vm-operator-control-surface-session-v1',
        attemptId: 'vihs-vm-guest-ready-from-zero-stop-visibility',
        processId: 6262,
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
    runVmLiveSelfTestSequenceImpl: vi.fn(() => {
      writeLiveSelfTestFiles();
      return {
        gateStatus: 'authoritative',
        priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane',
        timingValidationStatus: 'authoritative',
        timingValidationAuthorityStatus: 'authoritative',
        timingValidationEnforcementStatus: 'fail-closed-before-kickoff',
        timingValidationObservedWindowMilliseconds: 12000
      };
    }),
    evaluateVmLiveSelfTestGateImpl: vi.fn(() => ({
      gateStatus: 'authoritative',
      blockingReasons: [],
      timingValidationStatus: 'authoritative'
    }))
  };
}

function buildLiveProgressSurfaceSession(progressStatePath: string, processId = 7272) {
  const surfaceDirectory = path.join(path.dirname(progressStatePath), 'live-progress-surface');
  fs.mkdirSync(surfaceDirectory, { recursive: true });
  const liveAtUtc = new Date().toISOString();
  const readyReceiptPath = path.join(surfaceDirectory, 'vm-live-progress-surface-ready.json');
  const heartbeatPath = path.join(surfaceDirectory, 'vm-live-progress-surface-heartbeat.json');
  fs.writeFileSync(
    readyReceiptPath,
    `${JSON.stringify(
      {
        schemaVersion: 'vm-live-progress-surface-ready-v1',
        readyAtUtc: liveAtUtc,
        processId,
        statePath: progressStatePath
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  fs.writeFileSync(
    heartbeatPath,
    `${JSON.stringify(
      {
        schemaVersion: 'vm-live-progress-surface-heartbeat-v1',
        lastSeenAliveAtUtc: liveAtUtc,
        processId,
        statePath: progressStatePath,
        surfacePhase: 'ready'
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  return {
    statePath: progressStatePath,
    processId,
    sessionReceiptPath: path.join(surfaceDirectory, 'vm-live-progress-surface-session.json'),
    readyReceiptPath,
    heartbeatPath,
    crashReceiptPath: path.join(surfaceDirectory, 'vm-live-progress-surface-crash.json'),
    failureReceiptPath: path.join(surfaceDirectory, 'vm-live-progress-surface-failure.json'),
    launchBoundaryReceiptPath: path.join(
      surfaceDirectory,
      'vm-live-progress-surface-launch-boundary.json'
    ),
    launchMode: 'repo-local-debug-dll-via-dotnet',
    binaryBoundaryClass: 'diagnostic-only',
    linuxBinaryPath: '/tmp/ReviewCaptureLiveProgressSurface.dll',
    windowsBinaryPath: 'C:\\tmp\\ReviewCaptureLiveProgressSurface.dll',
    launchedAt: liveAtUtc
  };
}

describe('runVirtualBoxVmGuestReadyFromZeroProcedureLane stop seal visibility', () => {
  it('keeps the visible live progress surface in sealing and cleanup until stop-path sealing finishes', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-ready-stop-visibility-'));
    const progressStatePath = path.join(tempRoot, 'kickoff-output', 'vm-live-progress-state.json');
    const captureFinalReceiptPath = path.join(tempRoot, 'kickoff-output', 'review-capture-final.json');
    fs.mkdirSync(path.dirname(captureFinalReceiptPath), { recursive: true });
    fs.writeFileSync(
      captureFinalReceiptPath,
      `${JSON.stringify({ authorityStatus: 'authoritative', finalStatus: 'sealed', frameCount: 120 })}\n`,
      'utf8'
    );

    const stopVmAttemptReviewCaptureImpl = vi.fn((options: Record<string, unknown>) => {
      updateVmLiveProgressState(options.progressStatePath as string, (state: any) => {
        state.summary = 'Review capture sealing: awaiting-sealed-last-frame-materialization eta<=5s (S)';
        state.overallStatus = 'running';
        state.currentPhase = {
          id: 'review-capture-stop',
          label: 'Review-capture sealing',
          status: 'running',
          detail: 'awaiting-sealed-last-frame-materialization eta<=5s (S)',
          progressPercent: 55
        };
        const stage = state.stages.find((entry: any) => entry.id === 'review-capture-stop');
        if (stage) {
          stage.status = 'running';
          stage.detail = 'awaiting-sealed-last-frame-materialization eta<=5s (S)';
          stage.progressPercent = 55;
        }
        return state;
      });
      updateVmLiveProgressState(options.progressStatePath as string, (state: any) => {
        const stage = state.stages.find((entry: any) => entry.id === 'review-capture-stop');
        if (stage) {
          stage.status = 'completed';
          stage.detail = 'Review capture sealed.';
          stage.progressPercent = 100;
        }
        return state;
      });
      return {
        authorityStatus: 'authoritative',
        finalStatus: 'sealed',
        outputDirectory: path.join(tempRoot, 'kickoff-output')
      };
    });

    const stopVmAttemptOperatorEventRecorderImpl = vi.fn((options: Record<string, unknown>) => {
      updateVmLiveProgressState(options.progressStatePath as string, (state: any) => {
        state.summary = 'Operator-event transport sealing: awaiting-recorder-exit eta<=4s (S)';
        state.overallStatus = 'running';
        state.currentPhase = {
          id: 'operator-event-recorder-stop',
          label: 'Operator-event transport sealing',
          status: 'running',
          detail: 'awaiting-recorder-exit eta<=4s (S)',
          progressPercent: 75
        };
        const stage = state.stages.find((entry: any) => entry.id === 'operator-event-recorder-stop');
        if (stage) {
          stage.status = 'running';
          stage.detail = 'awaiting-recorder-exit eta<=4s (S)';
          stage.progressPercent = 75;
        }
        return state;
      });
      updateVmLiveProgressState(options.progressStatePath as string, (state: any) => {
        const stage = state.stages.find((entry: any) => entry.id === 'operator-event-recorder-stop');
        if (stage) {
          stage.status = 'completed';
          stage.detail = 'Classifier and transport sealed with 5 packets.';
          stage.progressPercent = 100;
        }
        return state;
      });
      return {
        authorityStatus: 'authoritative',
        status: 'sealed',
        files: {
          finalReceiptPath: path.join(
            tempRoot,
            'kickoff-output',
            'operator-event-recorder',
            'operator-event-recorder-final.json'
          )
        }
      };
    });

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId: 'vihs-vm-guest-ready-from-zero-stop-visibility'
      },
      {
        now: new Date('2026-04-11T06:09:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(),
        ...buildOperatorControlAndLiveSelfTestDeps(tempRoot),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: vi.fn(async () => ({
          files: { receiptPath: path.join(tempRoot, 'kickoff', 'kickoff-receipt.json') },
          authorityStatus: 'authoritative',
          kickoffStatus: 'launched',
          attemptId: 'vihs-vm-guest-ready-from-zero-stop-visibility',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'kickoff-output'),
          kickoffDirectory: path.join(tempRoot, 'kickoff'),
          progressSurface: buildLiveProgressSurfaceSession(progressStatePath),
          reviewCapture: {
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
            finalReceiptPath: captureFinalReceiptPath
          },
          operatorEventRecorder: {
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json')
          },
          autoinstallSeed: {
            serverPid: 4444
          }
        })),
        runVirtualBoxVmGuestPreparationProcedureLaneImpl: vi.fn(() => ({
          files: { receiptPath: path.join(tempRoot, 'prep', 'prep-receipt.json') },
          authorityStatus: 'non-authoritative',
          preparationStatus: 'poisoned',
          nonAuthoritativeReasons: ['operator-control-stop-requested-during-preparation']
        })),
        stopVmAttemptReviewCaptureImpl,
        stopVmAttemptOperatorEventRecorderImpl,
        runReviewCaptureRealAttemptDualPacketExportImpl: vi.fn(() => ({
          status: 'completed',
          authoritativeOutcome: 'authoritative',
          manifestPath: 'dual-packet-manifest.json',
          correlationReceiptPath: 'dual-packet-correlation-receipt.json',
          shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
          shortPacketCount: 203,
          longPacketCount: 100
        })),
        runReviewCaptureRealAttemptStreamingConsolidationImpl: vi.fn((options: Record<string, unknown>) => {
          updateVmLiveProgressState(options.statePath as string, (state: any) => {
            state.summary = 'Post-seal consolidation: verifying bounded-memory portable replay eta<=3s (S)';
            state.overallStatus = 'running';
            state.currentPhase = {
              id: 'post-seal-consolidation',
              label: 'Post-seal consolidation',
              status: 'running',
              detail: 'verifying bounded-memory portable replay eta<=3s (S)',
              progressPercent: 88
            };
            const stage = state.stages.find((entry: any) => entry.id === 'post-seal-consolidation');
            if (stage) {
              stage.status = 'running';
              stage.detail = 'verifying bounded-memory portable replay eta<=3s (S)';
              stage.progressPercent = 88;
            }
            return state;
          });
          updateVmLiveProgressState(options.statePath as string, (state: any) => {
            const stage = state.stages.find((entry: any) => entry.id === 'post-seal-consolidation');
            if (stage) {
              stage.status = 'completed';
              stage.detail = 'Merge status: verified. ETA 0s. Portability outcome: authoritative.';
              stage.progressPercent = 100;
            }
            return state;
          });
          return {
            attempted: true,
            status: 'completed',
            portabilityOutcome: 'authoritative',
            mergeAuthorityClass: 'authoritative-merge',
            verificationOutcome: 'authoritative',
            consolidatedArtifactPath: path.join(tempRoot, 'kickoff-output', 'consolidated.tdms'),
            consolidationReceiptPath: 'dual-packet-consolidation-receipt.json',
            verificationReceiptPath: 'dual-packet-verification-receipt.json',
            reason: null
          };
        }),
        killImpl: vi.fn(),
        spawnImpl: vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' }))
      }
    );

    const progressState = JSON.parse(fs.readFileSync(progressStatePath, 'utf8'));

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.nonAuthoritativeReasons).toContain('operator-control-stop-requested-during-preparation');
    expect(progressState.overallStatus).toBe('stopped');
    expect(progressState.summary).toContain('Operator stop acknowledged');
    expect(progressState.summary).not.toContain('poisoned');
    expect(progressState.currentPhase.id).toBe('stop-seal-complete');
    expect(progressState.currentPhase.label).toBe('Stop and cleanup complete');
    expect(progressState.currentPhase.status).toBe('completed');
    expect(progressState.currentPhase.detail).toContain('Review-capture sealing');
    expect(progressState.currentPhase.detail).toContain('portable replay completed authoritatively');
    expect(progressState.operatorAction.status).toBe('complete');
    expect(
      progressState.stages.find((stage: any) => stage.id === 'review-capture-stop')?.status
    ).toBe('completed');
    expect(
      progressState.stages.find((stage: any) => stage.id === 'operator-event-recorder-stop')?.status
    ).toBe('completed');
    expect(
      progressState.stages.find((stage: any) => stage.id === 'post-seal-consolidation')?.status
    ).toBe('completed');
    expect(
      progressState.stages.find((stage: any) => stage.id === 'post-seal-consolidation')?.detail
    ).toContain('Portability outcome: authoritative');
    expect(progressState.stages.find((stage: any) => stage.id === 'cleanup')?.status).toBe(
      'completed'
    );
    expect(stopVmAttemptReviewCaptureImpl).toHaveBeenCalledTimes(1);
    expect(stopVmAttemptOperatorEventRecorderImpl).toHaveBeenCalledTimes(1);
  });
});
