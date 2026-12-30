#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, spawn } = require('node:child_process');

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { probeReviewCaptureRuntime } = require('./probeReviewCaptureRuntime.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { captureWindowsPrimaryMonitorReferenceScreenshot } = require('./captureWindowsPrimaryMonitorReferenceScreenshot.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { captureWindowsHostSetupProfile } = require('./captureWindowsHostSetupProfile.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSurfaceMetadataPath,
  startReviewCaptureWindowsHostCalibrationSurface
} = require('./startReviewCaptureWindowsHostCalibrationSurface.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  probeValidationChokePointRuntime,
  runReviewCaptureValidationChokePoint
} = require('./runReviewCaptureValidationChokePoint.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { parseEngineSummary } = require('./reviewCaptureEngineSummary.js');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const engineProjectPath = path.join(repoRoot, 'tools', 'review-capture-engine', 'ReviewCaptureEngine.csproj');
const engineAssemblyPath = path.join(
  repoRoot,
  'tools',
  'review-capture-engine',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureEngine.dll'
);
const { resolveViHistorySuiteRoot } = require('./resolvePortableViHistorySuiteRoot.js');
const defaultOutputRoot = resolveViHistorySuiteRoot('vm-review-capture', 'attempts');
const defaultSurfaceId = 'windows-host-primary-monitor-virtualbox-full-attempt';
const defaultValidationSinkId = 'review-capture-attempt-primary-monitor-v1';
const defaultCalibrationSurfaceId = 'windows-host-primary-monitor-calibration-preflight';
const defaultCalibrationValidationSinkId = 'review-capture-calibration-oracle-v1';
const defaultTargetFps = 18;
const defaultMaxRamMiB = 2048;
const defaultTargetTailHorizonSeconds = 10;
const defaultMinTailHorizonSeconds = 5;
const defaultCalibrationPreflightDurationMs = 1500;
const defaultCalibrationValidationFrameCount = 5;

function getUsage() {
  return [
    'Usage: node scripts/startVmAttemptReviewCapture.js --attempt-id <id> --session-receipt-path <path> [--output-root <path>] [--target-fps <n>] [--json] [--help]',
    '',
    'Launch one detached review-capture-engine instance that continuously captures the Windows primary monitor until one stop file is written.',
    '',
    `Defaults:`,
    `  output-root: ${defaultOutputRoot}`,
    `  target-fps: ${defaultTargetFps}`
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    attemptId: null,
    sessionReceiptPath: null,
    outputRoot: defaultOutputRoot,
    targetFps: defaultTargetFps
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requireValue = (flag) => {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
      }
      index += 1;
      return value;
    };

    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue('--attempt-id');
      continue;
    }
    if (current === '--session-receipt-path') {
      parsed.sessionReceiptPath = path.resolve(requireValue('--session-receipt-path'));
      continue;
    }
    if (current === '--output-root') {
      parsed.outputRoot = path.resolve(requireValue('--output-root'));
      continue;
    }
    if (current === '--target-fps') {
      parsed.targetFps = Number.parseFloat(requireValue('--target-fps'));
      continue;
    }
    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested) {
    if (!parsed.attemptId) {
      throw new Error(`--attempt-id is required.\n\n${getUsage()}`);
    }
    if (!parsed.sessionReceiptPath) {
      throw new Error(`--session-receipt-path is required.\n\n${getUsage()}`);
    }
    if (!Number.isFinite(parsed.targetFps) || parsed.targetFps <= 0) {
      throw new Error(`Unsupported --target-fps value: ${String(parsed.targetFps)}.`);
    }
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

function buildBufferGovernor(targetFps) {
  return {
    maxRamMiB: defaultMaxRamMiB,
    targetTailFrames: computeTailFrames(targetFps, defaultTargetTailHorizonSeconds),
    minTailFrames: computeTailFrames(targetFps, defaultMinTailHorizonSeconds)
  };
}

function buildRunDirectory(outputRoot, attemptId, now = new Date()) {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  let candidate = path.join(outputRoot, attemptId, `full-attempt-${stamp}`);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    counter += 1;
    candidate = path.join(outputRoot, attemptId, `full-attempt-${stamp}-r${counter}`);
  }
  return candidate;
}

function buildEngineAssembly(spawnImpl = spawnSync, existsImpl = fs.existsSync) {
  const result = spawnImpl('dotnet', ['build', engineProjectPath, '-nologo'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to build ReviewCaptureEngine.');
  }

  if (!existsImpl(engineAssemblyPath)) {
    throw new Error(`ReviewCaptureEngine assembly missing at ${engineAssemblyPath}.`);
  }

  return engineAssemblyPath;
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function sleepMs(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function getProcessState(processId, deps = {}) {
  if (!processId || typeof processId !== 'number') {
    return null;
  }

  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  const procStatPath = `/proc/${processId}/stat`;
  if (!existsSyncImpl(procStatPath)) {
    return null;
  }

  try {
    const stat = readFileSyncImpl(procStatPath, 'utf8').trim();
    const match = stat.match(/^\d+\s+\(.+\)\s+([A-Z])/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

function isProcessRunning(processId, deps = {}) {
  if (!processId || typeof processId !== 'number') {
    return false;
  }

  const processState = getProcessState(processId, deps);
  if (processState) {
    return processState !== 'Z';
  }

  try {
    process.kill(processId, 0);
    return true;
  } catch {
    return false;
  }
}

function waitForProcessExit(processId, waitMs, deps = {}) {
  const deadline = Date.now() + waitMs;
  while (isProcessRunning(processId, deps) && Date.now() <= deadline) {
    sleepMs(250);
  }

  if (isProcessRunning(processId, deps)) {
    throw new Error(`Process ${processId} did not exit within ${waitMs} ms.`);
  }
}

function getCandidateFramesFromManifest(
  manifestPath,
  outputDirectory,
  selection = 'last',
  maxCount = defaultCalibrationValidationFrameCount
) {
  if (!manifestPath || !fs.existsSync(manifestPath)) {
    return [];
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const frames = Array.isArray(manifest.frames) ? manifest.frames : [];
  const selectedFrames = selection === 'first' ? frames.slice(0, maxCount) : frames.slice(-maxCount);
  return selectedFrames
    .map((frame) => frame?.imagePath)
    .filter(Boolean)
    .map((relativePath) => path.resolve(outputDirectory, relativePath));
}

function waitForCalibrationMetadata(
  metadataPath = defaultSurfaceMetadataPath,
  calibrationSurface = {},
  waitMs = 15000
) {
  const deadline = Date.now() + waitMs;
  const launchedAtEpoch = calibrationSurface?.launchedAtUtc
    ? Date.parse(calibrationSurface.launchedAtUtc)
    : Number.NaN;
  const expectedFreshFile = Boolean(calibrationSurface?.metadataReset?.removedBeforeLaunch)
    || Boolean(calibrationSurface?.metadataReset?.existedBeforeLaunch === false);

  while (Date.now() <= deadline) {
    if (fs.existsSync(metadataPath)) {
      const payload = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
      const updatedAtEpoch = Date.parse(payload.updatedAtUtc ?? '');
      if (
        expectedFreshFile
        || !Number.isFinite(launchedAtEpoch)
        || !Number.isFinite(updatedAtEpoch)
        || updatedAtEpoch >= launchedAtEpoch
      ) {
        return {
          metadataPath,
          payload
        };
      }
    }

    sleepMs(250);
  }

  throw new Error(`Calibration surface metadata did not refresh within ${waitMs} ms at ${metadataPath}.`);
}

function resolveCaptureBoundsFromCalibrationMetadata(calibrationMetadataPayload) {
  const screenBounds = calibrationMetadataPayload?.screenBounds ?? {};
  const x = Number(screenBounds.x);
  const y = Number(screenBounds.y);
  const width = Number(screenBounds.width);
  const height = Number(screenBounds.height);

  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
    throw new Error('Calibration surface metadata did not retain one valid screenBounds geometry.');
  }

  return { x, y, width, height };
}

function stopCalibrationSurfaceProcess(processId, spawnImpl = spawnSync) {
  if (!processId || typeof processId !== 'number') {
    return;
  }

  spawnImpl(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `if (Get-Process -Id ${processId} -ErrorAction SilentlyContinue) { Stop-Process -Id ${processId} -Force }`
    ],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );
}

function runCalibrationOraclePreflight(options, deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawn;
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const startCalibrationSurfaceImpl =
    deps.startCalibrationSurfaceImpl ?? startReviewCaptureWindowsHostCalibrationSurface;
  const waitForCalibrationMetadataImpl = deps.waitForCalibrationMetadataImpl ?? waitForCalibrationMetadata;
  const stopCalibrationSurfaceProcessImpl =
    deps.stopCalibrationSurfaceProcessImpl ??
    ((processId) => stopCalibrationSurfaceProcess(processId, spawnSyncImpl));
  const runCalibrationValidationImpl =
    deps.runCalibrationValidationImpl ?? runReviewCaptureValidationChokePoint;
  const preflightDurationMs = deps.calibrationPreflightDurationMs ?? defaultCalibrationPreflightDurationMs;
  const preflightWaitMs = deps.calibrationPreflightWaitMs ?? 30000;
  const outputDirectory = path.join(options.outputDirectory, 'calibration-preflight');
  const stopFilePath = path.join(outputDirectory, 'stop.json');
  const stdoutLogPath = path.join(outputDirectory, 'review-capture-engine.stdout.log');
  const stderrLogPath = path.join(outputDirectory, 'review-capture-engine.stderr.log');
  const preflightReceiptPath = path.join(outputDirectory, 'calibration-oracle-preflight.json');
  const manifestPath = path.join(outputDirectory, 'run-manifest.json');
  const bufferGovernor = buildBufferGovernor(options.targetFps);
  const calibrationMetadataPath =
    deps.calibrationMetadataPath ?? defaultSurfaceMetadataPath;
  const calibrationSurface = startCalibrationSurfaceImpl();
  let calibrationChild = null;

  try {
    const calibrationMetadata = waitForCalibrationMetadataImpl(
      calibrationSurface.metadataPath ?? calibrationMetadataPath,
      calibrationSurface
    );
    const captureBounds = resolveCaptureBoundsFromCalibrationMetadata(calibrationMetadata.payload);

    fs.mkdirSync(outputDirectory, { recursive: true });
    const stdoutFd = fs.openSync(stdoutLogPath, 'w');
    const stderrFd = fs.openSync(stderrLogPath, 'w');

    try {
      calibrationChild = spawnImpl(
        'dotnet',
        [
          options.engineAssembly,
          '--output-dir',
          outputDirectory,
          '--run-id',
          `${path.basename(options.outputDirectory)}-calibration-preflight`,
          '--attempt-id',
          options.attemptId,
          '--surface-id',
          defaultCalibrationSurfaceId,
          '--validation-sink-id',
          defaultCalibrationValidationSinkId,
          '--ffmpeg-path',
          options.runtime.windowsFfmpeg.path,
          '--target-fps',
          String(options.targetFps),
          '--max-ram-mib',
          String(bufferGovernor.maxRamMiB),
          '--target-tail-frames',
          String(bufferGovernor.targetTailFrames),
          '--min-tail-frames',
          String(bufferGovernor.minTailFrames),
          '--expected-capture-geometry-json',
          JSON.stringify({
            widthPixels: captureBounds.width,
            heightPixels: captureBounds.height
          }),
          '--stop-file',
          stopFilePath,
          '--emit-derived-video',
          'false',
          '--run-schema-version',
          'review-capture-calibration-preflight-run-v1',
          '--ffmpeg-args-json',
          JSON.stringify(buildGdigrabArgs(captureBounds, options.targetFps))
        ],
        {
          cwd: repoRoot,
          detached: false,
          stdio: ['ignore', stdoutFd, stderrFd]
        }
      );
    } finally {
      fs.closeSync(stdoutFd);
      fs.closeSync(stderrFd);
    }

    sleepMs(preflightDurationMs);
    writeJson(stopFilePath, {
      requestedAt: new Date().toISOString(),
      reason: 'calibration-oracle-preflight-complete'
    });
    waitForProcessExit(calibrationChild.pid, preflightWaitMs);

    const engineSummary = parseEngineSummary(stdoutLogPath);
    const stderr = fs.existsSync(stderrLogPath) ? fs.readFileSync(stderrLogPath, 'utf8').trim() : '';
    if (!engineSummary) {
      throw new Error(
        `Calibration preflight engine did not retain one readable JSON summary. ${stderr || 'See preflight logs for details.'}`
      );
    }

    const resolvedManifestPath = engineSummary.manifestPath ?? manifestPath;
    const candidateFramePaths = getCandidateFramesFromManifest(
      resolvedManifestPath,
      outputDirectory,
      'last'
    ).reverse();
    const validationAttempts = [];
    let authoritativeValidation = null;

    for (const candidateFramePath of candidateFramePaths) {
      const validationPayload = runCalibrationValidationImpl(
        {
          command: 'validate',
          image: options.validationImage,
          calibrationMetadata: calibrationMetadata.metadataPath,
          calibrationImage: candidateFramePath,
          json: true
        },
        deps
      );
      const attempt = {
        candidateFramePath,
        classification: validationPayload.calibration?.classification ?? 'unknown',
        passed: Boolean(validationPayload.calibration?.passed),
        calibration: validationPayload.calibration ?? null
      };
      validationAttempts.push(attempt);

      if (attempt.passed && attempt.classification === 'full-frame-authoritative') {
        authoritativeValidation = attempt;
        break;
      }
    }

    const authorityStatus =
      engineSummary.authorityStatus === 'authoritative' && authoritativeValidation
        ? 'authoritative'
        : 'non-authoritative';
    const preflightReceipt = {
      schemaVersion: 'review-capture-calibration-preflight-v1',
      attemptId: options.attemptId,
      completedAt: new Date().toISOString(),
      authorityStatus,
      calibrationSurface,
      calibrationMetadata,
      captureBounds,
      outputDirectory,
      manifestPath: resolvedManifestPath,
      frameCount: engineSummary.frameCount ?? null,
      engineAuthorityStatus: engineSummary.authorityStatus ?? null,
      bufferGovernor,
      candidateFramePaths,
      authoritativeValidation,
      validationAttempts,
      engineSummary
    };
    writeJson(preflightReceiptPath, preflightReceipt);

    if (authorityStatus !== 'authoritative') {
      const failureDetail =
        authoritativeValidation?.classification ??
        validationAttempts[0]?.classification ??
        engineSummary.authorityStatus ??
        'unknown';
      throw new Error(
        `Calibration oracle preflight failed for ${options.attemptId}: ${failureDetail}.`
      );
    }

    return preflightReceipt;
  } finally {
    if (calibrationChild?.pid && isProcessRunning(calibrationChild.pid)) {
      writeJson(stopFilePath, {
        requestedAt: new Date().toISOString(),
        reason: 'calibration-oracle-preflight-cleanup'
      });
      waitForProcessExit(calibrationChild.pid, preflightWaitMs);
    }
    stopCalibrationSurfaceProcessImpl(calibrationSurface.processId);
  }
}

function startVmAttemptReviewCapture(options, deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawn;
  const runtime = (deps.probeRuntimeImpl ?? probeReviewCaptureRuntime)();
  const getPrimaryMonitorBoundsImpl = deps.getPrimaryMonitorBoundsImpl ?? getPrimaryMonitorBounds;
  const engineAssembly = (deps.buildEngineAssemblyImpl ?? buildEngineAssembly)();
  const validationChokePointRuntime = (
    deps.probeValidationChokePointRuntimeImpl ?? probeValidationChokePointRuntime
  )(
    {
      image: deps.validationImage
    },
    deps
  );
  const outputDirectory = buildRunDirectory(options.outputRoot, options.attemptId, deps.now ?? new Date());
  const stopFilePath = path.join(outputDirectory, 'stop.json');
  const stdoutLogPath = path.join(outputDirectory, 'review-capture-engine.stdout.log');
  const stderrLogPath = path.join(outputDirectory, 'review-capture-engine.stderr.log');
  const finalReceiptPath = path.join(outputDirectory, 'review-capture-final.json');
  const manifestPath = path.join(outputDirectory, 'run-manifest.json');
  const attemptSummaryPath = path.join(outputDirectory, 'attempt-summary.json');
  const frameLedgerPath = path.join(outputDirectory, 'frame-ledger.jsonl');
  const tailIndexPath = path.join(outputDirectory, 'tail-index.json');
  const setupProfilePath = path.join(outputDirectory, 'setup-profile.json');
  const videoPath = path.join(outputDirectory, 'review-capture.mp4');
  const authoritativeHostScreenshotStartPath = path.join(
    outputDirectory,
    'authoritative-host-screenshot-start.png'
  );
  const authoritativeHostScreenshotStartReceiptPath = path.join(
    outputDirectory,
    'authoritative-host-screenshot-start.json'
  );

  fs.mkdirSync(outputDirectory, { recursive: true });
  const hostSetupProfile = (deps.captureHostSetupProfileImpl ?? captureWindowsHostSetupProfile)({
    outputPath: setupProfilePath,
    pathRoles: {
      artifactRoot: outputDirectory,
      attemptRoot: path.dirname(outputDirectory),
      outputRoot: options.outputRoot
    }
  });
  const calibrationOraclePreflight = (deps.runCalibrationOraclePreflightImpl ?? runCalibrationOraclePreflight)(
    {
      attemptId: options.attemptId,
      engineAssembly,
      outputDirectory,
      runtime,
      targetFps: options.targetFps,
      validationImage: validationChokePointRuntime.image
    },
    deps
  );
  const bounds = calibrationOraclePreflight.captureBounds ?? getPrimaryMonitorBoundsImpl();
  const bufferGovernor = buildBufferGovernor(options.targetFps);
  const stdoutFd = fs.openSync(stdoutLogPath, 'w');
  const stderrFd = fs.openSync(stderrLogPath, 'w');

  const child = spawnImpl(
    'dotnet',
    [
      engineAssembly,
      '--output-dir',
      outputDirectory,
      '--run-id',
      path.basename(outputDirectory),
      '--attempt-id',
      options.attemptId,
      '--surface-id',
      defaultSurfaceId,
      '--validation-sink-id',
      defaultValidationSinkId,
      '--ffmpeg-path',
      runtime.windowsFfmpeg.path,
      '--target-fps',
      String(options.targetFps),
      '--max-ram-mib',
      String(bufferGovernor.maxRamMiB),
      '--target-tail-frames',
      String(bufferGovernor.targetTailFrames),
      '--min-tail-frames',
      String(bufferGovernor.minTailFrames),
      '--setup-profile-path',
      setupProfilePath,
      '--expected-capture-geometry-json',
      JSON.stringify({
        widthPixels: bounds.width,
        heightPixels: bounds.height
      }),
      '--stop-file',
      stopFilePath,
      '--emit-derived-video',
      'true',
      '--run-schema-version',
      'review-capture-attempt-run-v1',
      '--ffmpeg-args-json',
      JSON.stringify(buildGdigrabArgs(bounds, options.targetFps))
    ],
    {
      cwd: repoRoot,
      detached: true,
      stdio: ['ignore', stdoutFd, stderrFd]
    }
  );

  fs.closeSync(stdoutFd);
  fs.closeSync(stderrFd);
  if (typeof child.unref === 'function') {
    child.unref();
  }

  const authoritativeHostScreenshotStart = (
    deps.captureAuthoritativeScreenshotImpl ?? captureWindowsPrimaryMonitorReferenceScreenshot
  )({
    outputPath: authoritativeHostScreenshotStartPath,
    receiptPath: authoritativeHostScreenshotStartReceiptPath
  });

  const receipt = {
    schemaVersion: 'review-capture-attempt-session-v1',
    attemptId: options.attemptId,
    status: 'running',
    startedAt: (deps.now ?? new Date()).toISOString(),
    processId: child.pid,
    targetFps: options.targetFps,
    surfaceId: defaultSurfaceId,
    validationSinkId: defaultValidationSinkId,
    outputDirectory,
    liveProgressStatePath: options.liveProgressStatePath
      ? path.resolve(options.liveProgressStatePath)
      : null,
    stopFilePath,
    stdoutLogPath,
    stderrLogPath,
    manifestPath,
    setupProfilePath,
    expectedAttemptSummaryPath: attemptSummaryPath,
    expectedFrameLedgerPath: frameLedgerPath,
    expectedTailIndexPath: tailIndexPath,
    expectedVideoPath: videoPath,
    finalReceiptPath,
    authorityStatus: 'unknown',
    bufferGovernor,
    windowsFfmpegPath: runtime.windowsFfmpeg.path,
    linuxFfmpegPath: runtime.linuxFfmpeg.path,
    validationChokePointRuntime,
    primaryMonitorBounds: bounds,
    hostSetupProfile,
    calibrationOraclePreflight,
    authoritativeHostScreenshotStart,
    independentWitnessStartComparison: {
      authorityStatus: 'pending',
      reason: 'awaiting-sealed-first-frame-materialization',
      witnessImagePath: authoritativeHostScreenshotStart.outputPath,
      witnessGeometry: {
        widthPixels: authoritativeHostScreenshotStart.screenBounds?.width ?? null,
        heightPixels: authoritativeHostScreenshotStart.screenBounds?.height ?? null
      }
    }
  };

  writeJson(options.sessionReceiptPath, receipt);
  return {
    ...receipt,
    sessionReceiptPath: options.sessionReceiptPath
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;

  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const receipt = startVmAttemptReviewCapture(parsed, deps);
  if (parsed.json) {
    stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[review-capture-attempt-start] ${receipt.attemptId} -> ${receipt.outputDirectory} pid=${receipt.processId}\n`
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
  buildEngineAssembly,
  buildBufferGovernor,
  buildGdigrabArgs,
  buildRunDirectory,
  getProcessState,
  getPrimaryMonitorBounds,
  getCandidateFramesFromManifest,
  getUsage,
  isProcessRunning,
  main,
  parseArgs,
  parseEngineSummary,
  runCalibrationOraclePreflight,
  sleepMs,
  startVmAttemptReviewCapture,
  waitForCalibrationMetadata
};
