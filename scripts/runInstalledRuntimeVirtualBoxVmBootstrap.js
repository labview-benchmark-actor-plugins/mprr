#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const GovernedProfiles = {
  'ubuntu-24.04-lts-desktop-amd64': {
    vmName: 'vi-history-suite-ubuntu-24.04.4',
    basefolderCandidates: ['D:\\VirtualBox VMs', 'C:\\VirtualBox VMs'],
    diskSizeMB: 81920,
    osType: 'Ubuntu_64',
    user: 'vihs',
    fullUserName: 'VI History Suite',
    locale: 'en_US',
    country: 'US',
    timeZone: 'America/Los_Angeles',
    hostname: 'vi-history-suite-ubuntu-24.04.4.local',
    startVm: 'headless',
    installAdditions: true,
    sharedFolderName: 'shared',
    // Joined to the drive root of the chosen basefolder, e.g. C:\vm\shared on a C:-only host.
    sharedFolderRelativePath: 'vm\\shared',
    isoWindowsPath: 'C:\\ubuntu-24.04.4-desktop-amd64.iso',
    isoSha256: '3a4c9877b483ab46d7c3fbe165a0db275e1ae3cfe56a5657e5a47c2f99a99d1e',
    vmProfileArgs: [
      '--memory',
      '12288',
      '--cpus',
      '6',
      '--vram',
      '128',
      '--graphicscontroller',
      'vmsvga',
      '--accelerate3d',
      'on',
      '--boot1',
      'dvd',
      '--boot2',
      'disk',
      '--boot3',
      'none',
      '--boot4',
      'none',
      '--firmware',
      'bios',
      '--audio',
      'default',
      '--audioout',
      'off',
      '--audioin',
      'off',
      '--clipboard-mode',
      'disabled',
      '--draganddrop',
      'disabled',
      '--nic1',
      'nat',
      '--nictype1',
      '82540EM',
      '--mouse',
      'ps2',
      '--keyboard',
      'ps2'
    ]
  }
};

function usage() {
  return [
    'Usage:',
    '  node scripts/runInstalledRuntimeVirtualBoxVmBootstrap.js [--profile <id>] [--vm-name <name>] [--basefolder <windows-path>] [--disk-size-mb <mb>] [--unattended-dry-run|--unattended-install] [--user <name>] [--full-user-name <name>] [--user-password <password> | --user-password-file <path>] [--locale <ll_CC>] [--country <CC>] [--time-zone <tz>] [--hostname <fqdn>] [--start-vm <none|gui|headless|separate>] [--no-install-additions] [--json]',
    '',
    'Create or reconcile the governed Oracle VirtualBox Ubuntu 24.04.4 shell, attach the pinned ISO, and optionally run unattended dry-run/install without depending on VBoxManage unattended detect.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }
  return value;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profile: 'ubuntu-24.04-lts-desktop-amd64',
    vmName: null,
    basefolder: null,
    diskSizeMB: null,
    unattendedMode: 'none',
    user: null,
    fullUserName: null,
    userPassword: null,
    userPasswordFile: null,
    locale: null,
    country: null,
    timeZone: null,
    hostname: null,
    startVm: null,
    installAdditions: null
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
    if (argument === '--profile') {
      parsed.profile = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--vm-name') {
      parsed.vmName = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--basefolder') {
      parsed.basefolder = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--disk-size-mb') {
      parsed.diskSizeMB = Number.parseInt(requireValue(argument, argv[++index]), 10);
      continue;
    }
    if (argument === '--unattended-dry-run') {
      parsed.unattendedMode = 'dry-run';
      continue;
    }
    if (argument === '--unattended-install') {
      parsed.unattendedMode = 'install';
      continue;
    }
    if (argument === '--user') {
      parsed.user = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--full-user-name') {
      parsed.fullUserName = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--user-password') {
      parsed.userPassword = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--user-password-file') {
      parsed.userPasswordFile = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--locale') {
      parsed.locale = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--country') {
      parsed.country = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--time-zone') {
      parsed.timeZone = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--hostname') {
      parsed.hostname = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--start-vm') {
      parsed.startVm = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--no-install-additions') {
      parsed.installAdditions = false;
      continue;
    }
    if (argument === '--install-additions') {
      parsed.installAdditions = true;
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (parsed.userPassword && parsed.userPasswordFile) {
    throw new Error('--user-password and --user-password-file cannot be used together.');
  }
  if (parsed.unattendedMode !== 'none' && !parsed.userPassword && !parsed.userPasswordFile) {
    throw new Error('Unattended dry-run/install requires --user-password or --user-password-file.');
  }
  if (parsed.diskSizeMB !== null && (!Number.isFinite(parsed.diskSizeMB) || parsed.diskSizeMB <= 0)) {
    throw new Error('--disk-size-mb must be a positive integer.');
  }

  return parsed;
}

function translateWindowsPathToWsl(windowsPath) {
  if (!windowsPath) {
    return null;
  }
  const normalized = String(windowsPath).replace(/\//g, '\\');
  const driveMatch = normalized.match(/^([a-zA-Z]):\\(.*)$/);
  if (!driveMatch) {
    return null;
  }
  const drive = driveMatch[1].toLowerCase();
  const tail = driveMatch[2].replace(/\\/g, '/');
  return `/mnt/${drive}/${tail}`;
}

function translateWslPathToWindows(targetPath) {
  if (!targetPath) {
    return null;
  }
  const normalized = String(targetPath).replace(/\\/g, '/');
  const driveMatch = normalized.match(/^\/mnt\/([a-zA-Z])\/(.*)$/);
  if (!driveMatch) {
    return null;
  }
  const drive = driveMatch[1].toUpperCase();
  const tail = driveMatch[2].replace(/\//g, '\\');
  return `${drive}:\\${tail}`;
}

function translateAnyPathToWindows(targetPath, deps = {}) {
  const direct = translateWslPathToWindows(targetPath);
  if (direct) {
    return direct;
  }
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const probe = spawnSyncImpl('wslpath', ['-w', String(targetPath)], {
    encoding: 'utf8',
    shell: false
  });
  if ((probe.status ?? 1) !== 0) {
    return null;
  }
  return String(probe.stdout ?? '').trim() || null;
}

function resolveVBoxManageCommand(deps = {}) {
  if (process.env.VIHS_VBOXMANAGE_COMMAND) {
    return process.env.VIHS_VBOXMANAGE_COMMAND;
  }

  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const candidates = [
    '/mnt/c/Program Files/Oracle/VirtualBox/VBoxManage.exe',
    'C:\\Program Files\\Oracle\\VirtualBox\\VBoxManage.exe',
    'VBoxManage.exe',
    'VBoxManage'
  ];
  for (const candidate of candidates) {
    const probe = spawnSyncImpl(candidate, ['-v'], {
      encoding: 'utf8',
      shell: false
    });
    if ((probe.status ?? 1) === 0) {
      return candidate;
    }
  }
  return null;
}

function resolveProfile(profileId) {
  const profile = GovernedProfiles[profileId];
  if (!profile) {
    throw new Error(`Unsupported profile: ${profileId}`);
  }
  return profile;
}

function resolveBasefolder(profile, explicitBasefolder, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  return (
    explicitBasefolder ??
    profile.basefolderCandidates.find((candidate) => existsSyncImpl(translateWindowsPathToWsl(candidate))) ??
    profile.basefolderCandidates[profile.basefolderCandidates.length - 1]
  );
}

function resolveSharedFolderWindowsPath(profile, basefolder, deps = {}) {
  const chosenBasefolder = basefolder ?? resolveBasefolder(profile, null, deps);
  const driveRoot =
    path.win32.parse(chosenBasefolder).root ||
    path.win32.parse(profile.basefolderCandidates[profile.basefolderCandidates.length - 1]).root;
  return path.win32.join(driveRoot, profile.sharedFolderRelativePath);
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const profile = resolveProfile(parsed.profile);
  const basefolder = resolveBasefolder(profile, parsed.basefolder, deps);

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    profile: parsed.profile,
    vmName: parsed.vmName ?? profile.vmName,
    basefolder,
    sharedFolderWindowsPath: resolveSharedFolderWindowsPath(profile, basefolder),
    diskSizeMB: parsed.diskSizeMB ?? profile.diskSizeMB,
    unattendedMode: parsed.unattendedMode,
    user: parsed.user ?? profile.user,
    fullUserName: parsed.fullUserName ?? profile.fullUserName,
    userPassword: parsed.userPassword,
    userPasswordFile: parsed.userPasswordFile,
    locale: parsed.locale ?? profile.locale,
    country: parsed.country ?? profile.country,
    timeZone: parsed.timeZone ?? profile.timeZone,
    hostname: parsed.hostname ?? profile.hostname,
    startVm: parsed.startVm ?? profile.startVm,
    installAdditions:
      parsed.installAdditions === null ? profile.installAdditions : parsed.installAdditions
  };
}

function hashFileSha256(filePath, deps = {}) {
  const createReadStreamImpl = deps.createReadStreamImpl ?? fs.createReadStream;
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = createReadStreamImpl(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function resolveIsoSurface(options, deps = {}) {
  const profile = resolveProfile(options.profile);
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const expectedWindowsPath = profile.isoWindowsPath;
  const candidatePaths = [translateWindowsPathToWsl(expectedWindowsPath), expectedWindowsPath].filter(Boolean);
  const resolvedPath = candidatePaths.find((candidate) => existsSyncImpl(candidate)) ?? candidatePaths[0] ?? null;
  const exists = resolvedPath ? existsSyncImpl(resolvedPath) : false;
  let actualSha256 = null;
  let hashMethod = 'sha256-stream';
  let hashErrorSummary = '';

  if (exists && resolvedPath) {
    try {
      actualSha256 = await (deps.hashFileImpl ?? hashFileSha256)(resolvedPath, deps);
    } catch (error) {
      hashErrorSummary = error instanceof Error ? error.message : String(error);
    }
  }

  return {
    expectedWindowsPath,
    expectedSha256: profile.isoSha256,
    candidatePaths,
    resolvedPath,
    exists,
    actualSha256,
    hashMethod,
    hashErrorSummary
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

function findMachineSharedFolderHostPath(vmInfo, sharedFolderName) {
  for (const [key, value] of Object.entries(vmInfo ?? {})) {
    const match = /^SharedFolderNameMachineMapping(\d+)$/.exec(key);
    if (match && value === sharedFolderName) {
      const hostPath = vmInfo[`SharedFolderPathMachineMapping${match[1]}`];
      // --machinereadable may escape backslashes; normalize collapses the doubled separators.
      return hostPath ? path.win32.normalize(hostPath) : null;
    }
  }
  return null;
}

// Read the host path of the VM's named machine shared folder, or null when it has none.
function readVmSharedFolderHostPath(vboxManageCommand, vmName, sharedFolderName, deps = {}) {
  const runVBoxManageImpl = deps.runVBoxManageImpl ?? runVBoxManage;
  const result = runVBoxManageImpl(vboxManageCommand, ['showvminfo', vmName, '--machinereadable'], deps);
  ensureSuccess(result, 'showvminfo failed');
  return findMachineSharedFolderHostPath(parseMachineReadableOutput(result.stdout), sharedFolderName);
}

function isSameWindowsPath(left, right) {
  const normalize = (value) => path.win32.normalize(String(value)).replace(/\\+$/, '').toLowerCase();
  return normalize(left) === normalize(right);
}

function runVBoxManage(vboxManageCommand, args, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const result = spawnSyncImpl(vboxManageCommand, args, {
    encoding: 'utf8',
    shell: false
  });
  return {
    command: vboxManageCommand,
    args,
    status: result.status ?? 1,
    stdout: String(result.stdout ?? '').trim(),
    stderr: String(result.stderr ?? '').trim()
  };
}

function isAlreadyExistsError(result) {
  const combined = `${result.stdout}\n${result.stderr}`.toLowerCase();
  return combined.includes('already exists') || combined.includes('already attached');
}

function ensureSuccess(result, summary) {
  if (result.status !== 0) {
    throw new Error(`${summary}: ${(result.stderr || result.stdout).trim()}`);
  }
  return result;
}

function maybeCreateDirectory(targetPath, deps = {}) {
  if (!targetPath) {
    return;
  }
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  if (!existsSyncImpl(targetPath)) {
    mkdirSyncImpl(targetPath, { recursive: true });
  }
}

function summarizeResult(result) {
  return result.stderr || result.stdout || `${result.command} ${result.args.join(' ')}`;
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }
  return [
    `VM shell ready: ${receipt.result.finalVmInfo.name}`,
    `Basefolder: ${receipt.result.basefolder}`,
    `Disk: ${receipt.result.vmPaths.diskPath}`,
    `ISO: ${receipt.result.isoSurface.expectedWindowsPath}`,
    `Unattended mode: ${receipt.result.unattendedMode}`,
    ...receipt.result.actions.map((entry) => `- ${entry}`)
  ].join('\n');
}

async function runBootstrap(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const profile = resolveProfile(options.profile);
  const vboxManageCommand = resolveVBoxManageCommand(deps);
  if (!vboxManageCommand) {
    throw new Error('VBoxManage is unavailable.');
  }

  const isoSurface = await resolveIsoSurface(options, deps);
  if (!isoSurface.exists) {
    throw new Error(`Governed ISO is missing at ${isoSurface.expectedWindowsPath}.`);
  }
  if (isoSurface.actualSha256 !== profile.isoSha256) {
    throw new Error(
      `Governed ISO SHA-256 mismatch for ${isoSurface.expectedWindowsPath}: expected ${profile.isoSha256}, got ${isoSurface.actualSha256 ?? 'unavailable'}.`
    );
  }

  const vmDirectory = path.win32.join(options.basefolder, options.vmName);
  const diskPath = path.win32.join(vmDirectory, 'disk.vdi');
  const diskPathWsl = translateWindowsPathToWsl(diskPath);
  const sharedFolderWsl = translateWindowsPathToWsl(options.sharedFolderWindowsPath);
  if (sharedFolderWsl) {
    maybeCreateDirectory(sharedFolderWsl, deps);
  }

  const actions = [];
  const showBefore = runVBoxManage(vboxManageCommand, ['showvminfo', options.vmName, '--machinereadable'], deps);
  if (showBefore.status !== 0) {
    ensureSuccess(
      runVBoxManage(
        vboxManageCommand,
        ['createvm', '--name', options.vmName, '--ostype', profile.osType, '--basefolder', options.basefolder, '--register'],
        deps
      ),
      'createvm failed'
    );
    actions.push(`Created VM ${options.vmName} in ${options.basefolder}.`);
  } else {
    actions.push(`Reconciled existing VM ${options.vmName} in ${options.basefolder}.`);
  }

  ensureSuccess(
    runVBoxManage(vboxManageCommand, ['modifyvm', options.vmName, ...profile.vmProfileArgs], deps),
    'modifyvm failed'
  );
  actions.push(`Applied governed VM profile to ${options.vmName}.`);

  const storageCtlResult = runVBoxManage(
    vboxManageCommand,
    [
      'storagectl',
      options.vmName,
      '--name',
      'SATA',
      '--add',
      'sata',
      '--controller',
      'IntelAhci',
      '--portcount',
      '4',
      '--bootable',
      'on'
    ],
    deps
  );
  if (storageCtlResult.status === 0) {
    actions.push('Added SATA controller.');
  } else if (isAlreadyExistsError(storageCtlResult)) {
    actions.push('Reconciled SATA controller.');
  } else {
    throw new Error(`storagectl failed: ${summarizeResult(storageCtlResult)}`);
  }

  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  if (!diskPathWsl || !existsSyncImpl(diskPathWsl)) {
    maybeCreateDirectory(path.dirname(diskPathWsl ?? translateWindowsPathToWsl(vmDirectory) ?? vmDirectory), deps);
    ensureSuccess(
      runVBoxManage(
        vboxManageCommand,
        ['createmedium', 'disk', `--filename=${diskPath}`, `--size=${String(options.diskSizeMB)}`, '--format=VDI'],
        deps
      ),
      'createmedium failed'
    );
    actions.push(`Created governed VDI at ${diskPath}.`);
  } else {
    actions.push(`Reconciled governed VDI at ${diskPath}.`);
  }

  ensureSuccess(
    runVBoxManage(
      vboxManageCommand,
      [
        'storageattach',
        options.vmName,
        '--storagectl',
        'SATA',
        '--port',
        '0',
        '--device',
        '0',
        '--type',
        'hdd',
        '--medium',
        diskPath
      ],
      deps
    ),
    'disk storageattach failed'
  );
  actions.push('Attached governed disk on SATA port 0.');

  ensureSuccess(
    runVBoxManage(
      vboxManageCommand,
      [
        'storageattach',
        options.vmName,
        '--storagectl',
        'SATA',
        '--port',
        '1',
        '--device',
        '0',
        '--type',
        'dvddrive',
        '--medium',
        isoSurface.expectedWindowsPath
      ],
      deps
    ),
    'ISO storageattach failed'
  );
  actions.push('Attached governed ISO on SATA port 1.');

  if (sharedFolderWsl && existsSyncImpl(sharedFolderWsl)) {
    const sharedFolderResult = runVBoxManage(
      vboxManageCommand,
      [
        'sharedfolder',
        'add',
        options.vmName,
        '--name',
        profile.sharedFolderName,
        '--hostpath',
        options.sharedFolderWindowsPath,
        '--automount'
      ],
      deps
    );
    if (sharedFolderResult.status === 0) {
      actions.push(`Attached governed shared folder ${options.sharedFolderWindowsPath}.`);
    } else if (isAlreadyExistsError(sharedFolderResult)) {
      const existingHostPath = readVmSharedFolderHostPath(
        vboxManageCommand,
        options.vmName,
        profile.sharedFolderName,
        deps
      );
      if (!existingHostPath || !isSameWindowsPath(existingHostPath, options.sharedFolderWindowsPath)) {
        throw new Error(
          `Governed shared folder ${profile.sharedFolderName} on ${options.vmName} maps to ${existingHostPath ?? 'no readable host path'}, not ${options.sharedFolderWindowsPath}.`
        );
      }
      actions.push(`Reconciled governed shared folder ${options.sharedFolderWindowsPath}.`);
    } else {
      throw new Error(`sharedfolder add failed: ${summarizeResult(sharedFolderResult)}`);
    }
  }

  let unattendedResult = null;
  if (options.unattendedMode !== 'none') {
    const unattendedArgs = [
      'unattended',
      'install',
      options.vmName,
      `--iso=${isoSurface.expectedWindowsPath}`,
      `--user=${options.user}`,
      `--full-user-name=${options.fullUserName}`,
      `--locale=${options.locale}`,
      `--country=${options.country}`,
      `--time-zone=${options.timeZone}`,
      `--hostname=${options.hostname}`,
      `--start-vm=${options.startVm}`
    ];
    if (options.userPassword) {
      unattendedArgs.push(`--user-password=${options.userPassword}`);
    } else if (options.userPasswordFile) {
      const windowsPasswordFile = translateAnyPathToWindows(options.userPasswordFile, deps) ?? options.userPasswordFile;
      unattendedArgs.push(`--user-password-file=${windowsPasswordFile}`);
    }
    unattendedArgs.push(options.installAdditions ? '--install-additions' : '--no-install-additions');
    if (options.unattendedMode === 'dry-run') {
      unattendedArgs.push('--dry-run');
    }
    const unattendedRun = runVBoxManage(vboxManageCommand, unattendedArgs, deps);
    unattendedResult = unattendedRun;
    ensureSuccess(unattendedRun, 'unattended install failed');
  }

  const finalVmInfoResult = runVBoxManage(vboxManageCommand, ['showvminfo', options.vmName, '--machinereadable'], deps);
  ensureSuccess(finalVmInfoResult, 'showvminfo failed');

  return {
    options,
    result: {
      vboxManageCommand,
      basefolder: options.basefolder,
      vmPaths: {
        basefolder: options.basefolder,
        vmDirectory,
        diskPath
      },
      isoSurface,
      actions,
      unattendedMode: options.unattendedMode,
      unattendedResult,
      finalVmInfo: parseMachineReadableOutput(finalVmInfoResult.stdout)
    }
  };
}

async function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const receipt = await runBootstrap(parsed);
  process.stdout.write(`${renderResult(receipt, parsed.json)}\n`);
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}

module.exports = {
  GovernedProfiles,
  parseArgs,
  resolveBasefolder,
  resolveEffectiveOptions,
  resolveIsoSurface,
  resolveSharedFolderWindowsPath,
  resolveVBoxManageCommand,
  translateAnyPathToWindows,
  translateWindowsPathToWsl,
  translateWslPathToWindows,
  parseMachineReadableOutput,
  readVmSharedFolderHostPath,
  runBootstrap
};
