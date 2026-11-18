#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const generator = require('./runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const expectedReceiptSetSchema =
  'mprr-windows-zero-copy-packet-harness-playback-corpus-receipt-set-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('windows-zero-copy-packet-harness-playback-corpus');
const defaultPlaybackCorpusId = 'governed-prerecorded-pointer-sequence-v1';
const defaultPlaybackCorpusRoot = path.join(
  repoRoot,
  'fixtures',
  'windows-zero-copy-packet-harness-playback-corpora'
);

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureWindowsZeroCopyPacketHarnessPlaybackCorpus.js [--output-dir <path>] [--attempt-id <id>] [--scenario <id>] [--block-duration-milliseconds <n>] [--payload-corpus-id <id>] [--payload-corpus-root <path>] [--rate-profile-id <id>] [--json] [--help]',
    '',
    'Retain governed short-packet and long-packet source artifacts from one prerecorded playback corpus across the Windows zero-copy packet-harness scenarios.',
    '',
    `Supported scenarios: ${generator.governedScenarioIds.join(', ')}, all`
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDirectory: null,
    attemptId: null,
    scenarios: [],
    blockDurationMilliseconds: generator.defaultBlockDurationMilliseconds,
    payloadCorpusId: defaultPlaybackCorpusId,
    payloadCorpusRoot: defaultPlaybackCorpusRoot,
    profileConfigPath: null,
    rateProfileId: generator.defaultRateProfileId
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
    if (current === '--output-dir') {
      parsed.outputDirectory = path.resolve(requireValue('--output-dir'));
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue('--attempt-id');
      continue;
    }
    if (current === '--scenario') {
      const scenarioId = requireValue('--scenario');
      if (scenarioId === 'all') {
        parsed.scenarios = [...generator.governedScenarioIds];
        continue;
      }

      if (!generator.governedScenarioIds.includes(scenarioId)) {
        throw new Error(`Unsupported scenario: ${scenarioId}.\n\n${getUsage()}`);
      }

      if (!parsed.scenarios.includes(scenarioId)) {
        parsed.scenarios.push(scenarioId);
      }
      continue;
    }
    if (current === '--block-duration-milliseconds') {
      parsed.blockDurationMilliseconds = Number.parseInt(
        requireValue('--block-duration-milliseconds'),
        10
      );
      continue;
    }
    if (current === '--payload-corpus-id') {
      parsed.payloadCorpusId = requireValue('--payload-corpus-id');
      continue;
    }
    if (current === '--payload-corpus-root') {
      parsed.payloadCorpusRoot = path.resolve(requireValue('--payload-corpus-root'));
      continue;
    }
    if (current === '--profile-config-path') {
      parsed.profileConfigPath = path.resolve(requireValue('--profile-config-path'));
      continue;
    }
    if (current === '--rate-profile-id') {
      parsed.rateProfileId = requireValue('--rate-profile-id');
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (parsed.scenarios.length === 0) {
    parsed.scenarios = [...generator.governedScenarioIds];
  }

  if (!Number.isInteger(parsed.blockDurationMilliseconds) || parsed.blockDurationMilliseconds < 1_000) {
    throw new Error(
      `Block duration milliseconds must be an integer >= 1000, got ${parsed.blockDurationMilliseconds}.\n\n${getUsage()}`
    );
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

  return `mprr-windows-zero-copy-packet-harness-playback-corpus-${timestampForPath(date)}`;
}

function resolveOutputDirectory(parsed, attemptId) {
  if (parsed.outputDirectory) {
    return parsed.outputDirectory;
  }

  return path.join(defaultOutputRoot, attemptId);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ? deps.parseArgsImpl(argv) : parseArgs(argv);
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

  const generatorArgs = {
    ...parsed,
    payloadSourceMode: 'prerecorded-playback'
  };
  const scenarioResults = parsed.scenarios.map((scenarioId) =>
    (deps.runGeneratorScenarioImpl ?? generator.runGeneratorScenario)(
      generatorArgs,
      attemptId,
      outputDirectory,
      scenarioId,
      deps
    )
  );

  const receiptSet = {
    schemaVersion: expectedReceiptSetSchema,
    generatedAtUtc: new Date().toISOString(),
    attemptId,
    outputDirectory,
    blockDurationMilliseconds: parsed.blockDurationMilliseconds,
    payloadCorpusId: parsed.payloadCorpusId,
    payloadCorpusRoot: parsed.payloadCorpusRoot,
    payloadSourceMode: 'prerecorded-playback',
    profileConfigPath: parsed.profileConfigPath,
    rateProfileId: parsed.rateProfileId,
    authoritativeOutcome: scenarioResults.every(
      (scenario) =>
        scenario.authoritativeOutcome === 'authoritative' &&
        scenario.payloadSourceMode === 'prerecorded-playback'
    )
      ? 'authoritative'
      : 'non-authoritative',
    governedScenarioIds: parsed.scenarios,
    scenarioResults,
    receiptSetPath: path.join(
      outputDirectory,
      'windows-zero-copy-packet-harness-playback-corpus-receipt-set.json'
    )
  };

  writeJson(receiptSet.receiptSetPath, receiptSet);
  (deps.stdout ?? process.stdout).write(
    `${JSON.stringify(receiptSet, null, parsed.json ? 2 : 0)}\n`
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
  expectedReceiptSetSchema,
  defaultOutputRoot,
  defaultPlaybackCorpusId,
  defaultPlaybackCorpusRoot,
  getUsage,
  parseArgs,
  resolveAttemptId,
  resolveOutputDirectory,
  main
};
