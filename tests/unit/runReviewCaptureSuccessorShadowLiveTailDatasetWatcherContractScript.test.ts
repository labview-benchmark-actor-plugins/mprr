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
  'runReviewCaptureSuccessorShadowLiveTailDatasetWatcherContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedWatcherContractSchema: string;
};

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function createAttemptFixture(rootDirectory: string, mode: 'mixed' | 'no-eligible') {
  const attemptId = `vihs-vm-guest-ready-from-zero-${mode}`;
  const attemptOutputDirectory = path.join(rootDirectory, attemptId);
  const fullAttemptRoot = path.join(attemptOutputDirectory, 'full-attempt-2026-04-13T00-52-43-367Z');
  const shadowDirectory = path.join(fullAttemptRoot, 'successor-shadow');
  const runtimeManifestPath = path.join(shadowDirectory, 'successor-fixture-shadow-runtime-manifest.json');
  const shadowReceiptPath = path.join(
    shadowDirectory,
    'successor-fixture-shadow-segment-emission-receipt.json'
  );
  const authorityFloorReceiptPath = path.join(
    shadowDirectory,
    'successor-fixture-shadow-authority-floor-gate-receipt.json'
  );

  const segments = [
    {
      segmentId: `${attemptId}-segment-0001`,
      segmentOrdinal: 1,
      publicationState: mode === 'mixed' ? 'published-readable' : 'segment-open',
      writerPublicationReceiptRelativePath:
        'writer-publication-receipts/published-readable-receipt-0001.json',
      readerEvidenceReceiptRelativePath:
        'reader-evidence-receipts/reader-evidence-receipt-0001.json',
      screenshotFallbackRelativePath:
        'segments/segment-0001/successor-shadow-segment-screenshot-fallback.png'
    },
    {
      segmentId: `${attemptId}-segment-0002`,
      segmentOrdinal: 2,
      publicationState: mode === 'mixed' ? 'capturing' : 'segment-open',
      writerPublicationReceiptRelativePath:
        'writer-publication-receipts/published-readable-receipt-0002.json',
      readerEvidenceReceiptRelativePath:
        'reader-evidence-receipts/reader-evidence-receipt-0002.json',
      screenshotFallbackRelativePath:
        'segments/segment-0002/successor-shadow-segment-screenshot-fallback.png'
    },
    {
      segmentId: `${attemptId}-segment-0003`,
      segmentOrdinal: 3,
      publicationState: 'published-readable',
      writerPublicationReceiptRelativePath:
        'writer-publication-receipts/published-readable-receipt-0003.json',
      readerEvidenceReceiptRelativePath:
        'reader-evidence-receipts/reader-evidence-receipt-0003.json',
      screenshotFallbackRelativePath:
        'segments/segment-0003/successor-shadow-segment-screenshot-fallback.png'
    }
  ];

  writeJson(runtimeManifestPath, { segments });
  if (mode === 'mixed') {
    writeJson(
      path.join(shadowDirectory, 'writer-publication-receipts', 'published-readable-receipt-0001.json'),
      { publicationState: 'published-readable' }
    );
    writeJson(
      path.join(shadowDirectory, 'reader-evidence-receipts', 'reader-evidence-receipt-0001.json'),
      { evidenceType: 'read-position' }
    );
    writeJson(
      path.join(shadowDirectory, 'writer-publication-receipts', 'published-readable-receipt-0003.json'),
      { publicationState: 'published-readable' }
    );
  }

  writeJson(shadowReceiptPath, {
    authoritativeOutcome: 'authoritative',
    attemptId,
    attemptRoot: fullAttemptRoot,
    shadowDirectory,
    runtimeManifestPath,
    publicationMode: 'sealed-only',
    writerPublicationReceiptCount: 2,
    readerEvidenceReceiptCount: 1,
    sameSegmentScreenshotFallbackCount: 1
  });
  writeJson(authorityFloorReceiptPath, {
    authoritativeOutcome: 'authoritative',
    authoritativeAttemptClassification: 'governed-capture-floor-only',
    requiredAuthoritativeSurfaces: [
      'current-governed-capture',
      'raw-replay-family',
      'stop-path-authority'
    ],
    shadowPromotionAllowed: false
  });
  writeJson(
    path.join(attemptOutputDirectory, 'virtualbox-vm-guest-ready-from-zero-receipt.json'),
    {
      attemptId,
      successorShadow: {
        receiptPath: shadowReceiptPath,
        shadowDirectory,
        attemptRoot: fullAttemptRoot,
        authoritativeOutcome: 'authoritative',
        runtimeManifestPath
      },
      successorShadowAuthorityFloor: {
        receiptPath: authorityFloorReceiptPath,
        authoritativeOutcome: 'authoritative',
        authoritativeAttemptClassification: 'governed-capture-floor-only'
      }
    }
  );

  return attemptOutputDirectory;
}

describe('runReviewCaptureSuccessorShadowLiveTailDatasetWatcherContract script', () => {
  it('retains the watcher contract over eligible published-readable segments only', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-live-tail-watcher-mixed-')
    );
    const artifactRoot = createAttemptFixture(tempRoot, 'mixed');
    const outputDirectory = path.join(tempRoot, 'watcher-contract');

    const result = spawnSync(
      'node',
      [scriptPath, '--artifact-root', artifactRoot, '--output-dir', outputDirectory, '--json'],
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
      governingRequirements: ['MPRR-REQ-177'],
      watcherBoundary: {
        hostPlatform: 'windows-workstation-local',
        consumerMode: 'live-tail-advisory',
        reviewMode: 'advisory-live-dashboard',
        mutatesRetainedAttemptArtifactsInPlace: false
      },
      datasetSummary: {
        eligibleSegmentCount: 1,
        ignoredSegmentCount: 2,
        requiredPublicationState: 'published-readable'
      },
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        shadowPromotionAllowed: false
      }
    });
    expect((payload.eligibleSegments as unknown[])).toHaveLength(1);
    expect(String(JSON.stringify(payload.ignoredSegments))).toContain(
      'publication-state-not-published-readable'
    );
    expect(String(JSON.stringify(payload.ignoredSegments))).toContain(
      'reader-evidence-receipt-missing'
    );

    const watcherContract = JSON.parse(
      fs.readFileSync(
        String((payload.contractArtifacts as Record<string, unknown>).watcherContractPath),
        'utf8'
      )
    ) as Record<string, unknown>;
    expect(watcherContract).toMatchObject({
      schemaVersion: script.expectedWatcherContractSchema,
      watcherBoundary: {
        consumerMode: 'live-tail-advisory',
        reviewMode: 'advisory-live-dashboard'
      }
    });
  });

  it('fails closed when no eligible published-readable segment exists', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-live-tail-watcher-blocked-')
    );
    const artifactRoot = createAttemptFixture(tempRoot, 'no-eligible');
    const outputDirectory = path.join(tempRoot, 'watcher-contract');

    const result = spawnSync(
      'node',
      [scriptPath, '--artifact-root', artifactRoot, '--output-dir', outputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      'requires at least one published-readable successor shadow segment'
    );
  });
});
