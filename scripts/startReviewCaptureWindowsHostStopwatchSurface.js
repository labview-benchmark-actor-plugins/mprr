#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const projectPath = path.join(
  repoRoot,
  'tools',
  'review-capture-stopwatch-surface',
  'ReviewCaptureStopwatchSurface.csproj'
);
const assemblyPath = path.join(
  repoRoot,
  'tools',
  'review-capture-stopwatch-surface',
  'bin',
  'Debug',
  'net8.0-windows',
  'ReviewCaptureStopwatchSurface.dll'
);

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
    throw new Error(stderr || stdout || 'Failed to build the Windows host stopwatch surface.');
  }

  if (!existsImpl(assemblyPath)) {
    throw new Error(`The Windows host stopwatch surface build did not retain ${assemblyPath}.`);
  }

  return assemblyPath;
}

function buildLaunchCommand(windowsAssemblyPath) {
  const escapedAssemblyPath = windowsAssemblyPath.replace(/'/g, "''");
  return `$existing = Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq 'VIHS Review Capture Stopwatch' }; if ($existing) { $existing | Stop-Process -Force; Start-Sleep -Milliseconds 250 }; Start-Process -FilePath 'dotnet' -ArgumentList @('${escapedAssemblyPath}')`;
}

function main(deps = {}) {
  const buildSurfaceExecutableImpl = deps.buildSurfaceExecutableImpl ?? buildSurfaceExecutable;
  const toWindowsPathImpl = deps.toWindowsPathImpl ?? toWindowsPath;
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const stdout = deps.stdout ?? process.stdout;
  const builtAssemblyPath = buildSurfaceExecutableImpl();
  const windowsAssemblyPath = toWindowsPathImpl(builtAssemblyPath);
  const result = spawnImpl(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      buildLaunchCommand(windowsAssemblyPath)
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
    throw new Error(stderr || stdout || 'Failed to launch the Windows host stopwatch surface.');
  }

  stdout.write('[review-capture-stopwatch-surface] launched on the Windows primary monitor.\n');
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
  main,
  projectPath,
  toWindowsPath
};
