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

const readerProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-reader',
  'ReviewCaptureTransportReader.csproj'
);

function parseSegmentHeader(segmentPath: string) {
  const buffer = fs.readFileSync(segmentPath);
  return {
    segmentMagic: buffer.subarray(0, 8).toString('ascii'),
    schemaRaw: buffer.readUInt32LE(8),
    segmentIndex: buffer.readUInt32LE(12),
    segmentStartPacketSequence: Number(buffer.readBigUInt64LE(16))
  };
}

describe('ReviewCaptureTransport rollover fixture', () => {
  it('retains a forced-threshold rollover fixture with monotonic packet sequence across segment boundaries', () => {
    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-rollover-'));
    const writerResult = spawnSync(
      'dotnet',
      [
        'run',
        '--project',
        writerProject,
        '--',
        '--output-dir',
        outputDirectory,
        '--fixture-kind',
        'rollover-boundary',
        '--fixture-id',
        'rollover-boundary-v1'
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
      fixtureKind: 'rollover-boundary',
      fixtureId: 'rollover-boundary-v1',
      captureBusPath: 'capture-bus.jsonl',
      fixtureManifestPath: 'fixture-manifest.json',
      rolloverReceiptPath: 'transport-rollover-receipt.json',
      segmentCount: 2
    });

    const captureBusPath = path.join(outputDirectory, 'capture-bus.jsonl');
    const fixtureManifestPath = path.join(outputDirectory, 'fixture-manifest.json');
    const receiptPath = path.join(outputDirectory, 'transport-rollover-receipt.json');
    const manifest = JSON.parse(fs.readFileSync(fixtureManifestPath, 'utf8'));
    const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
    const captureBusEntries = fs
      .readFileSync(captureBusPath, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));

    expect(manifest).toMatchObject({
      fixtureId: 'rollover-boundary-v1',
      expectedSegmentCount: 2,
      expectedPacketCount: 4,
      expectedFirstPacketSequence: 1,
      expectedLastPacketSequence: 4,
      expectedAuthoritativeOutcome: 'authoritative',
      expectedCorruptionClass: 'none',
      expectedRolloverBoundaryPresent: true
    });
    expect(manifest.segmentExpectations).toHaveLength(2);
    expect(receipt).toMatchObject({
      schemaVersion: 'review-capture-transport-rollover-receipt-v1',
      fixtureId: 'rollover-boundary-v1',
      logicalRolloverBoundaryBytes: 4294967296,
      forcedFixtureBoundaryBytes: 430,
      rolloverBoundaryPresent: true,
      captureBusPath: 'capture-bus.jsonl',
      fixtureManifestPath: 'fixture-manifest.json',
      segmentCount: 2,
      packetCount: 4
    });
    expect(receipt.segments).toHaveLength(2);
    expect(captureBusEntries).toHaveLength(4);
    expect(captureBusEntries.map((entry) => entry.packetSequence)).toEqual([1, 2, 3, 4]);
    expect(captureBusEntries.map((entry) => entry.segmentIndex)).toEqual([0, 0, 1, 1]);
    expect(captureBusEntries[0]?.timestampRelativeToSegment).toBe(1000);
    expect(captureBusEntries[2]?.timestampRelativeToSegment).toBe(1000);

    for (const segment of receipt.segments as Array<{
      segmentIndex: number;
      segmentPath: string;
      segmentStartPacketSequence: number;
      firstPacketSequence: number;
      lastPacketSequence: number;
    }>) {
      const absoluteSegmentPath = path.join(outputDirectory, segment.segmentPath);
      const header = parseSegmentHeader(absoluteSegmentPath);
      expect(header.segmentMagic).toBe('VHTRSEG1');
      expect(header.schemaRaw).toBe(0x0001_0000);
      expect(header.segmentIndex).toBe(segment.segmentIndex);
      expect(header.segmentStartPacketSequence).toBe(segment.segmentStartPacketSequence);

      const readerResult = spawnSync(
        'dotnet',
        [
          'run',
          '--project',
          readerProject,
          '--',
          '--segment',
          absoluteSegmentPath,
          '--fixture-manifest',
          fixtureManifestPath,
          '--json'
        ],
        {
          cwd: outputDirectory,
          encoding: 'utf8',
          shell: false
        }
      );

      expect(readerResult.status, readerResult.stderr || readerResult.stdout).toBe(0);
      const payload = JSON.parse(readerResult.stdout);
      expect(payload).toMatchObject({
        authoritativeOutcome: 'authoritative',
        corruptionClass: 'none',
        packetCount: 2,
        segmentIndex: segment.segmentIndex,
        segmentStartPacketSequence: segment.segmentStartPacketSequence,
        fixtureManifestValidation: {
          passed: true
        }
      });
      expect(payload.packets[0]?.packetSequence).toBe(segment.firstPacketSequence);
      expect(payload.packets[1]?.packetSequence).toBe(segment.lastPacketSequence);
      expect(payload.packets[0]?.timestampRelativeToSegment).toBe(1000);
      expect(payload.packets[1]?.timestampRelativeToSegment).toBe(2000);
    }
  }, 30000);
});
