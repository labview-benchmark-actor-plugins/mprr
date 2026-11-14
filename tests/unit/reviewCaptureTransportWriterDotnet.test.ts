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

function buildWriterIfNeeded() {
  if (fs.existsSync(writerAssembly)) {
    return;
  }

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
    packetByteOffset: number;
    packetSequence: number;
    timestampRelativeToSegment: number;
    wireClassCode: number;
    packetKindCode: number;
    flags: number;
    frameIndex: number;
    payloadLength: number;
    payloadSha256Hex: string;
    payload: Buffer;
  }> = [];

  let offset = 24;
  while (offset < buffer.length) {
    const magic = buffer.subarray(offset, offset + 8).toString('ascii');
    if (magic === 'VHTREND1') {
      const sealedPacketCount = Number(buffer.readBigUInt64LE(offset + 8));
      return {
        packets,
        sealedPacketCount,
        footerDigestHex: buffer.subarray(offset + 16, offset + 48).toString('hex')
      };
    }

    expect(magic).toBe('VPKT0001');
    const packetSequence = Number(buffer.readBigUInt64LE(offset + 8));
    const timestampRelativeToSegment = Number(buffer.readBigUInt64LE(offset + 16));
    const wireClassCode = buffer.readUInt8(offset + 24);
    const packetKindCode = buffer.readUInt8(offset + 25);
    const flags = buffer.readUInt16LE(offset + 26);
    const frameIndex = Number(buffer.readBigUInt64LE(offset + 28));
    const payloadLength = buffer.readUInt32LE(offset + 36);
    const payloadSha256Hex = buffer.subarray(offset + 40, offset + 72).toString('hex');
    const payloadStart = offset + 72;
    const payloadEnd = payloadStart + payloadLength;
    packets.push({
      packetByteOffset: offset,
      packetSequence,
      timestampRelativeToSegment,
      wireClassCode,
      packetKindCode,
      flags,
      frameIndex,
      payloadLength,
      payloadSha256Hex,
      payload: buffer.subarray(payloadStart, payloadEnd)
    });
    offset = payloadEnd;
  }

  throw new Error(`Segment ${segmentPath} ended before the governed footer.`);
}

describe('ReviewCaptureTransportWriter dotnet project', () => {
  it('emits a deterministic packet-catalog fixture that can be audited from raw bytes', () => {
    buildWriterIfNeeded();

    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-writer-'));
    const writerResult = spawnSync(
      'dotnet',
      [writerAssembly, '--output-dir', outputDirectory, '--fixture-id', 'packet-catalog-v1'],
      {
        cwd: outputDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(writerResult.status, writerResult.stderr).toBe(0);
    const summary = JSON.parse(writerResult.stdout);
    expect(summary.fixtureId).toBe('packet-catalog-v1');
    expect(summary.packetCount).toBe(8);
    expect(summary.firstPacketSequence).toBe(1);
    expect(summary.lastPacketSequence).toBe(8);

    const manifestPath = path.join(outputDirectory, 'fixture-manifest.json');
    const captureBusPath = path.join(outputDirectory, 'capture-bus.jsonl');
    const segmentPath = path.join(outputDirectory, summary.segmentPath);

    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(captureBusPath)).toBe(true);
    expect(fs.existsSync(segmentPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(manifest).toMatchObject({
      fixtureId: 'packet-catalog-v1',
      transportSchemaId: '1.0',
      expectedSegmentCount: 1,
      expectedPacketCount: 8,
      expectedFirstPacketSequence: 1,
      expectedLastPacketSequence: 8,
      expectedAuthoritativeOutcome: 'authoritative',
      expectedCorruptionClass: 'none',
      expectedRolloverBoundaryPresent: false
    });

    const parsed = parseSegment(segmentPath);
    expect(parsed.sealedPacketCount).toBe(8);
    expect(parsed.packets).toHaveLength(8);
    expect(parsed.packets.map((packet) => packet.packetKindCode)).toEqual([3, 4, 5, 6, 7, 8, 1, 2]);
    expect(parsed.packets.map((packet) => packet.wireClassCode)).toEqual([1, 1, 1, 1, 1, 1, 2, 1]);
    expect(parsed.packets.map((packet) => packet.packetSequence)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(parsed.packets.every((packet) => packet.flags === 1)).toBe(true);
    expect(parsed.packets.every((packet) => (packet.flags & 0xfff0) === 0)).toBe(true);
    expect(parsed.packets[7]?.payload.readUInt8(3)).toBe(0);

    const captureBusEntries = fs
      .readFileSync(captureBusPath, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));

    expect(captureBusEntries).toHaveLength(8);
    expect(captureBusEntries[0]).toMatchObject({
      packetSequence: 1,
      packetKindCode: 3,
      wireClassCode: 1
    });
    expect(captureBusEntries[7]).toMatchObject({
      packetSequence: 8,
      packetKindCode: 2,
      wireClassCode: 1
    });
    expect(captureBusEntries[7]?.packetHeaderFlags).toBe(1);
    expect(captureBusEntries[7]?.payloadSha256).toBe(parsed.packets[7]?.payloadSha256Hex);
  });
});
