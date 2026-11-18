#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { resolveViHistorySuiteRoot } = require('./resolvePortableViHistorySuiteRoot.js');
const DEFAULT_OUTPUT_ROOT = resolveViHistorySuiteRoot('vm-autoinstall-seeds');
const DEFAULT_GUEST_HOST = '10.0.2.2';
const DEFAULT_PORT = 3080;
const DEFAULT_REAL_NAME = 'VI History Suite';
const DEFAULT_LOCALE = 'en_US.UTF-8';
const DEFAULT_KEYBOARD_LAYOUT = 'us';
const DEFAULT_TIME_ZONE = 'America/Los_Angeles';
const DEFAULT_SOURCE_ID = 'ubuntu-desktop';
const DEFAULT_UPDATES = 'security';
const DEFAULT_SHUTDOWN = 'poweroff';

function usage() {
  return [
    'Usage:',
    '  node scripts/runInstalledRuntimeUbuntuAutoinstallSeed.js --seed-id <id> [--output-root <path>] [--guest-host <host>] [--port <port>] [--hostname <fqdn>] [--user <name>] [--real-name <text>] [--password-file <path> | --password <value> | --password-hash <value>] [--locale <ll_CC.UTF-8>] [--keyboard-layout <layout>] [--time-zone <tz>] [--source-id <id>] [--updates <mode>] [--shutdown <mode>] [--json]',
    '',
    `Default output root: ${DEFAULT_OUTPUT_ROOT}`,
    `Default guest host: ${DEFAULT_GUEST_HOST}`,
    `Default port: ${DEFAULT_PORT}`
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
    outputRoot: DEFAULT_OUTPUT_ROOT,
    seedId: null,
    guestHost: DEFAULT_GUEST_HOST,
    port: DEFAULT_PORT,
    hostname: null,
    user: 'vihs',
    realName: DEFAULT_REAL_NAME,
    password: null,
    passwordFile: null,
    passwordHash: null,
    locale: DEFAULT_LOCALE,
    keyboardLayout: DEFAULT_KEYBOARD_LAYOUT,
    timeZone: DEFAULT_TIME_ZONE,
    sourceId: DEFAULT_SOURCE_ID,
    updates: DEFAULT_UPDATES,
    shutdown: DEFAULT_SHUTDOWN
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
    if (argument === '--output-root') {
      parsed.outputRoot = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--seed-id') {
      parsed.seedId = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--guest-host') {
      parsed.guestHost = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--port') {
      parsed.port = Number.parseInt(requireValue(argument, argv[++index]), 10);
      continue;
    }
    if (argument === '--hostname') {
      parsed.hostname = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--user') {
      parsed.user = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--real-name') {
      parsed.realName = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--password') {
      parsed.password = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--password-file') {
      parsed.passwordFile = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--password-hash') {
      parsed.passwordHash = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--locale') {
      parsed.locale = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--keyboard-layout') {
      parsed.keyboardLayout = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--time-zone') {
      parsed.timeZone = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--source-id') {
      parsed.sourceId = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--updates') {
      parsed.updates = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--shutdown') {
      parsed.shutdown = requireValue(argument, argv[++index]);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.seedId && !parsed.helpRequested) {
    throw new Error('--seed-id is required.');
  }
  if (!parsed.hostname && parsed.seedId) {
    parsed.hostname = `${parsed.seedId}.local`;
  }
  if (!Number.isInteger(parsed.port) || parsed.port <= 0 || parsed.port > 65535) {
    throw new Error(`Expected --port to be an integer between 1 and 65535, got ${parsed.port}.`);
  }
  const passwordSources = [parsed.password, parsed.passwordFile, parsed.passwordHash].filter(Boolean);
  if (passwordSources.length > 1) {
    throw new Error('Specify only one of --password, --password-file, or --password-hash.');
  }
  if (passwordSources.length === 0 && !parsed.helpRequested) {
    throw new Error('One of --password, --password-file, or --password-hash is required.');
  }

  return parsed;
}

function translateWindowsPathToWsl(candidatePath) {
  if (!candidatePath) {
    return null;
  }
  const normalized = String(candidatePath).replace(/\//g, '\\');
  const match = normalized.match(/^([a-zA-Z]):\\(.*)$/);
  if (!match) {
    return null;
  }
  return `/mnt/${match[1].toLowerCase()}/${match[2].replace(/\\/g, '/')}`;
}

function resolveReadablePath(candidatePath, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  if (!candidatePath) {
    return null;
  }
  if (existsSyncImpl(candidatePath)) {
    return candidatePath;
  }
  const translated = translateWindowsPathToWsl(candidatePath);
  if (translated && existsSyncImpl(translated)) {
    return translated;
  }
  return candidatePath;
}

function hashPassword(password, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const result = spawnSyncImpl('openssl', ['passwd', '-6', '-stdin'], {
    input: password,
    encoding: 'utf8',
    shell: false
  });
  if ((result.status ?? 1) !== 0) {
    throw new Error(
      `openssl passwd -6 failed: ${(result.stderr || result.stdout || 'unknown error').trim()}`
    );
  }
  return String(result.stdout ?? '').trim();
}

function resolvePasswordHash(options, deps = {}) {
  if (options.passwordHash) {
    return options.passwordHash.trim();
  }
  if (options.password) {
    return hashPassword(options.password, deps);
  }
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  const passwordPath = resolveReadablePath(options.passwordFile, deps);
  const fileContents = String(readFileSyncImpl(passwordPath, 'utf8')).trim();
  if (!fileContents) {
    throw new Error(`Password file is empty: ${passwordPath}`);
  }
  if (fileContents.startsWith('$')) {
    return fileContents;
  }
  return hashPassword(fileContents, deps);
}

function renderUserData(options, passwordHash) {
  return [
    '#cloud-config',
    'autoinstall:',
    '  version: 1',
    `  locale: ${options.locale}`,
    '  keyboard:',
    `    layout: ${options.keyboardLayout}`,
    `  timezone: ${options.timeZone}`,
    '  source:',
    `    id: ${options.sourceId}`,
    '    search_drivers: false',
    `  updates: ${options.updates}`,
    `  shutdown: ${options.shutdown}`,
    '  packages:',
    '    - build-essential',
    '    - dkms',
    '    - linux-headers-generic',
    '    - perl',
    '  identity:',
    `    hostname: ${options.hostname}`,
    `    realname: ${options.realName}`,
    `    username: ${options.user}`,
    `    password: '${passwordHash}'`,
    '  late-commands:',
    "    - curtin in-target --target=/target -- bash -lc 'mkdir -p /opt/vihs-autoinstall && cp /cdrom/vihs-tools/VBoxLinuxAdditions.run /opt/vihs-autoinstall/VBoxLinuxAdditions.run && chmod 0755 /opt/vihs-autoinstall/VBoxLinuxAdditions.run'",
    '  user-data:',
    '    write_files:',
    '      - path: /usr/local/sbin/vihs-install-vboxadd.sh',
    "        permissions: '0755'",
    '        content: |',
    '          #!/usr/bin/env bash',
    '          set -euxo pipefail',
    '          installer="/opt/vihs-autoinstall/VBoxLinuxAdditions.run"',
    '          marker="/var/lib/vihs/vboxadd-installed"',
    '          failure="/var/lib/vihs/vboxadd-failed"',
    '          log="/var/log/vihs-install-vboxadd.log"',
    '          mkdir -p /var/lib/vihs',
    '          if [ -f "$marker" ]; then',
    '            exit 0',
    '          fi',
    '          if [ ! -x "$installer" ]; then',
    '            printf "missing installer: %s\\n" "$installer" >"$failure"',
    '            exit 1',
    '          fi',
    '          if "$installer" --nox11 >>"$log" 2>&1; then',
    '            touch "$marker"',
    '            rm -f "$failure"',
    '            exit 0',
    '          fi',
    '          status=$?',
    '          printf "%s\\n" "$status" >"$failure"',
    '          exit "$status"',
    '      - path: /usr/local/sbin/vihs-prepare-base.sh',
    "        permissions: '0755'",
    '        content: |',
    '          #!/bin/bash',
    '          set -eu',
    '          marker="/var/lib/vihs/base-ready"',
    '          in_progress="/var/lib/vihs/base-preparing"',
    '          failure="/var/lib/vihs/base-failed"',
    '          log="/var/log/vihs-prepare-base.log"',
    '          guest_additions_script="/usr/local/sbin/vihs-install-vboxadd.sh"',
    '          mkdir -p /var/lib/vihs',
    '          touch "$in_progress"',
    '          rm -f "$marker" "$failure"',
    '          {',
    '            "$guest_additions_script"',
    '            export DEBIAN_FRONTEND=noninteractive',
    '            apt-get update',
    '            apt-get -o Dpkg::Options::=--force-confold -y dist-upgrade',
    '            apt-get clean',
    '          } >>"$log" 2>&1 || {',
    '            status=$?',
    '            printf "%s\\n" "$status" >"$failure"',
    '            rm -f "$in_progress"',
    '            exit "$status"',
    '          }',
    '          touch "$marker"',
    '          rm -f "$failure" "$in_progress"',
    '    runcmd:',
    '      - [ bash, -lc, /usr/local/sbin/vihs-prepare-base.sh ]',
    ''
  ].join('\n');
}

function renderMetaData(options) {
  return [`instance-id: ${options.seedId}`, `local-hostname: ${options.hostname}`, ''].join('\n');
}

function ensureDirectory(targetPath, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  mkdirSyncImpl(targetPath, { recursive: true });
}

function writeText(targetPath, contents, deps = {}) {
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  ensureDirectory(path.dirname(targetPath), deps);
  writeFileSyncImpl(targetPath, contents, 'utf8');
}

function generateAutoinstallSeed(options, deps = {}) {
  const outputRoot = path.resolve(resolveReadablePath(options.outputRoot, deps) ?? options.outputRoot);
  const outputDir = path.join(outputRoot, options.seedId);
  const passwordHash = resolvePasswordHash(options, deps);
  const guestSeedUrl = `http://${options.guestHost}:${options.port}/${options.seedId}/`;
  const desktopImportUrl = `${guestSeedUrl}autoinstall.yaml`;
  const kernelAppend = `autoinstall ds=nocloud-net;s=${guestSeedUrl}`;

  const files = {
    userDataPath: path.join(outputDir, 'user-data'),
    autoinstallYamlPath: path.join(outputDir, 'autoinstall.yaml'),
    metaDataPath: path.join(outputDir, 'meta-data'),
    kernelAppendPath: path.join(outputDir, 'kernel-append.txt'),
    receiptPath: path.join(outputDir, 'seed-receipt.json')
  };

  writeText(files.userDataPath, renderUserData(options, passwordHash), deps);
  writeText(files.autoinstallYamlPath, renderUserData(options, passwordHash), deps);
  writeText(files.metaDataPath, renderMetaData(options), deps);
  writeText(files.kernelAppendPath, `${kernelAppend}\n`, deps);

  const receipt = {
    schemaVersion: 1,
    seedId: options.seedId,
    outputRoot,
    outputDir,
    guestSeedUrl,
    desktopImportUrl,
    kernelAppend,
    profile: {
      hostname: options.hostname,
      user: options.user,
      realName: options.realName,
      locale: options.locale,
      keyboardLayout: options.keyboardLayout,
      timeZone: options.timeZone,
      sourceId: options.sourceId,
      updates: options.updates,
      shutdown: options.shutdown
    },
    files
  };
  writeText(files.receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, deps);

  return {
    receipt,
    passwordHash
  };
}

function renderResult(result, json) {
  if (json) {
    return JSON.stringify(result.receipt, null, 2);
  }
  return [
    `Seed bundle ready: ${result.receipt.seedId}`,
    `Output dir: ${result.receipt.outputDir}`,
    `Guest URL: ${result.receipt.guestSeedUrl}`,
    `Kernel append: ${result.receipt.kernelAppend}`
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const result = generateAutoinstallSeed(options);
  process.stdout.write(`${renderResult(result, options.json)}\n`);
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
  DEFAULT_OUTPUT_ROOT,
  DEFAULT_GUEST_HOST,
  DEFAULT_PORT,
  DEFAULT_REAL_NAME,
  DEFAULT_LOCALE,
  DEFAULT_KEYBOARD_LAYOUT,
  DEFAULT_TIME_ZONE,
  DEFAULT_SOURCE_ID,
  DEFAULT_UPDATES,
  DEFAULT_SHUTDOWN,
  parseArgs,
  resolvePasswordHash,
  generateAutoinstallSeed,
  renderUserData,
  renderMetaData,
  translateWindowsPathToWsl
};
