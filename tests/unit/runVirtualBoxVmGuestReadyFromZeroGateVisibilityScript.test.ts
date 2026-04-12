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
        targetMonitorControlId: 'target-monitor-start-control',
        offTargetStopControlId: 'off-target-stop-control',
        emergencyAbortHotkey: 'Ctrl+Shift+F12'
      }
    }
  };
}

describe('runVirtualBoxVmGuestReadyFromZero gate visibility', () => {
  it('retains the pre-kickoff sequence in operator-control state and passes it into kickoff', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-vm-gate-visibility-'));
    const attemptId = 'vihs-vm-guest-ready-from-zero-gate-visibility';
    const kickoffImpl = vi.fn(async (options: Record<string, unknown>) => ({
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
        sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json')
      },
      preKickoffLiveSelfTest: options.preKickoffLiveSelfTest
    }));

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId
      },
      {
        now: new Date('2026-04-11T08:00:00.000Z'),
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
                startAcceptedAtUtc: '2026-04-11T08:00:05.000Z',
                operatorPromptEligible: true,
                surfaceStatus: 'ready',
                surfaceReadyAtUtc: '2026-04-11T08:00:01.000Z',
                surfaceLastSeenAliveAtUtc: '2026-04-11T08:00:01.000Z'
              },
              null,
              2
            )}\n`,
            'utf8'
          );
          fs.writeFileSync(
            readyReceiptPath,
            `${JSON.stringify({ readyAtUtc: '2026-04-11T08:00:01.000Z' }, null, 2)}\n`,
            'utf8'
          );
          fs.writeFileSync(
            heartbeatPath,
            `${JSON.stringify({ lastSeenAliveAtUtc: '2026-04-11T08:00:01.000Z' }, null, 2)}\n`,
            'utf8'
          );
          return {
            schemaVersion: 'vm-operator-control-surface-session-v1',
            attemptId,
            processId: 6161,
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
        startReviewCaptureWindowsHostCalibrationSurfaceImpl: vi.fn(() => ({
          schemaVersion: 'review-capture-calibration-surface-session-v1',
          launchedAtUtc: '2026-04-11T08:00:06.000Z',
          processId: 1111,
          metadataPath: '/tmp/live-fiducial-metadata.json',
          metadataReset: {
            metadataPath: '/tmp/live-fiducial-metadata.json',
            existedBeforeLaunch: true,
            removedBeforeLaunch: true
          }
        })),
        startReviewCaptureWindowsHostStopwatchSurfaceImpl: vi.fn(() => ({
          schemaVersion: 'review-capture-stopwatch-surface-session-v1',
          launchedAtUtc: '2026-04-11T08:00:07.000Z',
          processId: 2222,
          metadataPath: '/tmp/live-stopwatch-metadata.json',
          metadataReset: {
            metadataPath: '/tmp/live-stopwatch-metadata.json',
            existedBeforeLaunch: true,
            removedBeforeLaunch: true
          }
        })),
        waitForSurfaceMetadataImpl: vi.fn((metadataPath: string) => ({
          metadataPath,
          payload: {
            updatedAtUtc: metadataPath.includes('fiducial')
              ? '2026-04-11T08:00:06.250Z'
              : '2026-04-11T08:00:07.250Z'
          }
        })),
        retainVmLiveStopwatchTimingValidationImpl: vi.fn((options: Record<string, unknown>) => {
          const receiptPath = path.join(
            tempRoot,
            attemptId,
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
                validationOutcome: {
                  authorityStatus: 'authoritative'
                },
                evidencePaths: {
                  imageDerivedStopwatchProgressionPath: path.join(
                    tempRoot,
                    attemptId,
                    'lower-layer-live-self-test',
                    'stopwatch-timing-validation',
                    'image-derived-stopwatch-progression.json'
                  ),
                  shortPacketTimingEvidencePath: path.join(
                    tempRoot,
                    attemptId,
                    'lower-layer-live-self-test',
                    'stopwatch-timing-validation',
                    'short-packet-timing-evidence.json'
                  ),
                  longPacketTimingEvidencePath: path.join(
                    tempRoot,
                    attemptId,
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
              tempRoot,
              attemptId,
              'lower-layer-live-self-test',
              'stopwatch-timing-validation',
              'image-derived-stopwatch-progression.json'
            ),
            path.join(
              tempRoot,
              attemptId,
              'lower-layer-live-self-test',
              'stopwatch-timing-validation',
              'short-packet-timing-evidence.json'
            ),
            path.join(
              tempRoot,
              attemptId,
              'lower-layer-live-self-test',
              'stopwatch-timing-validation',
              'long-packet-timing-evidence.json'
            )
          ]) {
            fs.writeFileSync(evidencePath, '{}\n', 'utf8');
          }
          return JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
        }),
        stopWindowsProcessImpl: vi.fn(() => ({ attempted: true, status: 'terminated' })),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: kickoffImpl,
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
            capturedAt: '2026-04-11T08:08:00.000Z'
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

    const operatorControlState = JSON.parse(
      fs.readFileSync(
        path.join(
          tempRoot,
          attemptId,
          'operator-control',
          'vm-operator-control-state.json'
        ),
        'utf8'
      )
    );

    expect(operatorControlState.files.actionJournalPath).toContain(
      '/operator-control/vm-operator-control-action-journal.jsonl'
    );
    expect(operatorControlState.preKickoffSequence).toEqual([
      expect.objectContaining({ id: 'operator-control-start-accepted', status: 'completed' }),
      expect.objectContaining({ id: 'live-fiducial', status: 'completed' }),
      expect.objectContaining({ id: 'live-stopwatch', status: 'completed' }),
      expect.objectContaining({ id: 'zero-lineage-kickoff', status: 'pending' })
    ]);
    expect(operatorControlState.lowerLayerLiveSelfTest).toMatchObject({
      gateStatus: 'authoritative'
    });
    expect(kickoffImpl).toHaveBeenCalledWith(
      expect.objectContaining({
        preKickoffLiveSelfTest: expect.objectContaining({
          gateStatus: 'authoritative',
          preKickoffSequence: expect.arrayContaining([
            expect.objectContaining({ id: 'live-fiducial', status: 'completed' }),
            expect.objectContaining({ id: 'live-stopwatch', status: 'completed' })
          ])
        })
      }),
      expect.any(Object)
    );
    expect(receipt.lowerLayerLiveSelfTest).toMatchObject({
      gateStatus: 'authoritative',
      preKickoffSequence: expect.arrayContaining([
        expect.objectContaining({ id: 'live-fiducial', status: 'completed' }),
        expect.objectContaining({ id: 'live-stopwatch', status: 'completed' })
      ])
    });
  });
});
