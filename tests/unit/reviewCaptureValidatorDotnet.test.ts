import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { afterEach, describe, expect, it } from 'vitest';

const projectPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-validator',
  'ReviewCaptureValidator.csproj'
);

const fixtureSuite = path.resolve(
  __dirname,
  '..',
  'fixtures',
  'reviewCaptureValidator',
  'suite-1fps.json'
);

const tempDirectories: string[] = [];

afterEach(() => {
  while (tempDirectories.length > 0) {
    const directory = tempDirectories.pop();
    if (directory) {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }
});

function createTempDirectory() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-validator-'));
  tempDirectories.push(directory);
  return directory;
}

function writeBinaryStripFrame(imagePath: string, centiseconds: number) {
  const syncBits = '10100101';
  const payloadBits = centiseconds.toString(2).padStart(24, '0');
  const checksum =
    ((centiseconds >> 16) & 0xff) ^
    ((centiseconds >> 8) & 0xff) ^
    (centiseconds & 0xff);
  const checksumBits = checksum.toString(2).padStart(8, '0');
  const bitStream = `${syncBits}${payloadBits}${checksumBits}`;
  const bitWidth = 4;
  const width = bitStream.length * bitWidth;
  const height = 12;
  const header = Buffer.from(`P5\n${width} ${height}\n255\n`, 'ascii');
  const pixels = Buffer.alloc(width * height, 0xff);

  for (let bitIndex = 0; bitIndex < bitStream.length; bitIndex += 1) {
    const intensity = bitStream[bitIndex] === '1' ? 0x00 : 0xff;
    const left = bitIndex * bitWidth;
    for (let y = 0; y < height; y += 1) {
      const rowOffset = y * width;
      for (let x = 0; x < bitWidth; x += 1) {
        pixels[rowOffset + left + x] = intensity;
      }
    }
  }

  fs.writeFileSync(imagePath, Buffer.concat([header, pixels]));
}

function writeBinaryStripManifest(
  directory: string,
  centisecondsValues: number[],
  runId: string
) {
  const frames = centisecondsValues.map((centiseconds, index) => {
    const imageName = `frame-${index.toString().padStart(4, '0')}.pgm`;
    writeBinaryStripFrame(path.join(directory, imageName), centiseconds);
    return {
      index,
      imagePath: imageName
    };
  });

  const manifestPath = path.join(directory, 'run-manifest.json');
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        schemaVersion: 'review-capture-benchmark-run-v1',
        runId,
        attemptId: `${runId}-attempt`,
        surfaceId: 'windows-host-stopwatch-primary-monitor',
        validationSinkId: 'review-capture-validator-container-v1',
        timestampSource: 'container-binary-strip-v1',
        targetFps: 1,
        sampleStartedAtUtc: '2026-04-10T00:00:00Z',
        stopwatchTranslator: {
          mode: 'binary-strip-v1'
        },
        frames
      },
      null,
      2
    ),
    'utf8'
  );

  return manifestPath;
}

describe('ReviewCaptureValidator dotnet project', () => {
  it('validates the 1 fps windows-host-first benchmark fixture suite', () => {
    const result = spawnSync(
      'dotnet',
      ['run', '--project', projectPath, '--', '--suite', fixtureSuite, '--json'],
      {
        cwd: path.dirname(projectPath),
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload.suite.suiteId).toBe('suite-1fps-baseline');
    expect(payload.suite.firstRunSurfaceId).toBe('windows-host-stopwatch-primary-monitor');
    expect(payload.suite.governedRateSelection).toEqual([
      {
        surfaceId: 'ubuntu-vm-stopwatch-surface',
        highestPassingTargetFps: 1
      },
      {
        surfaceId: 'windows-host-stopwatch-primary-monitor',
        highestPassingTargetFps: 1
      }
    ]);
    expect(payload.suite.runs).toHaveLength(2);
    expect(payload.suite.runs[0].requiredSampleDurationSeconds).toBe(2);
  });

  it('accepts duplicate stopwatch display states and reports them explicitly', () => {
    const manifestPath = writeBinaryStripManifest(
      createTempDirectory(),
      [0, 0, 200],
      'windows-host-duplicate-binary-strip'
    );

    const result = spawnSync(
      'dotnet',
      ['run', '--project', projectPath, '--', '--manifest', manifestPath, '--json'],
      {
        cwd: path.dirname(projectPath),
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload.run.passed).toBe(true);
    expect(payload.run.estimatedDuplicateFrames).toBe(1);
    expect(payload.run.minimumFrameIntervalMilliseconds).toBe(0);
  });

  it('still fails when the translated stopwatch timeline goes backward', () => {
    const manifestPath = writeBinaryStripManifest(
      createTempDirectory(),
      [0, 200, 100],
      'windows-host-regressing-binary-strip'
    );

    const result = spawnSync(
      'dotnet',
      ['run', '--project', projectPath, '--', '--manifest', manifestPath, '--json'],
      {
        cwd: path.dirname(projectPath),
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('must keep non-decreasing frame timing values');
  });
});
