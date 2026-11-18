#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const generator = require('./runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js');
const playback = require('./runReviewCaptureWindowsZeroCopyPacketHarnessPlaybackCorpus.js');
const realEStorage = require('./runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfiles.js');

const expectedReceiptSetSchema =
  'mprr-windows-zero-copy-packet-harness-rate-profile-receipt-set-v1';
const expectedProfileReceiptSchema =
  'mprr-windows-zero-copy-packet-harness-rate-profile-receipt-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('windows-zero-copy-packet-harness-rate-profiles');

const nonStorageProfileDefinitions = {
  steady: {
    profileName: 'steady',
    profileClass: 'packet-rate-steady',
    description: 'Governed steady playback workload anchored to the prerecorded pointer sequence.',
    scenarioId: 'steady-state-current-plus-next',
    payloadSourceMode: 'prerecorded-playback',
    payloadCorpusId: playback.defaultPlaybackCorpusId,
    payloadCorpusRoot: playback.defaultPlaybackCorpusRoot,
    timingAdjustmentsMilliseconds: [0, 0, 0, 0, 0],
    payloadPaddingBytes: 0
  },
  burst: {
    profileName: 'burst',
    profileClass: 'packet-rate-burst',
    description: 'Generated synthetic burst workload that compresses active-block frames toward the trigger window.',
    scenarioId: 'steady-state-current-plus-next',
    payloadSourceMode: 'generated-synthetic',
    payloadCorpusId: generator.defaultPayloadCorpusId,
    payloadCorpusRoot: null,
    timingAdjustmentsMilliseconds: [0, 0, -10000, -16000, 0],
    payloadPaddingBytes: 32768
  },
  jittered: {
    profileName: 'jittered',
    profileClass: 'packet-rate-jittered',
    description: 'Generated synthetic workload with bounded deterministic timing jitter per frame.',
    scenarioId: 'steady-state-current-plus-next',
    payloadSourceMode: 'generated-synthetic',
    payloadCorpusId: generator.defaultPayloadCorpusId,
    payloadCorpusRoot: null,
    timingAdjustmentsMilliseconds: [0, 37, -29, 41, -18],
    payloadPaddingBytes: 4096
  },
  'boundary-crossing': {
    profileName: 'boundary-crossing',
    profileClass: 'packet-rate-boundary-crossing',
    description: 'Playback workload retained exactly at the governed boundary-crossing trigger lane.',
    scenarioId: 'boundary-crossing-current-plus-next',
    payloadSourceMode: 'prerecorded-playback',
    payloadCorpusId: playback.defaultPlaybackCorpusId,
    payloadCorpusRoot: playback.defaultPlaybackCorpusRoot,
    timingAdjustmentsMilliseconds: [0, 0, 12, 0],
    payloadPaddingBytes: 0
  },
  'reclaim-pressure': {
    profileName: 'reclaim-pressure',
    profileClass: 'packet-rate-reclaim-pressure',
    description: 'Generated synthetic workload with larger long-packet payloads to stress later reclaim handling.',
    scenarioId: 'late-steady-state-current-plus-next',
    payloadSourceMode: 'generated-synthetic',
    payloadCorpusId: generator.defaultPayloadCorpusId,
    payloadCorpusRoot: null,
    timingAdjustmentsMilliseconds: [0, 0, -12000, -9000, 0],
    payloadPaddingBytes: 262144
  },
  'asymmetric-short-vs-long': {
    profileName: 'asymmetric-short-vs-long',
    profileClass: 'packet-rate-asymmetric',
    description: 'Generated synthetic workload that exaggerates long-packet payload pressure while keeping short-packet cadence unchanged.',
    scenarioId: 'steady-state-current-plus-next',
    payloadSourceMode: 'generated-synthetic',
    payloadCorpusId: generator.defaultPayloadCorpusId,
    payloadCorpusRoot: null,
    timingAdjustmentsMilliseconds: [0, 0, 0, 0, 0],
    payloadPaddingBytes: 524288
  }
};

const allProfileDefinitions = {
  ...nonStorageProfileDefinitions,
  'real-E-near-full': {
    profileName: 'real-E-near-full',
    profileClass: 'storage-pressure-near-full',
    runner: 'storage'
  },
  'real-E-full': {
    profileName: 'real-E-full',
    profileClass: 'storage-pressure-full',
    runner: 'storage'
  }
};

const supportedProfiles = Object.keys(allProfileDefinitions);
const defaultProfiles = Object.keys(nonStorageProfileDefinitions);

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureWindowsZeroCopyPacketHarnessRateProfiles.js [--output-dir <path>] [--attempt-id <id>] [--profile <name>] [--storage-root <path>] [--target-free-bytes <n>] [--benchmark-rate-bytes-per-second <n>] [--benchmark-duration-milliseconds <n>] [--chunk-bytes <n>] [--writable-byte-budget <n>] [--json] [--help]',
    '',
    'Retain governed Windows zero-copy packet-harness rate-profile receipts for generated, playback, and storage-pressure profile families.',
    '',
    `Supported profiles: ${supportedProfiles.join(', ')}, all`,
    `Default profiles: ${defaultProfiles.join(', ')}`
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDirectory: null,
    attemptId: null,
    profiles: [],
    storageRoot: realEStorage.resolveConfiguredStorageRoot(),
    targetFreeBytes: realEStorage.defaultTargetFreeBytes,
    benchmarkRateBytesPerSecond: realEStorage.defaultBenchmarkRateBytesPerSecond,
    benchmarkDurationMilliseconds: 10_000,
    chunkBytes: 8 * 1024 * 1024,
    writableByteBudget: null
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
    if (current === '--profile') {
      const profileName = requireValue('--profile');
      if (profileName === 'all') {
        parsed.profiles = [...supportedProfiles];
        continue;
      }

      if (!allProfileDefinitions[profileName]) {
        throw new Error(`Unsupported profile: ${profileName}.\n\n${getUsage()}`);
      }

      if (!parsed.profiles.includes(profileName)) {
        parsed.profiles.push(profileName);
      }
      continue;
    }
    if (current === '--storage-root') {
      parsed.storageRoot = path.resolve(requireValue('--storage-root'));
      continue;
    }
    if (current === '--target-free-bytes') {
      parsed.targetFreeBytes = Number.parseInt(requireValue('--target-free-bytes'), 10);
      continue;
    }
    if (current === '--benchmark-rate-bytes-per-second') {
      parsed.benchmarkRateBytesPerSecond = Number.parseInt(
        requireValue('--benchmark-rate-bytes-per-second'),
        10
      );
      continue;
    }
    if (current === '--benchmark-duration-milliseconds') {
      parsed.benchmarkDurationMilliseconds = Number.parseInt(
        requireValue('--benchmark-duration-milliseconds'),
        10
      );
      continue;
    }
    if (current === '--chunk-bytes') {
      parsed.chunkBytes = Number.parseInt(requireValue('--chunk-bytes'), 10);
      continue;
    }
    if (current === '--writable-byte-budget') {
      parsed.writableByteBudget = Number.parseInt(requireValue('--writable-byte-budget'), 10);
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (parsed.profiles.length === 0) {
    parsed.profiles = [...defaultProfiles];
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

  return `mprr-windows-zero-copy-packet-harness-rate-profiles-${timestampForPath(date)}`;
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

function buildProfileConfig(definition) {
  return {
    schemaVersion: 'mprr-windows-zero-copy-packet-harness-rate-profile-v1',
    profileName: definition.profileName,
    profileClass: definition.profileClass,
    description: definition.description,
    payloadPaddingBytes: definition.payloadPaddingBytes,
    timingAdjustmentsMilliseconds: definition.timingAdjustmentsMilliseconds
  };
}

function runPacketProfile(parsed, profileName, rootAttemptId, outputDirectory, deps = {}) {
  const definition = allProfileDefinitions[profileName];
  const profileOutputDirectory = path.join(outputDirectory, profileName);
  fs.mkdirSync(profileOutputDirectory, { recursive: true });
  const attemptId = `${rootAttemptId}-${profileName}`;
  const profileConfigPath = path.join(profileOutputDirectory, 'rate-profile-config.json');
  writeJson(profileConfigPath, buildProfileConfig(definition));

  const generatorArgs = {
    helpRequested: false,
    json: false,
    outputDirectory: profileOutputDirectory,
    attemptId,
    scenarios: [definition.scenarioId],
    blockDurationMilliseconds: generator.defaultBlockDurationMilliseconds,
    payloadCorpusId: definition.payloadCorpusId,
    payloadCorpusRoot: definition.payloadCorpusRoot,
    payloadSourceMode: definition.payloadSourceMode,
    profileConfigPath,
    rateProfileId: definition.profileName
  };

  const scenarioResult = (deps.runGeneratorScenarioImpl ?? generator.runGeneratorScenario)(
    generatorArgs,
    attemptId,
    outputDirectory,
    definition.scenarioId,
    deps
  );
  const manifest = JSON.parse(
    fs.readFileSync(path.join(scenarioResult.outputDirectory, 'packet-harness-manifest.json'), 'utf8')
  );

  return {
    schemaVersion: expectedProfileReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    profileName: definition.profileName,
    profileClass: definition.profileClass,
    attemptId,
    outputDirectory: scenarioResult.outputDirectory,
    profileConfigPath,
    payloadSourceMode: definition.payloadSourceMode,
    payloadCorpusId: definition.payloadCorpusId,
    scenarioId: definition.scenarioId,
    profileOutcome: scenarioResult.authoritativeOutcome,
    shortPacketSourcePath: scenarioResult.shortPacketSourcePath,
    longPacketSourcePath: scenarioResult.longPacketSourcePath,
    manifestPath: scenarioResult.manifestPath,
    schedulePath: scenarioResult.schedulePath,
    rateProfileSummary: manifest.rateProfileSummary
  };
}

function runStorageProfile(parsed, profileName, rootAttemptId, outputDirectory, deps = {}) {
  const storageArgs = {
    helpRequested: false,
    json: false,
    outputDirectory,
    attemptId: rootAttemptId,
    profiles: [profileName],
    storageRoot: parsed.storageRoot,
    targetFreeBytes: parsed.targetFreeBytes,
    benchmarkRateBytesPerSecond: parsed.benchmarkRateBytesPerSecond,
    benchmarkDurationMilliseconds: parsed.benchmarkDurationMilliseconds,
    chunkBytes: parsed.chunkBytes,
    writableByteBudget: parsed.writableByteBudget,
    fullHeadroomBytes: 256 * 1024 * 1024
  };

  const helperAttemptId = `${rootAttemptId}-${profileName}`;
  const helperOutputDirectory = path.join(outputDirectory, profileName);
  const receipt = (deps.runStorageProfileImpl ?? realEStorage.runStorageProfile)(
    storageArgs,
    profileName,
    helperAttemptId,
    helperOutputDirectory,
    deps
  );

  return {
    schemaVersion: expectedProfileReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    profileName,
    profileClass: receipt.profileClass,
    attemptId: helperAttemptId,
    outputDirectory: helperOutputDirectory,
    profileConfigPath: null,
    payloadSourceMode: 'storage-pressure',
    payloadCorpusId: null,
    scenarioId: null,
    profileOutcome: receipt.profileOutcome,
    shortPacketSourcePath: null,
    longPacketSourcePath: null,
    manifestPath: null,
    schedulePath: null,
    rateProfileSummary: {
      profileName,
      profileClass: receipt.profileClass,
      realizedWindowMilliseconds: receipt.benchmarkDurationMilliseconds,
      realizedShortPacketByteRateBytesPerSecond: 0,
      realizedLongPacketByteRateBytesPerSecond: receipt.realizedWriteRateBytesPerSecond,
      targetFreeBytes: receipt.targetFreeBytes,
      freeSpaceBeforeBytes: receipt.freeSpaceBeforeBytes,
      freeSpaceAfterReserveBytes: receipt.freeSpaceAfterReserveBytes,
      freeSpaceAfterCleanupBytes: receipt.freeSpaceAfterCleanupBytes,
      firstFailedWriteStage: receipt.firstFailedWriteStage,
      partialArtifactCount: receipt.partialArtifactCount,
      recoveryOutcome: receipt.recoveryOutcome,
      writableByteBudget: receipt.writableByteBudget
    },
    storageProfileReceipt: receipt
  };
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

  const profileResults = parsed.profiles.map((profileName) =>
    allProfileDefinitions[profileName].runner === 'storage'
      ? runStorageProfile(parsed, profileName, attemptId, outputDirectory, deps)
      : runPacketProfile(parsed, profileName, attemptId, outputDirectory, deps)
  );

  const receiptSet = {
    schemaVersion: expectedReceiptSetSchema,
    generatedAtUtc: new Date().toISOString(),
    attemptId,
    outputDirectory,
    authoritativeOutcome: profileResults.every((profile) => profile.profileOutcome === 'authoritative')
      ? 'authoritative'
      : 'non-authoritative',
    governedProfileNames: parsed.profiles,
    profileResults,
    receiptSetPath: path.join(outputDirectory, 'windows-zero-copy-packet-harness-rate-profile-receipt-set.json')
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
  allProfileDefinitions,
  buildProfileConfig,
  defaultOutputRoot,
  defaultProfiles,
  expectedReceiptSetSchema,
  expectedProfileReceiptSchema,
  nonStorageProfileDefinitions,
  parseArgs,
  resolveAttemptId,
  resolveOutputDirectory,
  main,
  supportedProfiles
};
