import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureWindowsHostStopwatchBenchmark.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  buildGdigrabArgs: (
    bounds: { x: number; y: number; width: number; height: number },
    fps: number
  ) => string[];
  computeMinimumCaptureDurationSeconds: (fps: number) => number;
  parseArgs: (argv: string[]) => {
    helpRequested: boolean;
    json: boolean;
    fps: number;
    durationSeconds?: number;
    outputRoot: string;
    maxRamMiB?: number;
    targetTailFrames?: number;
    minTailFrames?: number;
  };
  rewriteManifestForContainerOcr: (manifestPath: string) => unknown;
  buildBufferGovernor: (
    fps: number,
    overrides?: {
      maxRamMiB?: number;
      targetTailFrames?: number;
      minTailFrames?: number;
    }
  ) => {
    maxRamMiB: number;
    targetTailFrames: number;
    minTailFrames: number;
  };
  runReviewCaptureWindowsHostStopwatchBenchmark: (
    options: {
      fps: number;
      durationSeconds?: number;
      outputRoot: string;
      maxRamMiB?: number;
      targetTailFrames?: number;
      minTailFrames?: number;
    },
    deps?: {
      probeRuntimeImpl?: () => unknown;
      loadSurfaceMetadataImpl?: () => unknown;
      getPrimaryMonitorBoundsImpl?: () => unknown;
      runEngineImpl?: (options: {
        outputDirectory: string;
        runId: string;
        attemptId: string;
        ffmpegPath: string;
        fps: number;
        durationSeconds: number;
        maxRamMiB: number;
        targetTailFrames: number;
        minTailFrames: number;
        setupProfilePath: string;
        expectedCaptureGeometry: { widthPixels: number; heightPixels: number };
        ffmpegArgs: string[];
      }) => { manifestPath: string; outputDirectory: string; authorityStatus?: string };
      captureHostSetupProfileImpl?: (options: Record<string, unknown>) => unknown;
      runValidationImpl?: (options: Record<string, unknown>) => unknown;
      now?: Date;
      spawnImpl?: typeof vi.fn;
    }
  ) => unknown;
};

const governedSurfaceMetadata = {
  screenBounds: {
    x: 0,
    y: 0,
    width: 1920,
    height: 1200
  },
  stripRect: {
    x: 134,
    y: 84,
    width: 1652,
    height: 108
  }
};

describe('runReviewCaptureWindowsHostStopwatchBenchmark', () => {
  it('builds gdigrab args for the primary monitor bounds', () => {
    expect(
      script.buildGdigrabArgs({ x: 0, y: 0, width: 1920, height: 1080 }, 1)
    ).toEqual([
      '-f',
      'gdigrab',
      '-framerate',
      '1',
      '-draw_mouse',
      '0',
      '-offset_x',
      '0',
      '-offset_y',
      '0',
      '-video_size',
      '1920x1080',
      '-i',
      'desktop'
    ]);
  });

  it('rewrites a generated manifest so the container validator becomes the timing authority', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-review-capture-manifest-'));
    const manifestPath = path.join(tempRoot, 'run-manifest.json');
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({
        schemaVersion: 'review-capture-benchmark-run-v1',
        runId: 'run-1',
        attemptId: 'run-1',
        surfaceId: 'windows-host-stopwatch-primary-monitor',
        validationSinkId: 'review-capture-validator-container-v1',
        timestampSource: 'manifest-relative-milliseconds',
        targetFps: 1,
        sampleStartedAtUtc: '2026-04-09T00:00:00Z',
        frames: []
      })
    );

    const manifest = script.rewriteManifestForContainerOcr(
      manifestPath,
      governedSurfaceMetadata
    ) as {
      timestampSource: string;
      stopwatchTranslator: { mode: string };
    };

    expect(manifest.timestampSource).toBe('container-binary-strip-v1');
    expect(manifest.stopwatchTranslator).toEqual({
      mode: 'binary-strip-v1',
      relativeCropLeft: 134 / 1920,
      relativeCropTop: 84 / 1200,
      relativeCropWidth: 1652 / 1920,
      relativeCropHeight: 108 / 1200,
      grayscale: true
    });
  });

  it('keeps the binary-strip translator stable above 1 fps', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-review-capture-manifest-'));
    const manifestPath = path.join(tempRoot, 'run-manifest.json');
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({
        schemaVersion: 'review-capture-benchmark-run-v1',
        runId: 'run-2fps',
        attemptId: 'run-2fps',
        surfaceId: 'windows-host-stopwatch-primary-monitor',
        validationSinkId: 'review-capture-validator-container-v1',
        timestampSource: 'manifest-relative-milliseconds',
        targetFps: 2,
        sampleStartedAtUtc: '2026-04-09T00:00:00Z',
        frames: []
      })
    );

    const manifest = script.rewriteManifestForContainerOcr(
      manifestPath,
      governedSurfaceMetadata
    ) as {
      stopwatchTranslator: { mode: string; grayscale: boolean };
    };

    expect(manifest.stopwatchTranslator).toEqual({
      mode: 'binary-strip-v1',
      relativeCropLeft: 134 / 1920,
      relativeCropTop: 84 / 1200,
      relativeCropWidth: 1652 / 1920,
      relativeCropHeight: 108 / 1200,
      grayscale: true
    });
  });

  it('uses the governed capture duration floor needed to produce a 2 x fps sample span', () => {
    expect(script.computeMinimumCaptureDurationSeconds(1)).toBe(3.05);
    expect(script.computeMinimumCaptureDurationSeconds(30)).toBeCloseTo(60.083333, 5);
  });

  it('derives RAM-governed tail windows from fps', () => {
    expect(script.buildBufferGovernor(1)).toEqual({
      maxRamMiB: 512,
      targetTailFrames: 10,
      minTailFrames: 5
    });
    expect(script.buildBufferGovernor(18)).toEqual({
      maxRamMiB: 512,
      targetTailFrames: 180,
      minTailFrames: 90
    });
    expect(
      script.buildBufferGovernor(18, {
        maxRamMiB: 2048,
        targetTailFrames: 270,
        minTailFrames: 135
      })
    ).toEqual({
      maxRamMiB: 2048,
      targetTailFrames: 270,
      minTailFrames: 135
    });
  });

  it('parses explicit RAM governor overrides from the CLI', () => {
    expect(
      script.parseArgs([
        '--fps',
        '18',
        '--max-ram-mib',
        '2048',
        '--target-tail-frames',
        '270',
        '--min-tail-frames',
        '135'
      ])
    ).toMatchObject({
      fps: 18,
      maxRamMiB: 2048,
      targetTailFrames: 270,
      minTailFrames: 135
    });
  });

  it('passes the governed duration floor through to the engine when duration is omitted', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-review-capture-benchmark-'));
    const engineCalls: Array<{
      durationSeconds: number;
      outputDirectory: string;
      maxRamMiB: number;
      targetTailFrames: number;
      minTailFrames: number;
      setupProfilePath: string;
      expectedCaptureGeometry: { widthPixels: number; heightPixels: number };
    }> = [];
    const validationCalls: Array<Record<string, unknown>> = [];
    const summary = script.runReviewCaptureWindowsHostStopwatchBenchmark(
      {
        fps: 1,
        outputRoot: tempRoot
      },
      {
        probeRuntimeImpl: () => ({
          windowsFfmpeg: { path: 'C:\\ffmpeg.exe', source: 'fixture' }
        }),
        loadSurfaceMetadataImpl: () => governedSurfaceMetadata,
        getPrimaryMonitorBoundsImpl: () => ({
          x: 0,
          y: 0,
          width: 1280,
          height: 800
        }),
        captureHostSetupProfileImpl: () => ({
          schemaVersion: 'review-capture-setup-profile-v1',
          outputPath: path.join(tempRoot, 'run', 'setup-profile.json'),
          hostPlatform: 'windows-host-with-wsl-controller'
        }),
        runEngineImpl: (options) => {
          engineCalls.push({
            durationSeconds: options.durationSeconds,
            outputDirectory: options.outputDirectory,
            maxRamMiB: options.maxRamMiB,
            targetTailFrames: options.targetTailFrames,
            minTailFrames: options.minTailFrames,
            setupProfilePath: options.setupProfilePath,
            expectedCaptureGeometry: options.expectedCaptureGeometry
          });
          const manifestPath = path.join(options.outputDirectory, 'run-manifest.json');
          fs.writeFileSync(
            manifestPath,
            JSON.stringify({
              schemaVersion: 'review-capture-benchmark-run-v1',
              runId: options.runId,
              attemptId: options.attemptId,
              surfaceId: 'windows-host-stopwatch-primary-monitor',
              validationSinkId: 'review-capture-validator-container-v1',
              timestampSource: 'manifest-relative-milliseconds',
              targetFps: 1,
              sampleStartedAtUtc: '2026-04-09T00:00:00Z',
              frames: [
                { index: 0, relativeMilliseconds: 0, imagePath: 'frames/frame-000000.png' },
                { index: 1, relativeMilliseconds: 1000, imagePath: 'frames/frame-000001.png' }
              ]
            })
          );
          return {
            manifestPath,
            outputDirectory: options.outputDirectory,
            authorityStatus: 'authoritative'
          };
        },
        runValidationImpl: (options) => {
          validationCalls.push(options);
          return { run: { passed: true } };
        },
        now: new Date('2026-04-09T23:10:00.000Z')
      }
    ) as { outputDirectory: string };

    expect(engineCalls).toHaveLength(1);
    expect(engineCalls[0].durationSeconds).toBe(3.05);
    expect(engineCalls[0].maxRamMiB).toBe(512);
    expect(engineCalls[0].targetTailFrames).toBe(10);
    expect(engineCalls[0].minTailFrames).toBe(5);
    expect(engineCalls[0].setupProfilePath).toBe(
      path.join(engineCalls[0].outputDirectory, 'setup-profile.json')
    );
    expect(engineCalls[0].expectedCaptureGeometry).toEqual({
      widthPixels: 1920,
      heightPixels: 1200
    });
    expect(validationCalls).toHaveLength(1);
    expect(summary.outputDirectory).toContain('run-2026-04-09T23-10-00-000Z-fps-1-000');
  });

  it('passes explicit RAM governor overrides through to the engine', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-review-capture-benchmark-'));
    const engineCalls: Array<{
      maxRamMiB: number;
      targetTailFrames: number;
      minTailFrames: number;
    }> = [];
    script.runReviewCaptureWindowsHostStopwatchBenchmark(
      {
        fps: 18,
        outputRoot: tempRoot,
        maxRamMiB: 2048,
        targetTailFrames: 270,
        minTailFrames: 135
      },
      {
        probeRuntimeImpl: () => ({
          windowsFfmpeg: { path: 'C:\\ffmpeg.exe', source: 'fixture' }
        }),
        loadSurfaceMetadataImpl: () => governedSurfaceMetadata,
        captureHostSetupProfileImpl: () => ({
          schemaVersion: 'review-capture-setup-profile-v1',
          outputPath: path.join(tempRoot, 'run', 'setup-profile.json'),
          hostPlatform: 'windows-host-with-wsl-controller'
        }),
        runEngineImpl: (options) => {
          engineCalls.push({
            maxRamMiB: options.maxRamMiB,
            targetTailFrames: options.targetTailFrames,
            minTailFrames: options.minTailFrames
          });
          const manifestPath = path.join(options.outputDirectory, 'run-manifest.json');
          fs.writeFileSync(
            manifestPath,
            JSON.stringify({
              schemaVersion: 'review-capture-benchmark-run-v1',
              runId: options.runId,
              attemptId: options.attemptId,
              surfaceId: 'windows-host-stopwatch-primary-monitor',
              validationSinkId: 'review-capture-validator-container-v1',
              timestampSource: 'manifest-relative-milliseconds',
              targetFps: 18,
              sampleStartedAtUtc: '2026-04-09T00:00:00Z',
              frames: [
                { index: 0, relativeMilliseconds: 0, imagePath: 'frames/frame-000000.png' },
                { index: 1, relativeMilliseconds: 55.556, imagePath: 'frames/frame-000001.png' }
              ]
            })
          );
          return {
            manifestPath,
            outputDirectory: options.outputDirectory,
            authorityStatus: 'authoritative'
          };
        },
        runValidationImpl: () => ({ run: { passed: true } }),
        now: new Date('2026-04-09T23:11:00.000Z')
      }
    );

    expect(engineCalls).toEqual([
      {
        maxRamMiB: 2048,
        targetTailFrames: 270,
        minTailFrames: 135
      }
    ]);
  });
});
