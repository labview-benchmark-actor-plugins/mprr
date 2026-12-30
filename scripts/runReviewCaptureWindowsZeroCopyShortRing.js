#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const selfTestSurfaceScript = path.join(repoRoot, 'scripts', 'startReviewCaptureSelfTestSurface.js');
const packetHarnessGeneratorScript = path.join(
  repoRoot,
  'scripts',
  'runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js'
);
const projectPath = path.join(
  repoRoot,
  'tools',
  'review-capture-windows-zero-copy-ring',
  'ReviewCaptureWindowsZeroCopyRing.csproj'
);
const assemblyPath = path.join(
  repoRoot,
  'tools',
  'review-capture-windows-zero-copy-ring',
  'bin',
  'Debug',
  'net8.0-windows',
  'ReviewCaptureWindowsZeroCopyRing.dll'
);
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultMetadataPath =
  resolvePortableSelfTestSurfaceRoot('dual-packet-live-inputs', 'surface-metadata.json');
const defaultGroundTruthLedgerPath =
  resolvePortableSelfTestSurfaceRoot('dual-packet-live-inputs', 'ground-truth-ledger.json');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('windows-zero-copy-short-ring');

function usage() {
  return [
    'Usage: node scripts/runReviewCaptureWindowsZeroCopyShortRing.js [--surface-metadata-path <path>] [--ground-truth-ledger-path <path>] [--packet-harness-manifest-path <path>] [--input-provisioning-mode <generator-cli|legacy-compatibility>] [--payload-source-mode <generated-synthetic|prerecorded-playback>] [--payload-corpus-id <id>] [--payload-corpus-root <path>] [--profile-config-path <path>] [--rate-profile-id <id>] [--output-dir <path>] [--attempt-id <id>] [--scenario <id>] [--recovery-fixture-mode <none|mixed>] [--configured-capacity-bytes <n>] [--block-duration-milliseconds <n>] [--packet-count <n>] [--packet-spacing-milliseconds <n>] [--packet-payload-bytes <n>] [--persistence-delay-milliseconds <n>] [--persistence-hold-until-active-block-id <n>] [--pressure-harness-enabled] [--live-long-packet-pressure-enabled] [--long-packet-persistence-bytes-per-second <n>] [--json] [--help]',
    '',
    'Retain one Windows-hosted short-packet zero-copy ring proof with governed lifecycle scenarios, logical block descriptors, current-plus-next pinning, staged spool artifacts, persistence-journal receipts, recovery classification, replay-oriented action-log retention, and the governed dual-packet export bridge.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    surfaceMetadataPath: defaultMetadataPath,
    groundTruthLedgerPath: defaultGroundTruthLedgerPath,
    packetHarnessManifestPath: null,
    inputProvisioningMode: 'legacy-compatibility',
    payloadSourceMode: 'generated-synthetic',
    payloadCorpusId: 'generated-synthetic-v1',
    payloadCorpusRoot: null,
    profileConfigPath: null,
    rateProfileId: 'steady',
    outputDirectory: null,
    attemptId: null,
    scenarioId: 'warmup-current-plus-next',
    recoveryFixtureMode: 'none',
    configuredCapacityBytes: 58_000,
    blockDurationMilliseconds: 120,
    packetCount: 12,
    packetSpacingMilliseconds: 40,
    packetPayloadBytes: 6144,
    persistenceDelayMilliseconds: 0,
    persistenceHoldUntilActiveBlockId: -1,
    pressureHarnessEnabled: false,
    liveLongPacketPressureEnabled: false,
    longPacketPersistenceBytesPerSecond: 0
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requireValue = (flag) => {
      const candidate = argv[index + 1];
      if (!candidate || candidate.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${usage()}`);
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
    if (current === '--packet-harness-manifest-path') {
      parsed.packetHarnessManifestPath = path.resolve(requireValue('--packet-harness-manifest-path'));
      continue;
    }
    if (current === '--input-provisioning-mode') {
      parsed.inputProvisioningMode = requireValue('--input-provisioning-mode');
      continue;
    }
    if (current === '--payload-source-mode') {
      parsed.payloadSourceMode = requireValue('--payload-source-mode');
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
    if (current === '--output-dir') {
      parsed.outputDirectory = path.resolve(requireValue('--output-dir'));
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue('--attempt-id');
      continue;
    }
    if (current === '--scenario') {
      parsed.scenarioId = requireValue('--scenario');
      continue;
    }
    if (current === '--recovery-fixture-mode') {
      parsed.recoveryFixtureMode = requireValue('--recovery-fixture-mode');
      continue;
    }
    if (current === '--configured-capacity-bytes') {
      parsed.configuredCapacityBytes = Number.parseInt(requireValue('--configured-capacity-bytes'), 10);
      continue;
    }
    if (current === '--block-duration-milliseconds') {
      parsed.blockDurationMilliseconds = Number.parseInt(requireValue('--block-duration-milliseconds'), 10);
      continue;
    }
    if (current === '--packet-count') {
      parsed.packetCount = Number.parseInt(requireValue('--packet-count'), 10);
      continue;
    }
    if (current === '--packet-spacing-milliseconds') {
      parsed.packetSpacingMilliseconds = Number.parseInt(
        requireValue('--packet-spacing-milliseconds'),
        10
      );
      continue;
    }
    if (current === '--packet-payload-bytes') {
      parsed.packetPayloadBytes = Number.parseInt(requireValue('--packet-payload-bytes'), 10);
      continue;
    }
    if (current === '--persistence-delay-milliseconds') {
      parsed.persistenceDelayMilliseconds = Number.parseInt(
        requireValue('--persistence-delay-milliseconds'),
        10
      );
      continue;
    }
    if (current === '--persistence-hold-until-active-block-id') {
      parsed.persistenceHoldUntilActiveBlockId = Number.parseInt(
        requireValue('--persistence-hold-until-active-block-id'),
        10
      );
      continue;
    }
    if (current === '--pressure-harness-enabled') {
      parsed.pressureHarnessEnabled = true;
      continue;
    }
    if (current === '--live-long-packet-pressure-enabled') {
      parsed.liveLongPacketPressureEnabled = true;
      continue;
    }
    if (current === '--long-packet-persistence-bytes-per-second') {
      parsed.longPacketPersistenceBytesPerSecond = Number.parseInt(
        requireValue('--long-packet-persistence-bytes-per-second'),
        10
      );
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${usage()}`);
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

  return `mprr-windows-zero-copy-short-ring-${timestampForPath(date)}`;
}

function resolveOutputDirectory(parsed, attemptId) {
  if (parsed.outputDirectory) {
    return parsed.outputDirectory;
  }

  return path.join(defaultOutputRoot, attemptId);
}

function toWindowsPath(linuxPath, spawnImpl = spawnSync) {
  const result = spawnImpl('wslpath', ['-w', linuxPath], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || `Failed to translate ${linuxPath} to a Windows path.`);
  }

  const translated = String(result.stdout ?? '').trim();
  if (!translated) {
    throw new Error(`wslpath returned an empty translation for ${linuxPath}.`);
  }

  return translated;
}

function ensureSurfaceArtifacts(parsed, deps = {}) {
  const existsImpl = deps.existsImpl ?? fs.existsSync;
  const spawnImpl = deps.spawnImpl ?? spawnSync;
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

  return { launchedSurface: true };
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function stageProvidedHarnessInputs(packetHarnessManifestPath, harnessInputDirectory) {
  const manifest = readJson(packetHarnessManifestPath);
  const manifestDirectory = path.dirname(packetHarnessManifestPath);
  const schedulePath = path.resolve(manifestDirectory, manifest.plannedArtifacts.schedulePath);
  const sourceShortPath = path.resolve(manifestDirectory, manifest.plannedArtifacts.shortPacketSourcePath);
  const sourceLongPath = path.resolve(manifestDirectory, manifest.plannedArtifacts.longPacketSourcePath);
  const stagedManifestPath = path.join(harnessInputDirectory, path.basename(packetHarnessManifestPath));
  const stagedSchedulePath = path.join(harnessInputDirectory, path.basename(schedulePath));
  const stagedShortPath = path.join(harnessInputDirectory, path.basename(sourceShortPath));
  const stagedLongPath = path.join(harnessInputDirectory, path.basename(sourceLongPath));
  fs.mkdirSync(harnessInputDirectory, { recursive: true });
  fs.copyFileSync(packetHarnessManifestPath, stagedManifestPath);
  fs.copyFileSync(schedulePath, stagedSchedulePath);
  fs.copyFileSync(sourceShortPath, stagedShortPath);
  fs.copyFileSync(sourceLongPath, stagedLongPath);
  return {
    packetHarnessManifestPath: stagedManifestPath,
    provisioningMode: 'retained-harness-inputs'
  };
}

function buildLegacyCompatibilityPlan(parsed) {
  const scenarioMetadata = {
    'warmup-current-plus-next': {
      description: 'Legacy compatibility warm-up proof inputs.',
      triggerWindowClass: 'warmup',
      triggerPacketIndex: 1
    },
    'steady-state-current-plus-next': {
      description: 'Legacy compatibility steady-state proof inputs.',
      triggerWindowClass: 'steady-state',
      triggerPacketIndex: 7
    },
    'late-steady-state-current-plus-next': {
      description: 'Legacy compatibility late steady-state proof inputs.',
      triggerWindowClass: 'late-steady-state',
      triggerPacketIndex: 16
    },
    'boundary-crossing-current-plus-next': {
      description: 'Legacy compatibility boundary-crossing proof inputs.',
      triggerWindowClass: 'boundary-crossing',
      triggerPacketIndex: 8
    }
  }[parsed.scenarioId];

  if (!scenarioMetadata) {
    throw new Error(`Unsupported legacy compatibility scenario: ${parsed.scenarioId}.`);
  }

  if (parsed.packetCount <= scenarioMetadata.triggerPacketIndex) {
    throw new Error(
      `Legacy compatibility scenario ${parsed.scenarioId} requires packetCount > ${scenarioMetadata.triggerPacketIndex}, got ${parsed.packetCount}.`
    );
  }

  return {
    schemaVersion: 'mprr-windows-zero-copy-packet-harness-compatibility-plan-v1',
    scenarioId: parsed.scenarioId,
    description: scenarioMetadata.description,
    triggerWindowClass: scenarioMetadata.triggerWindowClass,
    framePlacements: Array.from({ length: parsed.packetCount }, (_, index) => ({
      blockId: Math.floor(index / 3),
      offsetMilliseconds: (index % 3) * parsed.packetSpacingMilliseconds,
      triggerEventId:
        index === scenarioMetadata.triggerPacketIndex ? `${parsed.scenarioId}-compat-trigger` : null,
      annotationPayloadBytes: parsed.packetPayloadBytes
    }))
  };
}

function preparePacketHarnessInputs(parsed, attemptId, outputDirectory, deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const harnessInputDirectory = path.join(outputDirectory, 'packet-harness-inputs');
  if (parsed.packetHarnessManifestPath) {
    return stageProvidedHarnessInputs(parsed.packetHarnessManifestPath, harnessInputDirectory);
  }

  if (!['generator-cli', 'legacy-compatibility'].includes(parsed.inputProvisioningMode)) {
    throw new Error(`Unsupported input provisioning mode: ${parsed.inputProvisioningMode}.`);
  }

  fs.mkdirSync(harnessInputDirectory, { recursive: true });
  const generatorArgs = [
    packetHarnessGeneratorScript,
    '--output-dir',
    harnessInputDirectory,
    '--attempt-id',
    `${attemptId}-packet-harness`,
    '--scenario',
    parsed.scenarioId,
    '--block-duration-milliseconds',
    String(parsed.blockDurationMilliseconds),
    '--payload-source-mode',
    parsed.payloadSourceMode,
    '--payload-corpus-id',
    parsed.payloadCorpusId,
    '--rate-profile-id',
    parsed.rateProfileId,
    '--json'
  ];

  if (parsed.payloadCorpusRoot) {
    generatorArgs.push('--payload-corpus-root', parsed.payloadCorpusRoot);
  }
  if (parsed.profileConfigPath) {
    generatorArgs.push('--profile-config-path', parsed.profileConfigPath);
  }

  if (parsed.inputProvisioningMode === 'legacy-compatibility') {
    const compatibilityPlanPath = path.join(harnessInputDirectory, 'compatibility-plan.json');
    writeJson(compatibilityPlanPath, buildLegacyCompatibilityPlan(parsed));
    generatorArgs.push('--compatibility-plan-path', compatibilityPlanPath);
  }

  const result = spawnImpl('node', generatorArgs, {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(
      stderr || stdout || 'Failed to provision packet-harness inputs for the Windows zero-copy proof.'
    );
  }

  const receiptSet = JSON.parse(String(result.stdout ?? '').trim());
  const scenarioResults = Array.isArray(receiptSet.scenarioResults) ? receiptSet.scenarioResults : [];
  if (scenarioResults.length !== 1) {
    throw new Error(
      `Expected exactly one packet-harness scenario result for ${parsed.scenarioId}, found ${scenarioResults.length}.`
    );
  }

  const scenarioResult = scenarioResults[0];
  return {
    packetHarnessManifestPath: path.join(
      String(scenarioResult.outputDirectory),
      String(scenarioResult.manifestPath)
    ),
    provisioningMode: parsed.inputProvisioningMode
  };
}

function buildExecutable(spawnImpl = spawnSync, existsImpl = fs.existsSync) {
  const result = spawnImpl('dotnet', ['build', projectPath, '-nologo'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to build the Windows zero-copy short-ring proof tool.');
  }

  if (!existsImpl(assemblyPath)) {
    throw new Error(`The Windows zero-copy short-ring build did not retain ${assemblyPath}.`);
  }

  return assemblyPath;
}

function buildRunCommand(windowsAssemblyPath, windowsArgs) {
  const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
  return `& dotnet ${[quote(windowsAssemblyPath), ...windowsArgs.map(quote)].join(' ')}`;
}

function normalizeProofSummary(rawSummary) {
  return {
    attemptId: rawSummary.AttemptId,
    authoritativeOutcome: rawSummary.AuthoritativeOutcome,
    outputDirectory: rawSummary.OutputDirectory,
    scenarioId: rawSummary.ScenarioId,
    streamId: rawSummary.StreamId,
    topology: rawSummary.Topology,
    mappingMode: rawSummary.MappingMode,
    wrapObserved: Boolean(rawSummary.WrapObserved),
    producerWaitObserved: Boolean(rawSummary.ProducerWaitObserved),
    consumerWaitObserved: Boolean(rawSummary.ConsumerWaitObserved),
    steadyStateReached: Boolean(rawSummary.SteadyStateReached),
    rolloverCount: Number(rawSummary.RolloverCount ?? 0),
    boundaryTriggerPlacementObserved: Boolean(rawSummary.BoundaryTriggerPlacementObserved),
    configPath: rawSummary.ConfigPath,
    blockClockSummaryPath: rawSummary.BlockClockSummaryPath,
    blockJournalPath: rawSummary.BlockJournalPath,
    eventWindowJournalPath: rawSummary.EventWindowJournalPath,
    persistenceJournalPath: rawSummary.PersistenceJournalPath,
    actionLogPath: rawSummary.ActionLogPath,
    persistedRangeIndexPath: rawSummary.PersistedRangeIndexPath,
    pressureJournalPath: rawSummary.PressureJournalPath,
    pressureClassificationPath: rawSummary.PressureClassificationPath,
    recoveryClassificationPath: rawSummary.RecoveryClassificationPath,
    sourceShortPacketPath: rawSummary.SourceShortPacketPath,
    packetHarnessSummary: rawSummary.PacketHarnessSummary ?? null,
    pressureSummary: rawSummary.PressureSummary ?? null,
    recoveryClassificationSummary: rawSummary.RecoveryClassificationSummary ?? null,
    dualPacketBridgeSummary: rawSummary.DualPacketBridgeSummary ?? null,
    blockArtifactPaths: Array.isArray(rawSummary.BlockArtifactPaths)
      ? rawSummary.BlockArtifactPaths
      : []
  };
}

function runWindowsProof(parsed, attemptId, outputDirectory, deps = {}) {
  const buildExecutableImpl = deps.buildExecutableImpl ?? buildExecutable;
  const toWindowsPathImpl = deps.toWindowsPathImpl ?? ((linuxPath) => toWindowsPath(linuxPath, deps.spawnImpl));
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const builtAssemblyPath = buildExecutableImpl();
  const packetHarnessInputs = (deps.preparePacketHarnessInputsImpl ?? preparePacketHarnessInputs)(
    parsed,
    attemptId,
    outputDirectory,
    deps
  );

  const windowsAssemblyPath = toWindowsPathImpl(builtAssemblyPath);
  const windowsSurfaceMetadataPath = toWindowsPathImpl(parsed.surfaceMetadataPath);
  const windowsGroundTruthLedgerPath = toWindowsPathImpl(parsed.groundTruthLedgerPath);
  const windowsPacketHarnessManifestPath = toWindowsPathImpl(packetHarnessInputs.packetHarnessManifestPath);
  const windowsOutputDirectory = toWindowsPathImpl(outputDirectory);
  const windowsArgs = [
    '--surface-metadata-path',
    windowsSurfaceMetadataPath,
    '--ground-truth-ledger-path',
    windowsGroundTruthLedgerPath,
    '--packet-harness-manifest-path',
    windowsPacketHarnessManifestPath,
    '--output-dir',
    windowsOutputDirectory,
    '--attempt-id',
    attemptId,
    '--recovery-fixture-mode',
    parsed.recoveryFixtureMode,
    '--configured-capacity-bytes',
    String(parsed.configuredCapacityBytes),
    '--persistence-delay-milliseconds',
    String(parsed.persistenceDelayMilliseconds),
    '--persistence-hold-until-active-block-id',
    String(parsed.persistenceHoldUntilActiveBlockId)
  ];
  if (parsed.pressureHarnessEnabled) {
    windowsArgs.push('--pressure-harness-enabled');
  }
  if (parsed.liveLongPacketPressureEnabled) {
    windowsArgs.push('--live-long-packet-pressure-enabled');
  }
  if (parsed.longPacketPersistenceBytesPerSecond > 0) {
    windowsArgs.push(
      '--long-packet-persistence-bytes-per-second',
      String(parsed.longPacketPersistenceBytesPerSecond)
    );
  }
  const command = buildRunCommand(windowsAssemblyPath, windowsArgs);

  const result = spawnImpl(
    'powershell.exe',
    ['-NoProfile', '-Command', command],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(
      stderr || stdout || 'Failed to retain the Windows zero-copy short-ring proof.'
    );
  }

  return {
    ...normalizeProofSummary(JSON.parse(String(result.stdout ?? '').trim())),
    packetHarnessProvisioningMode: packetHarnessInputs.provisioningMode
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ?? parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${usage()}\n`);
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
  const proofSummary = (deps.runWindowsProofImpl ?? runWindowsProof)(
    parsed,
    attemptId,
    outputDirectory,
    deps
  );
  const payload = {
    attemptId,
    outputDirectory,
    surfaceArtifactsRefreshed: Boolean(surfaceResult.launchedSurface),
    ...proofSummary
  };

  (deps.stdout ?? process.stdout).write(`${JSON.stringify(payload, null, 2)}\n`);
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
  assemblyPath,
  buildExecutable,
  buildRunCommand,
  defaultGroundTruthLedgerPath,
  defaultMetadataPath,
  defaultOutputRoot,
  ensureSurfaceArtifacts,
  main,
  parseArgs,
  preparePacketHarnessInputs,
  projectPath,
  resolveAttemptId,
  resolveOutputDirectory,
  normalizeProofSummary,
  runWindowsProof,
  toWindowsPath
};
