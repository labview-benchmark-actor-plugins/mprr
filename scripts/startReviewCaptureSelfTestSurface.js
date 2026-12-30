#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultMetadataPath = resolvePortableSelfTestSurfaceRoot('surface-metadata.json');
const defaultGroundTruthLedgerPath = resolvePortableSelfTestSurfaceRoot('ground-truth-ledger.json');
const defaultWindowTitle = 'MPRR Self-Test Surface';
const projectPath = path.join(
  repoRoot,
  'tools',
  'review-capture-self-test-surface',
  'ReviewCaptureSelfTestSurface.csproj'
);
const assemblyPath = path.join(
  repoRoot,
  'tools',
  'review-capture-self-test-surface',
  'bin',
  'Debug',
  'net8.0-windows',
  'ReviewCaptureSelfTestSurface.dll'
);

function getUsage() {
  return [
    'Usage: node scripts/startReviewCaptureSelfTestSurface.js [--metadata-path <path>] [--ground-truth-ledger-path <path>] [--window-title <title>] [--help]',
    '',
    'Launch the governed MPRR self-test surface on the Windows primary monitor.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    metadataPath: defaultMetadataPath,
    groundTruthLedgerPath: defaultGroundTruthLedgerPath,
    windowTitle: defaultWindowTitle
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requireValue = (flag) => {
      const candidate = argv[index + 1];
      if (!candidate || candidate.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
      }
      index += 1;
      return candidate;
    };

    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }

    if (current === '--metadata-path') {
      parsed.metadataPath = path.resolve(requireValue('--metadata-path'));
      continue;
    }

    if (current === '--window-title') {
      parsed.windowTitle = requireValue('--window-title');
      continue;
    }

    if (current === '--ground-truth-ledger-path') {
      parsed.groundTruthLedgerPath = path.resolve(requireValue('--ground-truth-ledger-path'));
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function toWindowsPath(linuxPath) {
  const result = spawnSync('wslpath', ['-w', linuxPath], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || `Failed to translate ${linuxPath} to a Windows path.`);
  }

  const translated = String(result.stdout ?? '').trim();
  if (!translated) {
    throw new Error(`wslpath returned an empty translation for ${linuxPath}.`);
  }

  return translated;
}

function buildSurfaceExecutable(spawnImpl = spawnSync, existsImpl = fs.existsSync) {
  const result = spawnImpl(
    'dotnet',
    ['build', projectPath, '-nologo'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to build the MPRR self-test surface.');
  }

  if (!existsImpl(assemblyPath)) {
    throw new Error(`The MPRR self-test surface build did not retain ${assemblyPath}.`);
  }

  return assemblyPath;
}

function escapePowerShellLiteral(text) {
  return String(text).replace(/'/g, "''");
}

function buildLaunchCommand(
  windowsAssemblyPath,
  windowsMetadataPath,
  windowsGroundTruthLedgerPath,
  windowTitle = defaultWindowTitle
) {
  const escapedAssemblyPath = escapePowerShellLiteral(windowsAssemblyPath);
  const escapedMetadataPath = escapePowerShellLiteral(windowsMetadataPath);
  const escapedGroundTruthLedgerPath = escapePowerShellLiteral(windowsGroundTruthLedgerPath);
  const escapedWindowTitle = escapePowerShellLiteral(windowTitle);
  return `$existing = Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq '${escapedWindowTitle}' }; if ($existing) { $existing | Stop-Process -Force; Start-Sleep -Milliseconds 250 }; Start-Process -FilePath 'dotnet' -ArgumentList @('${escapedAssemblyPath}','--metadata-path','${escapedMetadataPath}','--ground-truth-ledger-path','${escapedGroundTruthLedgerPath}','--window-title','${escapedWindowTitle}')`;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ?? parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const buildSurfaceExecutableImpl = deps.buildSurfaceExecutableImpl ?? buildSurfaceExecutable;
  const toWindowsPathImpl = deps.toWindowsPathImpl ?? toWindowsPath;
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const stdout = deps.stdout ?? process.stdout;
  const builtAssemblyPath = buildSurfaceExecutableImpl();
  const windowsAssemblyPath = toWindowsPathImpl(builtAssemblyPath);
  const windowsMetadataPath = toWindowsPathImpl(parsed.metadataPath);
  const windowsGroundTruthLedgerPath = toWindowsPathImpl(parsed.groundTruthLedgerPath);
  const result = spawnImpl(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      buildLaunchCommand(
        windowsAssemblyPath,
        windowsMetadataPath,
        windowsGroundTruthLedgerPath,
        parsed.windowTitle
      )
    ],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdoutText = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdoutText || 'Failed to launch the MPRR self-test surface.');
  }

  stdout.write(
    `[mprr-self-test-surface] launched on the Windows primary monitor with metadata at ${parsed.metadataPath} and ground-truth ledger at ${parsed.groundTruthLedgerPath}.\n`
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
  assemblyPath,
  buildLaunchCommand,
  buildSurfaceExecutable,
  defaultGroundTruthLedgerPath,
  defaultMetadataPath,
  defaultWindowTitle,
  getUsage,
  main,
  parseArgs,
  projectPath,
  toWindowsPath
};
