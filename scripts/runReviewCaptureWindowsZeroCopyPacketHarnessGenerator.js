#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const projectPath = path.join(
  repoRoot,
  'tools',
  'review-capture-windows-zero-copy-packet-harness-generator',
  'ReviewCaptureWindowsZeroCopyPacketHarnessGenerator.csproj'
);
const assemblyPath = path.join(
  repoRoot,
  'tools',
  'review-capture-windows-zero-copy-packet-harness-generator',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureWindowsZeroCopyPacketHarnessGenerator.dll'
);

const expectedReceiptSetSchema = 'mprr-windows-zero-copy-packet-harness-generator-receipt-set-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('windows-zero-copy-packet-harness-generator');
const defaultBlockDurationMilliseconds = 45_000;
const defaultPayloadCorpusId = 'generated-synthetic-v1';
const defaultPayloadSourceMode = 'generated-synthetic';
const defaultRateProfileId = 'steady';
const governedPayloadSourceModes = ['generated-synthetic', 'prerecorded-playback'];
const governedScenarioIds = [
  'warmup-current-plus-next',
  'steady-state-current-plus-next',
  'late-steady-state-current-plus-next',
  'boundary-crossing-current-plus-next'
];

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js [--output-dir <path>] [--attempt-id <id>] [--scenario <id>] [--compatibility-plan-path <path>] [--block-duration-milliseconds <n>] [--payload-source-mode <id>] [--payload-corpus-id <id>] [--payload-corpus-root <path>] [--profile-config-path <path>] [--rate-profile-id <id>] [--json] [--help]',
    '',
    'Retain governed packet-harness source-short.tdms, source-long.tdms, schedule, and manifest artifacts for the Windows zero-copy packet-harness generator scenarios.',
    '',
    `Supported scenarios: ${governedScenarioIds.join(', ')}, all`,
    `Supported payload source modes: ${governedPayloadSourceModes.join(', ')}`
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDirectory: null,
    attemptId: null,
    scenarios: [],
    compatibilityPlanPath: null,
    blockDurationMilliseconds: defaultBlockDurationMilliseconds,
    payloadCorpusId: defaultPayloadCorpusId,
    payloadCorpusRoot: null,
    payloadSourceMode: defaultPayloadSourceMode,
    profileConfigPath: null,
    rateProfileId: defaultRateProfileId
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
        parsed.scenarios = [...governedScenarioIds];
        continue;
      }

      if (!governedScenarioIds.includes(scenarioId)) {
        throw new Error(`Unsupported scenario: ${scenarioId}.\n\n${getUsage()}`);
      }

      if (!parsed.scenarios.includes(scenarioId)) {
        parsed.scenarios.push(scenarioId);
      }
      continue;
    }
    if (current === '--compatibility-plan-path') {
      parsed.compatibilityPlanPath = path.resolve(requireValue('--compatibility-plan-path'));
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
    if (current === '--payload-source-mode') {
      const payloadSourceMode = requireValue('--payload-source-mode');
      if (!governedPayloadSourceModes.includes(payloadSourceMode)) {
        throw new Error(
          `Unsupported payload source mode: ${payloadSourceMode}.\n\n${getUsage()}`
        );
      }

      parsed.payloadSourceMode = payloadSourceMode;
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
    parsed.scenarios = [...governedScenarioIds];
  }

  if (parsed.compatibilityPlanPath && parsed.scenarios.length > 1) {
    throw new Error(
      `--compatibility-plan-path cannot be combined with multiple scenarios.\n\n${getUsage()}`
    );
  }

  const minimumBlockDurationMilliseconds = parsed.compatibilityPlanPath ? 10 : 1_000;
  if (
    !Number.isInteger(parsed.blockDurationMilliseconds) ||
    parsed.blockDurationMilliseconds < minimumBlockDurationMilliseconds
  ) {
    throw new Error(
      `Block duration milliseconds must be an integer >= ${minimumBlockDurationMilliseconds}, got ${parsed.blockDurationMilliseconds}.\n\n${getUsage()}`
    );
  }

  if (
    parsed.payloadSourceMode === 'prerecorded-playback' &&
    !parsed.payloadCorpusRoot
  ) {
    throw new Error(
      `--payload-corpus-root is required when --payload-source-mode prerecorded-playback.\n\n${getUsage()}`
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

  return `mprr-windows-zero-copy-packet-harness-generator-${timestampForPath(date)}`;
}

function resolveOutputDirectory(parsed, attemptId) {
  if (parsed.outputDirectory) {
    return parsed.outputDirectory;
  }

  return path.join(defaultOutputRoot, attemptId);
}

function buildGeneratorExecutable(spawnImpl = spawnSync, existsImpl = fs.existsSync) {
  const result = spawnImpl('dotnet', ['build', projectPath, '-nologo'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to build the Windows zero-copy packet-harness generator.');
  }

  if (!existsImpl(assemblyPath)) {
    throw new Error(`The Windows zero-copy packet-harness generator build did not retain ${assemblyPath}.`);
  }

  return assemblyPath;
}

function runGeneratorScenario(parsed, rootAttemptId, outputDirectory, scenarioId, deps = {}) {
  const buildGeneratorExecutableImpl = deps.buildGeneratorExecutableImpl ?? buildGeneratorExecutable;
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const builtAssembly = buildGeneratorExecutableImpl();
  const scenarioOutputDirectory = path.join(outputDirectory, scenarioId);
  fs.mkdirSync(scenarioOutputDirectory, { recursive: true });
  const scenarioAttemptId = `${rootAttemptId}-${scenarioId}`;
  const commandArgs = [
    builtAssembly,
    '--output-dir',
    scenarioOutputDirectory,
    '--attempt-id',
    scenarioAttemptId,
    '--scenario',
    parsed.compatibilityPlanPath ? 'compatibility-plan' : scenarioId,
    '--block-duration-milliseconds',
    String(parsed.blockDurationMilliseconds),
    '--payload-corpus-id',
    parsed.payloadCorpusId,
    '--payload-source-mode',
    parsed.payloadSourceMode,
    '--rate-profile-id',
    parsed.rateProfileId
  ];
  if (parsed.compatibilityPlanPath) {
    commandArgs.push('--compatibility-plan-path', parsed.compatibilityPlanPath);
  }
  if (parsed.profileConfigPath) {
    commandArgs.push('--profile-config-path', parsed.profileConfigPath);
  }
  if (parsed.payloadCorpusRoot) {
    commandArgs.push('--payload-corpus-root', parsed.payloadCorpusRoot);
  }

  const result = spawnImpl(
    'dotnet',
    commandArgs,
    {
      cwd: repoRoot,
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(
      stderr || stdout || `Failed to generate the Windows zero-copy packet-harness scenario ${scenarioId}.`
    );
  }

  return JSON.parse(String(result.stdout ?? '').trim());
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

  const scenarioResults = parsed.scenarios.map((scenarioId) =>
    (deps.runGeneratorScenarioImpl ?? runGeneratorScenario)(
      parsed,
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
    authoritativeOutcome: scenarioResults.every(
      (scenario) => scenario.authoritativeOutcome === 'authoritative'
    )
      ? 'authoritative'
      : 'non-authoritative',
    payloadCorpusId: parsed.payloadCorpusId,
    payloadSourceMode: parsed.payloadSourceMode,
    profileConfigPath: parsed.profileConfigPath,
    rateProfileId: parsed.rateProfileId,
    governedScenarioIds: parsed.scenarios,
    scenarioResults,
    receiptSetPath: path.join(outputDirectory, 'windows-zero-copy-packet-harness-generator-receipt-set.json')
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
  defaultBlockDurationMilliseconds,
  defaultPayloadCorpusId,
  defaultPayloadSourceMode,
  defaultRateProfileId,
  governedPayloadSourceModes,
  governedScenarioIds,
  getUsage,
  parseArgs,
  resolveAttemptId,
  resolveOutputDirectory,
  buildGeneratorExecutable,
  runGeneratorScenario,
  main
};
