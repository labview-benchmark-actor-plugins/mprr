#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { captureWindowsHostSetupProfile } = require('./captureWindowsHostSetupProfile.js');
const { runSyntheticVmReplayProof } = require('./runSyntheticVmReplayProof.js');
const { runHostGovernedReplayController } = require('./runHostGovernedReplayController.js');
const { loadFixtureProfile, summarizeFixtureProfile } = require('./loadFixtureProfile.js');

const defaultVmProfile = 'ubuntu-24.04-lts-desktop-amd64';
const defaultMode = 'dry-run';
const defaultCountdownSeconds = 5;
const attemptReceiptFileName = 'windows-host-primary-monitor-replay-attempt.json';

function usage() {
  return [
    'Usage:',
    '  node scripts/runWindowsHostPrimaryMonitorReplayAttempt.js --attempt-id <id> (--fixture-manifest <path> | --segment <path> | --synthetic-proof-receipt <path>) [--fixture-profile <path>] [--output-root <path>] [--mode <dry-run|execute>] [--countdown-seconds <integer>] [--stop-file <path>] [--primary-monitor-bounds-json <json>] [--source-monitor-bounds-json <json>] [--target-monitor-index <integer> | --target-monitor-bounds-json <json>] [--vm-profile <id>] [--vm-name <name>] [--json]',
    '',
    'Retain one attempt-scoped Windows host replay receipt that captures setup-profile evidence, source replay lineage, and the host-governed actuator outcome.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'windows-host-primary-monitor-replay-attempt')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'windows-host-primary-monitor-replay-attempt';
}

function formatUtcPathTimestamp(now) {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'z')
    .replace('T', '-');
}

function parseInteger(flag, value) {
  const numeric = Number.parseInt(requireValue(flag, value), 10);
  if (!Number.isInteger(numeric)) {
    throw new Error(`${flag} requires one integer value.`);
  }

  return numeric;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    attemptId: null,
    fixtureManifestPath: null,
    segmentPath: null,
    syntheticProofReceiptPath: null,
    fixtureProfilePath: null,
    outputRoot: null,
    mode: defaultMode,
    countdownSeconds: defaultCountdownSeconds,
    stopFilePath: null,
    primaryMonitorBoundsJson: null,
    sourceMonitorBoundsJson: null,
    targetMonitorBoundsJson: null,
    targetMonitorIndex: null,
    vmProfile: null,
    vmName: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (argument === '--json') {
      parsed.json = true;
      continue;
    }
    if (argument === '--attempt-id') {
      parsed.attemptId = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--fixture-manifest') {
      parsed.fixtureManifestPath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--segment') {
      parsed.segmentPath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--synthetic-proof-receipt') {
      parsed.syntheticProofReceiptPath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--fixture-profile') {
      parsed.fixtureProfilePath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--output-root') {
      parsed.outputRoot = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--mode') {
      parsed.mode = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--countdown-seconds') {
      parsed.countdownSeconds = parseInteger(argument, argv[++index]);
      continue;
    }
    if (argument === '--stop-file') {
      parsed.stopFilePath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--primary-monitor-bounds-json') {
      parsed.primaryMonitorBoundsJson = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--source-monitor-bounds-json') {
      parsed.sourceMonitorBoundsJson = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--target-monitor-bounds-json') {
      parsed.targetMonitorBoundsJson = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--target-monitor-index') {
      parsed.targetMonitorIndex = parseInteger(argument, argv[++index]);
      continue;
    }
    if (argument === '--vm-profile') {
      parsed.vmProfile = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--vm-name') {
      parsed.vmName = requireValue(argument, argv[++index]);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  const sourceCount = [
    parsed.fixtureManifestPath,
    parsed.segmentPath,
    parsed.syntheticProofReceiptPath
  ].filter(Boolean).length;

  if (!parsed.helpRequested && !parsed.attemptId) {
    throw new Error(`Windows host replay attempt requires --attempt-id.\n\n${usage()}`);
  }
  if (!parsed.helpRequested && sourceCount !== 1) {
    throw new Error(
      `Windows host replay attempt requires exactly one of --fixture-manifest, --segment, or --synthetic-proof-receipt.\n\n${usage()}`
    );
  }
  if (!parsed.helpRequested && parsed.mode !== 'dry-run' && parsed.mode !== 'execute') {
    throw new Error(`Unsupported --mode value: ${parsed.mode}. Expected dry-run or execute.`);
  }
  if (!parsed.helpRequested && parsed.mode === 'execute' && parsed.countdownSeconds < 3) {
    throw new Error('Windows host replay attempt requires --countdown-seconds >= 3 in execute mode.');
  }

  return parsed;
}

function buildAttemptOutputDirectory(outputRoot, attemptId, now = new Date()) {
  const stamp = formatUtcPathTimestamp(now);
  let candidate = path.join(outputRoot, sanitizePathSegment(attemptId), `host-replay-attempt-${stamp}`);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    counter += 1;
    candidate = path.join(
      outputRoot,
      sanitizePathSegment(attemptId),
      `host-replay-attempt-${stamp}-r${counter}`
    );
  }

  return candidate;
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadFixtureProfileImpl = deps.loadFixtureProfileImpl ?? loadFixtureProfile;
  const fixtureProfile = loadFixtureProfileImpl(parsed.fixtureProfilePath, deps);
  const outputRoot = parsed.outputRoot ?? fixtureProfile.replay.windowsHostReplayAttemptRoot;
  const outputDirectory = buildAttemptOutputDirectory(outputRoot, parsed.attemptId, now);
  const stopFilePath = parsed.stopFilePath ?? path.join(outputDirectory, 'stop-request.json');

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    attemptId: parsed.attemptId,
    fixtureManifestPath: parsed.fixtureManifestPath,
    segmentPath: parsed.segmentPath,
    syntheticProofReceiptPath: parsed.syntheticProofReceiptPath,
    fixtureProfilePath: fixtureProfile.profilePath,
    fixtureProfile,
    outputRoot,
    outputDirectory,
    mode: parsed.mode ?? defaultMode,
    countdownSeconds: parsed.countdownSeconds ?? defaultCountdownSeconds,
    stopFilePath,
    primaryMonitorBoundsJson: parsed.primaryMonitorBoundsJson,
    sourceMonitorBoundsJson: parsed.sourceMonitorBoundsJson,
    targetMonitorBoundsJson: parsed.targetMonitorBoundsJson,
    targetMonitorIndex: parsed.targetMonitorIndex,
    vmProfile: parsed.vmProfile,
    vmName: parsed.vmName
  };
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJsonFile(filePath, deps = {}) {
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')));
}

function materializeSyntheticProof(options, deps = {}) {
  if (options.syntheticProofReceiptPath) {
    const proofReceipt = readJsonFile(options.syntheticProofReceiptPath, deps);
    return {
      sourceSelection: 'synthetic-proof-receipt',
      syntheticProofReceiptPath: options.syntheticProofReceiptPath,
      proofReceipt,
      generatedSyntheticProof: false
    };
  }

  const runSyntheticVmReplayProofImpl = deps.runSyntheticVmReplayProofImpl ?? runSyntheticVmReplayProof;
  const proofOutputDirectory = path.join(options.outputDirectory, 'synthetic-proof');
  const proofReceipt = runSyntheticVmReplayProofImpl(
    {
      fixtureManifestPath: options.fixtureManifestPath,
      segmentPath: options.segmentPath,
      fixtureProfilePath: options.fixtureProfilePath,
      outputDir: proofOutputDirectory,
      vmProfile: options.vmProfile ?? defaultVmProfile,
      vmName: options.vmName ?? undefined
    },
    deps
  );

  return {
    sourceSelection: options.fixtureManifestPath ? 'fixture-manifest' : 'segment',
    syntheticProofReceiptPath: proofReceipt.files.receiptPath,
    proofReceipt,
    generatedSyntheticProof: true
  };
}

function runWindowsHostPrimaryMonitorReplayAttempt(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  mkdirSyncImpl(options.outputDirectory, { recursive: true });

  if (options.mode === 'execute' && existsSyncImpl(options.stopFilePath)) {
    throw new Error(
      `Windows host replay attempt requires a non-existent stop file path before execute mode starts: ${options.stopFilePath}`
    );
  }

  const setupProfilePath = path.join(options.outputDirectory, 'setup-profile.json');
  const captureWindowsHostSetupProfileImpl =
    deps.captureWindowsHostSetupProfileImpl ?? captureWindowsHostSetupProfile;
  const hostSetupProfile = captureWindowsHostSetupProfileImpl(
    {
      outputPath: setupProfilePath,
      pathRoles: {
        fixtureArtifactRoot: options.fixtureProfile.artifactRoots.linuxArtifactRoot,
        fixtureVmReviewCaptureRoot: options.fixtureProfile.artifactRoots.vmReviewCaptureRoot,
        replayAttemptArtifactRoot: options.outputRoot,
        replayAttemptOutputDirectory: options.outputDirectory,
        replayAttemptStopFilePath: options.stopFilePath
      }
    },
    deps
  );

  const syntheticProof = materializeSyntheticProof(options, deps);
  const runHostGovernedReplayControllerImpl =
    deps.runHostGovernedReplayControllerImpl ?? runHostGovernedReplayController;
  const controllerReceipt = runHostGovernedReplayControllerImpl(
    {
      syntheticProofReceiptPath: syntheticProof.syntheticProofReceiptPath,
      sink: 'windows-host-primary-monitor-actuator',
      fixtureProfilePath: options.fixtureProfilePath,
      outputDir: path.join(options.outputDirectory, 'host-governed-controller'),
      primaryMonitorBoundsJson: options.primaryMonitorBoundsJson,
      sourceMonitorBoundsJson: options.sourceMonitorBoundsJson,
      targetMonitorBoundsJson: options.targetMonitorBoundsJson,
      targetMonitorIndex: options.targetMonitorIndex,
      mode: options.mode,
      countdownSeconds: options.countdownSeconds,
      stopFilePath: options.stopFilePath
    },
    deps
  );

  const actuatorReceipt = readJsonFile(controllerReceipt.files.sinkReceiptPath, deps);
  const receiptPath = path.join(options.outputDirectory, attemptReceiptFileName);
  const attemptReceipt = {
    schemaVersion: 'windows-host-primary-monitor-replay-attempt-v1',
    attemptId: options.attemptId,
    attemptSurfaceId: 'windows-host-primary-monitor-replay-attempt',
    completedAt: (deps.now ?? new Date()).toISOString(),
    mode: options.mode,
    sourceSelection: syntheticProof.sourceSelection,
    outputDirectory: options.outputDirectory,
    fixture: summarizeFixtureProfile(options.fixtureProfile),
    files: {
      receiptPath,
      setupProfilePath,
      syntheticProofReceiptPath: syntheticProof.syntheticProofReceiptPath,
      controllerReceiptPath: controllerReceipt.files.receiptPath,
      actuatorReceiptPath: controllerReceipt.files.sinkReceiptPath,
      stopFilePath: options.stopFilePath
    },
    source: {
      generatedSyntheticProof: syntheticProof.generatedSyntheticProof,
      fixtureManifestPath: options.fixtureManifestPath,
      segmentPath: options.segmentPath,
      syntheticProofReceiptPath: syntheticProof.syntheticProofReceiptPath,
      vmProfileId: syntheticProof.proofReceipt.vmProfileId ?? null,
      vmName: syntheticProof.proofReceipt.vmName ?? null,
      transportSchemaId: syntheticProof.proofReceipt.transportSchemaId ?? null,
      logicalTimelineKind: syntheticProof.proofReceipt.logicalTimelineKind ?? null
    },
    hostSetupProfile,
    replay: {
      segmentCount: syntheticProof.proofReceipt.segmentCount ?? null,
      actionCount: controllerReceipt.actionCount,
      firstPacketSequence: controllerReceipt.firstPacketSequence,
      lastPacketSequence: controllerReceipt.lastPacketSequence,
      firstLogicalReplayTimestamp: controllerReceipt.firstLogicalReplayTimestamp,
      lastLogicalReplayTimestamp: controllerReceipt.lastLogicalReplayTimestamp,
      replayViewCounts: syntheticProof.proofReceipt.replayViewCounts ?? null,
      actionsByKind: controllerReceipt.actionsByKind,
      actionsByDispatchKind: controllerReceipt.actionsByDispatchKind
    },
    delivery: controllerReceipt.delivery,
    safetyGate: actuatorReceipt.safetyGate ?? null,
    execution: {
      outcome: actuatorReceipt.execution?.outcome ?? (options.mode === 'dry-run' ? 'dry-run' : 'unknown'),
      controllerKind: controllerReceipt.controllerKind,
      sinkId: controllerReceipt.sinkId,
      sinkReceiptSchemaVersion: controllerReceipt.sinkReceiptSchemaVersion,
      actualInputInjected: controllerReceipt.delivery?.actualInputInjected ?? false,
      executedActuationCount: actuatorReceipt.execution?.executedActuationCount ?? 0,
      markerOnlyActionCount: actuatorReceipt.execution?.markerOnlyActionCount ?? 0
    }
  };

  writeJson(receiptPath, attemptReceipt, deps);
  return attemptReceipt;
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }

  return [
    `Windows host replay attempt ready for ${receipt.attemptId}`,
    `Mode: ${receipt.mode}`,
    `Outcome: ${receipt.execution.outcome}`,
    `Actions: ${receipt.replay.actionCount}`,
    `Receipt: ${receipt.files.receiptPath}`
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runWindowsHostPrimaryMonitorReplayAttempt(parsed);
  process.stdout.write(`${renderResult(receipt, parsed.json)}\n`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}

module.exports = {
  defaultOutputRoot: loadFixtureProfile().replay.windowsHostReplayAttemptRoot,
  defaultVmProfile,
  buildAttemptOutputDirectory,
  parseArgs,
  resolveEffectiveOptions,
  materializeSyntheticProof,
  runWindowsHostPrimaryMonitorReplayAttempt
};
