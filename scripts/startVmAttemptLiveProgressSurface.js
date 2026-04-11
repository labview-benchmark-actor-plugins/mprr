#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  translateLinuxPathToWindows
} = require('./captureWindowsPrimaryMonitorReferenceScreenshot.js');
const {
  buildVmLiveProgressPaths,
  buildInitialVmLiveProgressState,
  writeJson
} = require('./vmLiveProgressState.js');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const projectPath = path.join(
  repoRoot,
  'tools',
  'review-capture-live-progress-surface',
  'ReviewCaptureLiveProgressSurface.csproj'
);
const assemblyPath = path.join(
  repoRoot,
  'tools',
  'review-capture-live-progress-surface',
  'bin',
  'Debug',
  'net8.0-windows',
  'ReviewCaptureLiveProgressSurface.dll'
);

function getUsage() {
  return [
    'Usage: node scripts/startVmAttemptLiveProgressSurface.js --attempt-id <id> --state-path <path> [--session-receipt-path <path>] [--window-title <title>] [--json] [--help]',
    '',
    'Build and launch the governed Windows-host live progress surface for one attempt-scoped state file.'
  ].join('\n');
}

function requireValue(argv, index, flag) {
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
  }

  return value;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    attemptId: null,
    statePath: null,
    sessionReceiptPath: null,
    windowTitle: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue(argv, index, '--attempt-id');
      index += 1;
      continue;
    }
    if (current === '--state-path') {
      parsed.statePath = path.resolve(requireValue(argv, index, '--state-path'));
      index += 1;
      continue;
    }
    if (current === '--session-receipt-path') {
      parsed.sessionReceiptPath = path.resolve(requireValue(argv, index, '--session-receipt-path'));
      index += 1;
      continue;
    }
    if (current === '--window-title') {
      parsed.windowTitle = requireValue(argv, index, '--window-title');
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested) {
    if (!parsed.attemptId) {
      throw new Error(`--attempt-id is required.\n\n${getUsage()}`);
    }
    if (!parsed.statePath) {
      throw new Error(`--state-path is required.\n\n${getUsage()}`);
    }
  }

  return parsed;
}

function buildSurfaceExecutable(spawnImpl = spawnSync, existsImpl = fs.existsSync) {
  const result = spawnImpl('dotnet', ['build', projectPath, '-nologo'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to build the live progress surface.');
  }

  if (!existsImpl(assemblyPath)) {
    throw new Error(`The live progress surface build did not retain ${assemblyPath}.`);
  }

  return assemblyPath;
}

function buildLaunchCommand(windowsAssemblyPath, windowsStatePath, windowTitle) {
  const escapedAssemblyPath = windowsAssemblyPath.replace(/'/g, "''");
  const escapedStatePath = windowsStatePath.replace(/'/g, "''");
  const escapedTitle = windowTitle.replace(/'/g, "''");
  return [
    `$existing = Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq '${escapedTitle}' };`,
    'if ($existing) { $existing | Stop-Process -Force; Start-Sleep -Milliseconds 250 };',
    "$process = Start-Process -FilePath 'dotnet'",
    `-ArgumentList @('${escapedAssemblyPath}','--state-path','${escapedStatePath}','--window-title','${escapedTitle}')`,
    '-PassThru;',
    '[pscustomobject]@{',
    '  processId = $process.Id;',
    `  statePath = '${escapedStatePath}';`,
    `  windowTitle = '${escapedTitle}';`,
    "  targetMonitorPolicy = 'secondary-monitor-then-primary';",
    '} | ConvertTo-Json -Compress'
  ].join(' ');
}

function startVmAttemptLiveProgressSurface(options, deps = {}) {
  const buildSurfaceExecutableImpl = deps.buildSurfaceExecutableImpl ?? buildSurfaceExecutable;
  const translateLinuxPathToWindowsImpl =
    deps.translateLinuxPathToWindowsImpl ?? translateLinuxPathToWindows;
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const now = deps.now ?? new Date();
  const resolvedStatePath = path.resolve(options.statePath);
  const surfacePaths = buildVmLiveProgressPaths(path.dirname(resolvedStatePath));
  const sessionReceiptPath =
    options.sessionReceiptPath ?? surfacePaths.surfaceSessionReceiptPath;
  const windowTitle = options.windowTitle ?? `MPRR Live Progress · ${options.attemptId}`;

  if (!fs.existsSync(resolvedStatePath)) {
    writeJson(
      resolvedStatePath,
      buildInitialVmLiveProgressState({
        attemptId: options.attemptId,
        laneId: 'vm-live-progress',
        procedureLabel: 'MPRR live progress',
        windowTitle,
        outputDirectory: path.dirname(resolvedStatePath),
        statePath: resolvedStatePath,
        surfaceSessionReceiptPath: sessionReceiptPath
      }),
      deps
    );
  }

  const builtAssemblyPath = buildSurfaceExecutableImpl();
  const windowsAssemblyPath = translateLinuxPathToWindowsImpl(builtAssemblyPath, spawnImpl);
  const windowsStatePath = translateLinuxPathToWindowsImpl(resolvedStatePath, spawnImpl);
  const result = spawnImpl(
    'powershell.exe',
    ['-NoProfile', '-Command', buildLaunchCommand(windowsAssemblyPath, windowsStatePath, windowTitle)],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to launch the live progress surface.');
  }

  const payload = JSON.parse(String(result.stdout ?? '').trim());
  const receipt = {
    schemaVersion: 'vm-live-progress-surface-session-v1',
    attemptId: options.attemptId,
    launchedAt: now.toISOString(),
    status: 'running',
    processId: payload.processId,
    statePath: resolvedStatePath,
    sessionReceiptPath,
    windowTitle: payload.windowTitle ?? windowTitle,
    targetMonitorPolicy: payload.targetMonitorPolicy ?? 'secondary-monitor-then-primary'
  };
  writeJson(sessionReceiptPath, receipt, deps);
  return receipt;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;
  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const receipt = startVmAttemptLiveProgressSurface(parsed, deps);
  if (parsed.json) {
    stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[vm-live-progress-surface] ${receipt.attemptId} pid=${receipt.processId} state=${receipt.statePath}\n`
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
  getUsage,
  main,
  parseArgs,
  projectPath,
  startVmAttemptLiveProgressSurface
};
