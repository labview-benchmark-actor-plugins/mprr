import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildInitialVmLiveProgressState,
  setCurrentPhase,
  setOperatorAction,
  upsertStage,
  writeJson: writeLiveProgressStateJson
} = require('../../scripts/vmLiveProgressState.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildVmLiveSelfTestPaths,
  writeJson: writeLiveSelfTestJson
} = require('../../scripts/vmLiveSelfTestState.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildStopwatchSealProofPaths,
  runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof
} = require('../../scripts/runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof.js');

function buildReadyFromZeroProfile(
  outputRoot: string,
  profilePath = '/tmp/vihs-vm-guest-ready-from-zero.procedure-profile.json'
) {
  return {
    profilePath,
    procedureId: 'vi-history-suite.virtualbox-vm-guest-ready-from-zero',
    procedureLabel: 'VIHS VirtualBox VM guest ready from zero',
    procedureKind: 'virtualbox-vm-guest-ready-from-zero',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
    attemptIdPrefix: 'vihs-vm-guest-ready-from-zero',
    requiresLowerLayerSelfTestGate: true,
    fixtureArtifactRoots: {
      vmGuestReadyReceiptRoot: outputRoot
    },
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true,
      operatorControl: {
        requireStartGateBeforeKickoff: true,
        countdownSeconds: 5
      }
    }
  };
}

function writeAuthoritativeTimingGateArtifacts(attemptOutputDirectory: string) {
  const liveSelfTestPaths = buildVmLiveSelfTestPaths(attemptOutputDirectory);
  const timingDirectory = liveSelfTestPaths.stopwatchTimingValidationDirectory;
  fs.mkdirSync(timingDirectory, { recursive: true });
  fs.writeFileSync(path.join(timingDirectory, 'image-derived-stopwatch-progression.json'), '{}\n', 'utf8');
  fs.writeFileSync(path.join(timingDirectory, 'short-packet-timing-evidence.json'), '{}\n', 'utf8');
  fs.writeFileSync(path.join(timingDirectory, 'long-packet-timing-evidence.json'), '{}\n', 'utf8');

  writeLiveSelfTestJson(liveSelfTestPaths.liveFiducialReceiptPath, {
    receiptStatus: 'completed',
    completedAtUtc: '2026-04-12T05:18:55.000Z'
  });
  writeLiveSelfTestJson(liveSelfTestPaths.liveStopwatchReceiptPath, {
    receiptStatus: 'completed',
    completedAtUtc: '2026-04-12T05:19:07.000Z'
  });
  writeLiveSelfTestJson(liveSelfTestPaths.liveStopwatchTimingValidationReceiptPath, {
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
      reason: 'authoritative-same-attempt-stopwatch-timing-validation-retained',
      driftClassification: 'same-attempt-image-to-short-packet-comparison-retained',
      jitterClassification: 'same-attempt-image-to-long-packet-comparison-retained',
      orderingClassification: 'frame-start-before-payload-before-frame-end'
    },
    evidencePaths: {
      imageDerivedStopwatchProgressionPath: path.join(
        timingDirectory,
        'image-derived-stopwatch-progression.json'
      ),
      shortPacketTimingEvidencePath: path.join(timingDirectory, 'short-packet-timing-evidence.json'),
      longPacketTimingEvidencePath: path.join(timingDirectory, 'long-packet-timing-evidence.json')
    },
    blockingReasons: []
  });
  writeLiveSelfTestJson(liveSelfTestPaths.liveSelfTestGateReceiptPath, {
    gateStatus: 'authoritative',
    blockingReasons: [],
    preKickoffSequence: [
      {
        id: 'operator-control-start-accepted',
        status: 'completed'
      },
      {
        id: 'live-fiducial',
        status: 'completed'
      },
      {
        id: 'live-stopwatch',
        status: 'completed'
      },
      {
        id: 'zero-lineage-kickoff',
        status: 'completed'
      }
    ]
  });

  return liveSelfTestPaths;
}

function writeStoppedLiveProgressState(progressStatePath: string, attemptId: string) {
  const state = buildInitialVmLiveProgressState({
    attemptId,
    laneId: 'virtualbox-vm-guest-ready-from-zero',
    procedureLabel: 'VIHS VirtualBox VM guest ready from zero',
    outputDirectory: path.dirname(progressStatePath),
    statePath: progressStatePath,
    now: new Date('2026-04-12T05:30:00.000Z')
  });
  state.overallStatus = 'stopped';
  state.summary =
    'Operator stop acknowledged. Review-capture sealing, operator-event transport sealing, and cleanup completed.';
  setCurrentPhase(state, {
    id: 'stop-seal-complete',
    label: 'Stop and cleanup complete',
    status: 'completed',
    detail:
      'Review-capture sealing, operator-event transport sealing, and supporting runtime cleanup finished after operator stop.',
    progressPercent: 100
  });
  setOperatorAction(state, 'complete', 'Operator stop acknowledged. Sealing and cleanup completed.');
  upsertStage(
    state,
    'review-capture-stop',
    {
      label: 'Review-capture sealing',
      status: 'completed',
      detail: 'Review capture sealed.',
      progressPercent: 100
    },
    '2026-04-12T05:30:10.000Z'
  );
  upsertStage(
    state,
    'operator-event-recorder-stop',
    {
      label: 'Operator-event transport sealing',
      status: 'completed',
      detail: 'Classifier and transport sealed with 5 packets.',
      progressPercent: 100
    },
    '2026-04-12T05:30:12.000Z'
  );
  upsertStage(
    state,
    'cleanup',
    {
      label: 'Cleanup',
      status: 'completed',
      detail: 'Supporting kickoff runtime cleanup finished.',
      progressPercent: 100
    },
    '2026-04-12T05:30:14.000Z'
  );
  writeLiveProgressStateJson(progressStatePath, state);
}

function writeReadyReceipt(
  attemptOutputDirectory: string,
  progressStatePath: string,
  overrides: Record<string, unknown> = {}
) {
  const readyReceiptPath = path.join(
    attemptOutputDirectory,
    'virtualbox-vm-guest-ready-from-zero-receipt.json'
  );
  fs.mkdirSync(attemptOutputDirectory, { recursive: true });
  fs.writeFileSync(
    readyReceiptPath,
    `${JSON.stringify(
      {
        schemaVersion: 'virtualbox-vm-guest-ready-from-zero-procedure-lane-v1',
        attemptId: path.basename(attemptOutputDirectory),
        authorityStatus: 'non-authoritative',
        readyStatus: 'poisoned',
        operatorControl: {
          finalStopDisposition: 'operator-stop-requested',
          authoritativeOutcome: 'non-authoritative'
        },
        nonAuthoritativeReasons: ['operator-control-stop-requested-during-preparation'],
        kickoff: {
          progressSurface: {
            statePath: progressStatePath
          }
        },
        supportingRuntimeCleanup: {
          reviewCaptureStop: {
            authorityStatus: 'authoritative',
            finalStatus: 'sealed',
            outputDirectory: path.join(attemptOutputDirectory, 'kickoff-output')
          },
          operatorEventRecorderStop: {
            authorityStatus: 'authoritative',
            status: 'sealed'
          },
          seedServerTermination: {
            attempted: true,
            status: 'terminated'
          }
        },
        ...overrides
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  return readyReceiptPath;
}

describe('runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof', () => {
  it('retains one authoritative proof package for a stopped attempt with a same-attempt timing gate', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-vm-stopwatch-proof-'));
    const attemptOutputDirectory = path.join(
      tempRoot,
      'vihs-vm-guest-ready-from-zero-20260412-051836z'
    );
    const proofPaths = buildStopwatchSealProofPaths(attemptOutputDirectory);
    const progressStatePath = path.join(tempRoot, 'kickoff-output', 'vm-live-progress-state.json');

    writeAuthoritativeTimingGateArtifacts(attemptOutputDirectory);
    writeStoppedLiveProgressState(progressStatePath, path.basename(attemptOutputDirectory));
    writeReadyReceipt(attemptOutputDirectory, progressStatePath);

    const receipt = runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero.procedure-profile.json',
        attemptOutputDirectory,
        outputPath: proofPaths.proofReceiptPath
      },
      {
        now: new Date('2026-04-12T05:31:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(tempRoot)
      }
    );

    expect(receipt).toMatchObject({
      schemaVersion: 'mprr-real-vm-stopwatch-seal-proof-receipt-v1',
      proofStatus: 'authoritative',
      laneAuthorityStatus: 'non-authoritative',
      timingGate: {
        status: 'authoritative',
        observedWindowMilliseconds: 12000,
        reason: 'authoritative-same-attempt-stopwatch-timing-validation-retained'
      },
      stopSealVisibility: {
        status: 'authoritative',
        overallStatus: 'stopped',
        reason: 'operator-stop-path-remained-visibly-in-sealing-until-completion'
      }
    });
    expect(fs.existsSync(proofPaths.proofReceiptPath)).toBe(true);
  });

  it('blocks the proof package when the timing gate or stop-seal visibility evidence is incomplete', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-vm-stopwatch-proof-blocked-'));
    const attemptOutputDirectory = path.join(
      tempRoot,
      'vihs-vm-guest-ready-from-zero-20260412-060000z'
    );
    const proofPaths = buildStopwatchSealProofPaths(attemptOutputDirectory);
    const progressStatePath = path.join(tempRoot, 'kickoff-output', 'vm-live-progress-state.json');
    const liveSelfTestPaths = buildVmLiveSelfTestPaths(attemptOutputDirectory);

    fs.mkdirSync(liveSelfTestPaths.stopwatchTimingValidationDirectory, { recursive: true });
    writeLiveSelfTestJson(liveSelfTestPaths.liveFiducialReceiptPath, {
      receiptStatus: 'completed'
    });
    writeLiveSelfTestJson(liveSelfTestPaths.liveStopwatchReceiptPath, {
      receiptStatus: 'completed'
    });
    writeLiveSelfTestJson(liveSelfTestPaths.liveStopwatchTimingValidationReceiptPath, {
      receiptStatus: 'blocked',
      observedWindowMilliseconds: 9000,
      visibilityWindowSeconds: {
        minimumVisibleSeconds: 10,
        targetVisibleSeconds: 12,
        maximumVisibleSeconds: 15
      },
      validationOutcome: {
        authorityStatus: 'blocked'
      },
      evidencePaths: {
        imageDerivedStopwatchProgressionPath: path.join(
          liveSelfTestPaths.stopwatchTimingValidationDirectory,
          'missing-image.json'
        ),
        shortPacketTimingEvidencePath: path.join(
          liveSelfTestPaths.stopwatchTimingValidationDirectory,
          'missing-short.json'
        ),
        longPacketTimingEvidencePath: path.join(
          liveSelfTestPaths.stopwatchTimingValidationDirectory,
          'missing-long.json'
        )
      },
      blockingReasons: ['live-stopwatch-visible-window-shorter-than-minimum']
    });
    writeLiveSelfTestJson(liveSelfTestPaths.liveSelfTestGateReceiptPath, {
      gateStatus: 'blocked',
      blockingReasons: ['live-stopwatch-timing-validation-not-authoritative']
    });

    const progressState = buildInitialVmLiveProgressState({
      attemptId: path.basename(attemptOutputDirectory),
      laneId: 'virtualbox-vm-guest-ready-from-zero',
      procedureLabel: 'VIHS VirtualBox VM guest ready from zero',
      outputDirectory: path.dirname(progressStatePath),
      statePath: progressStatePath,
      now: new Date('2026-04-12T06:10:00.000Z')
    });
    progressState.overallStatus = 'poisoned';
    progressState.summary = 'Zero-lineage guest-ready control plane poisoned.';
    writeLiveProgressStateJson(progressStatePath, progressState);
    writeReadyReceipt(attemptOutputDirectory, progressStatePath, {
      operatorControl: {
        finalStopDisposition: 'failed-closed'
      },
      nonAuthoritativeReasons: ['live-self-test-gate-blocked'],
      supportingRuntimeCleanup: {
        reviewCaptureStop: {
          authorityStatus: 'non-authoritative',
          finalStatus: 'failed'
        },
        operatorEventRecorderStop: {
          authorityStatus: 'non-authoritative',
          status: 'failed'
        }
      }
    });

    const receipt = runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero.procedure-profile.json',
        attemptOutputDirectory,
        outputPath: proofPaths.proofReceiptPath
      },
      {
        now: new Date('2026-04-12T06:11:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(tempRoot)
      }
    );

    expect(receipt.proofStatus).toBe('blocked');
    expect(receipt.timingGate.status).toBe('blocked');
    expect(receipt.timingGate.blockingReasons).toContain(
      'live-stopwatch-visible-window-shorter-than-minimum'
    );
    expect(receipt.timingGate.blockingReasons).toContain(
      'imageDerivedStopwatchProgressionPath-missing'
    );
    expect(receipt.stopSealVisibility.status).toBe('blocked');
    expect(receipt.stopSealVisibility.blockingReasons).toContain(
      'operator-stop-evidence-missing'
    );
    expect(receipt.stopSealVisibility.blockingReasons).toContain(
      'live-progress-overall-status-not-stopped-after-operator-stop'
    );
  });
});
