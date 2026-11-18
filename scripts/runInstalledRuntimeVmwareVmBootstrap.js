#!/usr/bin/env node

// VMware mirror of runInstalledRuntimeVirtualBoxVmBootstrap.js. Creates or reconciles the governed
// Ubuntu 24.04.4 VMware Workstation shell (.vmx + growable VMDK), attaches the pinned ISO, and drives
// unattended install via a NoCloud "cidata" seed ISO (subiquity auto-detects the cidata volume label,
// so there is no VMware equivalent of `VBoxManage unattended` to depend on). Host tooling is vmrun +
// vmware-vdiskmanager. The provider-agnostic helpers (WSL path translation, ISO SHA-256 pin, arg
// parsing) are ported verbatim from the VirtualBox bootstrap.

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const GovernedProfiles = {
  'ubuntu-24.04-lts-desktop-amd64': {
    vmName: 'actor-ubuntu-24.04.4',
    basefolderCandidates: ['D:\\VMware VMs', 'C:\\VMware VMs'],
    diskSizeMB: 81920,
    guestOS: 'ubuntu-64',
    // Default guest identity is "actor" (cross-plane symmetry with the native VirtualBox bootstrap);
    // override any of these per run via --user / --full-user-name / --hostname / --vm-name.
    user: 'actor',
    // null => the login-screen display name (GECOS) follows the resolved username (see resolveEffectiveOptions).
    fullUserName: null,
    locale: 'en_US',
    country: 'US',
    timeZone: 'America/Los_Angeles',
    hostname: 'actor-ubuntu-24.04.4.local',
    startVm: 'headless',
    installAdditions: true,
    sharedFolderName: 'shared',
    // Joined to the drive root of the chosen basefolder, e.g. C:\vm\shared on a C:-only host.
    sharedFolderRelativePath: 'vm\\shared',
    isoWindowsPath: 'D:\\ubuntu-24.04.4-desktop-amd64.iso',
    isoSha256: '3a4c9877b483ab46d7c3fbe165a0db275e1ae3cfe56a5657e5a47c2f99a99d1e',
    // .vmx key/value equivalent of the governed VBoxManage modifyvm profile.
    vmxSettings: {
      memsize: '12288',
      numvcpus: '6',
      'cpuid.coresPerSocket': '6',
      'svga.present': 'TRUE',
      'svga.vramSize': '134217728',
      'mks.enable3d': 'TRUE',
      firmware: 'bios',
      'ethernet0.present': 'TRUE',
      'ethernet0.connectionType': 'nat',
      'ethernet0.virtualDev': 'e1000',
      'ethernet0.addressType': 'generated',
      'sound.present': 'FALSE',
      'usb.present': 'FALSE',
      'usb_xhci.present': 'FALSE',
      'isolation.tools.copy.disable': 'TRUE',
      'isolation.tools.paste.disable': 'TRUE',
      'isolation.tools.dnd.disable': 'TRUE'
    }
  }
};

function usage() {
  return [
    'Usage:',
    '  node scripts/runInstalledRuntimeVmwareVmBootstrap.js [--profile <id>] [--vm-name <name>] [--basefolder <windows-path>] [--disk-size-mb <mb>] [--unattended-dry-run|--unattended-install] [--user <name>] [--full-user-name <name>] [--user-password <password> | --user-password-file <path>] [--locale <ll_CC>] [--country <CC>] [--time-zone <tz>] [--hostname <fqdn>] [--start-vm <none|gui|headless|separate>] [--no-install-additions] [--json]',
    '',
    'Create or reconcile the governed VMware Workstation Ubuntu 24.04.4 shell (.vmx + VMDK), attach the pinned ISO, and optionally drive unattended install via a NoCloud cidata seed ISO (no VBoxManage-style unattended dependency).'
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

// --- provider-agnostic path helpers (ported verbatim) ---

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

// --- host tool resolution (vmrun + vmware-vdiskmanager) ---

const VMWARE_WORKSTATION_DIR_WSL = '/mnt/c/Program Files (x86)/VMware/VMware Workstation';
const VMWARE_WORKSTATION_DIR_WIN = 'C:\\Program Files (x86)\\VMware\\VMware Workstation';

function resolveVmrunCommand(deps = {}) {
  if (process.env.VIHS_VMRUN_COMMAND) {
    return process.env.VIHS_VMRUN_COMMAND;
  }

  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const candidates = [
    `${VMWARE_WORKSTATION_DIR_WSL}/vmrun.exe`,
    `${VMWARE_WORKSTATION_DIR_WIN}\\vmrun.exe`,
    'vmrun.exe',
    'vmrun'
  ];
  for (const candidate of candidates) {
    const probe = spawnSyncImpl(candidate, ['-T', 'ws', 'list'], {
      encoding: 'utf8',
      shell: false
    });
    if ((probe.status ?? 1) === 0) {
      return candidate;
    }
  }
  return null;
}

function resolveVmwareVdiskManagerCommand(deps = {}) {
  if (process.env.VIHS_VMWARE_VDISKMANAGER_COMMAND) {
    return process.env.VIHS_VMWARE_VDISKMANAGER_COMMAND;
  }
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const candidates = [
    { probe: `${VMWARE_WORKSTATION_DIR_WSL}/vmware-vdiskmanager.exe`, command: `${VMWARE_WORKSTATION_DIR_WSL}/vmware-vdiskmanager.exe` },
    { probe: translateWindowsPathToWsl(`${VMWARE_WORKSTATION_DIR_WIN}\\vmware-vdiskmanager.exe`), command: `${VMWARE_WORKSTATION_DIR_WIN}\\vmware-vdiskmanager.exe` }
  ];
  for (const candidate of candidates) {
    if (candidate.probe && existsSyncImpl(candidate.probe)) {
      return candidate.command;
    }
  }
  return 'vmware-vdiskmanager';
}

function isPlausibleIpv4(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value.trim());
  if (!match) {
    return false;
  }
  const octets = match.slice(1).map((part) => Number.parseInt(part, 10));
  if (octets.some((octet) => octet < 0 || octet > 255)) {
    return false;
  }
  // Reject unusable placeholders such as 0.0.0.0 / 0.x.x.x that vmrun can emit before DHCP settles.
  if (octets[0] === 0) {
    return false;
  }
  return true;
}

// Resolve the SSH reachability target for a booted VMware guest. Unlike VirtualBox NAT (which isolates
// the guest and needs a host port-forward), VMware Workstation NAT lets the host reach the guest directly
// by its DHCP-assigned NAT IP, which vmrun surfaces via getGuestIPAddress (requires open-vm-tools in the
// guest). Returns the { host, port, user } primitive the provider-agnostic ready-from-zero core consumes.
function resolveVmwareGuestSshTarget(vmxPath, options = {}, deps = {}) {
  const trimmedVmxPath = typeof vmxPath === 'string' ? vmxPath.trim() : '';
  if (trimmedVmxPath.length === 0) {
    throw new Error('resolveVmwareGuestSshTarget requires one non-empty vmx path.');
  }

  const resolveVmrunCommandImpl = deps.resolveVmrunCommandImpl ?? resolveVmrunCommand;
  const vmrunCommand = resolveVmrunCommandImpl(deps);
  if (!vmrunCommand) {
    throw new Error('vmrun is unavailable.');
  }

  const user =
    typeof options.user === 'string' && options.user.trim().length > 0 ? options.user.trim() : 'actor';
  const port = Number.isInteger(options.port) && options.port > 0 ? options.port : 22;
  const waitForIp = options.waitForIp !== false;

  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const args = ['-T', 'ws', 'getGuestIPAddress', trimmedVmxPath];
  if (waitForIp) {
    args.push('-wait');
  }
  const result = spawnSyncImpl(vmrunCommand, args, { encoding: 'utf8', shell: false });
  if ((result.status ?? 1) !== 0) {
    const detail = String(result.stderr ?? result.stdout ?? '').trim();
    throw new Error(
      `vmrun getGuestIPAddress failed for ${trimmedVmxPath}${detail ? `: ${detail}` : '.'}`
    );
  }

  const host = String(result.stdout ?? '').trim();
  if (!isPlausibleIpv4(host)) {
    throw new Error(
      `vmrun getGuestIPAddress returned no usable IPv4 for ${trimmedVmxPath}: ${host || '<empty>'}.`
    );
  }

  return { host, port, user, vmxPath: trimmedVmxPath };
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

  // Login-screen display name (GECOS) follows the resolved username unless --full-user-name is given,
  // mirroring the native VirtualBox bootstrap default (LBA_VM_FULLNAME:-$GUEST_USER).
  const resolvedUser = parsed.user ?? profile.user;

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    profile: parsed.profile,
    vmName: parsed.vmName ?? profile.vmName,
    basefolder,
    sharedFolderWindowsPath: resolveSharedFolderWindowsPath(profile, basefolder),
    diskSizeMB: parsed.diskSizeMB ?? profile.diskSizeMB,
    unattendedMode: parsed.unattendedMode,
    user: resolvedUser,
    fullUserName: parsed.fullUserName ?? profile.fullUserName ?? resolvedUser,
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
  const hashMethod = 'sha256-stream';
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

// Parse a .vmx (key = "value") into a flat map. VBox --machinereadable uses key="value" with no
// surrounding spaces; the .vmx form has spaces around '=', so trim before stripping the quotes.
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
    const key = line.slice(0, separatorIndex).trim().replace(/^"|"$/g, '');
    const value = line.slice(separatorIndex + 1).trim().replace(/^"|"$/g, '');
    parsed[key] = value;
  }
  return parsed;
}

function runCommand(command, args, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const result = spawnSyncImpl(command, args, {
    encoding: 'utf8',
    shell: false
  });
  return {
    command,
    args,
    status: result.status ?? 1,
    stdout: String(result.stdout ?? '').trim(),
    stderr: String(result.stderr ?? '').trim()
  };
}

// Read the host path of the .vmx shared folder whose guestName matches, or null when it has none.
function readVmxSharedFolderHostPath(vmxText, sharedFolderName) {
  const entries = {};
  for (const line of String(vmxText ?? '').split(/\r?\n/)) {
    const match = /^\s*(sharedFolder\d+)\.(guestName|hostPath)\s*=\s*"(.*)"\s*$/i.exec(line);
    if (match) {
      entries[match[1]] = { ...entries[match[1]], [match[2].toLowerCase()]: match[3] };
    }
  }
  const entry = Object.values(entries).find((candidate) => candidate.guestname === sharedFolderName);
  return entry?.hostpath || null;
}

function isSameWindowsPath(left, right) {
  const normalize = (value) => path.win32.normalize(String(value)).replace(/\\+$/, '').toLowerCase();
  return normalize(left) === normalize(right);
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

function renderVmxContent(entries) {
  const header = [
    ['.encoding', 'UTF-8'],
    ['config.version', '8'],
    ['virtualHW.version', '21']
  ];
  return [...header, ...entries].map(([key, value]) => `${key} = "${value}"`).join('\n') + '\n';
}

// Hash a plaintext password into a crypt(3) SHA-512 string that subiquity's autoinstall identity block
// accepts. Delegated to openssl (fail-closed if unavailable) rather than reimplemented.
function hashUserPasswordForAutoinstall(plaintext, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const salt = (deps.saltImpl ?? (() => crypto.randomBytes(8).toString('hex')))();
  const result = spawnSyncImpl('openssl', ['passwd', '-6', '-salt', salt, plaintext], {
    encoding: 'utf8',
    shell: false
  });
  if ((result.status ?? 1) !== 0) {
    throw new Error(
      `password hashing failed: ${(String(result.stderr ?? '') || String(result.stdout ?? '') || 'openssl unavailable').trim()}`
    );
  }
  const hashed = String(result.stdout ?? '').trim();
  if (!hashed.startsWith('$6$')) {
    throw new Error('password hashing failed: openssl did not return a SHA-512 crypt string.');
  }
  return hashed;
}

function readUserPassword(options, deps = {}) {
  if (options.userPassword) {
    return options.userPassword;
  }
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  const passwordFileWsl =
    translateWslPathToWindows(options.userPasswordFile) ? options.userPasswordFile : options.userPasswordFile;
  return String(readFileSyncImpl(passwordFileWsl, 'utf8')).trim();
}

function buildCloudInitUserData(options, hashedPassword) {
  const packages = options.installAdditions ? ['open-vm-tools'] : [];
  const lines = [
    '#cloud-config',
    'autoinstall:',
    '  version: 1',
    `  locale: ${options.locale}.UTF-8`,
    '  keyboard:',
    '    layout: us',
    '  identity:',
    `    hostname: ${options.hostname}`,
    `    realname: "${options.fullUserName}"`,
    `    username: ${options.user}`,
    `    password: "${hashedPassword}"`,
    '  ssh:',
    '    install-server: true',
    '    allow-pw: true',
    `  timezone: ${options.timeZone}`
  ];
  if (packages.length) {
    lines.push('  packages:');
    for (const pkg of packages) {
      lines.push(`    - ${pkg}`);
    }
  }
  lines.push('  late-commands:');
  lines.push('    - curtin in-target --target=/target -- systemctl enable ssh');
  // Bake NOPASSWD sudo for the automation user at VM creation (Vagrant-style) so the shared
  // runGuestProvision (sudo -n bash) works out of the box on the real guest -- without it the created
  // user has password-required sudo and sudo -n fails (LINUX real-boot cross-plane finding). visudo
  // -cf validates the drop-in so a malformed sudoers file fails the install instead of the guest.
  lines.push(
    `    - curtin in-target --target=/target -- bash -c "echo '${options.user} ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/90-${options.user}-nopasswd && chmod 440 /etc/sudoers.d/90-${options.user}-nopasswd && visudo -cf /etc/sudoers.d/90-${options.user}-nopasswd"`
  );
  return lines.join('\n') + '\n';
}

function buildCloudInitMetaData(options) {
  return [`instance-id: ${options.vmName}`, `local-hostname: ${options.hostname}`].join('\n') + '\n';
}

function resolveSeedIsoBuilder(deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const candidates = [
    { command: 'xorriso', probeArgs: ['-version'] },
    { command: 'genisoimage', probeArgs: ['--version'] }
  ];
  for (const candidate of candidates) {
    const probe = spawnSyncImpl(candidate.command, candidate.probeArgs, { encoding: 'utf8', shell: false });
    if ((probe.status ?? 1) === 0) {
      return candidate.command;
    }
  }
  return null;
}

// Build a NoCloud seed ISO (volume label "cidata") holding user-data + meta-data. subiquity auto-detects
// the cidata label with no kernel parameter, replacing the VBoxManage unattended installer entirely.
function buildCidataSeedIso(options, vmDirectoryWindowsPath, deps = {}) {
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;

  const hashedPassword = hashUserPasswordForAutoinstall(readUserPassword(options, deps), deps);
  const userData = buildCloudInitUserData(options, hashedPassword);
  const metaData = buildCloudInitMetaData(options);

  const seedStagingDir = path.join(
    os.tmpdir(),
    `mprr-vmware-cidata-${Date.now()}-${Math.random().toString(16).slice(2)}`
  );
  mkdirSyncImpl(seedStagingDir, { recursive: true });
  writeFileSyncImpl(path.join(seedStagingDir, 'user-data'), userData, 'utf8');
  writeFileSyncImpl(path.join(seedStagingDir, 'meta-data'), metaData, 'utf8');

  const seedIsoWindowsPath = path.win32.join(vmDirectoryWindowsPath, 'seed-cidata.iso');
  const seedIsoWsl = translateWindowsPathToWsl(seedIsoWindowsPath) ?? seedIsoWindowsPath;

  const isoBuilder = resolveSeedIsoBuilder(deps);
  if (!isoBuilder) {
    throw new Error('cidata seed build failed: neither xorriso nor genisoimage is available.');
  }

  const args =
    isoBuilder === 'xorriso'
      ? ['-as', 'mkisofs', '-o', seedIsoWsl, '-V', 'cidata', '-J', '-r', seedStagingDir]
      : ['-output', seedIsoWsl, '-volid', 'cidata', '-joliet', '-rock', seedStagingDir];

  const build = runCommand(isoBuilder, args, { spawnSyncImpl });
  ensureSuccess(build, 'cidata seed build failed');

  return {
    seedIsoWindowsPath,
    seedIsoWsl,
    seedStagingDir,
    isoBuilder,
    userDataBytes: Buffer.byteLength(userData, 'utf8'),
    metaDataBytes: Buffer.byteLength(metaData, 'utf8')
  };
}

async function runBootstrap(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const profile = resolveProfile(options.profile);
  const vmrunCommand = resolveVmrunCommand(deps);
  if (!vmrunCommand) {
    throw new Error('vmrun is unavailable.');
  }
  const vdiskManagerCommand = resolveVmwareVdiskManagerCommand(deps);

  const isoSurface = await resolveIsoSurface(options, deps);
  if (!isoSurface.exists) {
    throw new Error(`Governed ISO is missing at ${isoSurface.expectedWindowsPath}.`);
  }
  if (isoSurface.actualSha256 !== profile.isoSha256) {
    throw new Error(
      `Governed ISO SHA-256 mismatch for ${isoSurface.expectedWindowsPath}: expected ${profile.isoSha256}, got ${isoSurface.actualSha256 ?? 'unavailable'}.`
    );
  }

  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;

  const vmDirectory = path.win32.join(options.basefolder, options.vmName);
  const vmxPath = path.win32.join(vmDirectory, `${options.vmName}.vmx`);
  const diskPath = path.win32.join(vmDirectory, 'disk.vmdk');
  const vmDirectoryWsl = translateWindowsPathToWsl(vmDirectory);
  const vmxPathWsl = translateWindowsPathToWsl(vmxPath);
  const diskPathWsl = translateWindowsPathToWsl(diskPath);
  const sharedFolderWsl = translateWindowsPathToWsl(options.sharedFolderWindowsPath);
  if (sharedFolderWsl) {
    maybeCreateDirectory(sharedFolderWsl, deps);
  }

  const actions = [];
  maybeCreateDirectory(vmDirectoryWsl ?? vmDirectory, deps);

  const vmExists = vmxPathWsl ? existsSyncImpl(vmxPathWsl) : false;
  actions.push(vmExists ? `Reconciled existing VM ${options.vmName} in ${options.basefolder}.` : `Creating VM ${options.vmName} in ${options.basefolder}.`);

  if (!diskPathWsl || !existsSyncImpl(diskPathWsl)) {
    ensureSuccess(
      runCommand(
        vdiskManagerCommand,
        ['-c', '-s', `${String(options.diskSizeMB)}MB`, '-a', 'lsilogic', '-t', '0', diskPath],
        deps
      ),
      'createmedium failed'
    );
    actions.push(`Created governed VMDK at ${diskPath}.`);
  } else {
    actions.push(`Reconciled governed VMDK at ${diskPath}.`);
  }

  let unattendedResult = null;
  let seedIsoWindowsPath = null;
  if (options.unattendedMode !== 'none') {
    unattendedResult = buildCidataSeedIso(options, vmDirectory, deps);
    seedIsoWindowsPath = unattendedResult.seedIsoWindowsPath;
    actions.push(`Built NoCloud cidata seed ISO at ${seedIsoWindowsPath} via ${unattendedResult.isoBuilder}.`);
  }

  const vmxEntries = [
    ['displayName', options.vmName],
    ['guestOS', profile.guestOS],
    ...Object.entries(profile.vmxSettings),
    ['scsi0.present', 'TRUE'],
    ['scsi0.virtualDev', 'lsilogic'],
    ['scsi0:0.present', 'TRUE'],
    ['scsi0:0.fileName', 'disk.vmdk'],
    ['sata0.present', 'TRUE'],
    ['sata0:0.present', 'TRUE'],
    ['sata0:0.deviceType', 'cdrom-image'],
    ['sata0:0.fileName', isoSurface.expectedWindowsPath],
    ['sata0:0.startConnected', 'TRUE'],
    ['bios.bootOrder', 'cdrom,hdd']
  ];
  if (seedIsoWindowsPath) {
    vmxEntries.push(
      ['sata0:1.present', 'TRUE'],
      ['sata0:1.deviceType', 'cdrom-image'],
      ['sata0:1.fileName', seedIsoWindowsPath],
      ['sata0:1.startConnected', 'TRUE']
    );
  }

  const vmxContent = renderVmxContent(vmxEntries);
  writeFileSyncImpl(vmxPathWsl ?? vmxPath, vmxContent, 'utf8');
  actions.push(vmExists ? `Reconciled governed .vmx at ${vmxPath}.` : `Wrote governed .vmx at ${vmxPath}.`);

  if (sharedFolderWsl && existsSyncImpl(sharedFolderWsl)) {
    const sharedFolderResult = runCommand(
      vmrunCommand,
      ['-T', 'ws', 'addSharedFolder', vmxPath, profile.sharedFolderName, options.sharedFolderWindowsPath],
      deps
    );
    if (sharedFolderResult.status === 0) {
      actions.push(`Attached governed shared folder ${options.sharedFolderWindowsPath}.`);
    } else if (isAlreadyExistsError(sharedFolderResult)) {
      const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
      const existingHostPath = readVmxSharedFolderHostPath(
        readFileSyncImpl(vmxPathWsl ?? vmxPath, 'utf8'),
        profile.sharedFolderName
      );
      if (!existingHostPath || !isSameWindowsPath(existingHostPath, options.sharedFolderWindowsPath)) {
        throw new Error(
          `Governed shared folder ${profile.sharedFolderName} in ${vmxPath} maps to ${existingHostPath ?? 'no readable host path'}, not ${options.sharedFolderWindowsPath}.`
        );
      }
      actions.push(`Reconciled governed shared folder ${options.sharedFolderWindowsPath}.`);
    } else {
      throw new Error(`sharedfolder add failed: ${summarizeResult(sharedFolderResult)}`);
    }
  }

  if (options.unattendedMode === 'install') {
    const startMode = options.startVm === 'gui' || options.startVm === 'separate' ? 'gui' : 'nogui';
    ensureSuccess(
      runCommand(vmrunCommand, ['-T', 'ws', 'start', vmxPath, startMode], deps),
      'start vm failed'
    );
    actions.push(`Started VM ${options.vmName} (${startMode}).`);
  }

  const finalVmInfo = parseMachineReadableOutput(vmxContent);

  return {
    options,
    result: {
      vmrunCommand,
      vdiskManagerCommand,
      basefolder: options.basefolder,
      vmPaths: {
        basefolder: options.basefolder,
        vmDirectory,
        vmxPath,
        diskPath
      },
      isoSurface,
      actions,
      unattendedMode: options.unattendedMode,
      unattendedResult,
      finalVmInfo
    }
  };
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }
  return [
    `VM shell ready: ${receipt.result.vmPaths.vmxPath}`,
    `Basefolder: ${receipt.result.basefolder}`,
    `Disk: ${receipt.result.vmPaths.diskPath}`,
    `ISO: ${receipt.result.isoSurface.expectedWindowsPath}`,
    `Unattended mode: ${receipt.result.unattendedMode}`,
    ...receipt.result.actions.map((entry) => `- ${entry}`)
  ].join('\n');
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
  resolveVmrunCommand,
  resolveVmwareVdiskManagerCommand,
  resolveVmwareGuestSshTarget,
  translateAnyPathToWindows,
  translateWindowsPathToWsl,
  translateWslPathToWindows,
  parseMachineReadableOutput,
  readVmxSharedFolderHostPath,
  renderVmxContent,
  buildCidataSeedIso,
  runBootstrap
};
