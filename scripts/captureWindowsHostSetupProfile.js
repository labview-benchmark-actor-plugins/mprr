#!/usr/bin/env node

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const powershellScriptPath = path.join(repoRoot, 'scripts', 'captureWindowsHostSetupProfile.ps1');

function getUsage() {
  return [
    'Usage: node scripts/captureWindowsHostSetupProfile.js --output-path <path> [--path-roles-json <json-object>] [--json] [--help]',
    '',
    'Capture one retained Windows host setup profile so review-capture evidence remains comparable across different hardware envelopes.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputPath: null,
    pathRolesJson: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requireValue = (flag) => {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
      }
      index += 1;
      return value;
    };

    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--output-path') {
      parsed.outputPath = path.resolve(requireValue('--output-path'));
      continue;
    }
    if (current === '--path-roles-json') {
      parsed.pathRolesJson = requireValue('--path-roles-json');
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested && !parsed.outputPath) {
    throw new Error(`--output-path is required.\n\n${getUsage()}`);
  }

  return parsed;
}

function translateLinuxPathToWindows(linuxPath, spawnImpl = spawnSync) {
  const result = spawnImpl('wslpath', ['-w', linuxPath], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(`wslpath -w failed for ${linuxPath}: ${stderr || stdout || 'unknown error'}`);
  }

  return String(result.stdout ?? '').trim();
}

function isWindowsPath(candidate) {
  return /^[A-Za-z]:\\/.test(String(candidate ?? ''));
}

function normalizePathRoles(pathRoles, translateImpl) {
  const normalized = {};
  for (const [role, rawPath] of Object.entries(pathRoles ?? {})) {
    if (typeof rawPath !== 'string' || rawPath.trim().length === 0) {
      continue;
    }

    const resolvedPath = isWindowsPath(rawPath) ? rawPath : path.resolve(rawPath);
    normalized[role] = isWindowsPath(resolvedPath) ? resolvedPath : translateImpl(resolvedPath);
  }

  return normalized;
}

function buildControllerRuntimeSummary() {
  return {
    platform: process.platform,
    arch: process.arch,
    type: os.type(),
    release: os.release(),
    totalMemoryBytes: os.totalmem(),
    cpuCount: os.cpus().length,
    nodeVersion: process.version,
    wslDistroName: process.env.WSL_DISTRO_NAME ?? null
  };
}

function captureWindowsHostSetupProfile(options, deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const translateImpl = deps.translateLinuxPathToWindowsImpl ?? ((value) => translateLinuxPathToWindows(value, spawnImpl));
  const outputPath = path.resolve(options.outputPath);
  const windowsScriptPath = translateImpl(powershellScriptPath);
  const windowsOutputPath = translateImpl(outputPath);
  const pathRoles = normalizePathRoles(options.pathRoles ?? {}, translateImpl);

  const result = spawnImpl(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      windowsScriptPath,
      '-OutputPath',
      windowsOutputPath,
      '-PathRolesJson',
      JSON.stringify(pathRoles)
    ],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(`Windows host setup profile capture failed: ${stderr || stdout || 'unknown error'}`);
  }

  const payloadText = fs.existsSync(outputPath)
    ? fs.readFileSync(outputPath, 'utf8').trim()
    : String(result.stdout ?? '').trim();
  const payload = JSON.parse(payloadText);
  const enrichedPayload = {
    ...payload,
    outputPath,
    windowsOutputPath,
    controllerRuntime: buildControllerRuntimeSummary()
  };
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(enrichedPayload, null, 2)}\n`, 'utf8');
  return enrichedPayload;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;

  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const result = captureWindowsHostSetupProfile({
    outputPath: parsed.outputPath,
    pathRoles: parsed.pathRolesJson ? JSON.parse(parsed.pathRolesJson) : {}
  }, deps);
  if (parsed.json) {
    stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[review-capture-setup-profile] ${result.outputPath} host=${result.hostPlatform ?? 'unknown'}\n`
  );
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  captureWindowsHostSetupProfile,
  getUsage,
  normalizePathRoles,
  parseArgs,
  translateLinuxPathToWindows
};
