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
  'runReviewCaptureSuccessorRuntimeSelfTestWriter.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedEvictionReceiptSchema: string;
  expectedLongArtifactSchema: string;
  expectedReceiptSchema: string;
  expectedRetentionManifestSchema: string;
  expectedRuntimeManifestSchema: string;
  expectedSegmentManifestSchema: string;
  expectedShortArtifactSchema: string;
  parseArgs: (argv: string[]) => {
    helpRequested: boolean;
    json: boolean;
    outputDir: string | null;
    attemptId: string | null;
    profilePath: string;
  };
};

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<
    string,
    unknown
  >;
}

describe('runReviewCaptureSuccessorRuntimeSelfTestWriter script', () => {
  it('parses the governed successor runtime writer defaults', () => {
    expect(script.parseArgs([])).toMatchObject({
      helpRequested: false,
      json: false,
      outputDir: null,
      attemptId: null
    });
  });

  it('retains one real successor runtime self-test segment root and runtime manifest', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-successor-runtime-foundation-'));
    const outputDirectory = path.join(tempRoot, 'runtime');

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'mprr-successor-runtime-foundation-smoke',
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const receipt = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(receipt).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      authoritativeOutcome: 'authoritative',
      attemptId: 'mprr-successor-runtime-foundation-smoke',
      outputDirectory,
      governingRequirements: ['MPRR-REQ-161'],
      governingAdrs: ['ADR-0041', 'ADR-0042'],
      runtimeScope: 'governed-self-test-only',
      runtimeMode: 'successor-experimental',
      activationMode: 'explicit-opt-in-only',
      governedTransportSchemaId: '1.0',
      successorExperimentalSchemaId: 'successor-feedback-experimental-v1',
      mutatesGovernedTransportSchemaInPlace: false,
      packetFamilyEmissionStatus: 'packet-families-emitted',
      publicationMode: 'sealed-only',
      targetSegmentDurationSeconds: 10,
      segmentCount: 2,
      emittedSegmentCount: 3,
      evictedSegmentCount: 1,
      storageBudgetBytes: 13000,
      segmentsDirectoryName: 'segments',
      firstSegmentId: 'mprr-successor-runtime-foundation-smoke-segment-0002'
    });

    const runtimeManifest = readJson(String(receipt.runtimeManifestPath));
    const retentionManifest = readJson(String(receipt.retentionManifestPath));
    const retainedProfile = readJson(String(receipt.retainedProfilePath));
    const segmentManifestPath = path.join(outputDirectory, String(receipt.firstSegmentManifestPath));
    const segmentManifest = readJson(segmentManifestPath);
    const shortArtifactPath = path.join(
      outputDirectory,
      String(segmentManifest.shortArtifactRelativePath)
    );
    const longArtifactPath = path.join(
      outputDirectory,
      String(segmentManifest.longArtifactRelativePath)
    );

    expect(runtimeManifest).toMatchObject({
      schemaVersion: script.expectedRuntimeManifestSchema,
      attemptId: 'mprr-successor-runtime-foundation-smoke',
      runtimeScope: 'governed-self-test-only',
      runtimeMode: 'successor-experimental',
      governedTransportSchemaId: '1.0',
      successorExperimentalSchemaId: 'successor-feedback-experimental-v1',
      packetFamilyEmissionStatus: 'packet-families-emitted',
      segmentCount: 2,
      emittedSegmentCount: 3,
      evictedSegmentCount: 1,
      retentionStatus: 'evicted-oldest-sealed-segment',
      segmentsDirectoryName: 'segments'
    });
    expect(runtimeManifest.segments).toHaveLength(2);
    expect(runtimeManifest.segments[0]).toMatchObject({
      segmentId: 'mprr-successor-runtime-foundation-smoke-segment-0002',
      segmentOrdinal: 2,
      publicationState: 'sealed-not-yet-published-readable',
      packetFamilyEmissionStatus: 'packet-families-emitted',
      retentionState: 'retained-after-eviction-check',
      shortPacketCount: 5,
      longPacketCount: 4,
      shortArtifactRelativePath: 'segments/segment-0002/successor-short.tdms',
      longArtifactRelativePath: 'segments/segment-0002/successor-long.tdms',
      segmentManifestRelativePath: 'segments/segment-0002/successor-segment-manifest.json',
      benchmarkFreshnessStates: ['fresh', 'carried-forward']
    });
    expect(retentionManifest).toMatchObject({
      schemaVersion: script.expectedRetentionManifestSchema,
      attemptId: 'mprr-successor-runtime-foundation-smoke',
      segmentationMode: 'time-based',
      targetSegmentDurationSeconds: 10,
      benchmarkSampleCadenceHz: 1,
      emittedSegmentCount: 3,
      retainedSegmentCount: 2,
      evictedSegmentCount: 1,
      storageBudgetBytes: 13000,
      storageBudgetScope: 'successor-artifact-root',
      evictionPolicy: 'delete-oldest-sealed-segment-first',
      retainedSegmentIds: [
        'mprr-successor-runtime-foundation-smoke-segment-0002',
        'mprr-successor-runtime-foundation-smoke-segment-0003'
      ],
      evictedSegmentIds: ['mprr-successor-runtime-foundation-smoke-segment-0001']
    });
    expect(retentionManifest.evictionReceiptRelativePaths).toHaveLength(1);

    expect(retainedProfile.profileId).toBe('successor-runtime-self-test-writer-v1');
    expect(segmentManifest).toMatchObject({
      schemaVersion: script.expectedSegmentManifestSchema,
      attemptId: 'mprr-successor-runtime-foundation-smoke',
      segmentId: 'mprr-successor-runtime-foundation-smoke-segment-0002',
      segmentOrdinal: 2,
      publicationState: 'sealed-not-yet-published-readable',
      packetFamilyEmissionStatus: 'packet-families-emitted',
      sharedSegmentIdentityField: 'segmentId',
      targetSegmentDurationSeconds: 10,
      retentionState: 'retained-pending-eviction-check',
      benchmarkFreshnessField: 'samplingStatus',
      benchmarkFreshnessStates: ['fresh', 'carried-forward'],
      shortPacketCount: 5,
      longPacketCount: 4,
      shortSynchronizationPatternCount: 1,
      longSynchronizationPatternCount: 2
    });

    const shortArtifact = readJson(shortArtifactPath);
    const longArtifact = readJson(longArtifactPath);
    expect(shortArtifact).toMatchObject({
      schemaVersion: script.expectedShortArtifactSchema,
      artifactRole: 'successor-short-packet-stream',
      attemptId: 'mprr-successor-runtime-foundation-smoke',
      segmentId: 'mprr-successor-runtime-foundation-smoke-segment-0002',
      packetFamilyEmissionStatus: 'packet-families-emitted',
      packetCount: 5,
      framePairCount: 2
    });
    expect(longArtifact).toMatchObject({
      schemaVersion: script.expectedLongArtifactSchema,
      artifactRole: 'successor-long-packet-stream',
      attemptId: 'mprr-successor-runtime-foundation-smoke',
      segmentId: 'mprr-successor-runtime-foundation-smoke-segment-0002',
      packetFamilyEmissionStatus: 'packet-families-emitted',
      packetCount: 4,
      authoritativeImageSource: true,
      imageReconstructionMode: 'byte-equivalent'
    });

    const evictionReceipt = readJson(String(receipt.firstEvictionReceiptPath));
    expect(evictionReceipt).toMatchObject({
      schemaVersion: script.expectedEvictionReceiptSchema,
      attemptId: 'mprr-successor-runtime-foundation-smoke',
      evictionReason: 'storage-budget-exceeded',
      storageBudgetBytes: 13000,
      evictionPolicy: 'delete-oldest-sealed-segment-first',
      retainedSegmentIdsAfterEviction: [
        'mprr-successor-runtime-foundation-smoke-segment-0002',
        'mprr-successor-runtime-foundation-smoke-segment-0003'
      ],
      evictedSegment: {
        segmentId: 'mprr-successor-runtime-foundation-smoke-segment-0001',
        benchmarkFreshnessStates: ['fresh', 'carried-forward']
      }
    });
    expect(fs.existsSync(path.join(outputDirectory, 'segments', 'segment-0001'))).toBe(false);
  });
});
