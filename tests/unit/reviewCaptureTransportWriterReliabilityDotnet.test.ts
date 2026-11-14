import { createHash } from 'node:crypto';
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
  'review-capture-transport-writer',
  'ReviewCaptureTransportWriter.csproj'
);

const writerAssembly = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-writer',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureTransportWriter.dll'
);

function buildWriter() {
  const buildResult = spawnSync('dotnet', ['build', writerProject, '-nologo'], {
    cwd: path.dirname(writerProject),
    encoding: 'utf8',
    shell: false
  });
  expect(buildResult.status, buildResult.stderr || buildResult.stdout).toBe(0);
}

function parseSegment(segmentPath: string) {
  const buffer = fs.readFileSync(segmentPath);
  expect(buffer.subarray(0, 8).toString('ascii')).toBe('VHTRSEG1');
  expect(buffer.readUInt32LE(8)).toBe(0x0001_0000);
  expect(buffer.readUInt32LE(12)).toBe(0);
  expect(Number(buffer.readBigUInt64LE(16))).toBe(1);

  const packets: Array<{
    packetSequence: number;
    packetKindCode: number;
    wireClassCode: number;
    payloadLength: number;
  }> = [];

  let offset = 24;
  while (offset < buffer.length) {
    const magic = buffer.subarray(offset, offset + 8).toString('ascii');
    if (magic === 'VHTREND1') {
      return {
        packets,
        sealedPacketCount: Number(buffer.readBigUInt64LE(offset + 8))
      };
    }

    expect(magic).toBe('VPKT0001');
    const packetSequence = Number(buffer.readBigUInt64LE(offset + 8));
    const wireClassCode = buffer.readUInt8(offset + 24);
    const packetKindCode = buffer.readUInt8(offset + 25);
    const payloadLength = buffer.readUInt32LE(offset + 36);
    packets.push({
      packetSequence,
      packetKindCode,
      wireClassCode,
      payloadLength
    });
    offset += 72 + payloadLength;
  }

  throw new Error(`Segment ${segmentPath} ended before the governed footer.`);
}

describe('ReviewCaptureTransportWriter reliability fixture', () => {
  it('retains finite-resource backlog and overflow evidence with no silent packet loss', () => {
    buildWriter();

    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-writer-pressure-'));
    const setupProfileDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-writer-profile-'));
    const setupProfilePath = path.join(setupProfileDirectory, 'setup-profile.json');
    fs.writeFileSync(
      setupProfilePath,
      `${JSON.stringify(
        {
          schemaVersion: 'review-capture-setup-profile-v1',
          capturedAtUtc: '2026-04-10T09:45:00.000Z',
          hostPlatform: 'windows-host-with-wsl-controller',
          storageVolumes: [{ driveLetter: 'E' }]
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const writerResult = spawnSync(
      'dotnet',
      [
        writerAssembly,
        '--output-dir',
        outputDirectory,
        '--fixture-kind',
        'finite-resource-pressure',
        '--fixture-id',
        'finite-resource-pressure-v1',
        '--setup-profile-path',
        setupProfilePath,
        '--frame-count',
        '6',
        '--frame-image-bytes',
        '65536',
        '--target-fps',
        '8',
        '--max-ram-mib',
        '0.15',
        '--target-tail-frames',
        '3',
        '--min-tail-frames',
        '3',
        '--sink-spill-lag-ms',
        '400'
      ],
      {
        cwd: outputDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(writerResult.status, writerResult.stderr || writerResult.stdout).toBe(0);
    const summary = JSON.parse(writerResult.stdout);
    expect(summary).toMatchObject({
      fixtureKind: 'finite-resource-pressure',
      fixtureId: 'finite-resource-pressure-v1',
      reliabilityReceiptPath: 'transport-writer-reliability-receipt.json',
      runAuthorityStatus: 'non-authoritative',
      packetCount: 12,
      firstPacketSequence: 1,
      lastPacketSequence: 12
    });

    const receiptPath = path.join(outputDirectory, 'transport-writer-reliability-receipt.json');
    const copiedSetupProfilePath = path.join(outputDirectory, 'setup-profile.json');
    const manifestPath = path.join(outputDirectory, 'fixture-manifest.json');
    const captureBusPath = path.join(outputDirectory, 'capture-bus.jsonl');
    const segmentPath = path.join(outputDirectory, summary.segmentPath);

    expect(fs.existsSync(receiptPath)).toBe(true);
    expect(fs.existsSync(copiedSetupProfilePath)).toBe(true);
    expect(fs.readFileSync(copiedSetupProfilePath, 'utf8')).toBe(fs.readFileSync(setupProfilePath, 'utf8'));

    const copiedSetupProfileSha256 = createHash('sha256')
      .update(fs.readFileSync(copiedSetupProfilePath))
      .digest('hex');
    const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
    expect(receipt).toMatchObject({
      schemaVersion: 'review-capture-transport-writer-reliability-receipt-v1',
      fixtureId: 'finite-resource-pressure-v1',
      transportSchemaId: '1.0',
      targetFps: 8,
      frameCount: 6,
      frameImageByteCount: 65536,
      maxRamMiB: 0.15,
      maxRamBytes: 157286,
      targetTailFrames: 3,
      minTailFrames: 3,
      sinkSpillLagMilliseconds: 400,
      nominalFrameIntervalMilliseconds: 125,
      governingFrameIntervalByteCount: 65724,
      effectiveCapacityFrames: 2,
      maximumObservedPendingFrames: 4,
      maximumObservedPendingBytes: 262896,
      averageObservedFlushLatencyMilliseconds: 400,
      maximumObservedFlushLatencyMilliseconds: 400,
      tailFloorSatisfied: false,
      runAuthorityStatus: 'non-authoritative',
      plannedPacketCount: 12,
      retainedPacketCount: 12,
      captureBusEntryCount: 12,
      silentPacketLossDetected: false,
      segmentEnvelopeAuthoritativeOutcome: 'authoritative',
      segmentEnvelopeCorruptionClass: 'none',
      segmentPath: 'capture-transport/finite-resource-pressure-v1-segment-0000.tdms',
      captureBusPath: 'capture-bus.jsonl',
      fixtureManifestPath: 'fixture-manifest.json'
    });
    expect(receipt.setupProfile).toMatchObject({
      path: 'setup-profile.json',
      sha256: copiedSetupProfileSha256,
      schemaVersion: 'review-capture-setup-profile-v1',
      hostPlatform: 'windows-host-with-wsl-controller',
      observedDriveLetters: ['E']
    });
    expect(receipt.backlogEvents.map((event: { kind: string }) => event.kind)).toContain(
      'pending-frames-exceeded-target-tail'
    );
    expect(receipt.backlogEvents.map((event: { kind: string }) => event.kind)).toContain(
      'pending-bytes-near-ram-ceiling'
    );
    expect(receipt.overflowEvents.map((event: { kind: string }) => event.kind)).toContain(
      'ram-budget-exceeded'
    );
    expect(receipt.overflowEvents.map((event: { kind: string }) => event.kind)).toContain(
      'backlog-frames-exceeded-effective-capacity'
    );
    expect(receipt.overflowEvents.map((event: { kind: string }) => event.kind)).toContain(
      'effective-capacity-below-min-tail-floor'
    );

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(manifest).toMatchObject({
      fixtureId: 'finite-resource-pressure-v1',
      expectedPacketCount: 12,
      expectedAuthoritativeOutcome: 'authoritative',
      expectedCorruptionClass: 'none'
    });

    const captureBusEntries = fs
      .readFileSync(captureBusPath, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    expect(captureBusEntries).toHaveLength(12);
    expect(captureBusEntries[0]).toMatchObject({
      packetSequence: 1,
      packetKindCode: 1,
      wireClassCode: 2
    });
    expect(captureBusEntries[11]).toMatchObject({
      packetSequence: 12,
      packetKindCode: 2,
      wireClassCode: 1
    });

    const parsed = parseSegment(segmentPath);
    expect(parsed.sealedPacketCount).toBe(12);
    expect(parsed.packets).toHaveLength(12);
    expect(parsed.packets.map((packet) => packet.packetSequence)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
    ]);
    expect(parsed.packets.map((packet) => packet.packetKindCode)).toEqual([
      1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2
    ]);
    expect(parsed.packets.map((packet) => packet.wireClassCode)).toEqual([
      2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1
    ]);
    expect(parsed.packets[0]?.payloadLength).toBe(65552);
    expect(parsed.packets[1]?.payloadLength).toBe(28);
  });
});
