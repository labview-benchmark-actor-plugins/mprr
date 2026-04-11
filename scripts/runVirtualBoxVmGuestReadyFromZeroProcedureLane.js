#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
  loadProcedureProfile,
  summarizeProcedureProfile
} = require('./loadProcedureProfile.js');
const {
  runVirtualBoxVmGuestKickoffProcedureLane
} = require('./runVirtualBoxVmGuestKickoffProcedureLane.js');
const {
  runVirtualBoxVmGuestPreparationProcedureLane
} = require('./runVirtualBoxVmGuestPreparationProcedureLane.js');

const receiptFileName = 'virtualbox-vm-guest-ready-from-zero-receipt.json';

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js --procedure-profile <path> [--attempt-id <id>] [--output-root <path>] [--target-fps <integer>] [--guest-password-file <path>] [--seed-port <integer>] [--wait-timeout-ms <integer>] [--poll-interval-ms <integer>] [--install-timeout-ms <integer>] [--json]',
    '',
    'Run one zero-lineage VirtualBox VM guest ready lane that creates a fresh governed VM shell, prepares the guest with VS Code plus the published Marketplace extension, and retains one combined authoritative guest-ready receipt or one poisoned receipt with cleanup lineage.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'virtualbox-vm-guest-ready-from-zero')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'virtualbox-vm-guest-ready-from-zero';
}

function formatUtcPathTimestamp(now) {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'z')
    .replace('T', '-');
}

function parseInteger(flag, value, minimum = 0) {
  const numeric = Number.parseInt(requireValue(flag, value), 10);
  if (!Number.isInteger(numeric) || numeric < minimum) {
    throw new Error(`${flag} requires one integer >= ${minimum}.`);
  }

  return numeric;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    procedureProfilePath: null,
    attemptId: null,
    outputRoot: null,
    targetFps: null,
    guestPasswordFile: null,
    seedPort: null,
    waitTimeoutMs: null,
    pollIntervalMs: null,
    installTimeoutMs: null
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
    if (argument === '--output-root') {
      parsed.outputRoot = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--target-fps') {
      parsed.targetFps = parseInteger(argument, argv[++index], 1);
      continue;
    }
    if (argument === '--guest-password-file') {
      parsed.guestPasswordFile = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--seed-port') {
      parsed.seedPort = parseInteger(argument, argv[++index], 1);
      continue;
    }
    if (argument === '--wait-timeout-ms') {
      parsed.waitTimeoutMs = parseInteger(argument, argv[++index], 1);
      continue;
    }
    if (argument === '--poll-interval-ms') {
      parsed.pollIntervalMs = parseInteger(argument, argv[++index], 1);
      continue;
    }
    if (argument === '--install-timeout-ms') {
      parsed.installTimeoutMs = parseInteger(argument, argv[++index], 1);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested && !parsed.procedureProfilePath) {
    throw new Error(`VirtualBox VM guest ready-from-zero lane requires --procedure-profile.\n\n${usage()}`);
  }

  return parsed;
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadProcedureProfileImpl = deps.loadProcedureProfileImpl ?? loadProcedureProfile;
  const procedureProfile = loadProcedureProfileImpl(
    parsed.procedureProfilePath ?? defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
    deps
  );

  if (procedureProfile.procedureKind !== 'virtualbox-vm-guest-ready-from-zero') {
    throw new Error(`Unsupported procedure kind: ${procedureProfile.procedureKind}.`);
  }

  const attemptId =
    parsed.attemptId ??
    `${procedureProfile.attemptIdPrefix}-${formatUtcPathTimestamp(now)}`;
  const outputRoot = parsed.outputRoot ?? procedureProfile.fixtureArtifactRoots.vmGuestReadyReceiptRoot;
  const outputDirectory = path.join(outputRoot, sanitizePathSegment(attemptId));

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    now,
    attemptId,
    outputRoot,
    outputDirectory,
    procedureProfile,
    procedureProfilePath: procedureProfile.profilePath,
    targetFps: parsed.targetFps ?? procedureProfile.defaults.targetFps,
    guestPasswordFilePath:
      parsed.guestPasswordFile ?? procedureProfile.defaults.guestPasswordFile,
    seedPort: parsed.seedPort ?? procedureProfile.defaults.seedPort,
    waitTimeoutMs: parsed.waitTimeoutMs ?? procedureProfile.defaults.waitTimeoutMs,
    pollIntervalMs: parsed.pollIntervalMs ?? procedureProfile.defaults.pollIntervalMs,
    installTimeoutMs: parsed.installTimeoutMs ?? procedureProfile.defaults.installTimeoutMs,
    files: {
      receiptPath: path.join(outputDirectory, receiptFileName)
    }
  };
}

function summarizeKickoffReceipt(receipt) {
  if (!receipt) {
    return null;
  }

  return {
    receiptPath: receipt.files?.receiptPath ?? null,
    authorityStatus: receipt.authorityStatus ?? null,
    kickoffStatus: receipt.kickoffStatus ?? null,
    attemptId: receipt.attemptId ?? null,
    vmProfileId: receipt.vmProfileId ?? null,
    vmName: receipt.vmName ?? null,
    outputDirectory: receipt.outputDirectory ?? null,
    kickoffDirectory: receipt.kickoffDirectory ?? null
  };
}

function summarizePreparationReceipt(receipt) {
  if (!receipt) {
    return null;
  }

  return {
    receiptPath: receipt.files?.receiptPath ?? null,
    authorityStatus: receipt.authorityStatus ?? null,
    preparationStatus: receipt.preparationStatus ?? null,
    vmProfileId: receipt.vmProfileId ?? null,
    vmName: receipt.vmName ?? null,
    outputDirectory: receipt.outputDirectory ?? null,
    guestReadyReceipt: receipt.guestReadyReceipt ?? null
  };
}

async function runVirtualBoxVmGuestReadyFromZeroProcedureLane(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const runKickoffImpl =
    deps.runVirtualBoxVmGuestKickoffProcedureLaneImpl ?? runVirtualBoxVmGuestKickoffProcedureLane;
  const runPreparationImpl =
    deps.runVirtualBoxVmGuestPreparationProcedureLaneImpl ?? runVirtualBoxVmGuestPreparationProcedureLane;

  const receipt = {
    schemaVersion: 'virtualbox-vm-guest-ready-from-zero-procedure-lane-v1',
    startedAt: options.now.toISOString(),
    completedAt: null,
    attemptId: options.attemptId,
    authorityStatus: 'unknown',
    readyStatus: 'started',
    procedure: summarizeProcedureProfile(options.procedureProfile),
    description: options.procedureProfile.description,
    files: {
      receiptPath: options.files.receiptPath,
      procedureProfilePath: options.procedureProfile.profilePath,
      fixtureProfilePath: options.procedureProfile.fixtureProfilePath
    },
    fixture: options.procedureProfile.fixture,
    operatorWorkflow: options.procedureProfile.operatorWorkflow,
    vmProfileId: options.procedureProfile.defaults.vmProfileId,
    vmName: options.procedureProfile.defaults.vmName,
    outputDirectory: options.outputDirectory,
    kickoff: null,
    preparation: null,
    guestReadyReceipt: null,
    nonAuthoritativeReasons: []
  };

  try {
    const kickoffReceipt = await runKickoffImpl(
      {
        procedureProfilePath: options.procedureProfile.zeroLineageReady.kickoffProcedureProfilePath,
        attemptId: options.attemptId,
        targetFps: options.targetFps,
        guestPasswordFile: options.guestPasswordFilePath,
        seedPort: options.seedPort
      },
      deps
    );
    receipt.kickoff = summarizeKickoffReceipt(kickoffReceipt);
    if (kickoffReceipt.authorityStatus !== 'authoritative') {
      throw new Error(
        `kickoff-not-authoritative: ${(kickoffReceipt.nonAuthoritativeReasons ?? []).join('; ') || 'unknown'}`
      );
    }

    const preparationReceipt = runPreparationImpl(
      {
        procedureProfilePath: options.procedureProfile.zeroLineageReady.preparationProcedureProfilePath,
        guestPasswordFile: options.guestPasswordFilePath,
        waitTimeoutMs: options.waitTimeoutMs,
        pollIntervalMs: options.pollIntervalMs,
        installTimeoutMs: options.installTimeoutMs,
        kickoffReceiptPath: kickoffReceipt.files.receiptPath
      },
      deps
    );
    receipt.preparation = summarizePreparationReceipt(preparationReceipt);
    receipt.guestReadyReceipt = preparationReceipt.guestReadyReceipt ?? null;
    if (preparationReceipt.authorityStatus !== 'authoritative') {
      throw new Error(
        `preparation-not-authoritative: ${(preparationReceipt.nonAuthoritativeReasons ?? []).join('; ') || 'unknown'}`
      );
    }

    receipt.authorityStatus = 'authoritative';
    receipt.readyStatus = 'ready';
    receipt.completedAt = (deps.now ?? new Date()).toISOString();
    writeJson(options.files.receiptPath, receipt, deps);
    return receipt;
  } catch (error) {
    receipt.authorityStatus = 'non-authoritative';
    receipt.readyStatus = 'poisoned';
    receipt.nonAuthoritativeReasons.push(error instanceof Error ? error.message : String(error));
    receipt.completedAt = (deps.now ?? new Date()).toISOString();
    writeJson(options.files.receiptPath, receipt, deps);
    return receipt;
  }
}

async function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(parsed);
  process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  parseArgs,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestReadyFromZeroProcedureLane,
  usage
};
