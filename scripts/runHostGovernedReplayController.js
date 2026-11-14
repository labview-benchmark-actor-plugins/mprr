#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { runVirtualBoxVmReplayBridge } = require('./runVirtualBoxVmReplayBridge.js');
const { runWindowsHostPrimaryMonitorReplayPlan } = require('./runWindowsHostPrimaryMonitorReplayPlan.js');
const { runWindowsHostPrimaryMonitorReplayActuator } = require('./runWindowsHostPrimaryMonitorReplayActuator.js');
const { loadFixtureProfile, summarizeFixtureProfile } = require('./loadFixtureProfile.js');

const controllerReceiptFileName = 'host-governed-replay-controller-receipt.json';

const SupportedSinks = {
  'virtualbox-shared-folder-bridge': 'virtualbox-shared-folder-bridge',
  'windows-host-primary-monitor-plan': 'windows-host-primary-monitor-plan',
  'windows-host-primary-monitor-actuator': 'windows-host-primary-monitor-actuator'
};

function usage() {
  return [
    'Usage:',
    '  node scripts/runHostGovernedReplayController.js --synthetic-proof-receipt <path> --sink <virtualbox-shared-folder-bridge|windows-host-primary-monitor-plan|windows-host-primary-monitor-actuator> [--fixture-profile <path>] [--output-dir <path>] [--shared-folder-root <path>] [--primary-monitor-bounds-json <json>] [--source-monitor-bounds-json <json>] [--target-monitor-index <integer> | --target-monitor-bounds-json <json>] [--mode <dry-run|execute>] [--countdown-seconds <integer>] [--stop-file <path>] [--json]',
    '',
    'Host-govern one retained synthetic replay proof into an explicit replay sink while retaining one controller receipt that links source proof to sink delivery.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'host-governed-replay-controller')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'host-governed-replay-controller';
}

function formatUtcPathTimestamp(now) {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'z')
    .replace('T', '-');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    syntheticProofReceiptPath: null,
    sink: null,
    fixtureProfilePath: null,
    outputDir: null,
    sharedFolderRoot: null,
    primaryMonitorBoundsJson: null,
    sourceMonitorBoundsJson: null,
    targetMonitorBoundsJson: null,
    targetMonitorIndex: null,
    mode: null,
    countdownSeconds: null,
    stopFilePath: null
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
    if (argument === '--synthetic-proof-receipt') {
      parsed.syntheticProofReceiptPath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--sink') {
      parsed.sink = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--fixture-profile') {
      parsed.fixtureProfilePath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--output-dir') {
      parsed.outputDir = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--shared-folder-root') {
      parsed.sharedFolderRoot = path.resolve(requireValue(argument, argv[++index]));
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
      parsed.targetMonitorIndex = Number.parseInt(requireValue(argument, argv[++index]), 10);
      if (!Number.isInteger(parsed.targetMonitorIndex)) {
        throw new Error('--target-monitor-index requires one integer value.');
      }
      continue;
    }
    if (argument === '--mode') {
      parsed.mode = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--countdown-seconds') {
      parsed.countdownSeconds = Number.parseInt(requireValue(argument, argv[++index]), 10);
      if (!Number.isInteger(parsed.countdownSeconds)) {
        throw new Error('--countdown-seconds requires one integer value.');
      }
      continue;
    }
    if (argument === '--stop-file') {
      parsed.stopFilePath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested && !parsed.syntheticProofReceiptPath) {
    throw new Error(`Host-governed replay controller requires --synthetic-proof-receipt.\n\n${usage()}`);
  }
  if (!parsed.helpRequested && !SupportedSinks[parsed.sink]) {
    throw new Error(
      `Host-governed replay controller requires one supported --sink (${Object.keys(SupportedSinks).join(', ')}).`
    );
  }

  return parsed;
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadFixtureProfileImpl = deps.loadFixtureProfileImpl ?? loadFixtureProfile;
  const fixtureProfile = loadFixtureProfileImpl(parsed.fixtureProfilePath, deps);
  const outputDir =
    parsed.outputDir ??
    path.join(
      fixtureProfile.replay.hostGovernedControllerRoot,
      `${sanitizePathSegment(parsed.sink)}-${formatUtcPathTimestamp(now)}`
    );

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    syntheticProofReceiptPath: parsed.syntheticProofReceiptPath,
    sink: parsed.sink,
    fixtureProfilePath: fixtureProfile.profilePath,
    fixtureProfile,
    outputDir,
    sharedFolderRoot: parsed.sharedFolderRoot,
    primaryMonitorBoundsJson: parsed.primaryMonitorBoundsJson,
    sourceMonitorBoundsJson: parsed.sourceMonitorBoundsJson,
    targetMonitorBoundsJson: parsed.targetMonitorBoundsJson,
    targetMonitorIndex: parsed.targetMonitorIndex,
    mode: parsed.mode,
    countdownSeconds: parsed.countdownSeconds,
    stopFilePath: parsed.stopFilePath
  };
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function dispatchReplaySink(options, deps = {}) {
  const sinkOutputDir = path.join(options.outputDir, 'sink-artifacts');

  switch (options.sink) {
    case SupportedSinks['virtualbox-shared-folder-bridge']:
      return runVirtualBoxVmReplayBridge(
        {
          syntheticProofReceiptPath: options.syntheticProofReceiptPath,
          fixtureProfilePath: options.fixtureProfilePath,
          outputDir: sinkOutputDir,
          sharedFolderRoot: options.sharedFolderRoot
        },
        deps
      );
    case SupportedSinks['windows-host-primary-monitor-plan']:
      return runWindowsHostPrimaryMonitorReplayPlan(
        {
          syntheticProofReceiptPath: options.syntheticProofReceiptPath,
          fixtureProfilePath: options.fixtureProfilePath,
          outputDir: sinkOutputDir,
          primaryMonitorBoundsJson: options.primaryMonitorBoundsJson,
          sourceMonitorBoundsJson: options.sourceMonitorBoundsJson,
          targetMonitorBoundsJson: options.targetMonitorBoundsJson,
          targetMonitorIndex: options.targetMonitorIndex
        },
        deps
      );
    case SupportedSinks['windows-host-primary-monitor-actuator']: {
      const planReceipt = runWindowsHostPrimaryMonitorReplayPlan(
        {
          syntheticProofReceiptPath: options.syntheticProofReceiptPath,
          fixtureProfilePath: options.fixtureProfilePath,
          outputDir: path.join(sinkOutputDir, 'plan'),
          primaryMonitorBoundsJson: options.primaryMonitorBoundsJson,
          sourceMonitorBoundsJson: options.sourceMonitorBoundsJson,
          targetMonitorBoundsJson: options.targetMonitorBoundsJson,
          targetMonitorIndex: options.targetMonitorIndex
        },
        deps
      );

      return runWindowsHostPrimaryMonitorReplayActuator(
        {
          planReceiptPath: planReceipt.files.receiptPath,
          fixtureProfilePath: options.fixtureProfilePath,
          outputDir: path.join(sinkOutputDir, 'actuator'),
          mode: options.mode ?? 'dry-run',
          countdownSeconds: options.countdownSeconds ?? 5,
          stopFilePath: options.stopFilePath
        },
        deps
      );
    }
    default:
      throw new Error(`Unsupported replay sink: ${options.sink}`);
  }
}

function runHostGovernedReplayController(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const sinkReceipt = dispatchReplaySink(options, deps);
  const targetController = sinkReceipt.delivery?.targetController ?? 'unknown-target-controller';
  const replayCoordinateSpace = sinkReceipt.delivery?.replayCoordinateSpace ?? 'unknown-coordinate-space';
  const sourceVmProfileId = sinkReceipt.sourceVmProfileId ?? sinkReceipt.vmProfileId ?? sinkReceipt.source?.syntheticVmProfileId ?? null;
  const sourceVmName = sinkReceipt.sourceVmName ?? sinkReceipt.vmName ?? sinkReceipt.source?.syntheticVmName ?? null;

  const receiptPath = path.join(options.outputDir, controllerReceiptFileName);
  const receipt = {
    schemaVersion: 'host-governed-replay-controller-v1',
    controllerKind: 'host-governed-replay-controller',
    sinkId: options.sink,
    actionCount: sinkReceipt.actionCount,
    firstPacketSequence: sinkReceipt.firstPacketSequence,
    lastPacketSequence: sinkReceipt.lastPacketSequence,
    firstLogicalReplayTimestamp: sinkReceipt.firstLogicalReplayTimestamp,
    lastLogicalReplayTimestamp: sinkReceipt.lastLogicalReplayTimestamp,
    outputDirectory: options.outputDir,
    fixture: summarizeFixtureProfile(options.fixtureProfile),
    files: {
      receiptPath,
      sinkReceiptPath: sinkReceipt.files?.receiptPath ?? null
    },
    source: {
      syntheticProofReceiptPath: options.syntheticProofReceiptPath,
      sourceVmProfileId,
      sourceVmName
    },
    delivery: {
      targetController,
      replayCoordinateSpace,
      targetSurfaceId: sinkReceipt.delivery?.targetSurfaceId ?? null,
      governedSharedFolderWindowsPath: sinkReceipt.delivery?.governedSharedFolderWindowsPath ?? null,
      sharedFolderInboxRelativePath: sinkReceipt.delivery?.sharedFolderInboxRelativePath ?? null,
      primaryMonitorBounds: sinkReceipt.delivery?.primaryMonitorBounds ?? null,
      sourceMonitorBounds: sinkReceipt.delivery?.sourceMonitorBounds ?? null,
      targetMonitorBounds: sinkReceipt.delivery?.targetMonitorBounds ?? null,
      targetMonitorIndex: sinkReceipt.delivery?.targetMonitorIndex ?? null,
      targetMonitorIsPrimary: sinkReceipt.delivery?.targetMonitorIsPrimary ?? null,
      actualInputInjected: sinkReceipt.delivery?.actualInputInjected ?? false
    },
    sinkReceiptSchemaVersion: sinkReceipt.schemaVersion,
    actionsByKind: sinkReceipt.actionsByKind,
    actionsByDispatchKind: sinkReceipt.actionsByDispatchKind
  };

  writeJson(receiptPath, receipt, deps);
  return receipt;
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }

  return [
    `Host-governed replay dispatch ready for sink ${receipt.sinkId}`,
    `Actions: ${receipt.actionCount}`,
    `Target controller: ${receipt.delivery.targetController}`,
    `Receipt: ${receipt.files.receiptPath}`,
    `Sink receipt: ${receipt.files.sinkReceiptPath}`
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runHostGovernedReplayController(parsed);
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
  defaultOutputRoot: loadFixtureProfile().replay.hostGovernedControllerRoot,
  SupportedSinks,
  parseArgs,
  resolveEffectiveOptions,
  runHostGovernedReplayController
};
