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
  'runReviewCaptureSuccessorShadowLiveTailTimepointStreamResolver.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedStreamContractSchema: string;
  expectedStreamStateSchema: string;
};

function readJson(filePath: string) {
  return JSON.parse(
    fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
  ) as Record<string, unknown>;
}

describe('runReviewCaptureSuccessorShadowLiveTailTimepointStreamResolver script', () => {
  it('retains an incremental stream over eligible published-readable segments only', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-live-tail-stream-')
    );
    const outputDirectory = path.join(tempRoot, 'resolver');

    const result = spawnSync(
      'node',
      [scriptPath, '--output-dir', outputDirectory, '--json'],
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
      governingRequirements: ['MPRR-REQ-178'],
      artifactRoot: {
        kind: 'attempt-output-directory'
      },
      resolverBoundary: {
        hostPlatform: 'windows-workstation-local',
        consumerMode: 'live-tail-advisory',
        reviewMode: 'advisory-live-dashboard',
        attemptScope: 'single-attempt-root-only',
        unrelatedAttemptRescanPolicy: 'forbidden',
        mutatesRetainedAttemptArtifactsInPlace: false
      },
      streamSummary: {
        integratedSegmentCount: 2,
        ignoredSegmentCount: 1,
        streamEntryCount: 4,
        streamMetricField: 'cpuUsagePercent'
      }
    });

    const streamArtifacts = payload.streamArtifacts as Record<string, string>;
    const streamContract = readJson(streamArtifacts.streamContractPath);
    const streamState = readJson(streamArtifacts.streamStatePath);

    expect(streamContract).toMatchObject({
      schemaVersion: script.expectedStreamContractSchema,
      resolverBoundary: {
        consumerMode: 'live-tail-advisory',
        reviewMode: 'advisory-live-dashboard',
        attemptScope: 'single-attempt-root-only',
        unrelatedAttemptRescanPolicy: 'forbidden',
        mutatesRetainedAttemptArtifactsInPlace: false
      },
      streamContract: {
        requiredPublicationState: 'published-readable',
        frameStartMetricField: 'cpuUsagePercent',
        requireSameSegmentContext: true
      }
    });
    expect(streamState).toMatchObject({
      schemaVersion: script.expectedStreamStateSchema,
      streamMetricField: 'cpuUsagePercent',
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        shadowPromotionAllowed: false
      }
    });
    expect(Array.isArray(streamState.integrationOrder)).toBe(true);
    expect((streamState.integrationOrder as unknown[])).toHaveLength(2);
    expect(Array.isArray(streamState.ignoredSegments)).toBe(true);
    expect((streamState.ignoredSegments as unknown[])).toHaveLength(1);
    expect(Array.isArray(streamState.streamEntries)).toBe(true);
    expect((streamState.streamEntries as unknown[])).toHaveLength(4);
    const firstIntegration = (streamState.integrationOrder as Record<string, unknown>[])[0];
    expect(firstIntegration).toMatchObject({
      segmentOrdinal: 1
    });
    expect(String(firstIntegration.shortArtifactPath)).toContain('segments/segment-0001/successor-short.tdms');
    expect(String(firstIntegration.longArtifactPath)).toContain('segments/segment-0001/successor-long.tdms');
    const firstStreamEntry = (streamState.streamEntries as Record<string, unknown>[])[0];
    expect(firstStreamEntry).toMatchObject({
      segmentOrdinal: 1,
      sameSegment: true,
      screenshotFallbackPacketTimestamp: '2026-04-12T00:00:00.120Z'
    });
    expect(String(firstStreamEntry.segmentManifestPath)).toContain(
      'segments/segment-0001/successor-shadow-segment-manifest.json'
    );
    expect(String(firstStreamEntry.packetDerivedImagePath)).toContain('packet-derived-images');
    expect(String(firstStreamEntry.shortArtifactPath)).toContain(
      'segments/segment-0001/successor-short.tdms'
    );
    expect(String(firstStreamEntry.longArtifactPath)).toContain(
      'segments/segment-0001/successor-long.tdms'
    );
    expect(String(JSON.stringify(streamState.ignoredSegments))).toContain(
      'publication-state-not-published-readable'
    );
  });
});
