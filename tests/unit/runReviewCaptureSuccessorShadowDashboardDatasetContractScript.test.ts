import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSuccessorShadowDashboardDatasetContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedDatasetBoundaryContractSchema: string;
  expectedWorkstationBoundaryContractSchema: string;
};

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath: string) {
  return JSON.parse(
    fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
  ) as Record<string, unknown>;
}

describe('runReviewCaptureSuccessorShadowDashboardDatasetContract script', () => {
  it('retains the sealed-only Windows workstation dataset contract for a retained attempt root', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-shadow-dashboard-dataset-')
    );
    const attemptId = 'vihs-vm-guest-ready-from-zero-dashboard-contract';
    const attemptOutputDirectory = path.join(tempRoot, attemptId);
    const fullAttemptRoot = path.join(attemptOutputDirectory, 'full-attempt-2026-04-13T00-52-43-367Z');
    const shadowDirectory = path.join(fullAttemptRoot, 'successor-shadow');
    const runtimeManifestPath = path.join(
      shadowDirectory,
      'successor-fixture-shadow-runtime-manifest.json'
    );
    const shadowReceiptPath = path.join(
      shadowDirectory,
      'successor-fixture-shadow-segment-emission-receipt.json'
    );
    const authorityFloorReceiptPath = path.join(
      shadowDirectory,
      'successor-fixture-shadow-authority-floor-gate-receipt.json'
    );
    const readyReceiptPath = path.join(
      attemptOutputDirectory,
      'virtualbox-vm-guest-ready-from-zero-receipt.json'
    );
    const outputDirectory = path.join(tempRoot, 'contract');

    writeJson(runtimeManifestPath, {
      segments: [
        {
          segmentId: `${attemptId}-segment-0001`,
          publicationState: 'published-readable'
        }
      ]
    });
    writeJson(shadowReceiptPath, {
      receiptPath: shadowReceiptPath,
      authoritativeOutcome: 'authoritative',
      attemptId,
      attemptRoot: fullAttemptRoot,
      shadowDirectory,
      runtimeManifestPath,
      publicationMode: 'sealed-only',
      targetSegmentDurationSeconds: 10,
      sharedSegmentIdentityField: 'segmentId',
      writerPublicationReceiptCount: 1,
      readerEvidenceReceiptCount: 1,
      sameSegmentScreenshotFallbackCount: 1
    });
    writeJson(authorityFloorReceiptPath, {
      receiptPath: authorityFloorReceiptPath,
      authoritativeOutcome: 'authoritative',
      authoritativeAttemptClassification: 'governed-capture-floor-only',
      requiredAuthoritativeSurfaces: [
        'current-governed-capture',
        'raw-replay-family',
        'stop-path-authority'
      ],
      shadowPromotionAllowed: false,
      shadowOutcomeRetainedExplicitly: true,
      shadowFeedbackClassification: 'advisory-agent-feedback'
    });
    writeJson(readyReceiptPath, {
      attemptId,
      successorShadow: {
        receiptPath: shadowReceiptPath,
        shadowDirectory,
        attemptRoot: fullAttemptRoot
      },
      successorShadowAuthorityFloor: {
        receiptPath: authorityFloorReceiptPath
      }
    });

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--artifact-root',
        attemptOutputDirectory,
        '--output-dir',
        outputDirectory,
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      authoritativeOutcome: 'authoritative',
      outputDirectory,
      governingRequirements: ['MPRR-REQ-172'],
      governingAdrs: ['ADR-0044'],
      artifactRoot: {
        path: attemptOutputDirectory,
        kind: 'attempt-output-directory'
      },
      dashboardBoundary: {
        hostPlatform: 'windows-workstation-local',
        consumerMode: 'sealed-only',
        reviewMode: 'read-only-local-dashboard',
        mutatesRetainedAttemptArtifactsInPlace: false
      },
      datasetSummary: {
        attemptId,
        fullAttemptRoot,
        shadowDirectory,
        retainedSegmentCount: 1,
        publicationMode: 'sealed-only',
        targetSegmentDurationSeconds: 10
      },
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        requiredAuthoritativeSurfaces: [
          'current-governed-capture',
          'raw-replay-family',
          'stop-path-authority'
        ],
        shadowPromotionAllowed: false
      }
    });

    const datasetBoundaryContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).datasetBoundaryContractPath)
    );
    const workstationBoundaryContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).workstationBoundaryContractPath)
    );

    expect(datasetBoundaryContract).toMatchObject({
      schemaVersion: script.expectedDatasetBoundaryContractSchema,
      artifactRoot: {
        path: attemptOutputDirectory,
        kind: 'attempt-output-directory'
      },
      canonicalDataset: {
        attemptId,
        attemptOutputDirectory,
        fullAttemptRoot,
        shadowDirectory,
        readyReceiptPath,
        shadowReceiptPath,
        authorityFloorReceiptPath,
        runtimeManifestPath
      },
      datasetBoundary: {
        consumerMode: 'sealed-only',
        reviewMode: 'read-only-local-dashboard',
        requiresSealedArtifactsOnly: true,
        requiresSameAttemptRoot: true,
        mutatesRetainedAttemptArtifactsInPlace: false
      }
    });
    expect(workstationBoundaryContract).toMatchObject({
      schemaVersion: script.expectedWorkstationBoundaryContractSchema,
      workstationBoundary: {
        hostPlatform: 'windows-workstation-local',
        consumerMode: 'sealed-only',
        reviewMode: 'read-only-local-dashboard',
        artifactRootSelectionMode: 'single-root-path',
        mutatesRetainedAttemptArtifactsInPlace: false
      },
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        requiredAuthoritativeSurfaces: [
          'current-governed-capture',
          'raw-replay-family',
          'stop-path-authority'
        ],
        shadowPromotionAllowed: false,
        shadowFeedbackClassification: 'advisory-agent-feedback'
      }
    });
  });
});
