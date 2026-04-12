import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildRealAttemptStreamingConsolidationProofPaths,
  runReviewCaptureRealAttemptStreamingConsolidationProof
} = require('../../scripts/runReviewCaptureRealAttemptStreamingConsolidationProof.js');

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildFixtureProfile(tempRoot: string) {
  return {
    profilePath: '/tmp/vihs-fixture-profile.json',
    artifactRoots: {
      vmAttemptReviewCaptureRoot: path.join(tempRoot, 'attempts'),
      vmGuestReadyReceiptRoot: path.join(tempRoot, 'guest-ready-receipts')
    }
  };
}

function writeRawReplayFamily(
  rawOutputDirectory: string,
  attemptId: string,
  authoritativeOutcome: 'authoritative' | 'non-authoritative' = 'authoritative'
) {
  fs.mkdirSync(rawOutputDirectory, { recursive: true });
  fs.writeFileSync(path.join(rawOutputDirectory, 'short.tdms'), 'short-packets\n', 'utf8');
  fs.writeFileSync(path.join(rawOutputDirectory, 'long.tdms'), 'long-packets\n', 'utf8');
  fs.writeFileSync(path.join(rawOutputDirectory, 'dual-packet-manifest.json'), '{}\n', 'utf8');
  fs.writeFileSync(
    path.join(rawOutputDirectory, 'dual-packet-correlation-receipt.json'),
    '{}\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(rawOutputDirectory, 'short-packet-analysis-summary.json'),
    '{}\n',
    'utf8'
  );
  writeJson(path.join(rawOutputDirectory, 'real-attempt-dual-packet-export-receipt.json'), {
    SchemaVersion: 'mprr-real-attempt-dual-packet-export-receipt-v1',
    AttemptId: attemptId,
    AuthoritativeOutcome: authoritativeOutcome,
    ManifestPath: 'dual-packet-manifest.json',
    CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
    ShortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
    StreamSummaries: [
      {
        StreamId: 'short-packet',
        RelativePath: 'short.tdms',
        PacketCount: 12
      },
      {
        StreamId: 'long-packet',
        RelativePath: 'long.tdms',
        PacketCount: 8
      }
    ]
  });
}

function writePortableReplayFamily(
  rawOutputDirectory: string,
  portabilityOutcome: 'authoritative' | 'non-authoritative'
) {
  fs.writeFileSync(path.join(rawOutputDirectory, 'consolidated.tdms'), 'consolidated\n', 'utf8');
  writeJson(path.join(rawOutputDirectory, 'dual-packet-consolidation-receipt.json'), {
    schemaVersion: 'mprr-dual-packet-consolidation-receipt-v1',
    mergeAuthorityClass:
      portabilityOutcome === 'authoritative' ? 'authoritative-merge' : 'non-authoritative-merge'
  });
  writeJson(path.join(rawOutputDirectory, 'dual-packet-verification-receipt.json'), {
    schemaVersion: 'mprr-dual-packet-verification-receipt-v1',
    verificationOutcome: portabilityOutcome,
    mergeAuthorityClass:
      portabilityOutcome === 'authoritative' ? 'authoritative-merge' : 'non-authoritative-merge'
  });
}

function writeReadyProgressState(progressStatePath: string) {
  writeJson(progressStatePath, {
    schemaVersion: 'vm-live-progress-state-v1',
    overallStatus: 'stopped',
    currentPhase: {
      id: 'stop-seal-complete',
      label: 'Stop and cleanup complete',
      status: 'completed',
      detail: 'Cleanup finished after post-seal consolidation.',
      progressPercent: 100
    },
    stages: [
      {
        id: 'post-seal-consolidation',
        label: 'Post-seal consolidation',
        status: 'completed',
        detail: 'Merge status: verified. ETA 0s. Portability outcome: authoritative.',
        progressPercent: 100
      }
    ]
  });
}

describe('runReviewCaptureRealAttemptStreamingConsolidationProof', () => {
  it('retains one authoritative proof receipt for a ready-from-zero attempt with portable replay evidence', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-attempt-portability-proof-'));
    const fixtureProfile = buildFixtureProfile(tempRoot);
    const attemptId = 'vihs-vm-guest-ready-from-zero-20260412-090000z';
    const attemptOutputDirectory = path.join(
      fixtureProfile.artifactRoots.vmGuestReadyReceiptRoot,
      attemptId
    );
    const proofPaths = buildRealAttemptStreamingConsolidationProofPaths(attemptOutputDirectory);
    const rawOutputDirectory = path.join(tempRoot, 'raw-attempt-output');
    const progressStatePath = path.join(tempRoot, 'progress', 'vm-live-progress-state.json');

    writeRawReplayFamily(rawOutputDirectory, attemptId, 'authoritative');
    writePortableReplayFamily(rawOutputDirectory, 'authoritative');
    writeReadyProgressState(progressStatePath);
    writeJson(path.join(attemptOutputDirectory, 'virtualbox-vm-guest-ready-from-zero-receipt.json'), {
      schemaVersion: 'virtualbox-vm-guest-ready-from-zero-procedure-lane-v1',
      attemptId,
      authorityStatus: 'authoritative',
      kickoff: {
        progressSurface: {
          statePath: progressStatePath
        }
      },
      supportingRuntimeCleanup: {
        reviewCaptureStop: {
          outputDirectory: rawOutputDirectory
        },
        dualPacketExport: {
          authoritativeOutcome: 'authoritative',
          manifestPath: 'dual-packet-manifest.json',
          correlationReceiptPath: 'dual-packet-correlation-receipt.json',
          shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
          shortPacketCount: 12,
          longPacketCount: 8
        },
        postSealConsolidation: {
          portabilityOutcome: 'authoritative',
          status: 'completed',
          mergeAuthorityClass: 'authoritative-merge',
          verificationOutcome: 'authoritative',
          consolidatedArtifactPath: 'consolidated.tdms',
          consolidationReceiptPath: 'dual-packet-consolidation-receipt.json',
          verificationReceiptPath: 'dual-packet-verification-receipt.json'
        }
      }
    });

    const receipt = runReviewCaptureRealAttemptStreamingConsolidationProof(
      {
        attemptOutputDirectory,
        outputPath: proofPaths.proofReceiptPath
      },
      {
        now: new Date('2026-04-12T09:15:00.000Z'),
        loadFixtureProfileImpl: () => fixtureProfile
      }
    );

    expect(receipt).toMatchObject({
      schemaVersion: 'mprr-real-attempt-streaming-consolidation-proof-receipt-v1',
      attemptId,
      laneId: 'virtualbox-vm-guest-ready-from-zero',
      proofStatus: 'authoritative',
      rawReplayBoundary: {
        status: 'authoritative',
        reason: 'authoritative-raw-replay-boundary-retained'
      },
      portableReplay: {
        status: 'authoritative',
        reason: 'portable-replay-retained-authoritatively'
      },
      readyLaneVisibility: {
        status: 'authoritative'
      }
    });
    expect(fs.existsSync(proofPaths.proofReceiptPath)).toBe(true);
  });

  it('retains one authoritative proof receipt when portability is explicitly deferred but raw replay remains intact', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-real-attempt-portability-proof-deferred-')
    );
    const fixtureProfile = buildFixtureProfile(tempRoot);
    const attemptId = 'vihs-windows-host-capture-20260412-091500z';
    const attemptOutputDirectory = path.join(
      fixtureProfile.artifactRoots.vmAttemptReviewCaptureRoot,
      attemptId
    );

    writeRawReplayFamily(attemptOutputDirectory, attemptId, 'authoritative');
    writeJson(path.join(attemptOutputDirectory, 'windows-host-capture-procedure-lane-stop.json'), {
      schemaVersion: 'windows-host-capture-procedure-lane-v1',
      attemptId,
      authorityStatus: 'authoritative',
      reviewCapture: {
        outputDirectory: attemptOutputDirectory
      },
      dualPacketExport: {
        authoritativeOutcome: 'authoritative',
        manifestPath: 'dual-packet-manifest.json',
        correlationReceiptPath: 'dual-packet-correlation-receipt.json',
        shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
        shortPacketCount: 12,
        longPacketCount: 8
      },
      postSealConsolidation: {
        portabilityOutcome: 'deferred',
        status: 'deferred',
        reason: 'raw-replay-boundary-remains-minimum-replay-boundary'
      }
    });

    const receipt = runReviewCaptureRealAttemptStreamingConsolidationProof(
      {
        attemptOutputDirectory
      },
      {
        now: new Date('2026-04-12T09:20:00.000Z'),
        loadFixtureProfileImpl: () => fixtureProfile
      }
    );

    expect(receipt).toMatchObject({
      attemptId,
      laneId: 'windows-host-capture-stop',
      proofStatus: 'authoritative',
      rawReplayBoundary: {
        status: 'authoritative'
      },
      portableReplay: {
        status: 'deferred',
        reason: 'raw-replay-boundary-remains-minimum-replay-boundary'
      },
      readyLaneVisibility: {
        status: 'not-applicable'
      }
    });
  });

  it('blocks the proof receipt when the ready-lane portability summary is missing', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-attempt-portability-blocked-'));
    const fixtureProfile = buildFixtureProfile(tempRoot);
    const attemptId = 'vihs-vm-guest-ready-from-zero-20260412-092500z';
    const attemptOutputDirectory = path.join(
      fixtureProfile.artifactRoots.vmGuestReadyReceiptRoot,
      attemptId
    );
    const rawOutputDirectory = path.join(tempRoot, 'blocked-raw-attempt-output');

    writeRawReplayFamily(rawOutputDirectory, attemptId, 'authoritative');
    writeJson(path.join(attemptOutputDirectory, 'virtualbox-vm-guest-ready-from-zero-receipt.json'), {
      schemaVersion: 'virtualbox-vm-guest-ready-from-zero-procedure-lane-v1',
      attemptId,
      authorityStatus: 'non-authoritative',
      kickoff: {
        progressSurface: {
          statePath: path.join(tempRoot, 'missing-progress-state.json')
        }
      },
      supportingRuntimeCleanup: {
        reviewCaptureStop: {
          outputDirectory: rawOutputDirectory
        },
        dualPacketExport: {
          authoritativeOutcome: 'authoritative',
          manifestPath: 'dual-packet-manifest.json',
          correlationReceiptPath: 'dual-packet-correlation-receipt.json',
          shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
          shortPacketCount: 12,
          longPacketCount: 8
        }
      }
    });

    const receipt = runReviewCaptureRealAttemptStreamingConsolidationProof(
      {
        attemptOutputDirectory
      },
      {
        now: new Date('2026-04-12T09:25:00.000Z'),
        loadFixtureProfileImpl: () => fixtureProfile
      }
    );

    expect(receipt.proofStatus).toBe('blocked');
    expect(receipt.blockingReasons).toContain('post-seal-consolidation-summary-missing');
    expect(receipt.blockingReasons).toContain('ready-lane-live-progress-state-missing');
    expect(receipt.rawReplayBoundary.status).toBe('authoritative');
    expect(receipt.portableReplay.status).toBe('missing');
    expect(receipt.readyLaneVisibility.status).toBe('missing');
  });
});
