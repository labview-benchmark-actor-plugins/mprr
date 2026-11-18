#!/usr/bin/env node

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  defaultViHistorySuiteVirtualBoxVmGuestReviewCaptureProcedureProfilePath,
  loadProcedureProfile,
  summarizeProcedureProfile
} = require('./loadProcedureProfile.js');
const {
  GovernedProfiles,
  parseMachineReadableOutput,
  resolveVBoxManageCommand,
  translateAnyPathToWindows
} = require('./runInstalledRuntimeVirtualBoxVmBootstrap.js');
const {
  guestPasswordFileEnvKey,
  guestPasswordFileProfileSegments,
  resolveGuestPasswordFile
} = require('./resolvePortableGuestPasswordFile.js');

const receiptFileName = 'virtualbox-vm-guest-ready-receipt.json';
const vmInfoFileName = 'virtualbox-showvminfo-machinereadable.txt';
const guestProbeStdoutFileName = 'virtualbox-vm-guest-ready-probe.stdout.log';
const guestProbeStderrFileName = 'virtualbox-vm-guest-ready-probe.stderr.log';
const defaultGuestProbeTimeoutMs = 30000;
const defaultGuestPasswordFilePath = path.join(os.homedir(), ...guestPasswordFileProfileSegments);

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmGuestReadyProbe.js [--procedure-profile <path>] [--output-root <path>] [--vm-name <name>] [--guest-user <name>] [--guest-password-file <path>] [--timeout-ms <integer>] [--destroy-on-non-authoritative] [--json]',
    '',
    'Retain one governed VirtualBox VM guest-ready receipt for the explicit vi-history-suite Ubuntu guest boundary. The probe stays authoritative only when the governed VM name, running VM state, guest control, base-ready marker, Guest Additions marker, and installed vi-history-suite extension all hold. When --destroy-on-non-authoritative is supplied, the probed VM lineage is destroyed after the non-authoritative receipt is retained.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'virtualbox-vm-guest-ready')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'virtualbox-vm-guest-ready';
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
    outputRoot: null,
    vmName: null,
    guestUser: null,
    guestPasswordFile: null,
    timeoutMs: defaultGuestProbeTimeoutMs,
    destroyOnNonAuthoritative: false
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
    if (argument === '--output-root') {
      parsed.outputRoot = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--vm-name') {
      parsed.vmName = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--guest-user') {
      parsed.guestUser = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--guest-password-file') {
      parsed.guestPasswordFile = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--timeout-ms') {
      parsed.timeoutMs = parseInteger(argument, argv[++index], 1);
      continue;
    }
    if (argument === '--destroy-on-non-authoritative') {
      parsed.destroyOnNonAuthoritative = true;
      continue;
    }

    throw new Error(`Unknown argument: ${argument}`);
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

function checkStatus(passed) {
  return passed ? 'passed' : 'failed';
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

function buildGuestProbeScript(installedExtensionId) {
  return [
    'set -euo pipefail',
    'if [ -f /var/lib/vihs/base-ready ]; then echo "__MPRR_BASE_READY__=yes"; else echo "__MPRR_BASE_READY__=no"; fi',
    'if [ -f /var/lib/vihs/vboxadd-installed ]; then echo "__MPRR_VBOXADD__=yes"; else echo "__MPRR_VBOXADD__=no"; fi',
    'if command -v code >/dev/null 2>&1; then echo "__MPRR_CODE__=yes"; else echo "__MPRR_CODE__=no"; fi',
    `extension_dir=$(find "$HOME/.vscode/extensions" -maxdepth 1 -mindepth 1 -type d -name '${installedExtensionId}-*' -print -quit 2>/dev/null || true)`,
    'printf "__MPRR_EXTENSION_DIR__=%s\\n" "$extension_dir"',
    'if command -v code >/dev/null 2>&1; then',
    '  echo "__MPRR_EXTENSIONS_BEGIN__"',
    '  code --list-extensions --show-versions 2>/dev/null || true',
    '  echo "__MPRR_EXTENSIONS_END__"',
    'fi'
  ].join('\n');
}

function parseGuestProbeStdout(stdout, installedExtensionId) {
  let baseReady = false;
  let guestAdditionsInstalled = false;
  let codeCommandAvailable = false;
  let extensionDirectory = null;
  let collectingExtensions = false;
  const extensionLines = [];

  for (const rawLine of String(stdout ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    if (line === '__MPRR_EXTENSIONS_BEGIN__') {
      collectingExtensions = true;
      continue;
    }
    if (line === '__MPRR_EXTENSIONS_END__') {
      collectingExtensions = false;
      continue;
    }
    if (collectingExtensions) {
      extensionLines.push(line);
      continue;
    }
    if (line === '__MPRR_BASE_READY__=yes') {
      baseReady = true;
      continue;
    }
    if (line === '__MPRR_VBOXADD__=yes') {
      guestAdditionsInstalled = true;
      continue;
    }
    if (line === '__MPRR_CODE__=yes') {
      codeCommandAvailable = true;
      continue;
    }
    if (line.startsWith('__MPRR_EXTENSION_DIR__=')) {
      extensionDirectory = line.slice('__MPRR_EXTENSION_DIR__='.length) || null;
    }
  }

  const extensionLine =
    extensionLines.find((line) => line === installedExtensionId || line.startsWith(`${installedExtensionId}@`)) ??
    null;
  const extensionVersionFromLine = extensionLine?.includes('@')
    ? extensionLine.split('@').slice(1).join('@') || null
    : null;
  const extensionVersionFromDirectory = extensionDirectory
    ? path.basename(extensionDirectory).replace(`${installedExtensionId}-`, '') || null
    : null;
  const extensionInstalled = Boolean(extensionLine || extensionDirectory);

  return {
    baseReady,
    guestAdditionsInstalled,
    codeCommandAvailable,
    extensionDirectory,
    extensionLines,
    extensionLine,
    extensionInstalled,
    extensionVersion: extensionVersionFromLine ?? extensionVersionFromDirectory
  };
}

function summarizeVmInfo(vmInfo, governedProfile) {
  if (!vmInfo) {
    return null;
  }

  return {
    name: vmInfo.name ?? null,
    vmState: vmInfo.VMState ?? null,
    osType: vmInfo.ostype ?? null,
    memoryMB: vmInfo.memory ? Number.parseInt(vmInfo.memory, 10) : null,
    cpus: vmInfo.cpus ? Number.parseInt(vmInfo.cpus, 10) : null,
    sharedFolderName:
      vmInfo.SharedFolderNameMachineMapping1 ??
      vmInfo.SharedFolderNameGlobalMapping1 ??
      governedProfile.sharedFolderName ??
      null,
    sharedFolderPath:
      vmInfo.SharedFolderPathMachineMapping1 ??
      vmInfo.SharedFolderPathGlobalMapping1 ??
      null
  };
}

/**
 * Resolve the guest password file when no --guest-password-file is given:
 *   1. MPRR_GUEST_PASSWORD_FILE when set.
 *   2. Else ~/.codex/.sandbox-secrets/vihs-linux-vm-rebuild-password.txt when it exists.
 *   3. Else the same file under the current Windows user's profile when it exists.
 *   4. Else the home-directory path, so the probe fails closed on guest-password-file-missing.
 */
function resolveDefaultGuestPasswordFile(deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const env = deps.env ?? process.env;
  const override = env[guestPasswordFileEnvKey];
  if (typeof override === 'string' && override.trim().length > 0) {
    return override.trim();
  }

  if (existsSyncImpl(defaultGuestPasswordFilePath)) {
    return defaultGuestPasswordFilePath;
  }

  const windowsProfileCandidate = resolveGuestPasswordFile({
    env,
    resolveWindowsUserProfileImpl: deps.resolveWindowsUserProfileImpl
  });
  return windowsProfileCandidate && existsSyncImpl(windowsProfileCandidate)
    ? windowsProfileCandidate
    : defaultGuestPasswordFilePath;
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadProcedureProfileImpl = deps.loadProcedureProfileImpl ?? loadProcedureProfile;
  const procedureProfile = loadProcedureProfileImpl(
    parsed.procedureProfilePath ?? defaultViHistorySuiteVirtualBoxVmGuestReviewCaptureProcedureProfilePath,
    deps
  );

  if (procedureProfile.procedureKind !== 'virtualbox-vm-guest-review-capture') {
    throw new Error(`Unsupported procedure kind: ${procedureProfile.procedureKind}.`);
  }

  const vmProfileId = procedureProfile.guestPrerequisites.vmProfileId;
  const governedProfile = GovernedProfiles[vmProfileId];
  if (!governedProfile) {
    throw new Error(`Unsupported governed VM profile id for guest-ready probe: ${vmProfileId}.`);
  }

  const vmName = parsed.vmName ?? procedureProfile.guestPrerequisites.vmName;
  const outputRoot =
    parsed.outputRoot ?? procedureProfile.fixtureArtifactRoots.vmGuestReadyReceiptRoot;
  const outputDirectory = path.join(
    outputRoot,
    `${sanitizePathSegment(vmName)}-${formatUtcPathTimestamp(now)}`
  );

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    now,
    procedureProfilePath: procedureProfile.profilePath,
    procedureProfile,
    vmProfileId,
    governedProfile,
    vmName,
    guestUser: parsed.guestUser ?? governedProfile.user,
    guestPasswordFilePath:
      parsed.guestPasswordFile ?? resolveDefaultGuestPasswordFile(deps),
    timeoutMs: parsed.timeoutMs ?? defaultGuestProbeTimeoutMs,
    destroyOnNonAuthoritative: parsed.destroyOnNonAuthoritative === true,
    outputRoot,
    outputDirectory,
    files: {
      receiptPath: path.join(outputDirectory, receiptFileName),
      vmInfoPath: path.join(outputDirectory, vmInfoFileName),
      guestProbeStdoutPath: path.join(outputDirectory, guestProbeStdoutFileName),
      guestProbeStderrPath: path.join(outputDirectory, guestProbeStderrFileName)
    }
  };
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }

  return [
    `Guest-ready authority: ${receipt.authorityStatus}`,
    `VM: ${receipt.vmName}`,
    `Profile: ${receipt.vmProfileId}`,
    `Guest platform: ${receipt.guestPlatformId}`,
    `Installed extension: ${receipt.installedExtensionId}`,
    `Receipt: ${receipt.files.receiptPath}`,
    receipt.cleanup?.destroyResult
      ? `Destroy-on-non-authoritative: ${receipt.cleanup.destroyResult.status}`
      : `Destroy-on-non-authoritative: ${receipt.cleanup?.destroyOnNonAuthoritative ? 'requested' : 'not-requested'}`,
    ...receipt.nonAuthoritativeReasons.map((reason) => `- ${reason}`)
  ].join('\n');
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

function buildSkippedDestroyResult(reason) {
  return {
    attempted: false,
    status: 'skipped',
    reason,
    poweroff: null,
    unregister: null
  };
}

function destroyVmLineage(vmName, vmState, vboxManageCommand, deps = {}) {
  const runVBoxManageImpl = deps.runVBoxManageImpl ?? runVBoxManageCommand;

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

function runVirtualBoxVmGuestReadyProbe(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const resolveVBoxManageCommandImpl =
    deps.resolveVBoxManageCommandImpl ?? resolveVBoxManageCommand;
  const translateAnyPathToWindowsImpl =
    deps.translateAnyPathToWindowsImpl ?? translateAnyPathToWindows;
  const runVBoxManageImpl = deps.runVBoxManageImpl ?? runVBoxManageCommand;

  const expected = options.procedureProfile.guestPrerequisites;
  const nonAuthoritativeReasons = [];
  const checks = {};

  checks.governedVmName = {
    status: checkStatus(options.vmName === expected.vmName),
    expectedVmName: expected.vmName,
    actualVmName: options.vmName
  };
  if (checks.governedVmName.status !== 'passed') {
    nonAuthoritativeReasons.push(
      `governed-vm-name-drift: expected ${expected.vmName}, got ${options.vmName}`
    );
  }

  checks.guestPasswordFile = {
    status: checkStatus(existsSyncImpl(options.guestPasswordFilePath)),
    guestPasswordFilePath: options.guestPasswordFilePath
  };
  if (checks.guestPasswordFile.status !== 'passed') {
    nonAuthoritativeReasons.push(
      `guest-password-file-missing: ${options.guestPasswordFilePath}`
    );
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
  let vmLookupResult = null;
  let guestProbeResult = null;
  let guestProbeSummary = null;

  if (vboxManageCommand) {
    vmLookupResult = runVBoxManageImpl(
      vboxManageCommand,
      ['showvminfo', options.vmName, '--machinereadable'],
      deps
    );
    writeText(
      options.files.vmInfoPath,
      `${vmLookupResult.stdout}${vmLookupResult.stderr ? `\n${vmLookupResult.stderr}` : ''}`,
      deps
    );

    checks.vmLookup = {
      status: checkStatus(vmLookupResult.status === 0),
      vmState: null
    };

    if (vmLookupResult.status !== 0) {
      nonAuthoritativeReasons.push(
        `vm-not-found-or-inaccessible: ${vmLookupResult.stderr.trim() || vmLookupResult.stdout.trim() || options.vmName}`
      );
    } else {
      vmInfo = parseMachineReadableOutput(vmLookupResult.stdout);
      checks.vmLookup.vmState = vmInfo.VMState ?? null;
      checks.vmRunning = {
        status: checkStatus(vmInfo.VMState === 'running'),
        vmState: vmInfo.VMState ?? null
      };
      if (checks.vmRunning.status !== 'passed') {
        nonAuthoritativeReasons.push(`vm-not-running: ${vmInfo.VMState ?? 'unknown'}`);
      }
    }

    if (
      vmLookupResult.status === 0 &&
      vmInfo?.VMState === 'running' &&
      checks.guestPasswordFile.status === 'passed'
    ) {
      const guestPasswordFileWindows =
        translateAnyPathToWindowsImpl(options.guestPasswordFilePath, deps) ??
        options.guestPasswordFilePath;
      guestProbeResult = runVBoxManageImpl(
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
          `--timeout=${String(options.timeoutMs)}`,
          '--',
          'bash',
          '-lc',
          buildGuestProbeScript(expected.installedExtensionId)
        ],
        deps
      );

      writeText(options.files.guestProbeStdoutPath, guestProbeResult.stdout, deps);
      writeText(options.files.guestProbeStderrPath, guestProbeResult.stderr, deps);

      checks.guestControl = {
        status: checkStatus(guestProbeResult.status === 0),
        guestUser: options.guestUser,
        timeoutMs: options.timeoutMs
      };

      if (guestProbeResult.status !== 0) {
        nonAuthoritativeReasons.push(
          `guestcontrol-failed: ${guestProbeResult.stderr.trim() || guestProbeResult.stdout.trim() || 'unknown error'}`
        );
      } else {
        guestProbeSummary = parseGuestProbeStdout(
          guestProbeResult.stdout,
          expected.installedExtensionId
        );
        checks.baseReadyMarker = {
          status: checkStatus(guestProbeSummary.baseReady),
          markerPath: '/var/lib/vihs/base-ready'
        };
        checks.guestAdditionsMarker = {
          status: checkStatus(guestProbeSummary.guestAdditionsInstalled),
          markerPath: '/var/lib/vihs/vboxadd-installed'
        };
        checks.codeCommand = {
          status: checkStatus(guestProbeSummary.codeCommandAvailable),
          command: 'code --list-extensions --show-versions'
        };
        checks.installedExtension = {
          status: checkStatus(guestProbeSummary.extensionInstalled),
          installedExtensionId: expected.installedExtensionId,
          installedExtensionVersion: guestProbeSummary.extensionVersion ?? null,
          extensionDirectory: guestProbeSummary.extensionDirectory ?? null
        };

        if (checks.baseReadyMarker.status !== 'passed') {
          nonAuthoritativeReasons.push('guest-base-ready-marker-missing');
        }
        if (checks.guestAdditionsMarker.status !== 'passed') {
          nonAuthoritativeReasons.push('guest-additions-marker-missing');
        }
        if (checks.codeCommand.status !== 'passed') {
          nonAuthoritativeReasons.push('guest-code-command-missing');
        }
        if (checks.installedExtension.status !== 'passed') {
          nonAuthoritativeReasons.push(
            `installed-extension-missing: ${expected.installedExtensionId}`
          );
        }
      }
    } else {
      writeText(options.files.guestProbeStdoutPath, '', deps);
      writeText(options.files.guestProbeStderrPath, '', deps);
      checks.guestControl = {
        status: 'failed',
        guestUser: options.guestUser,
        timeoutMs: options.timeoutMs
      };
    }
  } else {
    writeText(options.files.vmInfoPath, '', deps);
    writeText(options.files.guestProbeStdoutPath, '', deps);
    writeText(options.files.guestProbeStderrPath, '', deps);
  }

  const authorityStatus =
    nonAuthoritativeReasons.length === 0 ? 'authoritative' : 'non-authoritative';
  let destroyResult = null;
  if (options.destroyOnNonAuthoritative) {
    if (authorityStatus !== 'non-authoritative') {
      destroyResult = buildSkippedDestroyResult('authoritative-receipt');
    } else if (!vboxManageCommand) {
      destroyResult = buildSkippedDestroyResult('vboxmanage-unavailable');
    } else if (vmLookupResult?.status !== 0) {
      destroyResult = buildSkippedDestroyResult('vm-not-found-or-inaccessible');
    } else {
      destroyResult = destroyVmLineage(options.vmName, vmInfo?.VMState ?? null, vboxManageCommand, {
        ...deps,
        runVBoxManageImpl
      });
    }
  }
  const receipt = {
    schemaVersion: expected.readinessReceiptSchema,
    authorityStatus,
    capturedAt: options.now.toISOString(),
    vmProfileId: expected.vmProfileId,
    vmName: options.vmName,
    guestPlatformId: expected.guestPlatformId,
    installedExtensionId: expected.installedExtensionId,
    procedure: summarizeProcedureProfile(options.procedureProfile),
    fixture: options.procedureProfile.fixture,
    outputDirectory: options.outputDirectory,
    files: {
      receiptPath: options.files.receiptPath,
      vmInfoPath: options.files.vmInfoPath,
      guestProbeStdoutPath: options.files.guestProbeStdoutPath,
      guestProbeStderrPath: options.files.guestProbeStderrPath
    },
    probe: {
      guestUser: options.guestUser,
      timeoutMs: options.timeoutMs,
      vboxManageCommand: vboxManageCommand ?? null
    },
    cleanup: {
      destroyOnNonAuthoritative: options.destroyOnNonAuthoritative,
      destroyResult
    },
    vmInfoSummary: summarizeVmInfo(vmInfo, options.governedProfile),
    checks,
    nonAuthoritativeReasons
  };

  writeJson(options.files.receiptPath, receipt, deps);
  return receipt;
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runVirtualBoxVmGuestReadyProbe(parsed);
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
  buildGuestProbeScript,
  defaultGuestPasswordFilePath,
  defaultGuestProbeTimeoutMs,
  guestProbeStderrFileName,
  guestProbeStdoutFileName,
  parseArgs,
  parseGuestProbeStdout,
  receiptFileName,
  resolveDefaultGuestPasswordFile,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestReadyProbe,
  vmInfoFileName
};
