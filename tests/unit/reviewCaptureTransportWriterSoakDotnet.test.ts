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

describe('ReviewCaptureTransportWriter soak evidence', () => {
  it('retains steady-state watermark and slope evidence for a bounded-resource soak profile', () => {
    const buildResult = spawnSync('dotnet', ['build', writerProject, '-nologo'], {
      cwd: path.dirname(writerProject),
      encoding: 'utf8',
      shell: false
    });
    expect(buildResult.status, buildResult.stderr || buildResult.stdout).toBe(0);

    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-writer-soak-'));
    const setupProfilePath = path.join(outputDirectory, 'source-setup-profile.json');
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
        'finite-resource-soak-v1',
        '--setup-profile-path',
        setupProfilePath,
        '--frame-count',
        '24',
        '--frame-image-bytes',
        '32768',
        '--target-fps',
        '6',
        '--max-ram-mib',
        '2',
        '--target-tail-frames',
        '6',
        '--min-tail-frames',
        '4',
        '--sink-spill-lag-ms',
        '250'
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
      fixtureId: 'finite-resource-soak-v1',
      runAuthorityStatus: 'authoritative',
      packetCount: 48,
      firstPacketSequence: 1,
      lastPacketSequence: 48
    });

    const receipt = JSON.parse(
      fs.readFileSync(path.join(outputDirectory, 'transport-writer-reliability-receipt.json'), 'utf8')
    );
    expect(receipt).toMatchObject({
      fixtureId: 'finite-resource-soak-v1',
      frameCount: 24,
      frameImageByteCount: 32768,
      maxRamMiB: 2,
      targetTailFrames: 6,
      minTailFrames: 4,
      runAuthorityStatus: 'authoritative',
      tailFloorSatisfied: true,
      pendingSampleCount: 24,
      steadyStateWindowFrameCount: 8,
      steadyStateWindowStartFrameIndex: 16,
      steadyStateWindowEndFrameIndex: 23,
      memoryGrowthClassification: 'stable',
      backlogEventCount: 0,
      overflowEventCount: 0,
      silentPacketLossDetected: false
    });
    expect(receipt.pendingSamples).toHaveLength(24);
    expect(receipt.pendingSamples[0]).toMatchObject({
      frameIndex: 0,
      pendingFrames: 1
    });
    expect(receipt.pendingSamples.at(-1)).toMatchObject({
      frameIndex: 23,
      pendingFrames: 2
    });
    expect(receipt.maximumObservedPendingFrames).toBe(2);
    expect(receipt.maximumObservedPendingBytes).toBeGreaterThan(0);
    expect(receipt.lateWindowPendingFrameSlopePerFrame).toBe(0);
    expect(receipt.lateWindowPendingByteSlopePerFrame).toBe(0);
    expect(receipt.maximumObservedPendingBytes).toBe(
      Math.max(...receipt.pendingSamples.map((sample: { pendingBytes: number }) => sample.pendingBytes))
    );
  });
});
