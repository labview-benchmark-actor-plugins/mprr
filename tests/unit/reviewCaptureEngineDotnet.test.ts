import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const engineProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-engine',
  'ReviewCaptureEngine.csproj'
);
const engineAssembly = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-engine',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureEngine.dll'
);

const validatorProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-validator',
  'ReviewCaptureValidator.csproj'
);

describe('ReviewCaptureEngine dotnet project', () => {
  it('captures a lavfi 1 fps benchmark run and emits a validator-compatible manifest', () => {
    if (!fs.existsSync(engineAssembly)) {
      const buildResult = spawnSync('dotnet', ['build', engineProject, '-nologo'], {
        cwd: path.dirname(engineProject),
        encoding: 'utf8',
        shell: false
      });
      expect(buildResult.status, buildResult.stderr || buildResult.stdout).toBe(0);
    }

    const outputDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'vihs-review-capture-engine-')
    );
    const runId = `lavfi-1fps-${path.basename(outputDirectory)}`;
    const setupProfilePath = path.join(outputDirectory, 'setup-profile.json');
    fs.writeFileSync(
      setupProfilePath,
      `${JSON.stringify(
        {
          schemaVersion: 'review-capture-setup-profile-v1',
          capturedAtUtc: '2026-04-10T09:30:00.000Z',
          hostPlatform: 'windows-host-with-wsl-controller',
          storageVolumes: [{ driveLetter: 'E' }]
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const engineResult = spawnSync(
      'dotnet',
      [
        engineAssembly,
        '--output-dir',
        outputDirectory,
        '--run-id',
        runId,
        '--attempt-id',
        `attempt-${runId}`,
        '--surface-id',
        'windows-host-stopwatch-primary-monitor',
        '--validation-sink-id',
        'review-capture-validator-container-v1',
        '--ffmpeg-path',
        '/usr/bin/ffmpeg',
        '--target-fps',
        '1',
        '--setup-profile-path',
        setupProfilePath,
        '--expected-capture-geometry-json',
        '{"widthPixels":320,"heightPixels":240}',
        '--duration-seconds',
        '3',
        '--ffmpeg-args-json',
        '["-f","lavfi","-i","testsrc=size=320x240:rate=30"]'
      ],
      {
        cwd: outputDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(engineResult.status).toBe(0);
    const enginePayload = JSON.parse(engineResult.stdout.trim());
    expect(enginePayload.frameCount).toBeGreaterThanOrEqual(3);

    const manifestPath = path.join(outputDirectory, 'run-manifest.json');
    const attemptSummaryPath = path.join(outputDirectory, 'attempt-summary.json');
    const frameLedgerPath = path.join(outputDirectory, 'frame-ledger.jsonl');
    const tailIndexPath = path.join(outputDirectory, 'tail-index.json');
    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(attemptSummaryPath)).toBe(true);
    expect(fs.existsSync(frameLedgerPath)).toBe(true);
    expect(fs.existsSync(tailIndexPath)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const attemptSummary = JSON.parse(fs.readFileSync(attemptSummaryPath, 'utf8'));
    const tailIndex = JSON.parse(fs.readFileSync(tailIndexPath, 'utf8'));
    const frameLedgerLines = fs
      .readFileSync(frameLedgerPath, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    expect(manifest.expectedCaptureGeometry).toEqual({
      widthPixels: 320,
      heightPixels: 240
    });
    expect(manifest.attemptSummaryPath).toBe('attempt-summary.json');
    expect(manifest.frameLedgerPath).toBe('frame-ledger.jsonl');
    expect(manifest.tailIndexPath).toBe('tail-index.json');
    expect(manifest.setupProfile).toMatchObject({
      path: 'setup-profile.json',
      schemaVersion: 'review-capture-setup-profile-v1',
      hostPlatform: 'windows-host-with-wsl-controller',
      observedDriveLetters: ['E']
    });
    expect(manifest.frameLedgerDiagnostics.authorityStatus).toBe('authoritative');
    expect(manifest.frameLedgerDiagnostics.authoritativeFrameCount).toBeGreaterThanOrEqual(3);
    expect(manifest.bufferTelemetry.stagingMode).toMatch(/ram-spool|disk-direct/);
    expect(manifest.bufferTelemetry.maxRamMiB).toBe(512);
    expect(manifest.bufferTelemetry.targetTailFrames).toBe(10);
    expect(manifest.bufferTelemetry.minTailFrames).toBe(5);
    expect(manifest.bufferTelemetry.targetTailNominalHorizonUs).toBe(10_000_000);
    expect(manifest.bufferTelemetry.minTailNominalHorizonUs).toBe(5_000_000);
    expect(manifest.bufferTelemetry.backlogEventCount).toBeGreaterThanOrEqual(0);
    expect(manifest.bufferTelemetry.backlogEvents).toHaveLength(
      manifest.bufferTelemetry.backlogEventCount
    );
    expect(manifest.bufferTelemetry.tailFloorSatisfied).toBe(true);
    expect(manifest.bufferTelemetry.averageObservedFlushLatencyMilliseconds).toBeGreaterThanOrEqual(0);
    expect(manifest.frames[0]).toMatchObject({
      index: 0,
      frameIndex: 0,
      nominalTimeUs: 0,
      nominalRelativeMilliseconds: 0,
      geometry: {
        widthPixels: 320,
        heightPixels: 240
      },
      authorityClassification: 'authoritative'
    });
    expect(manifest.frames[0].flushLatencyMilliseconds).toBeGreaterThanOrEqual(0);
    expect(manifest.frames[0].imagePath).toMatch(
      /^frames\/\d{12}-\d{12}\/frame-\d{12}-t\d{12}us\.png$/
    );
    expect(typeof manifest.frames[0].sha256).toBe('string');
    expect(manifest.frames[0].sha256.length).toBe(64);
    expect(attemptSummary.captureState).toBe('sealed');
    expect(attemptSummary.setupProfile).toMatchObject({
      path: 'setup-profile.json',
      hostPlatform: 'windows-host-with-wsl-controller'
    });
    expect(attemptSummary.frameLedgerPath).toBe('frame-ledger.jsonl');
    expect(tailIndex.frameCount).toBeGreaterThanOrEqual(1);
    expect(tailIndex.nominalHorizonUs).toBeGreaterThanOrEqual(1_000_000);
    expect(frameLedgerLines).toHaveLength(manifest.frames.length);
    expect(frameLedgerLines[0]).toMatchObject({
      index: 0,
      frameIndex: 0,
      nominalTimeUs: 0,
      nominalRelativeMilliseconds: 0
    });

    const validatorResult = spawnSync(
      'dotnet',
      ['run', '--project', validatorProject, '--', '--manifest', manifestPath, '--json'],
      {
        cwd: outputDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(validatorResult.status).toBe(0);
    const validatorPayload = JSON.parse(validatorResult.stdout);
    expect(validatorPayload.run.runId).toBe(runId);
    expect(validatorPayload.run.surfaceId).toBe('windows-host-stopwatch-primary-monitor');
    expect(validatorPayload.run.frameCount).toBeGreaterThanOrEqual(3);
  });

  it('fails closed when the RAM budget cannot sustain the governed minimum tail floor', () => {
    if (!fs.existsSync(engineAssembly)) {
      const buildResult = spawnSync('dotnet', ['build', engineProject, '-nologo'], {
        cwd: path.dirname(engineProject),
        encoding: 'utf8',
        shell: false
      });
      expect(buildResult.status, buildResult.stderr || buildResult.stdout).toBe(0);
    }

    const outputDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'vihs-review-capture-engine-lowram-')
    );
    const runId = `lavfi-lowram-${path.basename(outputDirectory)}`;
    const setupProfilePath = path.join(outputDirectory, 'setup-profile.json');
    fs.writeFileSync(
      setupProfilePath,
      `${JSON.stringify(
        {
          schemaVersion: 'review-capture-setup-profile-v1',
          capturedAtUtc: '2026-04-10T09:31:00.000Z',
          hostPlatform: 'windows-host-with-wsl-controller',
          storageVolumes: [{ driveLetter: 'E' }]
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const engineResult = spawnSync(
      'dotnet',
      [
        engineAssembly,
        '--output-dir',
        outputDirectory,
        '--run-id',
        runId,
        '--attempt-id',
        `attempt-${runId}`,
        '--surface-id',
        'windows-host-stopwatch-primary-monitor',
        '--validation-sink-id',
        'review-capture-validator-container-v1',
        '--ffmpeg-path',
        '/usr/bin/ffmpeg',
        '--target-fps',
        '1',
        '--setup-profile-path',
        setupProfilePath,
        '--expected-capture-geometry-json',
        '{"widthPixels":320,"heightPixels":240}',
        '--max-ram-mib',
        '0.001',
        '--target-tail-frames',
        '10',
        '--min-tail-frames',
        '5',
        '--duration-seconds',
        '3',
        '--ffmpeg-args-json',
        '["-f","lavfi","-i","testsrc=size=320x240:rate=30"]'
      ],
      {
        cwd: outputDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(engineResult.status).toBe(0);
    const enginePayload = JSON.parse(engineResult.stdout.trim());
    expect(enginePayload.authorityStatus).toBe('non-authoritative');

    const manifestPath = path.join(outputDirectory, 'run-manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(manifest.frameLedgerDiagnostics.authorityStatus).toBe('non-authoritative');
    expect(manifest.bufferTelemetry.tailFloorSatisfied).toBe(false);
    expect(manifest.bufferTelemetry.effectiveCapacityFrames).toBeLessThan(5);
    expect(manifest.bufferTelemetry.overflowEventCount).toBeGreaterThanOrEqual(1);
    expect(
      manifest.bufferTelemetry.overflowEvents.some((event: { kind: string }) =>
        event.kind === 'effective-capacity-below-min-tail-floor'
      )
    ).toBe(true);
  });
});
