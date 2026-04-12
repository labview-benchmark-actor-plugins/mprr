import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildVmLiveSelfTestPaths,
  summarizeVmLiveSelfTestContract
} = require('../../scripts/vmLiveSelfTestState.js');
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

describe('runVirtualBoxVmGuestReadyFromZero live self-test contract', () => {
  it('builds deterministic attempt-scoped live self-test receipt paths', () => {
    const paths = buildVmLiveSelfTestPaths('/tmp/vihs-attempt');

    expect(paths).toEqual({
      outputDirectory: '/tmp/vihs-attempt',
      liveSelfTestDirectory: '/tmp/vihs-attempt/lower-layer-live-self-test',
      stopwatchTimingValidationDirectory:
        '/tmp/vihs-attempt/lower-layer-live-self-test/stopwatch-timing-validation',
      liveFiducialReceiptPath:
        '/tmp/vihs-attempt/lower-layer-live-self-test/live-fiducial-receipt.json',
      liveStopwatchReceiptPath:
        '/tmp/vihs-attempt/lower-layer-live-self-test/live-stopwatch-receipt.json',
      liveStopwatchTimingValidationReceiptPath:
        '/tmp/vihs-attempt/lower-layer-live-self-test/stopwatch-timing-validation/live-stopwatch-timing-validation-receipt.json',
      liveSelfTestGateReceiptPath:
        '/tmp/vihs-attempt/lower-layer-live-self-test/live-self-test-gate.json'
    });
  });

  it('launches the live fiducial and live stopwatch surfaces in order before kickoff', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-vm-live-self-test-'));
    const attemptId = 'vihs-vm-guest-ready-from-zero-live-self-test';
    const attemptRoot = path.join(tempRoot, attemptId);
    const events: string[] = [];

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId
      },
      {
        now: new Date('2026-04-11T07:10:00.000Z'),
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
                controlSessionState: 'armed',
                authoritativeOutcome: 'pending',
                startAcceptedAtUtc: '2026-04-11T07:10:05.000Z',
                operatorPromptEligible: true,
                surfaceStatus: 'ready',
                surfaceReadyAtUtc: '2026-04-11T07:10:01.000Z',
                surfaceLastSeenAliveAtUtc: '2026-04-11T07:10:01.000Z'
              },
              null,
              2
            )}\n`,
            'utf8'
          );
          fs.writeFileSync(
            readyReceiptPath,
            `${JSON.stringify({ readyAtUtc: '2026-04-11T07:10:01.000Z' }, null, 2)}\n`,
            'utf8'
          );
          fs.writeFileSync(
            heartbeatPath,
            `${JSON.stringify({ lastSeenAliveAtUtc: '2026-04-11T07:10:01.000Z' }, null, 2)}\n`,
            'utf8'
          );
          return {
            schemaVersion: 'vm-operator-control-surface-session-v1',
            attemptId,
            processId: 4040,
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
        waitForVmOperatorStartAcceptanceImpl: vi.fn(() => {
          events.push('start-accepted');
        }),
        startReviewCaptureWindowsHostCalibrationSurfaceImpl: vi.fn(() => {
          events.push('fiducial-started');
          return {
            schemaVersion: 'review-capture-calibration-surface-session-v1',
            launchedAtUtc: '2026-04-11T07:10:06.000Z',
            processId: 1111,
            metadataPath: '/tmp/live-fiducial-metadata.json',
            metadataReset: {
              metadataPath: '/tmp/live-fiducial-metadata.json',
              existedBeforeLaunch: true,
              removedBeforeLaunch: true
            }
          };
        }),
        startReviewCaptureWindowsHostStopwatchSurfaceImpl: vi.fn(() => {
          events.push('stopwatch-started');
          return {
            schemaVersion: 'review-capture-stopwatch-surface-session-v1',
            launchedAtUtc: '2026-04-11T07:10:07.000Z',
            processId: 2222,
            metadataPath: '/tmp/live-stopwatch-metadata.json',
            metadataReset: {
              metadataPath: '/tmp/live-stopwatch-metadata.json',
              existedBeforeLaunch: true,
              removedBeforeLaunch: true
            }
          };
        }),
        waitForSurfaceMetadataImpl: vi.fn((metadataPath: string) => {
          if (metadataPath.includes('fiducial')) {
            events.push('fiducial-completed');
            return {
              metadataPath,
              payload: {
                updatedAtUtc: '2026-04-11T07:10:06.250Z',
                surfaceId: 'windows-host-primary-monitor-calibration-surface'
              }
            };
          }

          events.push('stopwatch-completed');
          return {
            metadataPath,
            payload: {
              updatedAtUtc: '2026-04-11T07:10:07.250Z',
              surfaceId: 'windows-host-stopwatch-primary-monitor'
            }
          };
        }),
        stopWindowsProcessImpl: vi.fn((processId: number) => {
          events.push(`stopped-${processId}`);
          return {
            attempted: true,
            status: 'terminated',
            processId
          };
        }),
        retainVmLiveStopwatchTimingValidationImpl: vi.fn((options: Record<string, unknown>) => {
          const receiptPath = path.join(
            attemptRoot,
            'lower-layer-live-self-test',
            'stopwatch-timing-validation',
            'live-stopwatch-timing-validation-receipt.json'
          );
          fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
          fs.writeFileSync(
            receiptPath,
            `${JSON.stringify(
              {
                receiptStatus: 'authoritative',
                enforcementStatus: 'fail-closed-before-kickoff',
                observedWindowMilliseconds: 12000,
                visibilityWindowSeconds: {
                  minimumVisibleSeconds: 10,
                  targetVisibleSeconds: 12,
                  maximumVisibleSeconds: 15
                },
                validationOutcome: {
                  authorityStatus: 'authoritative',
                  reason: 'authoritative-same-attempt-stopwatch-timing-validation-retained'
                },
                evidencePaths: {
                  imageDerivedStopwatchProgressionPath: path.join(
                    attemptRoot,
                    'lower-layer-live-self-test',
                    'stopwatch-timing-validation',
                    'image-derived-stopwatch-progression.json'
                  ),
                  shortPacketTimingEvidencePath: path.join(
                    attemptRoot,
                    'lower-layer-live-self-test',
                    'stopwatch-timing-validation',
                    'short-packet-timing-evidence.json'
                  ),
                  longPacketTimingEvidencePath: path.join(
                    attemptRoot,
                    'lower-layer-live-self-test',
                    'stopwatch-timing-validation',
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
          for (const evidencePath of [
            path.join(
              attemptRoot,
              'lower-layer-live-self-test',
              'stopwatch-timing-validation',
              'image-derived-stopwatch-progression.json'
            ),
            path.join(
              attemptRoot,
              'lower-layer-live-self-test',
              'stopwatch-timing-validation',
              'short-packet-timing-evidence.json'
            ),
            path.join(
              attemptRoot,
              'lower-layer-live-self-test',
              'stopwatch-timing-validation',
              'long-packet-timing-evidence.json'
            )
          ]) {
            fs.writeFileSync(evidencePath, '{}\n', 'utf8');
          }
          return JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
        }),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: vi.fn(async () => {
          events.push('kickoff-started');
          return {
            files: { receiptPath: path.join(tempRoot, 'kickoff', 'kickoff-receipt.json') },
            authorityStatus: 'authoritative',
            kickoffStatus: 'launched',
            attemptId,
            vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
            vmName: 'vi-history-suite-ubuntu-24.04.4',
            outputDirectory: path.join(tempRoot, 'kickoff-output'),
            kickoffDirectory: path.join(tempRoot, 'kickoff'),
            reviewCapture: {
              sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json')
            },
            operatorEventRecorder: {
              sessionReceiptPath: path.join(
                tempRoot,
                'kickoff',
                'operator-event-recorder-session.json'
              )
            }
          };
        }),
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
            capturedAt: '2026-04-11T07:18:00.000Z'
          }
        })),
        stopVmAttemptReviewCaptureImpl: vi.fn(() => ({
          authorityStatus: 'authoritative',
          finalStatus: 'sealed',
          outputDirectory: path.join(tempRoot, 'kickoff-output')
        })),
        stopVmAttemptOperatorEventRecorderImpl: vi.fn(() => ({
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
        })),
        runReviewCaptureRealAttemptDualPacketExportImpl: vi.fn(() => ({
          status: 'completed',
          authoritativeOutcome: 'authoritative',
          manifestPath: 'dual-packet-manifest.json',
          correlationReceiptPath: 'dual-packet-correlation-receipt.json',
          shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
          shortPacketCount: 19,
          longPacketCount: 8
        }))
      }
    );

    const liveSelfTestSummary = summarizeVmLiveSelfTestContract({
      liveSelfTestDirectory: path.join(attemptRoot, 'lower-layer-live-self-test'),
      stopwatchTimingValidationDirectory: path.join(
        attemptRoot,
        'lower-layer-live-self-test',
        'stopwatch-timing-validation'
      ),
      liveFiducialReceiptPath: path.join(
        attemptRoot,
        'lower-layer-live-self-test',
        'live-fiducial-receipt.json'
      ),
      liveStopwatchReceiptPath: path.join(
        attemptRoot,
        'lower-layer-live-self-test',
        'live-stopwatch-receipt.json'
      ),
      liveStopwatchTimingValidationReceiptPath: path.join(
        attemptRoot,
        'lower-layer-live-self-test',
        'stopwatch-timing-validation',
        'live-stopwatch-timing-validation-receipt.json'
      ),
      liveSelfTestGateReceiptPath: path.join(
        attemptRoot,
        'lower-layer-live-self-test',
        'live-self-test-gate.json'
      )
    });

    expect(events).toEqual([
      'start-accepted',
      'fiducial-started',
      'fiducial-completed',
      'stopped-1111',
      'stopwatch-started',
      'stopwatch-completed',
      'stopped-2222',
      'kickoff-started'
    ]);
    expect(receipt.lowerLayerLiveSelfTest).toEqual(liveSelfTestSummary);
    expect(liveSelfTestSummary.gateStatus).toBe('authoritative');
    expect(liveSelfTestSummary.priorRetainedProofPolicy).toBe('diagnostic-only-for-real-vm-lane');
    expect(liveSelfTestSummary.timingValidationStatus).toBe('authoritative');
    expect(liveSelfTestSummary.timingValidationAuthorityStatus).toBe('authoritative');
    expect(liveSelfTestSummary.timingValidationEnforcementStatus).toBe(
      'fail-closed-before-kickoff'
    );
    expect(liveSelfTestSummary.timingValidationWindowSeconds).toEqual({
      minimumVisibleSeconds: 10,
      targetVisibleSeconds: 12,
      maximumVisibleSeconds: 15
    });
    expect(liveSelfTestSummary.timingValidationObservedWindowMilliseconds).toBe(12000);
    expect(liveSelfTestSummary.preKickoffSequence).toEqual([
      expect.objectContaining({
        id: 'operator-control-start-accepted',
        status: 'completed',
        capturedAtUtc: '2026-04-11T07:10:05.000Z'
      }),
      expect.objectContaining({
        id: 'live-fiducial',
        status: 'completed',
        capturedAtUtc: '2026-04-11T07:10:06.250Z'
      }),
      expect.objectContaining({
        id: 'live-stopwatch',
        status: 'completed',
        capturedAtUtc: '2026-04-11T07:10:07.250Z'
      }),
      expect.objectContaining({
        id: 'zero-lineage-kickoff',
        status: 'pending'
      })
    ]);

    expect(fs.existsSync(liveSelfTestSummary.liveFiducialReceiptPath)).toBe(true);
    expect(fs.existsSync(liveSelfTestSummary.liveStopwatchReceiptPath)).toBe(true);
    expect(fs.existsSync(liveSelfTestSummary.liveStopwatchTimingValidationReceiptPath)).toBe(true);
    expect(fs.existsSync(liveSelfTestSummary.liveSelfTestGateReceiptPath)).toBe(true);
  });
});
