#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  buildOperatorEventRecorderPaths
} = require('./startVmAttemptOperatorEventRecorder.js');
const {
  classifyRawOperatorEventLog,
  governedEventWindowThresholds
} = require('./reviewCaptureWindowsZeroCopyEventWindowClassifier.js');
const {
  pushLiveProgressEvent,
  setCurrentPhase,
  setOperatorAction,
  updateVmLiveProgressState,
  upsertStage
} = require('./vmLiveProgressState.js');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const transportRecorderProjectPath = path.join(
  repoRoot,
  'tools',
  'review-capture-transport-recorder',
  'ReviewCaptureTransportRecorder.csproj'
);
const transportRecorderAssemblyPath = path.join(
  repoRoot,
  'tools',
  'review-capture-transport-recorder',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureTransportRecorder.dll'
);

function getUsage() {
  return [
    'Usage: node scripts/stopVmAttemptOperatorEventRecorder.js --session-receipt-path <path> --capture-final-receipt-path <path> [--capture-session-receipt-path <path>] [--reason <text>] [--wait-ms <n>] [--json] [--help]',
    '',
    'Seal one detached operator-event recorder session, package the retained raw event log into TDMS transport, and retain one final recorder receipt.'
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
    sessionReceiptPath: null,
    captureSessionReceiptPath: null,
    captureFinalReceiptPath: null,
    reason: 'attempt-sealed',
    waitMs: 300000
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
    if (current === '--session-receipt-path') {
      parsed.sessionReceiptPath = path.resolve(requireValue(argv, index, '--session-receipt-path'));
      index += 1;
      continue;
    }
    if (current === '--capture-session-receipt-path') {
      parsed.captureSessionReceiptPath = path.resolve(
        requireValue(argv, index, '--capture-session-receipt-path')
      );
      index += 1;
      continue;
    }
    if (current === '--capture-final-receipt-path') {
      parsed.captureFinalReceiptPath = path.resolve(
        requireValue(argv, index, '--capture-final-receipt-path')
      );
      index += 1;
      continue;
    }
    if (current === '--reason') {
      parsed.reason = requireValue(argv, index, '--reason');
      index += 1;
      continue;
    }
    if (current === '--wait-ms') {
      parsed.waitMs = Number.parseInt(requireValue(argv, index, '--wait-ms'), 10);
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested) {
    if (!parsed.sessionReceiptPath) {
      throw new Error(`--session-receipt-path is required.\n\n${getUsage()}`);
    }
    if (!parsed.captureFinalReceiptPath) {
      throw new Error(`--capture-final-receipt-path is required.\n\n${getUsage()}`);
    }
    if (!Number.isInteger(parsed.waitMs) || parsed.waitMs < 0) {
      throw new Error(`Unsupported --wait-ms value: ${String(parsed.waitMs)}.`);
    }
  }

  return parsed;
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJsonIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return null;
  }

  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function readJsonRequired(filePath, description) {
  const value = readJsonIfExists(filePath);
  if (!value) {
    throw new Error(`${description} is missing at ${filePath}.`);
  }

  return value;
}

function getProcessState(processId, deps = {}) {
  if (!processId || typeof processId !== 'number') {
    return null;
  }

  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  const procStatPath = `/proc/${processId}/stat`;
  if (!existsSyncImpl(procStatPath)) {
    return null;
  }

  try {
    const stat = readFileSyncImpl(procStatPath, 'utf8').trim();
    const match = stat.match(/^\d+\s+\(.+\)\s+([A-Z])/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

function isProcessRunning(processId, deps = {}) {
  if (!processId || typeof processId !== 'number') {
    return false;
  }

  const processState = getProcessState(processId, deps);
  if (processState) {
    return processState !== 'Z';
  }

  try {
    process.kill(processId, 0);
    return true;
  } catch {
    return false;
  }
}

function sleepMs(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function buildWaitBudgetBar(elapsedMs, totalMs, width = 20) {
  const safeTotalMs = Math.max(1, Number.isFinite(totalMs) ? totalMs : 1);
  const ratio = Math.min(1, Math.max(0, elapsedMs / safeTotalMs));
  const filled = Math.round(ratio * width);
  return `[${'#'.repeat(filled)}${'-'.repeat(Math.max(0, width - filled))}]`;
}

function deriveOperatorRecorderStopDetail(elapsedMs, waitMs, processState) {
  const safeElapsedMs = Math.max(0, elapsedMs);
  const safeWaitMs = Math.max(1, waitMs);
  const remainingMs = Math.max(0, safeWaitMs - safeElapsedMs);
  const etaSeconds = Math.ceil(remainingMs / 1000);
  return `awaiting-recorder-exit eta<=${etaSeconds}s${processState ? ` (${processState})` : ''}`;
}

function writeOperatorRecorderStopProgress(
  progressOutput,
  session,
  elapsedMs,
  waitMs,
  processState
) {
  if (!progressOutput || typeof progressOutput.write !== 'function') {
    return;
  }

  const safeElapsedMs = Math.max(0, elapsedMs);
  const safeWaitMs = Math.max(0, waitMs);
  const remainingMs = Math.max(0, safeWaitMs - safeElapsedMs);
  const etaSeconds = Math.ceil(remainingMs / 1000);
  const bar = buildWaitBudgetBar(safeElapsedMs, Math.max(1, safeWaitMs));
  progressOutput.write(
    `[operator-event-recorder-stop-progress] ${bar} attempt=${session.attemptId} elapsed=${(safeElapsedMs / 1000).toFixed(1)}s eta<=${etaSeconds}s stage=awaiting-recorder-exit${processState ? ` processState=${processState}` : ''}\n`
  );
}

function buildTransportRecorderAssembly(deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const result = spawnSyncImpl('dotnet', ['build', transportRecorderProjectPath, '-nologo'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to build ReviewCaptureTransportRecorder.');
  }

  if (!existsSyncImpl(transportRecorderAssemblyPath)) {
    throw new Error(`ReviewCaptureTransportRecorder assembly missing at ${transportRecorderAssemblyPath}.`);
  }

  return transportRecorderAssemblyPath;
}

function deriveAuthorityStatus(summary, classifierSummary, transportSummary, shutdownStatus) {
  if (shutdownStatus !== 'clean') {
    return 'non-authoritative';
  }
  if (!summary) {
    return 'non-authoritative';
  }
  if ((summary.totalCapturedInputEventCount ?? 0) <= 0) {
    return 'non-authoritative';
  }
  if ((summary.unsupportedKeyboardEventCount ?? 0) > 0) {
    return 'non-authoritative';
  }
  if (!classifierSummary) {
    return 'non-authoritative';
  }
  if (!transportSummary || (transportSummary.packetCount ?? 0) <= 0) {
    return 'non-authoritative';
  }

  return 'authoritative';
}

function packageOperatorEventTransport(session, captureSession, captureFinal, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const buildTransportRecorderAssemblyImpl =
    deps.buildTransportRecorderAssemblyImpl ?? buildTransportRecorderAssembly;
  const assemblyPath = buildTransportRecorderAssemblyImpl(deps);
  const result = spawnSyncImpl(
    'dotnet',
    [
      assemblyPath,
      '--event-log-path',
      session.rawEventLogPath,
      '--output-dir',
      session.transportOutputDirectory,
      '--attempt-id',
      session.attemptId,
      '--target-fps',
      String(captureSession.targetFps),
      '--captured-frame-count',
      String(captureFinal.frameCount),
      '--source-monitor-bounds-json',
      JSON.stringify(session.sourceMonitorBounds)
    ],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to package operator-event transport.');
  }

  return JSON.parse(String(result.stdout ?? '').trim());
}

function classifyOperatorEventLog(session, deps = {}) {
  const classifyRawOperatorEventLogImpl =
    deps.classifyRawOperatorEventLogImpl ?? classifyRawOperatorEventLog;
  return classifyRawOperatorEventLogImpl(
    session.rawEventLogPath,
    session.transportOutputDirectory,
    {
      attemptId: session.attemptId,
      blockDurationMilliseconds: governedEventWindowThresholds.blockDurationMilliseconds
    }
  );
}

function updateOperatorRecorderProgressState(
  progressStatePath,
  session,
  status,
  detail,
  deadlineAt,
  progressPercent,
  deps = {},
  eventMessage = null
) {
  if (!progressStatePath) {
    return null;
  }

  return updateVmLiveProgressState(
    progressStatePath,
    (state) => {
      state.summary = `Operator-event transport sealing: ${detail}`;
      setCurrentPhase(state, {
        id: 'operator-event-recorder-stop',
        label: 'Operator-event transport sealing',
        status,
        detail,
        progressPercent
      });
      setOperatorAction(
        state,
        'wait',
        'Wait while the detached operator-event recorder seals and packages TDMS transport evidence.'
      );
      upsertStage(state, 'operator-event-recorder-stop', {
        label: 'Operator-event transport sealing',
        status,
        detail,
        progressPercent,
        deadlineAt: deadlineAt ?? null,
        failureClass:
          status === 'failed' ? 'operator-event-recorder-stop-failed' : null
      });
      if (eventMessage) {
        pushLiveProgressEvent(state, eventMessage, status === 'failed' ? 'error' : 'info');
      }
      return state;
    },
    {
      initialState: {
        attemptId: session.attemptId,
        laneId: 'operator-event-recorder-stop',
        procedureLabel: 'Operator-event recorder stop',
        outputDirectory: session.outputDirectory,
        operatorMessage:
          'Wait while the detached operator-event recorder seals retained input evidence.'
      }
    },
    deps
  );
}

function stopVmAttemptOperatorEventRecorder(options, deps = {}) {
  const session = readJsonRequired(options.sessionReceiptPath, 'Operator-event recorder session receipt');
  if (session.finalReceiptPath && fs.existsSync(session.finalReceiptPath)) {
    return readJsonRequired(session.finalReceiptPath, 'Operator-event recorder final receipt');
  }

  const captureSessionReceiptPath =
    options.captureSessionReceiptPath ?? session.captureSessionReceiptPath ?? null;
  if (!captureSessionReceiptPath || !fs.existsSync(captureSessionReceiptPath)) {
    throw new Error('Operator-event recorder stop requires one retained capture session receipt.');
  }

  const captureFinalReceiptPath = path.resolve(options.captureFinalReceiptPath);
  if (!fs.existsSync(captureFinalReceiptPath)) {
    throw new Error(`Capture final receipt is missing at ${captureFinalReceiptPath}.`);
  }

  writeJson(session.stopFilePath, {
    requestedAt: new Date().toISOString(),
    reason: options.reason
  });
  const progressOutput = options.progressOutput ?? null;
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const progressIntervalMs = Number.isFinite(options.progressIntervalMs)
    ? Math.max(250, options.progressIntervalMs)
    : 1000;
  const progressStatePath = options.progressStatePath ?? session.liveProgressStatePath ?? null;
  const stopRequestedAtMs = nowMsImpl();
  const deadline = stopRequestedAtMs + options.waitMs;
  const deadlineAt = new Date(deadline).toISOString();
  updateOperatorRecorderProgressState(
    progressStatePath,
    session,
    'running',
    deriveOperatorRecorderStopDetail(0, options.waitMs, null),
    deadlineAt,
    0,
    deps,
    'Operator-event recorder stop requested.'
  );

  const isProcessRunningImpl = deps.isProcessRunningImpl ?? isProcessRunning;
  const getProcessStateImpl = deps.getProcessStateImpl ?? getProcessState;
  let shutdownStatus = 'clean';
  let shutdownProcessState = getProcessStateImpl(session.processId, deps);
  let nextProgressAtMs = stopRequestedAtMs;
  while (isProcessRunningImpl(session.processId, deps) && nowMsImpl() <= deadline) {
    shutdownProcessState = getProcessStateImpl(session.processId, deps);
    const currentMs = nowMsImpl();
    const elapsedMs = currentMs - stopRequestedAtMs;
    const progressPercent = Math.max(
      0,
      Math.min(99, Math.round((Math.max(0, elapsedMs) / Math.max(1, options.waitMs)) * 100))
    );
    if (progressOutput && currentMs >= nextProgressAtMs) {
      writeOperatorRecorderStopProgress(
        progressOutput,
        session,
        elapsedMs,
        options.waitMs,
        shutdownProcessState
      );
      nextProgressAtMs = currentMs + progressIntervalMs;
    }
    updateOperatorRecorderProgressState(
      progressStatePath,
      session,
      'running',
      deriveOperatorRecorderStopDetail(elapsedMs, options.waitMs, shutdownProcessState),
      deadlineAt,
      progressPercent,
      deps
    );
    sleepImpl(250);
  }

  if (isProcessRunningImpl(session.processId, deps)) {
    shutdownStatus = 'stop-timeout';
    shutdownProcessState = getProcessStateImpl(session.processId, deps);
  }

  const rawSummary = readJsonIfExists(session.summaryPath);
  const captureSession = readJsonRequired(captureSessionReceiptPath, 'Capture session receipt');
  const captureFinal = readJsonRequired(captureFinalReceiptPath, 'Capture final receipt');
  let classifierSummary = null;
  let classificationError = null;
  let transportSummary = null;
  let packagingError = null;

  if (shutdownStatus === 'clean' && rawSummary && fs.existsSync(session.rawEventLogPath)) {
    try {
      classifierSummary = classifyOperatorEventLog(session, deps);
    } catch (error) {
      classificationError = error instanceof Error ? error.message : String(error);
    }
  }

  if (
    shutdownStatus === 'clean'
    && rawSummary
    && classifierSummary
    && Number.isFinite(captureFinal.frameCount)
    && Number.isFinite(captureSession.targetFps)
    && fs.existsSync(session.rawEventLogPath)
  ) {
    try {
      transportSummary = packageOperatorEventTransport(session, captureSession, captureFinal, deps);
    } catch (error) {
      packagingError = error instanceof Error ? error.message : String(error);
    }
  }

  const authorityStatus = deriveAuthorityStatus(
    rawSummary,
    classifierSummary,
    transportSummary,
    shutdownStatus
  );
  const finalReceipt = {
    schemaVersion: 'vm-attempt-operator-event-recorder-final-v1',
    attemptId: session.attemptId,
    finalizedAt: new Date().toISOString(),
    reason: options.reason,
    status: authorityStatus === 'authoritative' ? 'sealed' : 'non-authoritative',
    authorityStatus,
    sessionReceiptPath: options.sessionReceiptPath,
    captureSessionReceiptPath,
    captureFinalReceiptPath,
    outputDirectory: session.outputDirectory,
    processId: session.processId,
    shutdownStatus,
    shutdownProcessState,
    sourceMonitorBounds: session.sourceMonitorBounds,
    pollIntervalMs: session.pollIntervalMs,
    files: {
      rawEventLogPath: session.rawEventLogPath,
      summaryPath: session.summaryPath,
      stopFilePath: session.stopFilePath,
      stdoutLogPath: session.stdoutLogPath,
      stderrLogPath: session.stderrLogPath,
      transportOutputDirectory: session.transportOutputDirectory,
      classifierReceiptPath:
        classifierSummary?.classifierReceiptPath ?? session.expectedClassifierReceiptPath ?? null,
      eventWindowJournalPath:
        classifierSummary?.eventWindowJournalPath ?? session.expectedEventWindowJournalPath ?? null,
      actionLogPath: classifierSummary?.actionLogPath ?? session.expectedActionLogPath ?? null,
      persistedRangeIntentsPath:
        classifierSummary?.persistedRangeIntentsPath ?? session.expectedPersistedRangeIntentsPath ?? null,
      transportReceiptPath:
        transportSummary?.receiptPath ?? session.expectedTransportReceiptPath ?? null,
      fixtureManifestPath:
        transportSummary?.fixtureManifestPath ?? session.expectedFixtureManifestPath ?? null,
      captureBusPath: transportSummary?.captureBusPath ?? session.expectedCaptureBusPath ?? null,
      finalReceiptPath: session.finalReceiptPath
    },
    summary: rawSummary,
    classifier: classifierSummary,
    transport: transportSummary,
    capture: {
      authorityStatus: captureFinal.authorityStatus ?? null,
      finalStatus: captureFinal.finalStatus ?? null,
      frameCount: captureFinal.frameCount ?? null,
      targetFps: captureSession.targetFps ?? null,
      finalReceiptPath: captureFinalReceiptPath
    },
    classificationError,
    packagingError
  };

  writeJson(session.finalReceiptPath, finalReceipt);
  updateOperatorRecorderProgressState(
    progressStatePath,
    session,
    authorityStatus === 'authoritative' ? 'completed' : 'failed',
    authorityStatus === 'authoritative'
      ? `Classifier and transport sealed with ${transportSummary?.packetCount ?? 0} packets.`
      : `Recorder stop remained ${authorityStatus}.`,
    deadlineAt,
    100,
    deps,
    `Operator-event recorder finalized with ${authorityStatus} authority.`
  );
  return finalReceipt;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;

  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const receipt = stopVmAttemptOperatorEventRecorder(parsed, deps);
  if (parsed.json) {
    stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[operator-event-recorder-stop] ${receipt.attemptId} authority=${receipt.authorityStatus} transport=${receipt.transport?.packetCount ?? 0}\n`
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
  buildTransportRecorderAssembly,
  getProcessState,
  getUsage,
  isProcessRunning,
  main,
  parseArgs,
  stopVmAttemptOperatorEventRecorder
};
