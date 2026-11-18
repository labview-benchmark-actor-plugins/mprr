#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const selfTestSurfaceScript = path.join(repoRoot, 'scripts', 'startReviewCaptureSelfTestSurface.js');
const writerProject = path.join(
  repoRoot,
  'tools',
  'review-capture-dual-packet-self-test-writer',
  'ReviewCaptureDualPacketSelfTestWriter.csproj'
);
const writerAssembly = path.join(
  repoRoot,
  'tools',
  'review-capture-dual-packet-self-test-writer',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureDualPacketSelfTestWriter.dll'
);
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultMetadataPath =
  resolvePortableSelfTestSurfaceRoot('dual-packet-live-inputs', 'surface-metadata.json');
const defaultGroundTruthLedgerPath =
  resolvePortableSelfTestSurfaceRoot('dual-packet-live-inputs', 'ground-truth-ledger.json');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('dual-packet-live-capture');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSelfTestDualPacketLiveCapture.js [--surface-metadata-path <path>] [--ground-truth-ledger-path <path>] [--output-dir <path>] [--attempt-id <id>] [--frame-count <n>] [--frame-interval-milliseconds <n>] [--json] [--help]',
    '',
    'Retain one governed self-test dual-packet live-capture proof with short.tdms, long.tdms, the shared manifest, and one short-packet analysis summary.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    surfaceMetadataPath: defaultMetadataPath,
    groundTruthLedgerPath: defaultGroundTruthLedgerPath,
    outputDirectory: null,
    attemptId: null,
    frameCount: 4,
    frameIntervalMilliseconds: 100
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
    if (current === '--surface-metadata-path') {
      parsed.surfaceMetadataPath = path.resolve(requireValue('--surface-metadata-path'));
      continue;
    }
    if (current === '--ground-truth-ledger-path') {
      parsed.groundTruthLedgerPath = path.resolve(requireValue('--ground-truth-ledger-path'));
      continue;
    }
    if (current === '--output-dir') {
      parsed.outputDirectory = path.resolve(requireValue('--output-dir'));
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue('--attempt-id');
      continue;
    }
    if (current === '--frame-count') {
      parsed.frameCount = Number.parseInt(requireValue('--frame-count'), 10);
      continue;
    }
    if (current === '--frame-interval-milliseconds') {
      parsed.frameIntervalMilliseconds = Number.parseInt(
        requireValue('--frame-interval-milliseconds'),
        10
      );
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function resolveAttemptId(parsed, date = new Date()) {
  if (parsed.attemptId) {
    return parsed.attemptId;
  }

  return `mprr-self-test-dual-packet-live-${timestampForPath(date)}`;
}

function resolveOutputDirectory(parsed, attemptId) {
  if (parsed.outputDirectory) {
    return parsed.outputDirectory;
  }

  return path.join(defaultOutputRoot, attemptId);
}

function buildWriterExecutable(spawnImpl = spawnSync, existsImpl = fs.existsSync) {
  const result = spawnImpl('dotnet', ['build', writerProject, '-nologo'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to build the dual-packet self-test writer.');
  }

  if (!existsImpl(writerAssembly)) {
    throw new Error(`The dual-packet self-test writer build did not retain ${writerAssembly}.`);
  }

  return writerAssembly;
}

function sleepMilliseconds(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function waitForFile(filePath, timeoutMilliseconds, existsImpl = fs.existsSync) {
  const deadline = Date.now() + timeoutMilliseconds;
  while (Date.now() < deadline) {
    if (existsImpl(filePath)) {
      return;
    }

    sleepMilliseconds(100);
  }

  throw new Error(`Timed out waiting for ${filePath}.`);
}

function ensureSurfaceArtifacts(parsed, deps = {}) {
  const existsImpl = deps.existsImpl ?? fs.existsSync;
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const waitForFileImpl = deps.waitForFileImpl ?? waitForFile;
  if (existsImpl(parsed.surfaceMetadataPath) && existsImpl(parsed.groundTruthLedgerPath)) {
    return { launchedSurface: false };
  }

  const result = spawnImpl(
    'node',
    [
      selfTestSurfaceScript,
      '--metadata-path',
      parsed.surfaceMetadataPath,
      '--ground-truth-ledger-path',
      parsed.groundTruthLedgerPath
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
    throw new Error(stderr || stdout || 'Failed to launch the governed self-test surface.');
  }

  waitForFileImpl(parsed.surfaceMetadataPath, 5000, existsImpl);
  waitForFileImpl(parsed.groundTruthLedgerPath, 5000, existsImpl);
  return { launchedSurface: true };
}

function runDualPacketWriter(parsed, attemptId, outputDirectory, deps = {}) {
  const buildWriterExecutableImpl = deps.buildWriterExecutableImpl ?? buildWriterExecutable;
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const builtAssembly = buildWriterExecutableImpl();
  const result = spawnImpl(
    'dotnet',
    [
      builtAssembly,
      '--surface-metadata-path',
      parsed.surfaceMetadataPath,
      '--ground-truth-ledger-path',
      parsed.groundTruthLedgerPath,
      '--output-dir',
      outputDirectory,
      '--attempt-id',
      attemptId,
      '--frame-count',
      String(parsed.frameCount),
      '--frame-interval-milliseconds',
      String(parsed.frameIntervalMilliseconds)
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
    throw new Error(stderr || stdout || 'Failed to retain the self-test dual-packet live-capture proof.');
  }

  return JSON.parse(String(result.stdout ?? '').trim());
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ?? parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const attemptId = deps.resolveAttemptIdImpl
    ? deps.resolveAttemptIdImpl(parsed)
    : resolveAttemptId(parsed);
  const outputDirectory = deps.resolveOutputDirectoryImpl
    ? deps.resolveOutputDirectoryImpl(parsed, attemptId)
    : resolveOutputDirectory(parsed, attemptId);
  fs.mkdirSync(outputDirectory, { recursive: true });
  const surfaceResult = (deps.ensureSurfaceArtifactsImpl ?? ensureSurfaceArtifacts)(parsed, deps);
  const writerSummary = (deps.runDualPacketWriterImpl ?? runDualPacketWriter)(
    parsed,
    attemptId,
    outputDirectory,
    deps
  );

  const payload = {
    attemptId,
    outputDirectory,
    surfaceArtifactsRefreshed: Boolean(surfaceResult.launchedSurface),
    ...writerSummary
  };
  (deps.stdout ?? process.stdout).write(
    `${JSON.stringify(payload, null, parsed.json ? 2 : 0)}\n`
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
  buildWriterExecutable,
  defaultGroundTruthLedgerPath,
  defaultMetadataPath,
  defaultOutputRoot,
  ensureSurfaceArtifacts,
  getUsage,
  main,
  parseArgs,
  resolveAttemptId,
  resolveOutputDirectory,
  runDualPacketWriter,
  waitForFile,
  writerAssembly,
  writerProject
};
