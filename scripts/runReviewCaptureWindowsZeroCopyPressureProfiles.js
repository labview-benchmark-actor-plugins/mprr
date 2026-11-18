#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const shortRing = require('./runReviewCaptureWindowsZeroCopyShortRing.js');

const expectedReceiptSetSchema = 'mprr-windows-zero-copy-pressure-receipt-set-v1';
const expectedProfileReceiptSchema = 'mprr-windows-zero-copy-pressure-profile-receipt-v1';
const expectedPressureClassificationSchema = 'mprr-windows-zero-copy-pressure-classification-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('windows-zero-copy-pressure-profiles');

const profileDefinitions = {
  'overflow-pressure': {
    profileName: 'overflow-pressure',
    profileClass: 'admission-control',
    configuredCapacityBytes: 58_000,
    blockDurationMilliseconds: 120,
    packetCount: 12,
    packetSpacingMilliseconds: 40,
    packetPayloadBytes: 8_192,
    expectedBlockingReason: 'admission-control-blocked'
  },
  'reclaim-pressure': {
    profileName: 'reclaim-pressure',
    profileClass: 'runtime-reclaim-pressure',
    configuredCapacityBytes: 58_000,
    blockDurationMilliseconds: 120,
    packetCount: 24,
    packetSpacingMilliseconds: 40,
    packetPayloadBytes: 6_144,
    persistenceHoldUntilActiveBlockId: 5,
    scenarioId: 'steady-state-current-plus-next'
  },
  'live-long-pressure': {
    profileName: 'live-long-pressure',
    profileClass: 'runtime-live-long-pressure',
    inputProvisioningMode: 'legacy-compatibility',
    configuredCapacityBytes: 58_000,
    blockDurationMilliseconds: 120,
    packetCount: 24,
    packetSpacingMilliseconds: 40,
    packetPayloadBytes: 6_144,
    scenarioId: 'late-steady-state-current-plus-next',
    harnessRateProfileConfig: {
      schemaVersion: 'mprr-windows-zero-copy-packet-harness-rate-profile-v1',
      profileName: 'live-long-pressure',
      profileClass: 'packet-rate-live-long-pressure',
      description:
        'Governed 24-frame legacy-compatibility workload with oversized long-packet payloads for live lag classification.',
      payloadPaddingBytes: 262144,
      timingAdjustmentsMilliseconds: Array.from({ length: 24 }, () => 0)
    },
    liveLongPacketPressureEnabled: true,
    longPacketPersistenceBytesPerSecond: 500_000
  },
  'crash-recovery': {
    profileName: 'crash-recovery',
    profileClass: 'recovery-classification',
    configuredCapacityBytes: 58_000,
    blockDurationMilliseconds: 120,
    packetCount: 12,
    packetSpacingMilliseconds: 40,
    packetPayloadBytes: 6_144,
    recoveryFixtureMode: 'mixed',
    scenarioId: 'warmup-current-plus-next'
  }
};

const supportedProfiles = Object.keys(profileDefinitions);

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureWindowsZeroCopyPressureProfiles.js [--surface-metadata-path <path>] [--ground-truth-ledger-path <path>] [--output-dir <path>] [--attempt-id <id>] [--profile <name>] [--json] [--help]',
    '',
    'Retain Windows zero-copy overflow-pressure, reclaim-pressure, live-long-pressure, and crash-recovery profile receipts plus one authoritative receipt set.',
    '',
    `Supported profiles: ${supportedProfiles.join(', ')}, all`
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    surfaceMetadataPath: shortRing.defaultMetadataPath,
    groundTruthLedgerPath: shortRing.defaultGroundTruthLedgerPath,
    outputDirectory: null,
    attemptId: null,
    profiles: []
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
    if (current === '--profile') {
      const profileName = requireValue('--profile');
      if (profileName === 'all') {
        parsed.profiles = [...supportedProfiles];
        continue;
      }

      if (!profileDefinitions[profileName]) {
        throw new Error(`Unsupported profile: ${profileName}.\n\n${getUsage()}`);
      }

      if (!parsed.profiles.includes(profileName)) {
        parsed.profiles.push(profileName);
      }
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (parsed.profiles.length === 0) {
    parsed.profiles = [...supportedProfiles];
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

  return `mprr-windows-zero-copy-pressure-${timestampForPath(date)}`;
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

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function runShortRingProfile(parsed, profile, rootAttemptId, outputDirectory, deps = {}) {
  const attemptId = `${rootAttemptId}-${profile.profileName}`;
  const profileOutputDirectory = path.join(outputDirectory, profile.profileName);
  fs.mkdirSync(profileOutputDirectory, { recursive: true });
  let profileConfigPath = null;

  if (profile.harnessRateProfileConfig) {
    profileConfigPath = path.join(profileOutputDirectory, 'rate-profile-config.json');
    writeJson(profileConfigPath, profile.harnessRateProfileConfig);
  }

  const profileArgs = {
    helpRequested: false,
    json: false,
    surfaceMetadataPath: parsed.surfaceMetadataPath,
    groundTruthLedgerPath: parsed.groundTruthLedgerPath,
    packetHarnessManifestPath: null,
    inputProvisioningMode: profile.inputProvisioningMode ?? 'legacy-compatibility',
    payloadSourceMode: 'generated-synthetic',
    payloadCorpusId: 'generated-synthetic-v1',
    payloadCorpusRoot: null,
    profileConfigPath,
    rateProfileId: profile.harnessRateProfileConfig?.profileName ?? 'steady',
    outputDirectory: profileOutputDirectory,
    attemptId,
    scenarioId: profile.scenarioId ?? 'warmup-current-plus-next',
    recoveryFixtureMode: profile.recoveryFixtureMode ?? 'none',
    configuredCapacityBytes: profile.configuredCapacityBytes,
    blockDurationMilliseconds: profile.blockDurationMilliseconds,
    packetCount: profile.packetCount,
    packetSpacingMilliseconds: profile.packetSpacingMilliseconds,
    packetPayloadBytes: profile.packetPayloadBytes,
    persistenceDelayMilliseconds: profile.persistenceDelayMilliseconds ?? 0,
    persistenceHoldUntilActiveBlockId: profile.persistenceHoldUntilActiveBlockId ?? -1,
    pressureHarnessEnabled: true,
    liveLongPacketPressureEnabled: Boolean(profile.liveLongPacketPressureEnabled),
    longPacketPersistenceBytesPerSecond: profile.longPacketPersistenceBytesPerSecond ?? 0
  };

  try {
    const summary = (deps.runWindowsProofImpl ?? shortRing.runWindowsProof)(
      profileArgs,
      attemptId,
      profileOutputDirectory,
      deps
    );
    return {
      attemptId,
      outputDirectory: profileOutputDirectory,
      summary
    };
  } catch (error) {
    return {
      attemptId,
      outputDirectory: profileOutputDirectory,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

function evaluateProfile(parsed, profileName, rootAttemptId, outputDirectory, deps = {}) {
  const profile = profileDefinitions[profileName];
  const run = runShortRingProfile(parsed, profile, rootAttemptId, outputDirectory, deps);

  if (profileName === 'overflow-pressure') {
    const blocked = typeof run.error === 'string' && run.error.includes(profile.expectedBlockingReason);
    return {
      schemaVersion: expectedProfileReceiptSchema,
      generatedAtUtc: new Date().toISOString(),
      profileName,
      profileClass: profile.profileClass,
      attemptId: run.attemptId,
      outputDirectory: run.outputDirectory,
      runAuthorityStatus: 'blocked-before-capture',
      profileOutcome: blocked ? 'authoritative' : 'non-authoritative',
      profileExpectationSatisfied: blocked,
      blockingReason: blocked ? profile.expectedBlockingReason : run.error ?? 'unexpected-success',
      shortRingReceiptPath: null,
      pressureClassificationPath: null,
      recoveryClassificationPath: null
    };
  }

  if (run.error) {
    return {
      schemaVersion: expectedProfileReceiptSchema,
      generatedAtUtc: new Date().toISOString(),
      profileName,
      profileClass: profile.profileClass,
      attemptId: run.attemptId,
      outputDirectory: run.outputDirectory,
      runAuthorityStatus: 'failed',
      profileOutcome: 'non-authoritative',
      profileExpectationSatisfied: false,
      blockingReason: run.error,
      shortRingReceiptPath: null,
      pressureClassificationPath: null,
      recoveryClassificationPath: null
    };
  }

  const shortRingReceiptPath = path.join(run.outputDirectory, 'windows-zero-copy-short-ring-receipt.json');
  const receipt = readJson(shortRingReceiptPath);

  if (profileName === 'reclaim-pressure') {
    const pressureClassificationPath = path.join(
      run.outputDirectory,
      String(run.summary.pressureClassificationPath)
    );
    const pressureClassification = readJson(pressureClassificationPath);
    const expectationSatisfied =
      receipt.AuthoritativeOutcome === 'non-authoritative' &&
      pressureClassification.SchemaVersion === expectedPressureClassificationSchema &&
      pressureClassification.ReclaimPressureObserved === true &&
      pressureClassification.ProducerBlockedUnderPressure === true &&
      pressureClassification.ShortPacketContinuityStatus === 'protected-via-producer-wait' &&
      pressureClassification.LongPacketPressureDisposition === 'deferred-before-short-overwrite' &&
      pressureClassification.RecommendedRunAuthorityStatus === 'non-authoritative';

    return {
      schemaVersion: expectedProfileReceiptSchema,
      generatedAtUtc: new Date().toISOString(),
      profileName,
      profileClass: profile.profileClass,
      attemptId: run.attemptId,
      outputDirectory: run.outputDirectory,
      runAuthorityStatus: String(receipt.AuthoritativeOutcome),
      profileOutcome: expectationSatisfied ? 'authoritative' : 'non-authoritative',
      profileExpectationSatisfied: expectationSatisfied,
      blockingReason: expectationSatisfied ? null : 'unexpected-reclaim-pressure-classification',
      shortRingReceiptPath: path.relative(outputDirectory, shortRingReceiptPath).replace(/\\/g, '/'),
      pressureClassificationPath: path.relative(outputDirectory, pressureClassificationPath).replace(/\\/g, '/'),
      recoveryClassificationPath: path
        .relative(outputDirectory, path.join(run.outputDirectory, String(run.summary.recoveryClassificationPath)))
        .replace(/\\/g, '/')
    };
  }

  if (profileName === 'live-long-pressure') {
    const pressureClassificationPath = path.join(
      run.outputDirectory,
      String(run.summary.pressureClassificationPath)
    );
    const pressureClassification = readJson(pressureClassificationPath);
    const expectationSatisfied =
      receipt.AuthoritativeOutcome === 'non-authoritative' &&
      pressureClassification.SchemaVersion === expectedPressureClassificationSchema &&
      pressureClassification.ReclaimPressureObserved === true &&
      pressureClassification.ProducerBlockedUnderPressure === true &&
      pressureClassification.ShortPacketContinuityStatus === 'protected-via-producer-wait' &&
      pressureClassification.LongPacketLagObserved === true &&
      pressureClassification.LongPacketPressureDisposition === 'incomplete-before-short-overwrite' &&
      pressureClassification.PinnedShortOverwritePrevented === true &&
      Array.isArray(pressureClassification.LongPacketIncompleteBlockIds) &&
      pressureClassification.LongPacketIncompleteBlockIds.length > 0 &&
      Array.isArray(pressureClassification.LongPacketLiveBlockPaths) &&
      pressureClassification.LongPacketLiveBlockPaths.length > 0 &&
      pressureClassification.RecommendedRunAuthorityStatus === 'non-authoritative';

    return {
      schemaVersion: expectedProfileReceiptSchema,
      generatedAtUtc: new Date().toISOString(),
      profileName,
      profileClass: profile.profileClass,
      attemptId: run.attemptId,
      outputDirectory: run.outputDirectory,
      runAuthorityStatus: String(receipt.AuthoritativeOutcome),
      profileOutcome: expectationSatisfied ? 'authoritative' : 'non-authoritative',
      profileExpectationSatisfied: expectationSatisfied,
      blockingReason: expectationSatisfied ? null : 'unexpected-live-long-pressure-classification',
      shortRingReceiptPath: path.relative(outputDirectory, shortRingReceiptPath).replace(/\\/g, '/'),
      pressureClassificationPath: path.relative(outputDirectory, pressureClassificationPath).replace(/\\/g, '/'),
      recoveryClassificationPath: path
        .relative(outputDirectory, path.join(run.outputDirectory, String(run.summary.recoveryClassificationPath)))
        .replace(/\\/g, '/')
    };
  }

  const recoveryClassificationPath = path.join(
    run.outputDirectory,
    String(run.summary.recoveryClassificationPath)
  );
  const recoveryClassification = readJson(recoveryClassificationPath);
  const expectationSatisfied =
    recoveryClassification.AuthoritativeOutcome === 'authoritative' &&
    Number(recoveryClassification.CompleteArtifactCount ?? 0) === 2 &&
    Number(recoveryClassification.IncompleteArtifactCount ?? 0) === 1 &&
    Number(recoveryClassification.OrphanedArtifactCount ?? 0) === 1;

  return {
    schemaVersion: expectedProfileReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    profileName,
    profileClass: profile.profileClass,
    attemptId: run.attemptId,
    outputDirectory: run.outputDirectory,
    runAuthorityStatus: String(receipt.AuthoritativeOutcome),
    profileOutcome: expectationSatisfied ? 'authoritative' : 'non-authoritative',
    profileExpectationSatisfied: expectationSatisfied,
    blockingReason: expectationSatisfied ? null : 'unexpected-crash-recovery-classification',
    shortRingReceiptPath: path.relative(outputDirectory, shortRingReceiptPath).replace(/\\/g, '/'),
    pressureClassificationPath: null,
    recoveryClassificationPath: path.relative(outputDirectory, recoveryClassificationPath).replace(/\\/g, '/')
  };
}

function runPressureProfiles(options, deps = {}) {
  const attemptId = resolveAttemptId(options);
  const outputDirectory = resolveOutputDirectory(options, attemptId);
  fs.mkdirSync(outputDirectory, { recursive: true });
  const surfaceResult = (deps.ensureSurfaceArtifactsImpl ?? shortRing.ensureSurfaceArtifacts)(
    {
      surfaceMetadataPath: options.surfaceMetadataPath,
      groundTruthLedgerPath: options.groundTruthLedgerPath
    },
    deps
  );

  const profileResults = options.profiles.map((profileName) =>
    evaluateProfile(options, profileName, attemptId, outputDirectory, deps)
  );
  const authoritativeOutcome = profileResults.every(
    (profileResult) => profileResult.profileOutcome === 'authoritative'
  )
    ? 'authoritative'
    : 'non-authoritative';

  const receipt = {
    schemaVersion: expectedReceiptSetSchema,
    generatedAtUtc: new Date().toISOString(),
    attemptId,
    outputDirectory,
    authoritativeOutcome,
    surfaceArtifactsRefreshed: Boolean(surfaceResult.launchedSurface),
    executedProfileCount: profileResults.length,
    profilesExecuted: options.profiles,
    profileResults
  };
  const receiptPath = path.join(outputDirectory, 'windows-zero-copy-pressure-receipt-set.json');
  writeJson(receiptPath, receipt);
  return {
    ...receipt,
    receiptPath
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ?? parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const receipt = (deps.runPressureProfilesImpl ?? runPressureProfiles)(parsed, deps);
  (deps.stdout ?? process.stdout).write(
    `${JSON.stringify(receipt, null, 2)}\n`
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
  defaultOutputRoot,
  expectedPressureClassificationSchema,
  expectedProfileReceiptSchema,
  expectedReceiptSetSchema,
  getUsage,
  main,
  parseArgs,
  profileDefinitions,
  runPressureProfiles,
  supportedProfiles
};
