#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const { resolveViHistorySuiteRoot } = require('./resolvePortableViHistorySuiteRoot.js');
const defaultOutputRoot =
  resolveViHistorySuiteRoot('review-capture-benchmark', 'windows-host-stopwatch-primary-monitor');
const defaultValidationSinkId = 'review-capture-validator-container-v1';
const defaultSurfaceId = 'windows-host-stopwatch-primary-monitor';
const defaultSurfaceMetadataPath =
  resolveViHistorySuiteRoot('review-capture-stopwatch-surface', 'surface-metadata.json');
const defaultMaxRamMiB = 512;
const defaultTargetTailHorizonSeconds = 10;
const defaultMinTailHorizonSeconds = 5;

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { probeReviewCaptureRuntime } = require('./probeReviewCaptureRuntime.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runReviewCaptureValidationChokePoint } = require('./runReviewCaptureValidationChokePoint.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { captureWindowsHostSetupProfile } = require('./captureWindowsHostSetupProfile.js');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureWindowsHostStopwatchBenchmark.js [--fps <n>] [--duration-seconds <n>] [--output-root <path>] [--max-ram-mib <n>] [--target-tail-frames <n>] [--min-tail-frames <n>] [--json] [--help]',
    '',
    'Capture the Windows primary monitor with the governed FFmpeg surface, then validate the retained frames through the containerized stopwatch sink.',
    '',
    `Defaults:`,
    `  fps: 1`,
    `  output-root: ${defaultOutputRoot}`
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    fps: 1,
    durationSeconds: undefined,
    outputRoot: defaultOutputRoot,
    maxRamMiB: undefined,
    targetTailFrames: undefined,
    minTailFrames: undefined
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requireValue = (flag) => {
      const candidate = argv[index + 1];
      if (!candidate || candidate.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
      }
      index += 1;
      return candidate;
    };

    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }

    if (current === '--json') {
      parsed.json = true;
      continue;
    }

    if (current === '--fps') {
      parsed.fps = Number.parseFloat(requireValue('--fps'));
      continue;
    }

    if (current === '--duration-seconds') {
      parsed.durationSeconds = Number.parseFloat(requireValue('--duration-seconds'));
      continue;
    }

    if (current === '--output-root') {
      parsed.outputRoot = path.resolve(requireValue('--output-root'));
      continue;
    }

    if (current === '--max-ram-mib') {
      parsed.maxRamMiB = Number.parseFloat(requireValue('--max-ram-mib'));
      continue;
    }

    if (current === '--target-tail-frames') {
      parsed.targetTailFrames = Number.parseInt(requireValue('--target-tail-frames'), 10);
      continue;
    }

    if (current === '--min-tail-frames') {
      parsed.minTailFrames = Number.parseInt(requireValue('--min-tail-frames'), 10);
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!Number.isFinite(parsed.fps) || parsed.fps <= 0) {
    throw new Error(`Unsupported --fps value: ${String(parsed.fps)}.`);
  }

  if (
    parsed.durationSeconds !== undefined &&
    (!Number.isFinite(parsed.durationSeconds) || parsed.durationSeconds <= 0)
  ) {
    throw new Error(`Unsupported --duration-seconds value: ${String(parsed.durationSeconds)}.`);
  }

  if (
    parsed.maxRamMiB !== undefined &&
    (!Number.isFinite(parsed.maxRamMiB) || parsed.maxRamMiB <= 0)
  ) {
    throw new Error(`Unsupported --max-ram-mib value: ${String(parsed.maxRamMiB)}.`);
  }

  if (
    parsed.targetTailFrames !== undefined &&
    (!Number.isInteger(parsed.targetTailFrames) || parsed.targetTailFrames <= 0)
  ) {
    throw new Error(
      `Unsupported --target-tail-frames value: ${String(parsed.targetTailFrames)}.`
    );
  }

  if (
    parsed.minTailFrames !== undefined &&
    (!Number.isInteger(parsed.minTailFrames) || parsed.minTailFrames <= 0)
  ) {
    throw new Error(`Unsupported --min-tail-frames value: ${String(parsed.minTailFrames)}.`);
  }

  if (
    parsed.targetTailFrames !== undefined &&
    parsed.minTailFrames !== undefined &&
    parsed.minTailFrames > parsed.targetTailFrames
  ) {
    throw new Error('--min-tail-frames cannot exceed --target-tail-frames.');
  }

  return parsed;
}

function getPrimaryMonitorBounds(spawnImpl = spawnSync) {
  const command =
    "Add-Type -AssemblyName System.Windows.Forms; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; [pscustomobject]@{ x=$b.X; y=$b.Y; width=$b.Width; height=$b.Height } | ConvertTo-Json -Compress";
  const result = spawnImpl('powershell.exe', ['-NoProfile', '-Command', command], {
    cwd: '/mnt/c',
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(
      `Failed to resolve the Windows primary monitor bounds: ${stderr || stdout || 'unknown error'}`
    );
  }

  return JSON.parse(String(result.stdout ?? '').trim());
}

function buildRunDirectory(outputRoot, now = new Date(), fps) {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const fpsSuffix =
    fps === undefined
      ? ''
      : `-fps-${String(Number.parseFloat(String(fps)).toFixed(3)).replace(/[.]/g, '-')}`;
  let candidate = path.join(outputRoot, `run-${stamp}${fpsSuffix}`);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    counter += 1;
    candidate = path.join(outputRoot, `run-${stamp}${fpsSuffix}-r${counter}`);
  }
  return candidate;
}

function buildGdigrabArgs(bounds, fps) {
  return [
    '-f',
    'gdigrab',
    '-framerate',
    String(fps),
    '-draw_mouse',
    '0',
    '-offset_x',
    String(bounds.x),
    '-offset_y',
    String(bounds.y),
    '-video_size',
    `${bounds.width}x${bounds.height}`,
    '-i',
    'desktop'
  ];
}

function computeTailFrames(fps, horizonSeconds) {
  return Math.max(1, Math.ceil(fps * horizonSeconds));
}

function buildBufferGovernor(fps, overrides = {}) {
  const targetTailFrames =
    overrides.targetTailFrames ?? computeTailFrames(fps, defaultTargetTailHorizonSeconds);
  const minTailFrames =
    overrides.minTailFrames ?? computeTailFrames(fps, defaultMinTailHorizonSeconds);
  if (minTailFrames > targetTailFrames) {
    throw new Error('minTailFrames cannot exceed targetTailFrames.');
  }

  return {
    maxRamMiB: overrides.maxRamMiB ?? defaultMaxRamMiB,
    targetTailFrames,
    minTailFrames
  };
}

function computeMinimumCaptureDurationSeconds(fps) {
  return Number(((fps * 2) + (1 / fps) + 0.05).toFixed(6));
}

function loadWindowsHostStopwatchSurfaceMetadata() {
  if (!fs.existsSync(defaultSurfaceMetadataPath)) {
    throw new Error(
      `Governed stopwatch surface metadata is missing at ${defaultSurfaceMetadataPath}. Launch the Windows host stopwatch surface first.`
    );
  }

  return JSON.parse(fs.readFileSync(defaultSurfaceMetadataPath, 'utf8').replace(/^\uFEFF/, ''));
}

function buildBinaryStripTranslator(surfaceMetadata) {
  const { screenBounds, stripRect } = surfaceMetadata;
  if (!screenBounds || !stripRect) {
    throw new Error('Governed stopwatch surface metadata is missing screenBounds or stripRect.');
  }

  return {
    mode: 'binary-strip-v1',
    relativeCropLeft: stripRect.x / screenBounds.width,
    relativeCropTop: stripRect.y / screenBounds.height,
    relativeCropWidth: stripRect.width / screenBounds.width,
    relativeCropHeight: stripRect.height / screenBounds.height,
    grayscale: true
  };
}

function rewriteManifestForContainerOcr(manifestPath, surfaceMetadata) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.timestampSource = 'container-binary-strip-v1';
  manifest.stopwatchTranslator = buildBinaryStripTranslator(surfaceMetadata);
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

function runEngine(options, deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const engineProject = path.join(repoRoot, 'tools', 'review-capture-engine', 'ReviewCaptureEngine.csproj');
  const result = spawnImpl(
    'dotnet',
    [
      'run',
      '--project',
      engineProject,
      '--',
      '--output-dir',
      options.outputDirectory,
      '--run-id',
      options.runId,
      '--attempt-id',
      options.attemptId,
      '--surface-id',
      defaultSurfaceId,
      '--validation-sink-id',
      defaultValidationSinkId,
      '--ffmpeg-path',
      options.ffmpegPath,
      '--target-fps',
      String(options.fps),
      '--max-ram-mib',
      String(options.maxRamMiB),
      '--target-tail-frames',
      String(options.targetTailFrames),
      '--min-tail-frames',
      String(options.minTailFrames),
      '--setup-profile-path',
      options.setupProfilePath,
      '--expected-capture-geometry-json',
      JSON.stringify(options.expectedCaptureGeometry),
      '--duration-seconds',
      String(options.durationSeconds),
      '--ffmpeg-args-json',
      JSON.stringify(options.ffmpegArgs)
    ],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(`Review capture engine failed: ${stderr || stdout || 'unknown error'}`);
  }

  return JSON.parse(String(result.stdout ?? '').trim());
}

function runReviewCaptureWindowsHostStopwatchBenchmark(options, deps = {}) {
  const runtime = (deps.probeRuntimeImpl ?? probeReviewCaptureRuntime)();
  const surfaceMetadata = (deps.loadSurfaceMetadataImpl ?? loadWindowsHostStopwatchSurfaceMetadata)();
  const primaryMonitorBounds = surfaceMetadata.screenBounds ?? (deps.getPrimaryMonitorBoundsImpl ?? getPrimaryMonitorBounds)();
  const durationSeconds = options.durationSeconds ?? computeMinimumCaptureDurationSeconds(options.fps);
  const outputDirectory = buildRunDirectory(options.outputRoot, deps.now ?? new Date(), options.fps);
  const bufferGovernor = buildBufferGovernor(options.fps, {
    maxRamMiB: options.maxRamMiB,
    targetTailFrames: options.targetTailFrames,
    minTailFrames: options.minTailFrames
  });
  fs.mkdirSync(outputDirectory, { recursive: true });
  const setupProfilePath = path.join(outputDirectory, 'setup-profile.json');
  const setupProfile = (deps.captureHostSetupProfileImpl ?? captureWindowsHostSetupProfile)({
    outputPath: setupProfilePath,
    pathRoles: {
      artifactRoot: outputDirectory,
      benchmarkRoot: options.outputRoot
    }
  });

  const engineSummary = (deps.runEngineImpl ?? runEngine)(
    {
      outputDirectory,
      runId: path.basename(outputDirectory),
      attemptId: path.basename(outputDirectory),
      ffmpegPath: runtime.windowsFfmpeg.path,
      fps: options.fps,
      durationSeconds,
      maxRamMiB: bufferGovernor.maxRamMiB,
      targetTailFrames: bufferGovernor.targetTailFrames,
      minTailFrames: bufferGovernor.minTailFrames,
      setupProfilePath,
      expectedCaptureGeometry: {
        widthPixels: primaryMonitorBounds.width,
        heightPixels: primaryMonitorBounds.height
      },
      ffmpegArgs: buildGdigrabArgs(primaryMonitorBounds, options.fps)
    },
    deps
  );

  if (engineSummary.authorityStatus && engineSummary.authorityStatus !== 'authoritative') {
    throw new Error(
      `Review capture engine retained non-authoritative coverage for ${engineSummary.outputDirectory}: ${engineSummary.authorityStatus}.`
    );
  }

  const manifest = rewriteManifestForContainerOcr(engineSummary.manifestPath, surfaceMetadata);
  const validationSummary = (deps.runValidationImpl ?? runReviewCaptureValidationChokePoint)({
    command: 'validate',
    image: process.env.VIHS_REVIEW_CAPTURE_VALIDATION_IMAGE || 'vi-history-suite-review-capture-validator:local',
    json: true,
    manifest: engineSummary.manifestPath
  });

  const summary = {
    outputDirectory,
    runtime,
    surfaceMetadata,
    primaryMonitorBounds,
    bufferGovernor,
    setupProfile,
    engineSummary,
    authorityStatus: engineSummary.authorityStatus ?? 'unknown',
    manifestTimestampSource: manifest.timestampSource,
    validationSummary
  };
  fs.writeFileSync(
    path.join(outputDirectory, 'benchmark-summary.json'),
    `${JSON.stringify(summary, null, 2)}\n`
  );
  return summary;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;

  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const summary = runReviewCaptureWindowsHostStopwatchBenchmark(parsed, deps);
  if (parsed.json) {
    stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[review-capture-windows-host-stopwatch-benchmark] ${summary.outputDirectory} validated through ${defaultValidationSinkId}.\n`
  );
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  buildGdigrabArgs,
  buildRunDirectory,
  getPrimaryMonitorBounds,
  getUsage,
  parseArgs,
  computeMinimumCaptureDurationSeconds,
  buildBufferGovernor,
  rewriteManifestForContainerOcr,
  runReviewCaptureWindowsHostStopwatchBenchmark
};
