#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { loadProcedureProfile, summarizeProcedureProfile } = require('./loadProcedureProfile.js');
const {
  runWindowsHostPrimaryMonitorReplayAttempt
} = require('./runWindowsHostPrimaryMonitorReplayAttempt.js');
const {
  enforceFixtureSelfTestGate,
  summarizeFixtureSelfTestGate
} = require('./enforceFixtureSelfTestGate.js');

const procedureReceiptFileName = 'procedure-lane-receipt.json';

function usage() {
  return [
    'Usage:',
    '  node scripts/runProcedureLane.js --procedure-profile <path> [--attempt-id <id>] (--fixture-manifest <path> | --segment <path> | --synthetic-proof-receipt <path>) [--output-root <path>] [--mode <dry-run|execute>] [--countdown-seconds <integer>] [--stop-file <path>] [--primary-monitor-bounds-json <json>] [--source-monitor-bounds-json <json>] [--target-monitor-index <integer> | --target-monitor-bounds-json <json>] [--json]',
    '',
    'Run one governed procedure lane profile by delegating to the matching top-level replay attempt surface and retain one procedure-lane receipt.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'procedure-lane')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'procedure-lane';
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
    procedureProfilePath: null,
    attemptId: null,
    fixtureManifestPath: null,
    segmentPath: null,
    syntheticProofReceiptPath: null,
    outputRoot: null,
    mode: null,
    countdownSeconds: null,
    stopFilePath: null,
    primaryMonitorBoundsJson: null,
    sourceMonitorBoundsJson: null,
    targetMonitorBoundsJson: null,
    targetMonitorIndex: null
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
    if (argument === '--procedure-profile') {
      parsed.procedureProfilePath = path.resolve(requireValue(argument, argv[++index]));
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
    throw new Error(`Unknown argument: ${argument}`);
  }

  const sourceCount = [
    parsed.fixtureManifestPath,
    parsed.segmentPath,
    parsed.syntheticProofReceiptPath
  ].filter(Boolean).length;

  if (!parsed.helpRequested && !parsed.procedureProfilePath) {
    throw new Error(`Procedure lane requires --procedure-profile.\n\n${usage()}`);
  }
  if (!parsed.helpRequested && sourceCount !== 1) {
    throw new Error(
      `Procedure lane requires exactly one of --fixture-manifest, --segment, or --synthetic-proof-receipt.\n\n${usage()}`
    );
  }

  return parsed;
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function resolveSourceSelection(parsed) {
  if (parsed.fixtureManifestPath) {
    return 'fixture-manifest';
  }
  if (parsed.segmentPath) {
    return 'segment';
  }
  return 'synthetic-proof-receipt';
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadProcedureProfileImpl = deps.loadProcedureProfileImpl ?? loadProcedureProfile;
  const procedureProfile = loadProcedureProfileImpl(parsed.procedureProfilePath, deps);
  const sourceSelection = resolveSourceSelection(parsed);
  if (!procedureProfile.acceptedReplaySources.includes(sourceSelection)) {
    throw new Error(
      `Procedure lane ${procedureProfile.procedureId} does not accept replay source ${sourceSelection}.`
    );
  }

  const attemptId =
    parsed.attemptId ??
    `${sanitizePathSegment(procedureProfile.attemptIdPrefix)}-${formatUtcPathTimestamp(now)}`;

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    procedureProfilePath: procedureProfile.profilePath,
    procedureProfile,
    sourceSelection,
    attemptId,
    fixtureManifestPath: parsed.fixtureManifestPath,
    segmentPath: parsed.segmentPath,
    syntheticProofReceiptPath: parsed.syntheticProofReceiptPath,
    outputRoot: parsed.outputRoot,
    mode: parsed.mode ?? procedureProfile.defaults.mode,
    countdownSeconds: parsed.countdownSeconds ?? procedureProfile.defaults.countdownSeconds,
    stopFilePath: parsed.stopFilePath,
    primaryMonitorBoundsJson: parsed.primaryMonitorBoundsJson,
    sourceMonitorBoundsJson: parsed.sourceMonitorBoundsJson,
    targetMonitorBoundsJson: parsed.targetMonitorBoundsJson,
    targetMonitorIndex: parsed.targetMonitorIndex,
    vmProfile: procedureProfile.defaults.vmProfileId,
    vmName: procedureProfile.defaults.vmName
  };
}

function runProcedureLane(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const now = deps.now ?? new Date();
  if (options.procedureProfile.procedureKind !== 'windows-host-primary-monitor-replay-attempt') {
    throw new Error(
      `Unsupported procedure kind: ${options.procedureProfile.procedureKind}.`
    );
  }

  const enforceFixtureSelfTestGateImpl =
    deps.enforceFixtureSelfTestGateImpl ?? enforceFixtureSelfTestGate;
  const fixtureSelfTestGateReceipt = enforceFixtureSelfTestGateImpl(
    options.procedureProfile,
    {
      attemptId: options.attemptId,
      now
    }
  );

  const runWindowsHostPrimaryMonitorReplayAttemptImpl =
    deps.runWindowsHostPrimaryMonitorReplayAttemptImpl ??
    runWindowsHostPrimaryMonitorReplayAttempt;
  const attemptReceipt = runWindowsHostPrimaryMonitorReplayAttemptImpl(
    {
      attemptId: options.attemptId,
      fixtureManifestPath: options.fixtureManifestPath,
      segmentPath: options.segmentPath,
      syntheticProofReceiptPath: options.syntheticProofReceiptPath,
      fixtureProfilePath: options.procedureProfile.fixtureProfilePath,
      outputRoot: options.outputRoot,
      mode: options.mode,
      countdownSeconds: options.countdownSeconds,
      stopFilePath: options.stopFilePath,
      primaryMonitorBoundsJson: options.primaryMonitorBoundsJson,
      sourceMonitorBoundsJson: options.sourceMonitorBoundsJson,
      targetMonitorBoundsJson: options.targetMonitorBoundsJson,
      targetMonitorIndex: options.targetMonitorIndex,
      vmProfile: options.vmProfile,
      vmName: options.vmName
    },
    deps
  );

  const receiptPath = path.join(attemptReceipt.outputDirectory, procedureReceiptFileName);
  const procedureReceipt = {
    schemaVersion: 'procedure-lane-runner-v1',
    procedure: summarizeProcedureProfile(options.procedureProfile),
    description: options.procedureProfile.description,
    completedAt: now.toISOString(),
    attemptId: attemptReceipt.attemptId,
    sourceSelection: options.sourceSelection,
    mode: options.mode,
    files: {
      receiptPath,
      procedureProfilePath: options.procedureProfile.profilePath,
      fixtureProfilePath: options.procedureProfile.fixtureProfilePath,
      attemptReceiptPath: attemptReceipt.files.receiptPath
    },
    fixture: attemptReceipt.fixture ?? options.procedureProfile.fixture,
    lowerLayerSelfTestGate: summarizeFixtureSelfTestGate(fixtureSelfTestGateReceipt),
    operatorWorkflow: {
      canonicalLiveTarget: options.procedureProfile.operatorWorkflow.canonicalLiveTarget,
      operatorObservationSurface:
        options.procedureProfile.operatorWorkflow.operatorObservationSurface,
      requiresSecondaryMonitorForObservation:
        options.procedureProfile.operatorWorkflow.requiresSecondaryMonitorForObservation
    },
    execution: {
      outcome: attemptReceipt.execution?.outcome ?? 'unknown',
      actualInputInjected: attemptReceipt.execution?.actualInputInjected ?? false,
      executedActuationCount: attemptReceipt.execution?.executedActuationCount ?? 0,
      markerOnlyActionCount: attemptReceipt.execution?.markerOnlyActionCount ?? 0
    },
    delivery: attemptReceipt.delivery ?? null,
    replay: attemptReceipt.replay ?? null,
    source: attemptReceipt.source ?? null
  };

  writeJson(receiptPath, procedureReceipt, deps);
  return procedureReceipt;
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }

  return [
    `Procedure lane ready for ${receipt.procedure.procedureId}`,
    `Attempt: ${receipt.attemptId}`,
    `Mode: ${receipt.mode}`,
    `Outcome: ${receipt.execution.outcome}`,
    `Receipt: ${receipt.files.receiptPath}`
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runProcedureLane(parsed);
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
  procedureReceiptFileName,
  parseArgs,
  resolveEffectiveOptions,
  runProcedureLane
};
