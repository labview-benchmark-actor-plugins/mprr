#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  translateLinuxPathToWindows
} = require('./captureWindowsPrimaryMonitorReferenceScreenshot.js');
const {
  buildVmLiveProgressPaths,
  buildInitialVmLiveProgressState,
  readJsonIfExists,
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
const publishedExecutableFileName = 'ReviewCaptureLiveProgressSurface.exe';
const publishedProgramDatabaseFileName = 'ReviewCaptureLiveProgressSurface.pdb';
const publishedLaunchBoundaryMode = 'published';
const diagnosticLaunchBoundaryMode = 'diagnostic';
const publishedLaunchMode = 'published-win-x64-single-file-exe';
const diagnosticLaunchMode = 'repo-local-debug-dll-via-dotnet';
const publishedBinaryBoundaryClass = 'authoritative-public';
const diagnosticBinaryBoundaryClass = 'diagnostic-only';
const publishedConfiguration = 'Release';
const publishedRuntimeIdentifier = 'win-x64';
const liveProgressSurfaceReadyTimeoutMs = 5000;
const liveProgressSurfaceHeartbeatFreshnessMs = 5000;
const liveProgressSurfacePollIntervalMs = 200;

function getUsage() {
  return [
    'Usage: node scripts/startVmAttemptLiveProgressSurface.js --attempt-id <id> --state-path <path> [--session-receipt-path <path>] [--ready-receipt-path <path>] [--heartbeat-path <path>] [--failure-receipt-path <path>] [--launch-boundary-receipt-path <path>] [--window-title <title>] [--json] [--help]',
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
    readyReceiptPath: null,
    heartbeatPath: null,
    failureReceiptPath: null,
    launchBoundaryReceiptPath: null,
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
    if (current === '--ready-receipt-path') {
      parsed.readyReceiptPath = path.resolve(requireValue(argv, index, '--ready-receipt-path'));
      index += 1;
      continue;
    }
    if (current === '--heartbeat-path') {
      parsed.heartbeatPath = path.resolve(requireValue(argv, index, '--heartbeat-path'));
      index += 1;
      continue;
    }
    if (current === '--failure-receipt-path') {
      parsed.failureReceiptPath = path.resolve(requireValue(argv, index, '--failure-receipt-path'));
      index += 1;
      continue;
    }
    if (current === '--launch-boundary-receipt-path') {
      parsed.launchBoundaryReceiptPath = path.resolve(
        requireValue(argv, index, '--launch-boundary-receipt-path')
      );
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

function removeFileIfExists(filePath, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const rmSyncImpl = deps.rmSyncImpl ?? fs.rmSync;
  if (!filePath || !existsSyncImpl(filePath)) {
    return false;
  }

  rmSyncImpl(filePath, { force: true });
  return true;
}

function removePathIfExists(targetPath, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const rmSyncImpl = deps.rmSyncImpl ?? fs.rmSync;
  if (!targetPath || !existsSyncImpl(targetPath)) {
    return false;
  }

  rmSyncImpl(targetPath, { force: true, recursive: true });
  return true;
}

function sleepSync(milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) {
    return;
  }

  const signal = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(signal, 0, 0, Math.max(1, Math.trunc(milliseconds)));
}

function escapePowerShellString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function normalizeLaunchBoundaryMode(value) {
  if (value === undefined || value === null || value === '') {
    return publishedLaunchBoundaryMode;
  }

  const normalized = String(value).trim().toLowerCase();
  if (
    normalized === publishedLaunchBoundaryMode
    || normalized === publishedLaunchMode
    || normalized === publishedBinaryBoundaryClass
  ) {
    return publishedLaunchBoundaryMode;
  }

  if (
    normalized === diagnosticLaunchBoundaryMode
    || normalized === diagnosticLaunchMode
    || normalized === diagnosticBinaryBoundaryClass
  ) {
    return diagnosticLaunchBoundaryMode;
  }

  throw new Error(
    `Unsupported live progress surface launch boundary mode: ${value}. Expected "${publishedLaunchBoundaryMode}" or "${diagnosticLaunchBoundaryMode}".`
  );
}

function isWindowsProcessAlive(processId, spawnImpl = spawnSync) {
  if (!Number.isInteger(processId) || processId <= 0) {
    return false;
  }

  const result = spawnImpl(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `if (Get-Process -Id ${processId} -ErrorAction SilentlyContinue) { 'alive' } else { 'dead' }`
    ],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    return false;
  }

  return String(result.stdout ?? '').trim() === 'alive';
}

function collectWindowsEventEvidence(
  windowsBinaryPath,
  observedAfterUtc,
  spawnImpl = spawnSync
) {
  if (!windowsBinaryPath || !observedAfterUtc) {
    return {
      collectionStatus: 'skipped',
      reason: 'missing-binary-path-or-observed-after'
    };
  }

  const command = [
    `$start = [DateTimeOffset]::Parse(${escapePowerShellString(observedAfterUtc)}).UtcDateTime;`,
    `$binary = ${escapePowerShellString(String(windowsBinaryPath).toLowerCase())};`,
    '$ci = Get-WinEvent -FilterHashtable @{LogName="Microsoft-Windows-CodeIntegrity/Operational"; StartTime=$start} -ErrorAction SilentlyContinue |',
    '  Where-Object {',
    '    $message = [string]$_.Message;',
    '    ($message.ToLowerInvariant().Contains($binary)) -or',
    '    ($message -match "Smart App Control Block|Code Integrity determined that a process")',
    '  } |',
    '  Select-Object -First 12 TimeCreated, Id, LevelDisplayName, Message;',
    '$app = Get-WinEvent -FilterHashtable @{LogName="Application"; StartTime=$start} -ErrorAction SilentlyContinue |',
    '  Where-Object {',
    '    $message = [string]$_.Message;',
    '    ($message.ToLowerInvariant().Contains($binary)) -or',
    '    ($message -match "Application Control policy has blocked this file|FileLoadException|APPCRASH")',
    '  } |',
    '  Select-Object -First 12 TimeCreated, ProviderName, Id, LevelDisplayName, Message;',
    '[pscustomobject]@{',
    '  collectionStatus = "collected";',
    '  observedAfterUtc = [DateTimeOffset]::Parse(' +
      escapePowerShellString(observedAfterUtc) +
      ').ToString("O");',
    '  codeIntegrityEvents = @($ci);',
    '  applicationEvents = @($app);',
    '} | ConvertTo-Json -Depth 8 -Compress'
  ].join(' ');

  const result = spawnImpl('powershell.exe', ['-NoProfile', '-Command', command], {
    cwd: '/mnt/c',
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    return {
      collectionStatus: 'command-failed',
      observedAfterUtc,
      stderr: String(result.stderr ?? '').trim(),
      stdout: String(result.stdout ?? '').trim()
    };
  }

  try {
    return JSON.parse(String(result.stdout ?? '').trim());
  } catch (error) {
    return {
      collectionStatus: 'parse-failed',
      observedAfterUtc,
      stdout: String(result.stdout ?? '').trim(),
      errorMessage: error instanceof Error ? error.message : String(error)
    };
  }
}

function classifyFailureFromEvidence(eventEvidence = {}) {
  const messages = [];
  for (const entry of eventEvidence.codeIntegrityEvents ?? []) {
    messages.push(String(entry?.Message ?? ''));
  }
  for (const entry of eventEvidence.applicationEvents ?? []) {
    messages.push(String(entry?.Message ?? ''));
  }

  const normalized = messages.join('\n').toLowerCase();
  if (
    normalized.includes('smart app control block') ||
    normalized.includes('application control policy has blocked this file') ||
    normalized.includes('code integrity determined that a process')
  ) {
    return 'windows-application-control-blocked';
  }

  return null;
}

function runGitCommand(args, spawnImpl = spawnSync) {
  const result = spawnImpl('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || `Failed to run git ${args.join(' ')}.`);
  }

  return String(result.stdout ?? '').trim();
}

function resolvePublishedVersionIdentity(spawnImpl = spawnSync) {
  const sourceRevision = runGitCommand(['rev-parse', 'HEAD'], spawnImpl);
  const isDirty = runGitCommand(['status', '--porcelain'], spawnImpl) !== '';
  const shortRevision = sourceRevision.slice(0, 12);
  return {
    sourceRevision,
    sourceTreeState: isDirty ? 'dirty' : 'clean',
    versionIdentity: `git-${shortRevision}-${isDirty ? 'dirty' : 'clean'}`
  };
}

function computeSha256Hex(filePath, deps = {}) {
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  return crypto.createHash('sha256').update(readFileSyncImpl(filePath)).digest('hex');
}

function collectPublishedBinaryFiles(publishedBinaryDirectory, deps = {}) {
  const readdirSyncImpl = deps.readdirSyncImpl ?? fs.readdirSync;
  const statSyncImpl = deps.statSyncImpl ?? fs.statSync;
  const entries = readdirSyncImpl(publishedBinaryDirectory, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const absolutePath = path.join(publishedBinaryDirectory, entry.name);
      const stat = statSyncImpl(absolutePath);
      return {
        fileName: entry.name,
        relativePath: entry.name,
        absolutePath,
        bytes: stat.size,
        sha256: computeSha256Hex(absolutePath, deps)
      };
    })
    .sort((left, right) => left.fileName.localeCompare(right.fileName));

  return entries;
}

function publishSurfaceExecutable(publishRootDirectory, deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const existsImpl = deps.existsSyncImpl ?? fs.existsSync;
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeJsonImpl = deps.writeJsonImpl ?? writeJson;
  const nowImpl = deps.nowImpl ?? (() => new Date());
  const versionIdentity = resolvePublishedVersionIdentity(spawnImpl);
  const publishedBinaryDirectory = path.join(
    path.resolve(publishRootDirectory),
    versionIdentity.versionIdentity
  );
  const publishedBinaryManifestPath = path.join(
    path.resolve(publishRootDirectory),
    'vm-live-progress-surface-published-binary-manifest.json'
  );

  removePathIfExists(path.resolve(publishRootDirectory), deps);
  mkdirSyncImpl(publishedBinaryDirectory, { recursive: true });

  const publishArgs = [
    'publish',
    projectPath,
    '-c',
    publishedConfiguration,
    '-r',
    publishedRuntimeIdentifier,
    '--self-contained',
    'false',
    '-p:PublishSingleFile=true',
    '-nologo',
    '-o',
    publishedBinaryDirectory
  ];
  const publishResult = spawnImpl('dotnet', publishArgs, {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((publishResult.status ?? 1) !== 0) {
    const stderr = String(publishResult.stderr ?? '').trim();
    const stdout = String(publishResult.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to publish the live progress surface.');
  }

  const executablePath = path.join(publishedBinaryDirectory, publishedExecutableFileName);
  if (!existsImpl(executablePath)) {
    throw new Error(`The live progress surface publish did not retain ${executablePath}.`);
  }

  const publishedFiles = collectPublishedBinaryFiles(publishedBinaryDirectory, deps);
  const manifest = {
    schemaVersion: 'vm-live-progress-surface-published-binary-manifest-v1',
    publishedAtUtc: nowImpl().toISOString(),
    binaryBoundaryClass: publishedBinaryBoundaryClass,
    launchMode: publishedLaunchMode,
    sourceProjectPath: projectPath,
    sourceRevision: versionIdentity.sourceRevision,
    sourceTreeState: versionIdentity.sourceTreeState,
    versionIdentity: versionIdentity.versionIdentity,
    configuration: publishedConfiguration,
    runtimeIdentifier: publishedRuntimeIdentifier,
    publishCommand: ['dotnet', ...publishArgs],
    publishedBinaryDirectory,
    publishedBinaryManifestPath,
    executablePath,
    programDatabasePath: existsImpl(path.join(publishedBinaryDirectory, publishedProgramDatabaseFileName))
      ? path.join(publishedBinaryDirectory, publishedProgramDatabaseFileName)
      : null,
    publishedFiles: publishedFiles.map((entry) => ({
      fileName: entry.fileName,
      relativePath: entry.relativePath,
      bytes: entry.bytes,
      sha256: entry.sha256
    }))
  };
  writeJsonImpl(publishedBinaryManifestPath, manifest, deps);
  return manifest;
}

function updateLaunchBoundaryStatus(launchBoundaryReceiptPath, patch, deps = {}) {
  const existing = readJsonIfExists(launchBoundaryReceiptPath, deps) ?? {};
  const next = {
    ...existing,
    ...patch
  };
  writeJson(launchBoundaryReceiptPath, next, deps);
  return next;
}

function updateSurfaceSessionStatus(sessionReceiptPath, patch, deps = {}) {
  const existing = readJsonIfExists(sessionReceiptPath, deps) ?? {};
  const next = {
    ...existing,
    ...patch
  };
  writeJson(sessionReceiptPath, next, deps);
  return next;
}

function writeSurfaceFailureReceipt(context, patch, deps = {}) {
  const existing = readJsonIfExists(context.failureReceiptPath, deps);
  if (existing) {
    return existing;
  }

  const payload = {
    schemaVersion: 'vm-live-progress-surface-failure-v1',
    attemptId: context.attemptId,
    failedAtUtc: patch.failedAtUtc,
    processId: context.processId ?? null,
    launchMode: context.launchMode,
    binaryBoundaryClass: context.binaryBoundaryClass,
    linuxBinaryPath: context.linuxBinaryPath,
    windowsBinaryPath: context.windowsBinaryPath,
    publishedBinaryDirectory: context.publishedBinaryDirectory ?? null,
    publishedBinaryManifestPath: context.publishedBinaryManifestPath ?? null,
    windowsPublishedBinaryDirectory: context.windowsPublishedBinaryDirectory ?? null,
    windowsPublishedBinaryManifestPath: context.windowsPublishedBinaryManifestPath ?? null,
    versionIdentity: context.versionIdentity ?? null,
    sourceRevision: context.sourceRevision ?? null,
    sourceTreeState: context.sourceTreeState ?? null,
    runtimeIdentifier: context.runtimeIdentifier ?? null,
    statePath: context.statePath,
    sessionReceiptPath: context.sessionReceiptPath,
    readyReceiptPath: context.readyReceiptPath,
    heartbeatPath: context.heartbeatPath,
    crashReceiptPath: context.crashReceiptPath,
    launchBoundaryReceiptPath: context.launchBoundaryReceiptPath,
    failureClass: patch.failureClass,
    message: patch.message ?? null,
    surfacePhase: patch.surfacePhase ?? 'pre-ready',
    crashReceipt: patch.crashReceipt ?? null,
    windowsEventEvidence: patch.windowsEventEvidence ?? null
  };
  writeJson(context.failureReceiptPath, payload, deps);
  return payload;
}

function waitForSurfaceReady(context, deps = {}) {
  const readJsonIfExistsImpl = deps.readJsonIfExistsImpl ?? readJsonIfExists;
  const sleepImpl = deps.sleepImpl ?? sleepSync;
  const isWindowsProcessAliveImpl = deps.isWindowsProcessAliveImpl ?? isWindowsProcessAlive;
  const collectWindowsEventEvidenceImpl =
    deps.collectWindowsEventEvidenceImpl ?? collectWindowsEventEvidence;
  const nowImpl = deps.nowImpl ?? (() => new Date());
  const timeoutMs = deps.readyTimeoutMs ?? liveProgressSurfaceReadyTimeoutMs;
  const pollIntervalMs = deps.pollIntervalMs ?? liveProgressSurfacePollIntervalMs;

  const deadlineMs = context.launchedAt.getTime() + timeoutMs;
  while (true) {
    const readyReceipt = readJsonIfExistsImpl(context.readyReceiptPath, deps);
    if (readyReceipt) {
      const readyAtUtc = String(
        readyReceipt.readyAtUtc ?? readyReceipt.lastSeenAliveAtUtc ?? nowImpl().toISOString()
      );
      updateSurfaceSessionStatus(
        context.sessionReceiptPath,
        {
          status: 'ready',
          readyAtUtc,
          lastObservedAtUtc: readyAtUtc
        },
        deps
      );
      updateLaunchBoundaryStatus(
        context.launchBoundaryReceiptPath,
        {
          status: 'ready',
          readyAtUtc
        },
        deps
      );
      return readyReceipt;
    }

    const crashReceipt = readJsonIfExistsImpl(context.crashReceiptPath, deps);
    if (crashReceipt) {
      const failedAtUtc = String(crashReceipt.crashedAtUtc ?? nowImpl().toISOString());
      const failureReceipt = writeSurfaceFailureReceipt(
        context,
        {
          failedAtUtc,
          failureClass: `surface-${crashReceipt.failureClass ?? 'crashed'}`,
          message: crashReceipt.message ?? 'The live progress surface crashed before readiness.',
          surfacePhase: crashReceipt.surfacePhase ?? 'pre-ready',
          crashReceipt
        },
        deps
      );
      updateSurfaceSessionStatus(
        context.sessionReceiptPath,
        {
          status: 'crashed',
          crashedAtUtc: failedAtUtc,
          lastObservedAtUtc: failedAtUtc
        },
        deps
      );
      updateLaunchBoundaryStatus(
        context.launchBoundaryReceiptPath,
        {
          status: 'failed',
          failedAtUtc,
          failureClass: failureReceipt.failureClass
        },
        deps
      );
      throw new Error(`live-progress-surface-failed-closed: ${failureReceipt.failureClass}`);
    }

    if (!isWindowsProcessAliveImpl(context.processId, deps.spawnImpl ?? spawnSync)) {
      const eventEvidence = collectWindowsEventEvidenceImpl(
        context.windowsBinaryPath,
        context.launchedAt.toISOString(),
        deps.spawnImpl ?? spawnSync
      );
      const failureClass =
        classifyFailureFromEvidence(eventEvidence) ?? 'surface-process-exited-before-ready';
      const failedAtUtc = nowImpl().toISOString();
      const failureReceipt = writeSurfaceFailureReceipt(
        context,
        {
          failedAtUtc,
          failureClass,
          message: `The live progress surface process exited before readiness (${failureClass}).`,
          surfacePhase: 'pre-ready',
          windowsEventEvidence: eventEvidence
        },
        deps
      );
      updateSurfaceSessionStatus(
        context.sessionReceiptPath,
        {
          status: failureClass === 'windows-application-control-blocked' ? 'blocked' : 'crashed',
          crashedAtUtc: failedAtUtc,
          lastObservedAtUtc: failedAtUtc
        },
        deps
      );
      updateLaunchBoundaryStatus(
        context.launchBoundaryReceiptPath,
        {
          status: 'failed',
          failedAtUtc,
          failureClass: failureReceipt.failureClass
        },
        deps
      );
      throw new Error(`live-progress-surface-failed-closed: ${failureReceipt.failureClass}`);
    }

    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) {
      break;
    }

    sleepImpl(Math.min(pollIntervalMs, remainingMs));
  }

  const finalReadyReceipt = readJsonIfExistsImpl(context.readyReceiptPath, deps);
  if (finalReadyReceipt) {
    const readyAtUtc = String(
      finalReadyReceipt.readyAtUtc
      ?? finalReadyReceipt.lastSeenAliveAtUtc
      ?? nowImpl().toISOString()
    );
    updateSurfaceSessionStatus(
      context.sessionReceiptPath,
      {
        status: 'ready',
        readyAtUtc,
        lastObservedAtUtc: readyAtUtc
      },
      deps
    );
    updateLaunchBoundaryStatus(
      context.launchBoundaryReceiptPath,
      {
        status: 'ready',
        readyAtUtc
      },
      deps
    );
    return finalReadyReceipt;
  }

  const finalCrashReceipt = readJsonIfExistsImpl(context.crashReceiptPath, deps);
  if (finalCrashReceipt) {
    const failedAtUtc = String(finalCrashReceipt.crashedAtUtc ?? nowImpl().toISOString());
    const failureReceipt = writeSurfaceFailureReceipt(
      context,
      {
        failedAtUtc,
        failureClass: `surface-${finalCrashReceipt.failureClass ?? 'crashed'}`,
        message: finalCrashReceipt.message ?? 'The live progress surface crashed before readiness.',
        surfacePhase: finalCrashReceipt.surfacePhase ?? 'pre-ready',
        crashReceipt: finalCrashReceipt
      },
      deps
    );
    updateSurfaceSessionStatus(
      context.sessionReceiptPath,
      {
        status: 'crashed',
        crashedAtUtc: failedAtUtc,
        lastObservedAtUtc: failedAtUtc
      },
      deps
    );
    updateLaunchBoundaryStatus(
      context.launchBoundaryReceiptPath,
      {
        status: 'failed',
        failedAtUtc,
        failureClass: failureReceipt.failureClass
      },
      deps
    );
    throw new Error(`live-progress-surface-failed-closed: ${failureReceipt.failureClass}`);
  }

  const eventEvidence = collectWindowsEventEvidenceImpl(
    context.windowsBinaryPath,
    context.launchedAt.toISOString(),
    deps.spawnImpl ?? spawnSync
  );
  const failureClass = classifyFailureFromEvidence(eventEvidence) ?? 'surface-ready-timeout';
  const failedAtUtc = nowImpl().toISOString();
  const failureReceipt = writeSurfaceFailureReceipt(
    context,
    {
      failedAtUtc,
      failureClass,
      message: `The live progress surface did not become ready within ${timeoutMs} ms.`,
      surfacePhase: 'pre-ready',
      windowsEventEvidence: eventEvidence
    },
    deps
  );
  updateSurfaceSessionStatus(
    context.sessionReceiptPath,
    {
      status: failureClass === 'windows-application-control-blocked' ? 'blocked' : 'failed-closed',
      crashedAtUtc: failedAtUtc,
      lastObservedAtUtc: failedAtUtc
    },
    deps
  );
  updateLaunchBoundaryStatus(
    context.launchBoundaryReceiptPath,
    {
      status: 'failed',
      failedAtUtc,
      failureClass: failureReceipt.failureClass
    },
    deps
  );
  throw new Error(`live-progress-surface-failed-closed: ${failureReceipt.failureClass}`);
}

function assertLiveProgressSurfaceHealthy(session, deps = {}) {
  const readJsonIfExistsImpl = deps.readJsonIfExistsImpl ?? readJsonIfExists;
  const isWindowsProcessAliveImpl = deps.isWindowsProcessAliveImpl ?? isWindowsProcessAlive;
  const collectWindowsEventEvidenceImpl =
    deps.collectWindowsEventEvidenceImpl ?? collectWindowsEventEvidence;
  const nowImpl = deps.nowImpl ?? (() => new Date());
  const heartbeatFreshnessMs =
    deps.heartbeatFreshnessMs ?? liveProgressSurfaceHeartbeatFreshnessMs;

  const existingFailure = readJsonIfExistsImpl(session.failureReceiptPath, deps);
  if (existingFailure?.failureClass) {
    throw new Error(`live-progress-surface-failed-closed: ${existingFailure.failureClass}`);
  }

  const crashReceipt = readJsonIfExistsImpl(session.crashReceiptPath, deps);
  if (crashReceipt) {
    const failedAtUtc = String(crashReceipt.crashedAtUtc ?? nowImpl().toISOString());
    const failureReceipt = writeSurfaceFailureReceipt(
      {
        attemptId: session.attemptId,
        processId: session.processId,
        launchMode: session.launchMode,
        binaryBoundaryClass: session.binaryBoundaryClass,
        linuxBinaryPath: session.linuxBinaryPath,
        windowsBinaryPath: session.windowsBinaryPath,
        publishedBinaryDirectory: session.publishedBinaryDirectory,
        publishedBinaryManifestPath: session.publishedBinaryManifestPath,
        windowsPublishedBinaryDirectory: session.windowsPublishedBinaryDirectory,
        windowsPublishedBinaryManifestPath: session.windowsPublishedBinaryManifestPath,
        versionIdentity: session.versionIdentity,
        sourceRevision: session.sourceRevision,
        sourceTreeState: session.sourceTreeState,
        runtimeIdentifier: session.runtimeIdentifier,
        statePath: session.statePath,
        sessionReceiptPath: session.sessionReceiptPath,
        readyReceiptPath: session.readyReceiptPath,
        heartbeatPath: session.heartbeatPath,
        crashReceiptPath: session.crashReceiptPath,
        failureReceiptPath: session.failureReceiptPath,
        launchBoundaryReceiptPath: session.launchBoundaryReceiptPath
      },
      {
        failedAtUtc,
        failureClass: `surface-${crashReceipt.failureClass ?? 'crashed'}`,
        message: crashReceipt.message ?? 'The live progress surface crashed after launch.',
        surfacePhase: crashReceipt.surfacePhase ?? 'post-ready',
        crashReceipt
      },
      deps
    );
    updateSurfaceSessionStatus(
      session.sessionReceiptPath,
      {
        status: 'crashed',
        crashedAtUtc: failedAtUtc,
        lastObservedAtUtc: failedAtUtc
      },
      deps
    );
    updateLaunchBoundaryStatus(
      session.launchBoundaryReceiptPath,
      {
        status: 'failed',
        failedAtUtc,
        failureClass: failureReceipt.failureClass
      },
      deps
    );
    throw new Error(`live-progress-surface-failed-closed: ${failureReceipt.failureClass}`);
  }

  const readyReceipt = readJsonIfExistsImpl(session.readyReceiptPath, deps);
  if (!readyReceipt) {
    throw new Error('live-progress-surface-failed-closed: surface-ready-receipt-missing');
  }

  const heartbeatReceipt = readJsonIfExistsImpl(session.heartbeatPath, deps);
  if (!heartbeatReceipt?.lastSeenAliveAtUtc) {
    throw new Error('live-progress-surface-failed-closed: surface-heartbeat-missing');
  }

  const lastSeenMs = Date.parse(String(heartbeatReceipt.lastSeenAliveAtUtc));
  const nowMs = nowImpl().getTime();
  if (!Number.isFinite(lastSeenMs) || nowMs - lastSeenMs > heartbeatFreshnessMs) {
    throw new Error('live-progress-surface-failed-closed: surface-heartbeat-stale');
  }

  if (!isWindowsProcessAliveImpl(session.processId, deps.spawnImpl ?? spawnSync)) {
    const eventEvidence = collectWindowsEventEvidenceImpl(
      session.windowsBinaryPath,
      session.launchedAt ?? nowImpl().toISOString(),
      deps.spawnImpl ?? spawnSync
    );
    const failureClass =
      classifyFailureFromEvidence(eventEvidence) ?? 'surface-process-exited-after-ready';
    const failedAtUtc = nowImpl().toISOString();
    const failureReceipt = writeSurfaceFailureReceipt(
      {
        attemptId: session.attemptId,
        processId: session.processId,
        launchMode: session.launchMode,
        binaryBoundaryClass: session.binaryBoundaryClass,
        linuxBinaryPath: session.linuxBinaryPath,
        windowsBinaryPath: session.windowsBinaryPath,
        publishedBinaryDirectory: session.publishedBinaryDirectory,
        publishedBinaryManifestPath: session.publishedBinaryManifestPath,
        windowsPublishedBinaryDirectory: session.windowsPublishedBinaryDirectory,
        windowsPublishedBinaryManifestPath: session.windowsPublishedBinaryManifestPath,
        versionIdentity: session.versionIdentity,
        sourceRevision: session.sourceRevision,
        sourceTreeState: session.sourceTreeState,
        runtimeIdentifier: session.runtimeIdentifier,
        statePath: session.statePath,
        sessionReceiptPath: session.sessionReceiptPath,
        readyReceiptPath: session.readyReceiptPath,
        heartbeatPath: session.heartbeatPath,
        crashReceiptPath: session.crashReceiptPath,
        failureReceiptPath: session.failureReceiptPath,
        launchBoundaryReceiptPath: session.launchBoundaryReceiptPath
      },
      {
        failedAtUtc,
        failureClass,
        message: `The live progress surface process exited after readiness (${failureClass}).`,
        surfacePhase: 'post-ready',
        windowsEventEvidence: eventEvidence
      },
      deps
    );
    updateSurfaceSessionStatus(
      session.sessionReceiptPath,
      {
        status: failureClass === 'windows-application-control-blocked' ? 'blocked' : 'crashed',
        crashedAtUtc: failedAtUtc,
        lastObservedAtUtc: failedAtUtc
      },
      deps
    );
    updateLaunchBoundaryStatus(
      session.launchBoundaryReceiptPath,
      {
        status: 'failed',
        failedAtUtc,
        failureClass: failureReceipt.failureClass
      },
      deps
    );
    throw new Error(`live-progress-surface-failed-closed: ${failureReceipt.failureClass}`);
  }

  return {
    readyReceipt,
    heartbeatReceipt
  };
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

function buildLaunchCommand(
  windowsBinaryPath,
  windowsStatePath,
  windowsSessionReceiptPath,
  windowsReadyReceiptPath,
  windowsHeartbeatPath,
  windowsCrashReceiptPath,
  windowTitle,
  launchMode = publishedLaunchMode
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

  const escapedStatePath = windowsStatePath.replace(/'/g, "''");
  const escapedSessionReceiptPath = windowsSessionReceiptPath.replace(/'/g, "''");
  const escapedReadyReceiptPath = windowsReadyReceiptPath.replace(/'/g, "''");
  const escapedHeartbeatPath = windowsHeartbeatPath.replace(/'/g, "''");
  const escapedCrashReceiptPath = windowsCrashReceiptPath.replace(/'/g, "''");
  const escapedTitle = windowTitle.replace(/'/g, "''");
  const launchTarget = launchMode === diagnosticLaunchMode ? 'dotnet' : windowsBinaryPath;
  const launchArguments = [
    ...(launchMode === diagnosticLaunchMode ? [windowsBinaryPath] : []),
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
    '--window-title',
    windowTitle
  ];
  const escapedArgumentString = quotePowerShellString(
    launchArguments.map(quoteWindowsProcessArgument).join(' ')
  );
  return [
    `$existing = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq '${escapedTitle}' };`,
    'if ($existing) { $existing | Stop-Process -Force; Start-Sleep -Milliseconds 250 };',
    '$startInfo = [System.Diagnostics.ProcessStartInfo]::new();',
    `$startInfo.FileName = ${quotePowerShellString(launchTarget)};`,
    '$startInfo.UseShellExecute = $true;',
    `$startInfo.Arguments = ${escapedArgumentString};`,
    '$process = [System.Diagnostics.Process]::Start($startInfo);',
    '[pscustomobject]@{',
    '  processId = $process.Id;',
    `  statePath = '${escapedStatePath}';`,
    `  sessionReceiptPath = '${escapedSessionReceiptPath}';`,
    `  readyReceiptPath = '${escapedReadyReceiptPath}';`,
    `  heartbeatPath = '${escapedHeartbeatPath}';`,
    `  crashReceiptPath = '${escapedCrashReceiptPath}';`,
    `  windowTitle = '${escapedTitle}';`,
    `  launchMode = '${String(launchMode).replace(/'/g, "''")}';`,
    "  targetMonitorPolicy = 'secondary-monitor-then-primary';",
    '} | ConvertTo-Json -Compress'
  ].join(' ');
}

function startVmAttemptLiveProgressSurface(options, deps = {}) {
  const buildSurfaceExecutableImpl = deps.buildSurfaceExecutableImpl ?? buildSurfaceExecutable;
  const publishSurfaceExecutableImpl = deps.publishSurfaceExecutableImpl ?? publishSurfaceExecutable;
  const translateLinuxPathToWindowsImpl =
    deps.translateLinuxPathToWindowsImpl ?? translateLinuxPathToWindows;
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const now = deps.now ?? new Date();
  const launchBoundaryMode = normalizeLaunchBoundaryMode(options.launchBoundaryMode);
  const resolvedStatePath = path.resolve(options.statePath);
  const surfacePaths = buildVmLiveProgressPaths(path.dirname(resolvedStatePath));
  const sessionReceiptPath =
    options.sessionReceiptPath ?? surfacePaths.surfaceSessionReceiptPath;
  const readyReceiptPath =
    options.readyReceiptPath ?? surfacePaths.surfaceReadyReceiptPath;
  const heartbeatPath =
    options.heartbeatPath ?? surfacePaths.surfaceHeartbeatPath;
  const crashReceiptPath =
    options.crashReceiptPath ?? surfacePaths.surfaceCrashReceiptPath;
  const failureReceiptPath =
    options.failureReceiptPath ?? surfacePaths.surfaceFailureReceiptPath;
  const launchBoundaryReceiptPath =
    options.launchBoundaryReceiptPath ?? surfacePaths.surfaceLaunchBoundaryReceiptPath;
  const publishedBinaryDirectory =
    options.publishedBinaryDirectory ?? surfacePaths.surfacePublishedBinaryDirectory;
  const publishedBinaryManifestPath =
    options.publishedBinaryManifestPath ?? surfacePaths.surfacePublishedBinaryManifestPath;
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
        surfaceSessionReceiptPath: sessionReceiptPath,
        surfaceReadyReceiptPath: readyReceiptPath,
        surfaceHeartbeatPath: heartbeatPath,
        surfaceCrashReceiptPath: crashReceiptPath,
        surfaceFailureReceiptPath: failureReceiptPath,
        surfaceLaunchBoundaryReceiptPath: launchBoundaryReceiptPath,
        surfacePublishedBinaryDirectory: publishedBinaryDirectory,
        surfacePublishedBinaryManifestPath: publishedBinaryManifestPath
      }),
      deps
    );
  }

  for (const candidatePath of [
    sessionReceiptPath,
    readyReceiptPath,
    heartbeatPath,
    failureReceiptPath,
    launchBoundaryReceiptPath,
    crashReceiptPath
  ]) {
    removeFileIfExists(candidatePath, deps);
  }
  removePathIfExists(publishedBinaryDirectory, deps);

  let boundary;
  if (launchBoundaryMode === publishedLaunchBoundaryMode) {
    const publishedManifest = publishSurfaceExecutableImpl(publishedBinaryDirectory, {
      ...deps,
      nowImpl: () => now
    });
    const windowsPublishedBinaryPath = translateLinuxPathToWindowsImpl(
      publishedManifest.executablePath,
      spawnImpl
    );
    boundary = {
      launchMode: publishedLaunchMode,
      binaryBoundaryClass: publishedBinaryBoundaryClass,
      linuxBinaryPath: publishedManifest.executablePath,
      windowsBinaryPath: windowsPublishedBinaryPath,
      publishedBinaryDirectory: publishedManifest.publishedBinaryDirectory,
      publishedBinaryManifestPath: publishedManifest.publishedBinaryManifestPath,
      windowsPublishedBinaryDirectory: translateLinuxPathToWindowsImpl(
        publishedManifest.publishedBinaryDirectory,
        spawnImpl
      ),
      windowsPublishedBinaryManifestPath: translateLinuxPathToWindowsImpl(
        publishedManifest.publishedBinaryManifestPath,
        spawnImpl
      ),
      versionIdentity: publishedManifest.versionIdentity,
      sourceRevision: publishedManifest.sourceRevision,
      sourceTreeState: publishedManifest.sourceTreeState,
      runtimeIdentifier: publishedManifest.runtimeIdentifier
    };
  } else {
    const builtAssemblyPath = buildSurfaceExecutableImpl();
    boundary = {
      launchMode: diagnosticLaunchMode,
      binaryBoundaryClass: diagnosticBinaryBoundaryClass,
      linuxBinaryPath: builtAssemblyPath,
      windowsBinaryPath: translateLinuxPathToWindowsImpl(builtAssemblyPath, spawnImpl),
      publishedBinaryDirectory: null,
      publishedBinaryManifestPath: null,
      windowsPublishedBinaryDirectory: null,
      windowsPublishedBinaryManifestPath: null,
      versionIdentity: null,
      sourceRevision: null,
      sourceTreeState: null,
      runtimeIdentifier: null
    };
  }

  const windowsStatePath = translateLinuxPathToWindowsImpl(resolvedStatePath, spawnImpl);
  const windowsSessionReceiptPath = translateLinuxPathToWindowsImpl(sessionReceiptPath, spawnImpl);
  const windowsReadyReceiptPath = translateLinuxPathToWindowsImpl(readyReceiptPath, spawnImpl);
  const windowsHeartbeatPath = translateLinuxPathToWindowsImpl(heartbeatPath, spawnImpl);
  const windowsCrashReceiptPath = translateLinuxPathToWindowsImpl(crashReceiptPath, spawnImpl);
  const result = spawnImpl(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      buildLaunchCommand(
        boundary.windowsBinaryPath,
        windowsStatePath,
        windowsSessionReceiptPath,
        windowsReadyReceiptPath,
        windowsHeartbeatPath,
        windowsCrashReceiptPath,
        windowTitle,
        boundary.launchMode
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
    const failureMessage = stderr || stdout || 'Failed to launch the live progress surface.';
    const failureReceipt = writeSurfaceFailureReceipt(
      {
        attemptId: options.attemptId,
        processId: null,
        launchMode: boundary.launchMode,
        binaryBoundaryClass: boundary.binaryBoundaryClass,
        linuxBinaryPath: boundary.linuxBinaryPath,
        windowsBinaryPath: boundary.windowsBinaryPath,
        publishedBinaryDirectory: boundary.publishedBinaryDirectory,
        publishedBinaryManifestPath: boundary.publishedBinaryManifestPath,
        windowsPublishedBinaryDirectory: boundary.windowsPublishedBinaryDirectory,
        windowsPublishedBinaryManifestPath: boundary.windowsPublishedBinaryManifestPath,
        versionIdentity: boundary.versionIdentity,
        sourceRevision: boundary.sourceRevision,
        sourceTreeState: boundary.sourceTreeState,
        runtimeIdentifier: boundary.runtimeIdentifier,
        statePath: resolvedStatePath,
        sessionReceiptPath,
        readyReceiptPath,
        heartbeatPath,
        crashReceiptPath,
        failureReceiptPath,
        launchBoundaryReceiptPath
      },
      {
        failedAtUtc: now.toISOString(),
        failureClass: 'launch-command-failed',
        message: failureMessage,
        surfacePhase: 'pre-ready'
      },
      deps
    );
    writeJson(
      launchBoundaryReceiptPath,
      {
        schemaVersion: 'vm-live-progress-surface-launch-boundary-v1',
        attemptId: options.attemptId,
        launchedAtUtc: now.toISOString(),
        status: 'failed',
        launchMode: boundary.launchMode,
        binaryBoundaryClass: boundary.binaryBoundaryClass,
        linuxBinaryPath: boundary.linuxBinaryPath,
        windowsBinaryPath: boundary.windowsBinaryPath,
        publishedBinaryDirectory: boundary.publishedBinaryDirectory,
        publishedBinaryManifestPath: boundary.publishedBinaryManifestPath,
        windowsPublishedBinaryDirectory: boundary.windowsPublishedBinaryDirectory,
        windowsPublishedBinaryManifestPath: boundary.windowsPublishedBinaryManifestPath,
        versionIdentity: boundary.versionIdentity,
        sourceRevision: boundary.sourceRevision,
        sourceTreeState: boundary.sourceTreeState,
        runtimeIdentifier: boundary.runtimeIdentifier,
        statePath: resolvedStatePath,
        sessionReceiptPath,
        readyReceiptPath,
        heartbeatPath,
        crashReceiptPath,
        failureReceiptPath,
        failureClass: failureReceipt.failureClass
      },
      deps
    );
    throw new Error(failureMessage);
  }

  const payload = JSON.parse(String(result.stdout ?? '').trim());
  const launchContext = {
    attemptId: options.attemptId,
    processId: payload.processId,
    launchMode: boundary.launchMode,
    binaryBoundaryClass: boundary.binaryBoundaryClass,
    linuxBinaryPath: boundary.linuxBinaryPath,
    windowsBinaryPath: boundary.windowsBinaryPath,
    publishedBinaryDirectory: boundary.publishedBinaryDirectory,
    publishedBinaryManifestPath: boundary.publishedBinaryManifestPath,
    windowsPublishedBinaryDirectory: boundary.windowsPublishedBinaryDirectory,
    windowsPublishedBinaryManifestPath: boundary.windowsPublishedBinaryManifestPath,
    versionIdentity: boundary.versionIdentity,
    sourceRevision: boundary.sourceRevision,
    sourceTreeState: boundary.sourceTreeState,
    runtimeIdentifier: boundary.runtimeIdentifier,
    statePath: resolvedStatePath,
    sessionReceiptPath,
    readyReceiptPath,
    heartbeatPath,
    crashReceiptPath,
    failureReceiptPath,
    launchBoundaryReceiptPath,
    launchedAt: now
  };
  const receipt = {
    schemaVersion: 'vm-live-progress-surface-session-v1',
    attemptId: options.attemptId,
    launchedAt: now.toISOString(),
    status: 'launching',
    processId: payload.processId,
    statePath: resolvedStatePath,
    sessionReceiptPath,
    readyReceiptPath,
    heartbeatPath,
    crashReceiptPath,
    failureReceiptPath,
    launchBoundaryReceiptPath,
    launchMode: launchContext.launchMode,
    binaryBoundaryClass: launchContext.binaryBoundaryClass,
    linuxBinaryPath: launchContext.linuxBinaryPath,
    windowsBinaryPath: launchContext.windowsBinaryPath,
    publishedBinaryDirectory: launchContext.publishedBinaryDirectory,
    publishedBinaryManifestPath: launchContext.publishedBinaryManifestPath,
    windowsPublishedBinaryDirectory: launchContext.windowsPublishedBinaryDirectory,
    windowsPublishedBinaryManifestPath: launchContext.windowsPublishedBinaryManifestPath,
    versionIdentity: launchContext.versionIdentity,
    sourceRevision: launchContext.sourceRevision,
    sourceTreeState: launchContext.sourceTreeState,
    runtimeIdentifier: launchContext.runtimeIdentifier,
    windowTitle: payload.windowTitle ?? windowTitle,
    targetMonitorPolicy: payload.targetMonitorPolicy ?? 'secondary-monitor-then-primary'
  };
  writeJson(sessionReceiptPath, receipt, deps);
  writeJson(
    launchBoundaryReceiptPath,
    {
      schemaVersion: 'vm-live-progress-surface-launch-boundary-v1',
      attemptId: options.attemptId,
      launchedAtUtc: now.toISOString(),
      status: 'launching',
      processId: payload.processId,
      launchMode: launchContext.launchMode,
      binaryBoundaryClass: launchContext.binaryBoundaryClass,
      linuxBinaryPath: launchContext.linuxBinaryPath,
      windowsBinaryPath: launchContext.windowsBinaryPath,
      publishedBinaryDirectory: launchContext.publishedBinaryDirectory,
      publishedBinaryManifestPath: launchContext.publishedBinaryManifestPath,
      windowsPublishedBinaryDirectory: launchContext.windowsPublishedBinaryDirectory,
      windowsPublishedBinaryManifestPath: launchContext.windowsPublishedBinaryManifestPath,
      versionIdentity: launchContext.versionIdentity,
      sourceRevision: launchContext.sourceRevision,
      sourceTreeState: launchContext.sourceTreeState,
      runtimeIdentifier: launchContext.runtimeIdentifier,
      statePath: resolvedStatePath,
      sessionReceiptPath,
      readyReceiptPath,
      heartbeatPath,
      crashReceiptPath,
      failureReceiptPath,
      readinessTimeoutMilliseconds: liveProgressSurfaceReadyTimeoutMs
    },
    deps
  );
  waitForSurfaceReady(launchContext, deps);
  return readJsonIfExists(sessionReceiptPath, deps) ?? receipt;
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
  assertLiveProgressSurfaceHealthy,
  buildLaunchCommand,
  buildSurfaceExecutable,
  classifyFailureFromEvidence,
  collectWindowsEventEvidence,
  getUsage,
  main,
  parseArgs,
  publishSurfaceExecutable,
  projectPath,
  startVmAttemptLiveProgressSurface
};
