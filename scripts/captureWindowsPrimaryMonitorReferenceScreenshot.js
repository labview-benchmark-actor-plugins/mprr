#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const powershellScriptPath = path.join(
  repoRoot,
  'scripts',
  'captureWindowsPrimaryMonitorReferenceScreenshot.ps1'
);

function getUsage() {
  return [
    'Usage: node scripts/captureWindowsPrimaryMonitorReferenceScreenshot.js --output-path <path> [--receipt-path <path>] [--screen-bounds-json <json>] [--json] [--help]',
    '',
    'Capture one independent Windows host screenshot outside the continuous review-capture recorder path, defaulting to the primary monitor when no explicit bounds are supplied.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputPath: null,
    receiptPath: null,
    screenBoundsJson: null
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
    if (current === '--receipt-path') {
      parsed.receiptPath = path.resolve(requireValue('--receipt-path'));
      continue;
    }
    if (current === '--screen-bounds-json') {
      parsed.screenBoundsJson = requireValue('--screen-bounds-json');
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

function captureWindowsPrimaryMonitorReferenceScreenshot(options, deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const translateImpl = deps.translateLinuxPathToWindowsImpl ?? ((value) => translateLinuxPathToWindows(value, spawnImpl));

  const outputPath = path.resolve(options.outputPath);
  const receiptPath = options.receiptPath ? path.resolve(options.receiptPath) : `${outputPath}.json`;
  const windowsScriptPath = translateImpl(powershellScriptPath);
  const windowsOutputPath = translateImpl(outputPath);
  const windowsReceiptPath = translateImpl(receiptPath);
  const powershellArgs = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    windowsScriptPath,
    '-OutputPath',
    windowsOutputPath,
    '-ReceiptPath',
    windowsReceiptPath
  ];
  if (options.screenBoundsJson) {
    powershellArgs.push('-ScreenBoundsJson', String(options.screenBoundsJson));
  }

  const result = spawnImpl(
    'powershell.exe',
    powershellArgs,
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(
      `Independent host screenshot capture failed: ${stderr || stdout || 'unknown error'}`
    );
  }

  const payloadText = fs.existsSync(receiptPath)
    ? fs.readFileSync(receiptPath, 'utf8').trim()
    : String(result.stdout ?? '').trim();
  const payload = JSON.parse(payloadText);
  return {
    ...payload,
    outputPath,
    receiptPath,
    windowsOutputPath,
    windowsReceiptPath,
    screenBoundsJson: options.screenBoundsJson ?? null
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;

  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const result = captureWindowsPrimaryMonitorReferenceScreenshot(parsed, deps);
  if (parsed.json) {
    stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[review-capture-host-screenshot] ${result.outputPath} sha256=${result.sha256}\n`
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
  captureWindowsPrimaryMonitorReferenceScreenshot,
  getUsage,
  parseArgs,
  translateLinuxPathToWindows
};
