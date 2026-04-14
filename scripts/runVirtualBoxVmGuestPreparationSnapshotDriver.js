#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  resolveVBoxManageCommand
} = require('./runInstalledRuntimeVirtualBoxVmBootstrap.js');
const {
  parseMachineReadableOutput,
  resolveEffectiveOptions: resolvePreparationOptions,
  runVBoxManageCommand,
  runVirtualBoxVmGuestPreparationProcedureLane
} = require('./runVirtualBoxVmGuestPreparationProcedureLane.js');

const driverReceiptFileName = 'virtualbox-vm-guest-preparation-snapshot-driver-receipt.json';
const defaultStartVmRetryAttempts = 10;
const defaultStartVmRetryDelayMs = 1000;

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmGuestPreparationSnapshotDriver.js --procedure-profile <path> [--snapshot-current | --snapshot-name <name>] [--output-root <path>] [--guest-password-file <path>] [--marketplace-item-name <item>] [--wait-timeout-ms <integer>] [--poll-interval-ms <integer>] [--install-timeout-ms <integer>] [--json]',
    '',
    'Restore one governed VirtualBox snapshot baseline, start the VM in GUI mode, and run the governed guest-preparation lane directly from that snapshot without using kickoff or live-progress as the entry boundary.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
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
    snapshotCurrent: false,
    snapshotName: null,
    outputRoot: null,
    guestPasswordFile: null,
    marketplaceItemName: null,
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
    if (argument === '--snapshot-current') {
      parsed.snapshotCurrent = true;
      continue;
    }
    if (argument === '--snapshot-name') {
      parsed.snapshotName = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--output-root') {
      parsed.outputRoot = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--guest-password-file') {
      parsed.guestPasswordFile = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--marketplace-item-name') {
      parsed.marketplaceItemName = requireValue(argument, argv[++index]);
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
    throw new Error(
      `VirtualBox VM guest preparation snapshot driver requires --procedure-profile.\n\n${usage()}`
    );
  }

  if (!parsed.helpRequested && parsed.snapshotCurrent && parsed.snapshotName) {
    throw new Error(
      `VirtualBox VM guest preparation snapshot driver accepts only one snapshot selector: --snapshot-current or --snapshot-name.\n\n${usage()}`
    );
  }

  if (!parsed.snapshotCurrent && !parsed.snapshotName) {
    parsed.snapshotCurrent = true;
  }

  return parsed;
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function sleepMs(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function summarizeVBoxResult(result) {
  if (!result) {
    return null;
  }

  return {
    command: result.command ?? null,
    args: Array.isArray(result.args) ? result.args : [],
    status: typeof result.status === 'number' ? result.status : null,
    stdout: typeof result.stdout === 'string' ? result.stdout.trim() : '',
    stderr: typeof result.stderr === 'string' ? result.stderr.trim() : ''
  };
}

function buildPreparationParsedOptions(parsed) {
  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    procedureProfilePath: parsed.procedureProfilePath,
    snapshotCurrent: parsed.snapshotCurrent,
    snapshotName: parsed.snapshotName,
    outputRoot: parsed.outputRoot,
    guestPasswordFile: parsed.guestPasswordFile,
    marketplaceItemName: parsed.marketplaceItemName,
    waitTimeoutMs: parsed.waitTimeoutMs,
    pollIntervalMs: parsed.pollIntervalMs,
    installTimeoutMs: parsed.installTimeoutMs
  };
}

function buildDriverReceipt(options, details = {}) {
  return {
    schemaVersion: 'virtualbox-vm-guest-preparation-snapshot-driver-receipt-v1',
    startedAt: options.now.toISOString(),
    completedAt: details.completedAt ?? new Date().toISOString(),
    authorityStatus: details.authorityStatus ?? 'non-authoritative',
    vmName: options.preparationOptions.vmName,
    outputDirectory: options.preparationOptions.outputDirectory,
    files: {
      receiptPath: options.files.receiptPath,
      preparationReceiptPath:
        details.preparationReceipt?.files?.receiptPath ?? options.preparationOptions.files.receiptPath
    },
    snapshotBaseline: {
      source: options.snapshotSource,
      snapshotName: options.snapshotName ?? null
    },
    vmInfoBefore: details.vmInfoBefore ?? null,
    actions: {
      poweroff: summarizeVBoxResult(details.poweroffResult),
      restore: summarizeVBoxResult(details.restoreResult),
      startVm: summarizeVBoxResult(details.startVmResult)
    },
    preparationReceipt: details.preparationReceipt
      ? {
          authorityStatus: details.preparationReceipt.authorityStatus ?? null,
          preparationStatus: details.preparationReceipt.preparationStatus ?? null,
          receiptPath: details.preparationReceipt.files?.receiptPath ?? null,
          nonAuthoritativeReasons: details.preparationReceipt.nonAuthoritativeReasons ?? []
        }
      : null,
    nonAuthoritativeReasons: details.nonAuthoritativeReasons ?? []
  };
}

function attemptStartVmGui(vboxManageCommand, vmName, runVBoxManageImpl, deps = {}) {
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  let lastResult = null;

  for (let attempt = 1; attempt <= defaultStartVmRetryAttempts; attempt += 1) {
    lastResult = runVBoxManageImpl(
      vboxManageCommand,
      ['startvm', vmName, '--type', 'gui'],
      deps
    );
    if (lastResult.status === 0) {
      return lastResult;
    }

    const failureText = `${lastResult.stderr ?? ''}\n${lastResult.stdout ?? ''}`;
    const lockedBySession = /already locked by a session/i.test(failureText);
    if (!lockedBySession || attempt === defaultStartVmRetryAttempts) {
      return lastResult;
    }

    sleepImpl(defaultStartVmRetryDelayMs);
  }

  return lastResult;
}

function runVirtualBoxVmGuestPreparationSnapshotDriver(argv = process.argv.slice(2), deps = {}) {
  const parsed = Array.isArray(argv) ? parseArgs(argv) : argv;
  if (parsed.helpRequested) {
    return {
      helpRequested: true
    };
  }

  const resolvePreparationOptionsImpl = deps.resolvePreparationOptionsImpl ?? resolvePreparationOptions;
  const resolveVBoxManageCommandImpl = deps.resolveVBoxManageCommandImpl ?? resolveVBoxManageCommand;
  const runVBoxManageImpl = deps.runVBoxManageImpl ?? runVBoxManageCommand;
  const runPreparationImpl =
    deps.runPreparationImpl ?? runVirtualBoxVmGuestPreparationProcedureLane;
  const now = deps.now ?? new Date();
  const preparationParsed = buildPreparationParsedOptions(parsed);
  const preparationOptions = resolvePreparationOptionsImpl(preparationParsed, deps);
  const receiptPath = path.join(preparationOptions.outputDirectory, driverReceiptFileName);
  const options = {
    now,
    preparationParsed,
    preparationOptions,
    files: {
      receiptPath
    },
    snapshotSource: parsed.snapshotCurrent ? 'restorecurrent' : 'restore',
    snapshotName: parsed.snapshotName ?? null
  };

  let poweroffResult = null;
  let restoreResult = null;
  let startVmResult = null;
  let vmInfoBefore = null;
  let preparationReceipt = null;

  try {
    const vboxManageCommand = resolveVBoxManageCommandImpl(deps);
    if (!vboxManageCommand) {
      throw new Error('vboxmanage-unavailable');
    }

    const vmInfoResult = runVBoxManageImpl(
      vboxManageCommand,
      ['showvminfo', preparationOptions.vmName, '--machinereadable'],
      deps
    );
    if (vmInfoResult.status !== 0) {
      throw new Error(
        `vm-not-found-or-inaccessible: ${vmInfoResult.stderr.trim() || vmInfoResult.stdout.trim() || preparationOptions.vmName}`
      );
    }

    vmInfoBefore = parseMachineReadableOutput(vmInfoResult.stdout);
    const resolvedSnapshotName =
      parsed.snapshotName ?? vmInfoBefore.CurrentSnapshotName ?? vmInfoBefore.SnapshotName ?? null;
    if (!resolvedSnapshotName) {
      throw new Error('snapshot-baseline-not-available');
    }
    options.snapshotName = resolvedSnapshotName;

    const vmState = vmInfoBefore.VMState ?? null;
    if (vmState === 'running' || vmState === 'paused' || vmState === 'stuck') {
      poweroffResult = runVBoxManageImpl(
        vboxManageCommand,
        ['controlvm', preparationOptions.vmName, 'poweroff'],
        deps
      );
      if (poweroffResult.status !== 0) {
        throw new Error(
          `snapshot-prep-poweroff-failed: ${poweroffResult.stderr.trim() || poweroffResult.stdout.trim() || 'unknown error'}`
        );
      }
    }

    restoreResult = runVBoxManageImpl(
      vboxManageCommand,
      parsed.snapshotCurrent
        ? ['snapshot', preparationOptions.vmName, 'restorecurrent']
        : ['snapshot', preparationOptions.vmName, 'restore', resolvedSnapshotName],
      deps
    );
    if (restoreResult.status !== 0) {
      throw new Error(
        `snapshot-restore-failed: ${restoreResult.stderr.trim() || restoreResult.stdout.trim() || resolvedSnapshotName}`
      );
    }

    startVmResult = attemptStartVmGui(
      vboxManageCommand,
      preparationOptions.vmName,
      runVBoxManageImpl,
      deps
    );
    if (startVmResult.status !== 0) {
      throw new Error(
        `snapshot-startvm-failed: ${startVmResult.stderr.trim() || startVmResult.stdout.trim() || 'unknown error'}`
      );
    }

    preparationReceipt = runPreparationImpl(
      {
        ...preparationParsed,
        snapshotName: resolvedSnapshotName
      },
      deps
    );

    const receipt = buildDriverReceipt(options, {
      completedAt: new Date().toISOString(),
      authorityStatus: preparationReceipt.authorityStatus,
      vmInfoBefore: {
        VMState: vmInfoBefore.VMState ?? null,
        CurrentSnapshotName: vmInfoBefore.CurrentSnapshotName ?? null,
        CurrentSnapshotUUID: vmInfoBefore.CurrentSnapshotUUID ?? null
      },
      poweroffResult,
      restoreResult,
      startVmResult,
      preparationReceipt,
      nonAuthoritativeReasons: preparationReceipt.nonAuthoritativeReasons ?? []
    });
    writeJson(receiptPath, receipt, deps);
    return receipt;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const receipt = buildDriverReceipt(options, {
      completedAt: new Date().toISOString(),
      authorityStatus: 'non-authoritative',
      vmInfoBefore: vmInfoBefore
        ? {
            VMState: vmInfoBefore.VMState ?? null,
            CurrentSnapshotName: vmInfoBefore.CurrentSnapshotName ?? null,
            CurrentSnapshotUUID: vmInfoBefore.CurrentSnapshotUUID ?? null
          }
        : null,
      poweroffResult,
      restoreResult,
      startVmResult,
      preparationReceipt,
      nonAuthoritativeReasons: [reason]
    });
    writeJson(receiptPath, receipt, deps);
    return receipt;
  }
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runVirtualBoxVmGuestPreparationSnapshotDriver(parsed);
  process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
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
  buildDriverReceipt,
  buildPreparationParsedOptions,
  driverReceiptFileName,
  parseArgs,
  runVirtualBoxVmGuestPreparationSnapshotDriver
};
