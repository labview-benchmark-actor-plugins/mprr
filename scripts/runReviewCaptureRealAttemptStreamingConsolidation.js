#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  buildConsolidatorExecutable,
  runConsolidator
} = require('./runReviewCaptureDualPacketPostSealConsolidation.js');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureRealAttemptStreamingConsolidation.js --input-dir <path> [--output-dir <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Run the governed real-attempt streaming consolidation step over one retained raw replay family.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    inputDirectory: null,
    outputDirectory: null,
    attemptId: null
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
    if (current === '--input-dir') {
      parsed.inputDirectory = path.resolve(requireValue('--input-dir'));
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

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested && !parsed.inputDirectory) {
    throw new Error(`--input-dir is required.\n\n${getUsage()}`);
  }

  return parsed;
}

function resolveAttemptId(parsed) {
  if (parsed.attemptId) {
    return parsed.attemptId;
  }

  const manifestPath = path.join(parsed.inputDirectory, 'dual-packet-manifest.json');
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
    if (manifest.attemptId) {
      return String(manifest.attemptId);
    }
  }

  return path.basename(parsed.inputDirectory);
}

function resolveOutputDirectory(parsed) {
  return parsed.outputDirectory ?? parsed.inputDirectory;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ? deps.parseArgsImpl(argv) : parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const attemptId = deps.resolveAttemptIdImpl ? deps.resolveAttemptIdImpl(parsed) : resolveAttemptId(parsed);
  const outputDirectory = deps.resolveOutputDirectoryImpl
    ? deps.resolveOutputDirectoryImpl(parsed)
    : resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const summary = (deps.runConsolidatorImpl ?? runConsolidator)(
    parsed,
    attemptId,
    parsed.inputDirectory,
    outputDirectory,
    {
      buildConsolidatorExecutableImpl: deps.buildConsolidatorExecutableImpl ?? buildConsolidatorExecutable,
      spawnImpl: deps.spawnImpl
    }
  );

  const payload = {
    attemptId,
    inputDirectory: parsed.inputDirectory,
    outputDirectory,
    ...summary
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
  getUsage,
  main,
  parseArgs,
  resolveAttemptId,
  resolveOutputDirectory
};
