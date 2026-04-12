import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const writerProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-dual-packet-self-test-writer',
  'ReviewCaptureDualPacketSelfTestWriter.csproj'
);

const sequentialReaderProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-real-attempt-sequential-dual-packet-reader',
  'ReviewCaptureRealAttemptSequentialDualPacketReader.csproj'
);

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function seedDualPacketSelfTestFixture(tempRoot: string, attemptId: string, frameCount = 240) {
  const surfaceMetadataPath = path.join(tempRoot, 'surface-metadata.json');
  const groundTruthLedgerPath = path.join(tempRoot, 'ground-truth-ledger.json');
  const outputDirectory = path.join(tempRoot, 'output');

  writeJson(surfaceMetadataPath, {
    schemaVersion: 'mprr-self-test-surface-v1',
    surfaceId: 'mprr-windows-primary-monitor-self-test',
    logicalSurface: { width: 1600, height: 900 },
    fiducials: {
      binaryStripRect: { x: 96, y: 96, width: 1408, height: 68 },
      cornerMarkers: [
        { markerId: 'corner-top-left', rect: { x: 96, y: 40, width: 48, height: 48 }, insetPixels: 12 },
        { markerId: 'corner-top-right', rect: { x: 1456, y: 40, width: 48, height: 48 }, insetPixels: 12 },
        { markerId: 'corner-bottom-left', rect: { x: 96, y: 812, width: 48, height: 48 }, insetPixels: 12 },
        { markerId: 'corner-bottom-right', rect: { x: 1456, y: 812, width: 48, height: 48 }, insetPixels: 12 }
      ]
    },
    labels: [
      { elementId: 'label-alpha', label: 'LABEL ALPHA', color: '#D1E3FF', rect: { x: 96, y: 360, width: 440, height: 60 } },
      { elementId: 'label-beta', label: 'LABEL BETA', color: '#DDF4E4', rect: { x: 580, y: 360, width: 440, height: 60 } },
      { elementId: 'label-gamma', label: 'LABEL GAMMA', color: '#FBE7C6', rect: { x: 1064, y: 360, width: 440, height: 60 } }
    ],
    clickTargets: [
      { elementId: 'click-target-alpha', label: 'CLICK TARGET ALPHA', color: '#2A6FDB', rect: { x: 96, y: 452, width: 440, height: 118 } },
      { elementId: 'click-target-beta', label: 'CLICK TARGET BETA', color: '#2F8F5B', rect: { x: 580, y: 452, width: 440, height: 118 } },
      { elementId: 'click-target-gamma', label: 'CLICK TARGET GAMMA', color: '#CE7B20', rect: { x: 1064, y: 452, width: 440, height: 118 } }
    ],
    triggers: [
      { elementId: 'trigger-start', label: 'F1 / TRIGGER START', color: '#F6E7A1', keyBinding: 'F1', rect: { x: 96, y: 608, width: 440, height: 86 } },
      { elementId: 'trigger-mark', label: 'F2 / TRIGGER MARK', color: '#FAD7A0', keyBinding: 'F2', rect: { x: 580, y: 608, width: 440, height: 86 } },
      { elementId: 'trigger-stop', label: 'F3 / TRIGGER STOP', color: '#F5C6C6', keyBinding: 'F3', rect: { x: 1064, y: 608, width: 440, height: 86 } }
    ]
  });

  writeJson(groundTruthLedgerPath, {
    schemaVersion: 'mprr-self-test-ground-truth-ledger-v1',
    timingAuthority: { tickIntervalMilliseconds: 10 },
    binaryStripEncoding: { prefixBits: '10100101' },
    eventSchedule: {
      inputDriven: [
        { eventId: 'trigger-start-fire' },
        { eventId: 'click-target-beta-press' },
        { eventId: 'trigger-mark-fire' }
      ]
    }
  });

  const writerResult = spawnSync(
    'dotnet',
    [
      'run',
      '--project',
      writerProject,
      '--',
      '--surface-metadata-path',
      surfaceMetadataPath,
      '--ground-truth-ledger-path',
      groundTruthLedgerPath,
      '--output-dir',
      outputDirectory,
      '--attempt-id',
      attemptId,
      '--frame-count',
      String(frameCount),
      '--frame-interval-milliseconds',
      '40'
    ],
    {
      cwd: tempRoot,
      encoding: 'utf8',
      shell: false
    }
  );

  expect(writerResult.status, writerResult.stderr || writerResult.stdout).toBe(0);
  return outputDirectory;
}

function runSequentialReader(inputDirectory: string, attemptId: string, receiptPath: string) {
  const result = spawnSync(
    'dotnet',
    [
      'run',
      '--project',
      sequentialReaderProject,
      '--',
      '--input-dir',
      inputDirectory,
      '--attempt-id',
      attemptId,
      '--output-path',
      receiptPath
    ],
    {
      cwd: inputDirectory,
      encoding: 'utf8',
      shell: false
    }
  );

  const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8').replace(/^\uFEFF/, ''));
  return { result, receipt };
}

describe('ReviewCaptureRealAttemptSequentialDualPacketReader dotnet project', () => {
  it('verifies retained dual-packet raw replay artifacts through a bounded-memory sequential path', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-sequential-dual-packet-reader-'));
    const attemptId = 'mprr-sequential-reader-authoritative';
    const inputDirectory = seedDualPacketSelfTestFixture(tempRoot, attemptId, 240);
    const receiptPath = path.join(tempRoot, 'reader-receipt.json');

    const { result, receipt } = runSequentialReader(inputDirectory, attemptId, receiptPath);

    expect(result.status, result.stderr || result.stdout).toBe(0);
    expect(receipt).toMatchObject({
      schemaVersion: 'mprr-real-attempt-sequential-dual-packet-reader-receipt-v1',
      attemptId,
      verificationOutcome: 'authoritative',
      failureStage: 'none',
      corruptionClass: 'none',
      manifestCoherenceOutcome: 'authoritative',
      shortStreamVerificationOutcome: 'authoritative',
      longStreamVerificationOutcome: 'authoritative',
      correlationCompletenessOutcome: 'authoritative',
      startSkewClass: 'within-threshold',
      stopSkewClass: 'within-threshold'
    });
    expect(receipt.shortStream.packetCount).toBeGreaterThan(0);
    expect(receipt.longStream.packetCount).toBe(240);
    expect(receipt.longStream.inputBytes).toBeGreaterThan(receipt.longStream.peakBufferedPacketBytes * 20);
    expect(receipt.peakFrameMetadataEntries).toBe(240);
    expect(receipt.verificationDurationMilliseconds).toBeGreaterThanOrEqual(0);
    expect(receipt.driftClassCounts).toMatchObject({ none: 240 });
  });

  it('classifies manifest packet-count drift as non-authoritative without failing the stream verifier', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-sequential-dual-packet-manifest-drift-'));
    const attemptId = 'mprr-sequential-reader-manifest-drift';
    const inputDirectory = seedDualPacketSelfTestFixture(tempRoot, attemptId, 24);
    const manifestPath = path.join(inputDirectory, 'dual-packet-manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
    manifest.streamArtifacts[1].packetCount += 1;
    writeJson(manifestPath, manifest);

    const receiptPath = path.join(tempRoot, 'reader-receipt.json');
    const { result, receipt } = runSequentialReader(inputDirectory, attemptId, receiptPath);

    expect(result.status, result.stderr || result.stdout).toBe(0);
    expect(receipt).toMatchObject({
      verificationOutcome: 'non-authoritative',
      failureStage: 'manifest-coherence',
      corruptionClass: 'none',
      manifestCoherenceOutcome: 'non-authoritative',
      shortStreamVerificationOutcome: 'authoritative',
      longStreamVerificationOutcome: 'authoritative'
    });
    expect(receipt.issues).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Manifest packet count for long-packet')
      ])
    );
  });

  it('retains failure-stage evidence when the long stream is corrupted', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-sequential-dual-packet-corrupt-'));
    const attemptId = 'mprr-sequential-reader-corrupt';
    const inputDirectory = seedDualPacketSelfTestFixture(tempRoot, attemptId, 32);
    const longPacketPath = path.join(inputDirectory, 'long.tdms');
    const bytes = fs.readFileSync(longPacketPath);
    bytes[74] ^= 0x5a;
    fs.writeFileSync(longPacketPath, bytes);

    const receiptPath = path.join(tempRoot, 'reader-receipt.json');
    const { result, receipt } = runSequentialReader(inputDirectory, attemptId, receiptPath);

    expect(result.status).toBe(1);
    expect(receipt).toMatchObject({
      verificationOutcome: 'failed',
      failureStage: 'long-validate-payload-crc32c',
      corruptionClass: 'dual-packet-payload-crc-mismatch',
      shortStreamVerificationOutcome: 'authoritative',
      longStreamVerificationOutcome: 'failed'
    });
    expect(receipt.longStream).toBeNull();
    expect(receipt.shortStream.packetCount).toBeGreaterThan(0);
    expect(receipt.issues).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Long-packet stream verification failed')
      ])
    );
  });
});
