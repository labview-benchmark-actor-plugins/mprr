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

describe('ReviewCaptureTransport seal resilience fixture', () => {
  it('keeps sealed segments readable while interrupted and non-clean segments classify non-authoritative', () => {
    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-seal-resilience-'));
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
        'segment-seal-resilience',
        '--fixture-id',
        'segment-seal-resilience-v1'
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
      fixtureKind: 'segment-seal-resilience',
      fixtureId: 'segment-seal-resilience-v1',
      fixtureManifestPath: 'fixture-manifest.json',
      resilienceReceiptPath: 'transport-seal-resilience-receipt.json',
      segmentCount: 4
    });

    const manifestPath = path.join(outputDirectory, 'fixture-manifest.json');
    const receiptPath = path.join(outputDirectory, 'transport-seal-resilience-receipt.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));

    expect(manifest).toMatchObject({
      fixtureId: 'segment-seal-resilience-v1',
      expectedSegmentCount: 4,
      expectedPacketCount: 8,
      expectedFirstPacketSequence: 1,
      expectedLastPacketSequence: 8
    });
    expect(manifest.segmentExpectations).toHaveLength(4);
    expect(receipt).toMatchObject({
      schemaVersion: 'review-capture-transport-seal-resilience-receipt-v1',
      fixtureId: 'segment-seal-resilience-v1',
      segmentCount: 4,
      packetCount: 8,
      fixtureManifestPath: 'fixture-manifest.json'
    });
    expect(receipt.segments.map((segment: { classification: string }) => segment.classification)).toEqual([
      'authoritative-sealed',
      'authoritative-sealed',
      'interrupted-write',
      'non-clean-seal'
    ]);

    const authoritativeSegments = receipt.segments.slice(0, 2) as Array<{
      segmentPath: string;
      expectedFirstPacketSequence: number;
      expectedLastPacketSequence: number;
    }>;
    for (const segment of authoritativeSegments) {
      const readerResult = spawnSync(
        'dotnet',
        [
          'run',
          '--project',
          readerProject,
          '--',
          '--segment',
          path.join(outputDirectory, segment.segmentPath),
          '--fixture-manifest',
          manifestPath,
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
        fixtureManifestValidation: {
          passed: true
        }
      });
      expect(payload.packets[0]?.packetSequence).toBe(segment.expectedFirstPacketSequence);
      expect(payload.packets[1]?.packetSequence).toBe(segment.expectedLastPacketSequence);
    }

    const interruptedSegmentPath = path.join(outputDirectory, receipt.segments[2].segmentPath);
    const interruptedReaderResult = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--segment', interruptedSegmentPath, '--json'],
      {
        cwd: outputDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(interruptedReaderResult.status).toBe(1);
    expect(interruptedReaderResult.stderr).toContain('missing-footer:');
    const interruptedPayload = JSON.parse(interruptedReaderResult.stdout);
    expect(interruptedPayload).toMatchObject({
      segmentPath: interruptedSegmentPath,
      authoritativeOutcome: 'non-authoritative',
      corruptionClass: 'missing-footer'
    });

    const nonCleanSegmentPath = path.join(outputDirectory, receipt.segments[3].segmentPath);
    const nonCleanReaderResult = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--segment', nonCleanSegmentPath, '--json'],
      {
        cwd: outputDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(nonCleanReaderResult.status).toBe(1);
    expect(nonCleanReaderResult.stderr).toContain('trailing-bytes-after-footer:');
    const nonCleanPayload = JSON.parse(nonCleanReaderResult.stdout);
    expect(nonCleanPayload).toMatchObject({
      segmentPath: nonCleanSegmentPath,
      authoritativeOutcome: 'non-authoritative',
      corruptionClass: 'trailing-bytes-after-footer'
    });
  }, 30000);
});
