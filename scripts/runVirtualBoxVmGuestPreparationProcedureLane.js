#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  defaultViHistorySuiteVirtualBoxVmGuestPreparationProcedureProfilePath,
  loadProcedureProfile,
  summarizeProcedureProfile
} = require('./loadProcedureProfile.js');
const {
  buildGuestProbeScript,
  parseGuestProbeStdout,
  resolveDefaultGuestPasswordFile,
  runVirtualBoxVmGuestReadyProbe
} = require('./runVirtualBoxVmGuestReadyProbe.js');
const {
  GovernedProfiles,
  resolveVBoxManageCommand,
  translateAnyPathToWindows
} = require('./runInstalledRuntimeVirtualBoxVmBootstrap.js');

const receiptFileName = 'virtualbox-vm-guest-preparation-receipt.json';
const defaultWaitTimeoutMs = 1800000;
const defaultPollIntervalMs = 15000;
const defaultInstallTimeoutMs = 1800000;
const kickoffReceiptSchemaVersion = 'virtualbox-vm-guest-kickoff-procedure-lane-v1';

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmGuestPreparationProcedureLane.js --procedure-profile <path> --kickoff-receipt-path <path> [--output-root <path>] [--guest-password-file <path>] [--marketplace-item-name <item>] [--wait-timeout-ms <integer>] [--poll-interval-ms <integer>] [--install-timeout-ms <integer>] [--json]',
    '',
    'Wait for guest control and base readiness in the governed VirtualBox Ubuntu guest, starting only from one authoritative kickoff receipt for the same governed lineage, install VS Code and the published vi-history-suite Marketplace extension, then retain one authoritative guest-ready handoff receipt or destroy the poisoned VM lineage on failure.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'virtualbox-vm-guest-preparation')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'virtualbox-vm-guest-preparation';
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
    kickoffReceiptPath: null,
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
    if (argument === '--kickoff-receipt-path') {
      parsed.kickoffReceiptPath = path.resolve(requireValue(argument, argv[++index]));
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
    throw new Error(`VirtualBox VM guest preparation lane requires --procedure-profile.\n\n${usage()}`);
  }

  if (!parsed.helpRequested && !parsed.kickoffReceiptPath) {
    throw new Error(`VirtualBox VM guest preparation lane requires --kickoff-receipt-path.\n\n${usage()}`);
  }

  return parsed;
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function writeText(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, String(value ?? ''), 'utf8');
}

function sleepMs(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function runVBoxManageCommand(vboxManageCommand, args, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const result = spawnSyncImpl(vboxManageCommand, args, {
    encoding: 'utf8',
    shell: false
  });

  return {
    command: vboxManageCommand,
    args,
    status: result.status ?? 1,
    stdout: String(result.stdout ?? ''),
    stderr: String(result.stderr ?? '')
  };
}

function parseMachineReadableOutput(text) {
  const parsed = {};
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const separatorIndex = line.indexOf('=');
    if (separatorIndex < 0) {
      continue;
    }
    const key = line.slice(0, separatorIndex).replace(/^"|"$/g, '');
    const value = line.slice(separatorIndex + 1).replace(/^"|"$/g, '');
    parsed[key] = value;
  }
  return parsed;
}

function summarizeVBoxResult(result) {
  if (!result) {
    return null;
  }

  return {
    command: result.command ?? null,
    args: Array.isArray(result.args) ? result.args : [],
    status: result.status ?? null,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? ''
  };
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\"'\"'`)}'`;
}

function buildGuestPreparationScript(
  passwordFilePath,
  marketplaceItemName,
  installedExtensionId,
  codeInstallChannel
) {
  const codeInstallMode = String(codeInstallChannel ?? 'snap-classic');
  if (codeInstallMode !== 'snap-classic') {
    throw new Error(`Unsupported code install channel: ${codeInstallMode}.`);
  }

  const extensionIdQuoted = shellQuote(installedExtensionId);
  const passwordFileQuoted = shellQuote(passwordFilePath);
  const marketplaceItemQuoted = shellQuote(marketplaceItemName);

  return [
    'set -euo pipefail',
    'if [ -d /snap/bin ]; then export PATH="$PATH:/snap/bin"; fi',
    `pw=${passwordFileQuoted}`,
    `extension_id=${extensionIdQuoted}`,
    `marketplace_item=${marketplaceItemQuoted}`,
    'test -f "$pw"',
    'if ! command -v code >/dev/null 2>&1; then',
    '  if ! command -v snap >/dev/null 2>&1; then',
    '    sudo -S -p "" apt-get update < "$pw"',
    '    sudo -S -p "" apt-get install -y snapd < "$pw"',
    '  fi',
    '  if ! snap list code >/dev/null 2>&1; then',
    '    sudo -S -p "" snap install code --classic < "$pw"',
    '  fi',
    '  if [ -d /snap/bin ]; then export PATH="$PATH:/snap/bin"; fi',
    'fi',
    'command -v code >/dev/null 2>&1',
    'code --install-extension "$marketplace_item" --force',
    'code --list-extensions --show-versions 2>/dev/null | grep -F "$extension_id" >/dev/null',
    'rm -f "$pw"',
    'printf "__MPRR_GUEST_PREPARED__=yes\\n"'
  ].join('\n');
}

function checkStatus(condition) {
  return condition ? 'passed' : 'failed';
}

function loadKickoffReceipt(receiptPath, deps = {}) {
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  let payload;
  try {
    payload = JSON.parse(String(readFileSyncImpl(receiptPath, 'utf8')));
  } catch (error) {
    throw new Error(
      `Kickoff receipt could not be loaded from ${receiptPath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return payload;
}

function summarizeKickoffReceipt(receipt) {
  if (!receipt) {
    return null;
  }

  return {
    receiptPath: receipt.files?.receiptPath ?? null,
    schemaVersion: receipt.schemaVersion ?? null,
    authorityStatus: receipt.authorityStatus ?? null,
    kickoffStatus: receipt.kickoffStatus ?? null,
    attemptId: receipt.attemptId ?? null,
    vmProfileId: receipt.vmProfileId ?? null,
    vmName: receipt.vmName ?? null,
    outputDirectory: receipt.outputDirectory ?? null,
    kickoffDirectory: receipt.kickoffDirectory ?? null
  };
}

function summarizeGuestReadyReceipt(receipt) {
  return {
    guestReadyReceiptPath: receipt.files?.receiptPath ?? null,
    authorityStatus: receipt.authorityStatus,
    vmProfileId: receipt.vmProfileId,
    vmName: receipt.vmName,
    guestPlatformId: receipt.guestPlatformId,
    installedExtensionId: receipt.installedExtensionId,
    capturedAt: receipt.capturedAt ?? null
  };
}

function buildSkippedDestroyResult(reason) {
  return {
    attempted: false,
    status: 'skipped',
    reason,
    poweroff: null,
    unregister: null
  };
}

function destroyVmLineage(vmName, vmState, vboxManageCommand, runVBoxManageImpl, deps = {}) {
  let poweroffResult = null;
  if (vmState === 'running' || vmState === 'paused' || vmState === 'stuck') {
    poweroffResult = runVBoxManageImpl(vboxManageCommand, ['controlvm', vmName, 'poweroff'], deps);
  }

  const unregisterResult = runVBoxManageImpl(
    vboxManageCommand,
    ['unregistervm', vmName, '--delete'],
    deps
  );

  return {
    attempted: true,
    status: unregisterResult.status === 0 ? 'destroyed' : 'error',
    reason:
      unregisterResult.status === 0
        ? 'unregistervm-delete-succeeded'
        : unregisterResult.stderr?.trim() || unregisterResult.stdout?.trim() || 'unregistervm-delete-failed',
    poweroff: summarizeVBoxResult(poweroffResult),
    unregister: summarizeVBoxResult(unregisterResult)
  };
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadProcedureProfileImpl = deps.loadProcedureProfileImpl ?? loadProcedureProfile;
  const loadKickoffReceiptImpl = deps.loadKickoffReceiptImpl ?? loadKickoffReceipt;
  const procedureProfile = loadProcedureProfileImpl(
    parsed.procedureProfilePath ?? defaultViHistorySuiteVirtualBoxVmGuestPreparationProcedureProfilePath,
    deps
  );

  if (procedureProfile.procedureKind !== 'virtualbox-vm-guest-preparation') {
    throw new Error(`Unsupported procedure kind: ${procedureProfile.procedureKind}.`);
  }

  const vmProfileId = procedureProfile.defaults.vmProfileId;
  const governedProfile = GovernedProfiles[vmProfileId];
  if (!governedProfile) {
    throw new Error(`Unsupported governed VM profile id for guest preparation: ${vmProfileId}.`);
  }

  const kickoffReceiptPath = path.resolve(parsed.kickoffReceiptPath);
  const kickoffReceipt = loadKickoffReceiptImpl(kickoffReceiptPath, deps);

  const outputRoot =
    parsed.outputRoot ?? procedureProfile.fixtureArtifactRoots.vmGuestPreparationAttemptRoot;
  const outputDirectory = path.join(
    outputRoot,
    `${sanitizePathSegment(procedureProfile.defaults.vmName)}-${formatUtcPathTimestamp(now)}`
  );

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    now,
    procedureProfilePath: procedureProfile.profilePath,
    kickoffReceiptPath,
    kickoffReceipt,
    procedureProfile,
    vmProfileId,
    governedProfile,
    vmName: procedureProfile.defaults.vmName,
    guestUser: governedProfile.user,
    guestPasswordFilePath:
      parsed.guestPasswordFile ?? resolveDefaultGuestPasswordFile(deps),
    marketplaceItemName:
      parsed.marketplaceItemName ?? procedureProfile.guestPreparation.extensionMarketplaceItemName,
    marketplaceUrl: procedureProfile.guestPreparation.extensionMarketplaceUrl,
    waitTimeoutMs: parsed.waitTimeoutMs ?? procedureProfile.defaults.waitTimeoutMs ?? defaultWaitTimeoutMs,
    pollIntervalMs:
      parsed.pollIntervalMs ?? procedureProfile.defaults.pollIntervalMs ?? defaultPollIntervalMs,
    installTimeoutMs:
      parsed.installTimeoutMs ?? procedureProfile.defaults.installTimeoutMs ?? defaultInstallTimeoutMs,
    outputRoot,
    outputDirectory,
    readyProcedureProfilePath: procedureProfile.guestPreparation.readyProcedureProfilePath,
    files: {
      receiptPath: path.join(outputDirectory, receiptFileName),
      pollStdoutPath: path.join(outputDirectory, 'guest-preparation-poll.stdout.log'),
      pollStderrPath: path.join(outputDirectory, 'guest-preparation-poll.stderr.log'),
      installStdoutPath: path.join(outputDirectory, 'guest-preparation-install.stdout.log'),
      installStderrPath: path.join(outputDirectory, 'guest-preparation-install.stderr.log'),
      vmInfoPath: path.join(outputDirectory, 'virtualbox-showvminfo-machinereadable.txt')
    }
  };
}

function runVirtualBoxVmGuestPreparationProcedureLane(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const resolveVBoxManageCommandImpl = deps.resolveVBoxManageCommandImpl ?? resolveVBoxManageCommand;
  const translateAnyPathToWindowsImpl = deps.translateAnyPathToWindowsImpl ?? translateAnyPathToWindows;
  const runVBoxManageImpl = deps.runVBoxManageImpl ?? runVBoxManageCommand;
  const runVirtualBoxVmGuestReadyProbeImpl =
    deps.runVirtualBoxVmGuestReadyProbeImpl ?? runVirtualBoxVmGuestReadyProbe;
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const captureTimestampImpl =
    deps.captureTimestampImpl ?? (() => new Date(nowMsImpl()).toISOString());

  const expected = options.procedureProfile.guestPreparation;
  const pollAttempts = [];
  const nonAuthoritativeReasons = [];
  const kickoffSummary = summarizeKickoffReceipt(options.kickoffReceipt);
  const checks = {
    guestPasswordFile: {
      status: checkStatus(existsSyncImpl(options.guestPasswordFilePath)),
      guestPasswordFilePath: options.guestPasswordFilePath
    },
    kickoffReceipt: {
      status: 'failed',
      kickoffReceiptPath: options.kickoffReceiptPath
    },
    marketplaceSource: {
      status: 'passed',
      marketplaceItemName: options.marketplaceItemName,
      marketplaceUrl: options.marketplaceUrl
    }
  };

  if (checks.guestPasswordFile.status !== 'passed') {
    nonAuthoritativeReasons.push(`guest-password-file-missing: ${options.guestPasswordFilePath}`);
  }
  if (options.kickoffReceipt?.schemaVersion !== kickoffReceiptSchemaVersion) {
    nonAuthoritativeReasons.push(
      `kickoff-receipt-schema-mismatch: expected ${kickoffReceiptSchemaVersion}, got ${options.kickoffReceipt?.schemaVersion ?? 'unknown'}`
    );
  } else if (options.kickoffReceipt?.authorityStatus !== 'authoritative') {
    nonAuthoritativeReasons.push(
      `kickoff-receipt-not-authoritative: ${options.kickoffReceipt?.authorityStatus ?? 'unknown'}`
    );
  } else if (options.kickoffReceipt?.kickoffStatus !== 'launched') {
    nonAuthoritativeReasons.push(
      `kickoff-receipt-not-launched: ${options.kickoffReceipt?.kickoffStatus ?? 'unknown'}`
    );
  } else if (options.kickoffReceipt?.vmProfileId !== expected.vmProfileId) {
    nonAuthoritativeReasons.push(
      `kickoff-receipt-vm-profile-mismatch: ${options.kickoffReceipt?.vmProfileId ?? 'unknown'}`
    );
  } else if (options.kickoffReceipt?.vmName !== options.vmName) {
    nonAuthoritativeReasons.push(
      `kickoff-receipt-vm-name-mismatch: ${options.kickoffReceipt?.vmName ?? 'unknown'}`
    );
  } else {
    checks.kickoffReceipt = {
      status: 'passed',
      kickoffReceiptPath: options.kickoffReceiptPath,
      attemptId: options.kickoffReceipt.attemptId ?? null
    };
  }

  const vboxManageCommand = resolveVBoxManageCommandImpl(deps);
  checks.vboxManage = {
    status: checkStatus(Boolean(vboxManageCommand)),
    command: vboxManageCommand ?? null
  };
  if (!vboxManageCommand) {
    nonAuthoritativeReasons.push('vboxmanage-unavailable');
  }

  let vmInfo = null;
  let lastProbeResult = null;
  let lastProbeSummary = null;
  let guestReadyReceipt = null;
  let guestPasswordFileWindows = null;
  let guestTempDirectory = `/home/${options.guestUser}/.mprr-vm-guest-preparation`;
  let guestPasswordFileGuestPath = `${guestTempDirectory}/vihs-password.txt`;
  let destroyResult = null;
  let installResult = null;

  try {
    if (nonAuthoritativeReasons.length > 0) {
      throw new Error(nonAuthoritativeReasons.join('; '));
    }

    const vmLookupResult = runVBoxManageImpl(
      vboxManageCommand,
      ['showvminfo', options.vmName, '--machinereadable'],
      deps
    );
    writeText(
      options.files.vmInfoPath,
      `${vmLookupResult.stdout}${vmLookupResult.stderr ? `\n${vmLookupResult.stderr}` : ''}`,
      deps
    );
    if (vmLookupResult.status !== 0) {
      throw new Error(
        `vm-not-found-or-inaccessible: ${vmLookupResult.stderr.trim() || vmLookupResult.stdout.trim() || options.vmName}`
      );
    }
    vmInfo = parseMachineReadableOutput(vmLookupResult.stdout);
    checks.vmRunning = {
      status: checkStatus(vmInfo.VMState === 'running'),
      vmState: vmInfo.VMState ?? null
    };
    if (checks.vmRunning.status !== 'passed') {
      throw new Error(`vm-not-running: ${vmInfo.VMState ?? 'unknown'}`);
    }

    guestPasswordFileWindows =
      translateAnyPathToWindowsImpl(options.guestPasswordFilePath, deps) ?? options.guestPasswordFilePath;

    const deadline = nowMsImpl() + options.waitTimeoutMs;
    while (nowMsImpl() <= deadline) {
      const guestProbeResult = runVBoxManageImpl(
        vboxManageCommand,
        [
          'guestcontrol',
          options.vmName,
          'run',
          '--exe=/usr/bin/env',
          `--username=${options.guestUser}`,
          `--passwordfile=${guestPasswordFileWindows}`,
          '--wait-stdout',
          '--wait-stderr',
          `--timeout=${String(options.pollIntervalMs)}`,
          '--',
          'bash',
          '-lc',
          buildGuestProbeScript(expected.installedExtensionId)
        ],
        deps
      );

      lastProbeResult = guestProbeResult;
      writeText(options.files.pollStdoutPath, guestProbeResult.stdout, deps);
      writeText(options.files.pollStderrPath, guestProbeResult.stderr, deps);

      if (guestProbeResult.status === 0) {
        lastProbeSummary = parseGuestProbeStdout(guestProbeResult.stdout, expected.installedExtensionId);
        pollAttempts.push({
          capturedAt: captureTimestampImpl(),
          guestControlStatus: 'passed',
          baseReady: lastProbeSummary.baseReady,
          guestAdditionsInstalled: lastProbeSummary.guestAdditionsInstalled,
          codeCommandAvailable: lastProbeSummary.codeCommandAvailable,
          extensionInstalled: lastProbeSummary.extensionInstalled
        });

        if (lastProbeSummary.baseReady && lastProbeSummary.guestAdditionsInstalled) {
          break;
        }
      } else {
        pollAttempts.push({
          capturedAt: captureTimestampImpl(),
          guestControlStatus: 'failed',
          errorSummary: guestProbeResult.stderr.trim() || guestProbeResult.stdout.trim() || 'unknown error'
        });
      }

      sleepImpl(options.pollIntervalMs);
    }

    if (!lastProbeSummary || !lastProbeSummary.baseReady || !lastProbeSummary.guestAdditionsInstalled) {
      throw new Error(
        lastProbeResult?.status === 0
          ? 'guest-base-ready-or-vboxadd-not-ready-before-timeout'
          : `guestcontrol-not-ready-before-timeout: ${lastProbeResult?.stderr.trim() || lastProbeResult?.stdout.trim() || 'unknown error'}`
      );
    }

    if (!lastProbeSummary.codeCommandAvailable || !lastProbeSummary.extensionInstalled) {
      const mkdirResult = runVBoxManageImpl(
        vboxManageCommand,
        [
          'guestcontrol',
          options.vmName,
          'mkdir',
          '--parents',
          `--username=${options.guestUser}`,
          `--passwordfile=${guestPasswordFileWindows}`,
          guestTempDirectory
        ],
        deps
      );
      if (mkdirResult.status !== 0) {
        throw new Error(`guest-mkdir-failed: ${mkdirResult.stderr.trim() || mkdirResult.stdout.trim() || guestTempDirectory}`);
      }

      const copyPasswordResult = runVBoxManageImpl(
        vboxManageCommand,
        [
          'guestcontrol',
          options.vmName,
          'copyto',
          `--username=${options.guestUser}`,
          `--passwordfile=${guestPasswordFileWindows}`,
          `--target-directory=${guestTempDirectory}`,
          guestPasswordFileWindows
        ],
        deps
      );
      if (copyPasswordResult.status !== 0) {
        throw new Error(`guest-copy-password-failed: ${copyPasswordResult.stderr.trim() || copyPasswordResult.stdout.trim() || guestPasswordFileGuestPath}`);
      }

      installResult = runVBoxManageImpl(
        vboxManageCommand,
        [
          'guestcontrol',
          options.vmName,
          'run',
          '--exe=/usr/bin/env',
          `--username=${options.guestUser}`,
          `--passwordfile=${guestPasswordFileWindows}`,
          '--wait-stdout',
          '--wait-stderr',
          `--timeout=${String(options.installTimeoutMs)}`,
          '--',
          'bash',
          '-lc',
          buildGuestPreparationScript(
            guestPasswordFileGuestPath,
            options.marketplaceItemName,
            expected.installedExtensionId,
            expected.codeInstallChannel
          )
        ],
        deps
      );
      writeText(options.files.installStdoutPath, installResult.stdout, deps);
      writeText(options.files.installStderrPath, installResult.stderr, deps);
      if (installResult.status !== 0) {
        throw new Error(
          `guest-provisioning-failed: ${installResult.stderr.trim() || installResult.stdout.trim() || 'unknown error'}`
        );
      }
    } else {
      writeText(options.files.installStdoutPath, '__MPRR_GUEST_PREPARATION_SKIPPED__=already-prepared\n', deps);
      writeText(options.files.installStderrPath, '', deps);
    }

    guestReadyReceipt = runVirtualBoxVmGuestReadyProbeImpl(
      {
        procedureProfilePath: options.readyProcedureProfilePath,
        vmName: options.vmName,
        guestPasswordFile: options.guestPasswordFilePath
      },
      deps
    );
    if (guestReadyReceipt.authorityStatus !== 'authoritative') {
      throw new Error(
        `guest-ready-not-authoritative: ${(guestReadyReceipt.nonAuthoritativeReasons ?? []).join('; ') || 'unknown'}`
      );
    }

    const receipt = {
      schemaVersion: 'virtualbox-vm-guest-preparation-receipt-v1',
      startedAt: options.now.toISOString(),
      completedAt: new Date().toISOString(),
      authorityStatus: 'authoritative',
      preparationStatus: 'prepared',
      procedure: summarizeProcedureProfile(options.procedureProfile),
      fixture: options.procedureProfile.fixture,
      vmProfileId: expected.vmProfileId,
      vmName: options.vmName,
      guestPlatformId: expected.guestPlatformId,
      installedExtensionId: expected.installedExtensionId,
      outputDirectory: options.outputDirectory,
      files: {
        receiptPath: options.files.receiptPath,
        vmInfoPath: options.files.vmInfoPath,
        pollStdoutPath: options.files.pollStdoutPath,
        pollStderrPath: options.files.pollStderrPath,
        installStdoutPath: options.files.installStdoutPath,
        installStderrPath: options.files.installStderrPath
      },
      packageSource: {
        installSource: 'marketplace',
        marketplaceItemName: options.marketplaceItemName,
        marketplaceUrl: options.marketplaceUrl,
        codeInstallChannel: expected.codeInstallChannel
      },
      probe: {
        guestUser: options.guestUser,
        waitTimeoutMs: options.waitTimeoutMs,
        pollIntervalMs: options.pollIntervalMs,
        installTimeoutMs: options.installTimeoutMs,
        vboxManageCommand
      },
      checks,
      pollAttempts,
      kickoff: kickoffSummary,
      preProvisionSummary: lastProbeSummary,
      guestReadyReceipt: summarizeGuestReadyReceipt(guestReadyReceipt),
      nonAuthoritativeReasons: [],
      cleanup: null
    };
    writeJson(options.files.receiptPath, receipt, deps);
    return receipt;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    nonAuthoritativeReasons.push(reason);

    if (!destroyResult) {
      if (!vboxManageCommand) {
        destroyResult = buildSkippedDestroyResult('vboxmanage-unavailable');
      } else {
        if (!vmInfo) {
          const refreshedLookup = runVBoxManageImpl(
            vboxManageCommand,
            ['showvminfo', options.vmName, '--machinereadable'],
            deps
          );
          if (refreshedLookup.status === 0) {
            vmInfo = parseMachineReadableOutput(refreshedLookup.stdout);
          }
        }
        if (!vmInfo) {
          destroyResult = buildSkippedDestroyResult('vm-not-found-or-inaccessible');
        } else {
        destroyResult = destroyVmLineage(
          options.vmName,
          vmInfo.VMState ?? null,
          vboxManageCommand,
          runVBoxManageImpl,
          deps
        );
        }
      }
    }

    const receipt = {
      schemaVersion: 'virtualbox-vm-guest-preparation-receipt-v1',
      startedAt: options.now.toISOString(),
      completedAt: captureTimestampImpl(),
      authorityStatus: 'non-authoritative',
      preparationStatus: 'poisoned',
      procedure: summarizeProcedureProfile(options.procedureProfile),
      fixture: options.procedureProfile.fixture,
      vmProfileId: expected.vmProfileId,
      vmName: options.vmName,
      guestPlatformId: expected.guestPlatformId,
      installedExtensionId: expected.installedExtensionId,
      outputDirectory: options.outputDirectory,
      files: {
        receiptPath: options.files.receiptPath,
        vmInfoPath: options.files.vmInfoPath,
        pollStdoutPath: options.files.pollStdoutPath,
        pollStderrPath: options.files.pollStderrPath,
        installStdoutPath: options.files.installStdoutPath,
        installStderrPath: options.files.installStderrPath
      },
      packageSource: {
        installSource: 'marketplace',
        marketplaceItemName: options.marketplaceItemName,
        marketplaceUrl: options.marketplaceUrl,
        codeInstallChannel: expected.codeInstallChannel
      },
      probe: {
        guestUser: options.guestUser,
        waitTimeoutMs: options.waitTimeoutMs,
        pollIntervalMs: options.pollIntervalMs,
        installTimeoutMs: options.installTimeoutMs,
        vboxManageCommand: vboxManageCommand ?? null
      },
      checks,
      pollAttempts,
      kickoff: kickoffSummary,
      preProvisionSummary: lastProbeSummary,
      guestReadyReceipt: guestReadyReceipt ? summarizeGuestReadyReceipt(guestReadyReceipt) : null,
      nonAuthoritativeReasons,
      cleanup: {
        destroyOnNonAuthoritative: true,
        destroyResult
      },
      installResult: summarizeVBoxResult(installResult)
    };
    writeJson(options.files.receiptPath, receipt, deps);
    return receipt;
  }
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runVirtualBoxVmGuestPreparationProcedureLane(parsed);
  process.stdout.write(`${parsed.json ? JSON.stringify(receipt, null, 2) : JSON.stringify(receipt, null, 2)}\n`);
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
  buildGuestPreparationScript,
  loadKickoffReceipt,
  parseArgs,
  receiptFileName,
  resolveEffectiveOptions,
  runVBoxManageCommand,
  runVirtualBoxVmGuestPreparationProcedureLane
};
