#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  translateLinuxPathToWindows
} = require('./captureWindowsPrimaryMonitorReferenceScreenshot.js');
const {
  buildInitialVmOperatorControlState,
  buildVmOperatorControlPaths,
  writeJson
} = require('./vmOperatorControlState.js');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const projectPath = path.join(
  repoRoot,
  'tools',
  'review-capture-vm-operator-control-surface',
  'ReviewCaptureVmOperatorControlSurface.csproj'
);
const assemblyPath = path.join(
  repoRoot,
  'tools',
  'review-capture-vm-operator-control-surface',
  'bin',
  'Debug',
  'net8.0-windows',
  'ReviewCaptureVmOperatorControlSurface.dll'
);

function getUsage() {
  return [
    'Usage: node scripts/startVmAttemptOperatorControlSurface.js --attempt-id <id> --state-path <path> --start-request-path <path> --stop-request-path <path> --abort-request-path <path> [--session-receipt-path <path>] [--window-title <title>] [--countdown-seconds <integer>] [--json] [--help]',
    '',
    'Build and launch the governed Windows-host VM operator-control surface for one attempt-scoped state file.'
  ].join('\n');
}

function requireValue(argv, index, flag) {
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
  }

  return value;
}

function parseInteger(flag, value, minimum = 0) {
  const numeric = Number.parseInt(value, 10);
  if (!Number.isInteger(numeric) || numeric < minimum) {
    throw new Error(`${flag} requires one integer >= ${minimum}.\n\n${getUsage()}`);
  }

  return numeric;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    attemptId: null,
    statePath: null,
    startRequestPath: null,
    stopRequestPath: null,
    abortRequestPath: null,
    sessionReceiptPath: null,
    windowTitle: null,
    countdownSeconds: 5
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
    if (current === '--start-request-path') {
      parsed.startRequestPath = path.resolve(requireValue(argv, index, '--start-request-path'));
      index += 1;
      continue;
    }
    if (current === '--stop-request-path') {
      parsed.stopRequestPath = path.resolve(requireValue(argv, index, '--stop-request-path'));
      index += 1;
      continue;
    }
    if (current === '--abort-request-path') {
      parsed.abortRequestPath = path.resolve(requireValue(argv, index, '--abort-request-path'));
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
    if (current === '--countdown-seconds') {
      parsed.countdownSeconds = parseInteger(
        '--countdown-seconds',
        requireValue(argv, index, '--countdown-seconds'),
        3
      );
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
    if (!parsed.startRequestPath || !parsed.stopRequestPath || !parsed.abortRequestPath) {
      throw new Error(
        `--start-request-path, --stop-request-path, and --abort-request-path are required.\n\n${getUsage()}`
      );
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
    throw new Error(stderr || stdout || 'Failed to build the VM operator-control surface.');
  }

  if (!existsImpl(assemblyPath)) {
    throw new Error(`The VM operator-control surface build did not retain ${assemblyPath}.`);
  }

  return assemblyPath;
}

function buildLaunchCommand(
  windowsAssemblyPath,
  windowsStatePath,
  windowsSessionReceiptPath,
  windowsReadyReceiptPath,
  windowsHeartbeatPath,
  windowsCrashReceiptPath,
  windowsStartRequestPath,
  windowsStopRequestPath,
  windowsAbortRequestPath,
  windowTitle,
  countdownSeconds
) {
  const quotePowerShellString = (value) => `'${String(value).replace(/'/g, "''")}'`;
  const quoteWindowsProcessArgument = (value) => {
    const normalized = String(value);
    if (normalized.length === 0) {
      return '""';
    }

    if (!/[\s"]/u.test(normalized)) {
      return normalized;
    }

    let escaped = '"';
    let pendingBackslashes = 0;
    for (const character of normalized) {
      if (character === '\\') {
        pendingBackslashes += 1;
        continue;
      }

      if (character === '"') {
        escaped += '\\'.repeat(pendingBackslashes * 2 + 1);
        escaped += '"';
        pendingBackslashes = 0;
        continue;
      }

      if (pendingBackslashes > 0) {
        escaped += '\\'.repeat(pendingBackslashes);
        pendingBackslashes = 0;
      }

      escaped += character;
    }

    if (pendingBackslashes > 0) {
      escaped += '\\'.repeat(pendingBackslashes * 2);
    }

    escaped += '"';
    return escaped;
  };

  const escapedArgumentString = quotePowerShellString(
    [
      windowsAssemblyPath,
      '--state-path',
      windowsStatePath,
      '--session-receipt-path',
      windowsSessionReceiptPath,
      '--ready-receipt-path',
      windowsReadyReceiptPath,
      '--heartbeat-path',
      windowsHeartbeatPath,
      '--crash-receipt-path',
      windowsCrashReceiptPath,
      '--start-request-path',
      windowsStartRequestPath,
      '--stop-request-path',
      windowsStopRequestPath,
      '--abort-request-path',
      windowsAbortRequestPath,
      '--window-title',
      windowTitle,
      '--countdown-seconds',
      String(countdownSeconds)
    ]
      .map(quoteWindowsProcessArgument)
      .join(' ')
  );

  const escapedTitle = windowTitle.replace(/'/g, "''");
  return [
    `$existing = Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq '${escapedTitle}' };`,
    'if ($existing) { $existing | Stop-Process -Force; Start-Sleep -Milliseconds 250 };',
    '$startInfo = [System.Diagnostics.ProcessStartInfo]::new();',
    "$startInfo.FileName = 'dotnet';",
    '$startInfo.UseShellExecute = $true;',
    `$startInfo.Arguments = ${escapedArgumentString};`,
    '$process = [System.Diagnostics.Process]::Start($startInfo);',
    '[pscustomobject]@{',
    '  processId = $process.Id;',
    `  statePath = ${quotePowerShellString(windowsStatePath)};`,
    `  sessionReceiptPath = ${quotePowerShellString(windowsSessionReceiptPath)};`,
    `  readyReceiptPath = ${quotePowerShellString(windowsReadyReceiptPath)};`,
    `  heartbeatPath = ${quotePowerShellString(windowsHeartbeatPath)};`,
    `  crashReceiptPath = ${quotePowerShellString(windowsCrashReceiptPath)};`,
    `  startRequestPath = ${quotePowerShellString(windowsStartRequestPath)};`,
    `  stopRequestPath = ${quotePowerShellString(windowsStopRequestPath)};`,
    `  abortRequestPath = ${quotePowerShellString(windowsAbortRequestPath)};`,
    `  windowTitle = '${escapedTitle}';`,
    "  targetMonitorPolicy = 'primary-start-plus-secondary-stop';",
    '} | ConvertTo-Json -Compress'
  ].join(' ');
}

function startVmAttemptOperatorControlSurface(options, deps = {}) {
  const buildSurfaceExecutableImpl = deps.buildSurfaceExecutableImpl ?? buildSurfaceExecutable;
  const translateLinuxPathToWindowsImpl =
    deps.translateLinuxPathToWindowsImpl ?? translateLinuxPathToWindows;
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const now = deps.now ?? new Date();
  const resolvedStatePath = path.resolve(options.statePath);
  const sessionReceiptPath =
    options.sessionReceiptPath ??
    buildVmOperatorControlPaths(path.dirname(path.dirname(resolvedStatePath))).surfaceSessionReceiptPath;
  const derivedPaths = buildVmOperatorControlPaths(path.dirname(path.dirname(resolvedStatePath)));
  const readyReceiptPath = options.readyReceiptPath ?? derivedPaths.surfaceReadyReceiptPath;
  const heartbeatPath = options.heartbeatPath ?? derivedPaths.surfaceHeartbeatPath;
  const crashReceiptPath = options.crashReceiptPath ?? derivedPaths.surfaceCrashReceiptPath;
  const windowTitle = options.windowTitle ?? `MPRR Operator Control · ${options.attemptId}`;

  if (!fs.existsSync(resolvedStatePath)) {
    writeJson(
      resolvedStatePath,
      buildInitialVmOperatorControlState({
        attemptId: options.attemptId,
        laneId: 'virtualbox-vm-guest-ready-from-zero',
        procedureLabel: 'VIHS VirtualBox VM operator control',
        outputDirectory: path.dirname(path.dirname(resolvedStatePath)),
        statePath: resolvedStatePath,
        surfaceSessionReceiptPath: sessionReceiptPath,
        startRequestPath: options.startRequestPath,
        stopRequestPath: options.stopRequestPath,
        abortRequestPath: options.abortRequestPath,
        countdownSeconds: options.countdownSeconds,
        windowTitle,
        surfaceReadyReceiptPath: readyReceiptPath,
        surfaceHeartbeatPath: heartbeatPath,
        surfaceCrashReceiptPath: crashReceiptPath,
        summary: 'Launching MPRR operator control surface before the zero-lineage VM kickoff begins.',
        operatorInstruction:
          'Wait while MPRR proves that the operator-control surface is ready before you press Start.'
      }),
      deps
    );
  }

  const builtAssemblyPath = buildSurfaceExecutableImpl();
  const windowsAssemblyPath = translateLinuxPathToWindowsImpl(builtAssemblyPath, spawnImpl);
  const windowsStatePath = translateLinuxPathToWindowsImpl(resolvedStatePath, spawnImpl);
  const windowsSessionReceiptPath = translateLinuxPathToWindowsImpl(sessionReceiptPath, spawnImpl);
  const windowsReadyReceiptPath = translateLinuxPathToWindowsImpl(readyReceiptPath, spawnImpl);
  const windowsHeartbeatPath = translateLinuxPathToWindowsImpl(heartbeatPath, spawnImpl);
  const windowsCrashReceiptPath = translateLinuxPathToWindowsImpl(crashReceiptPath, spawnImpl);
  const windowsStartRequestPath = translateLinuxPathToWindowsImpl(options.startRequestPath, spawnImpl);
  const windowsStopRequestPath = translateLinuxPathToWindowsImpl(options.stopRequestPath, spawnImpl);
  const windowsAbortRequestPath = translateLinuxPathToWindowsImpl(options.abortRequestPath, spawnImpl);
  const result = spawnImpl(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      buildLaunchCommand(
        windowsAssemblyPath,
        windowsStatePath,
        windowsSessionReceiptPath,
        windowsReadyReceiptPath,
        windowsHeartbeatPath,
        windowsCrashReceiptPath,
        windowsStartRequestPath,
        windowsStopRequestPath,
        windowsAbortRequestPath,
        windowTitle,
        options.countdownSeconds ?? 5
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
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to launch the VM operator-control surface.');
  }

  const payload = JSON.parse(String(result.stdout ?? '').trim());
  const receipt = {
    schemaVersion: 'vm-operator-control-surface-session-v1',
    attemptId: options.attemptId,
    launchedAt: now.toISOString(),
    status: 'launched-awaiting-ready',
    processId: payload.processId,
    statePath: resolvedStatePath,
    readyReceiptPath,
    heartbeatPath,
    crashReceiptPath,
    startRequestPath: options.startRequestPath,
    stopRequestPath: options.stopRequestPath,
    abortRequestPath: options.abortRequestPath,
    sessionReceiptPath,
    windowTitle,
    countdownSeconds: options.countdownSeconds ?? 5,
    targetMonitorPolicy: payload.targetMonitorPolicy ?? 'primary-start-plus-secondary-stop'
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

  const receipt = startVmAttemptOperatorControlSurface(parsed, deps);
  if (parsed.json) {
    stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[vm-operator-control-surface] ${receipt.attemptId} pid=${receipt.processId} state=${receipt.statePath}\n`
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
  startVmAttemptOperatorControlSurface
};
