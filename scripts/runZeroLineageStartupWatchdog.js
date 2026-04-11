#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const {
  buildInitialVmLiveProgressState,
  pushLiveProgressEvent,
  readJsonIfExists,
  setCurrentPhase,
  setOperatorAction,
  updateVmLiveProgressState,
  upsertStage,
  writeJson
} = require('./vmLiveProgressState.js');

const receiptSchemaVersion = 'zero-lineage-startup-watchdog-receipt-v1';
const defaultReceiptFileName = 'zero-lineage-startup-watchdog-receipt.json';
const defaultStopFileName = 'zero-lineage-startup-watchdog-stop.json';
const defaultPollIntervalMs = 1000;
const defaultBootstrapShellDeadlineMs = 180000;
const bootstrapStageId = 'bootstrap-shell';

function usage() {
  return [
    'Usage:',
    '  node scripts/runZeroLineageStartupWatchdog.js --attempt-id <id> --state-path <path> --receipt-path <path> --stop-file-path <path> --supervised-process-id <pid> [--bootstrap-shell-deadline-ms <integer>] [--poll-interval-ms <integer>] [--json]',
    '',
    'Retain one independent supervisory receipt for the early zero-lineage startup path and classify bootstrap-shell stalls before the VM shell is created.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }
  return value;
}

function parseInteger(flag, value, minimum = 0) {
  const numeric = Number.parseInt(requireValue(flag, value), 10);
  if (!Number.isInteger(numeric) || numeric < minimum) {
    throw new Error(`${flag} requires one integer >= ${minimum}.`);
  }
  return numeric;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    attemptId: null,
    statePath: null,
    receiptPath: null,
    stopFilePath: null,
    supervisedProcessId: null,
    bootstrapShellDeadlineMs: defaultBootstrapShellDeadlineMs,
    pollIntervalMs: defaultPollIntervalMs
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
    if (argument === '--attempt-id') {
      parsed.attemptId = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--state-path') {
      parsed.statePath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--receipt-path') {
      parsed.receiptPath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--stop-file-path') {
      parsed.stopFilePath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--supervised-process-id') {
      parsed.supervisedProcessId = parseInteger(argument, argv[++index], 1);
      continue;
    }
    if (argument === '--bootstrap-shell-deadline-ms') {
      parsed.bootstrapShellDeadlineMs = parseInteger(argument, argv[++index], 1);
      continue;
    }
    if (argument === '--poll-interval-ms') {
      parsed.pollIntervalMs = parseInteger(argument, argv[++index], 1);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested) {
    for (const flag of ['attemptId', 'statePath', 'receiptPath', 'stopFilePath', 'supervisedProcessId']) {
      if (!parsed[flag]) {
        throw new Error(`${flag} is required.\n\n${usage()}`);
      }
    }
  }

  return parsed;
}

function sleepMs(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function buildZeroLineageStartupWatchdogPaths(attemptOutputDirectory) {
  const outputDirectory = path.resolve(attemptOutputDirectory);
  const supervisorDirectory = path.join(outputDirectory, 'watchdog-supervisor');
  return {
    supervisorDirectory,
    receiptPath: path.join(supervisorDirectory, defaultReceiptFileName),
    stopFilePath: path.join(supervisorDirectory, defaultStopFileName)
  };
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.nowImpl ? deps.nowImpl() : deps.now ?? new Date();
  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    attemptId: parsed.attemptId,
    statePath: parsed.statePath,
    receiptPath: parsed.receiptPath,
    stopFilePath: parsed.stopFilePath,
    supervisedProcessId: parsed.supervisedProcessId,
    bootstrapShellDeadlineMs: parsed.bootstrapShellDeadlineMs,
    pollIntervalMs: parsed.pollIntervalMs,
    startedAt: now.toISOString()
  };
}

function buildInitialWatchdogReceipt(options) {
  const deadlineAt = new Date(
    Date.parse(options.startedAt) + options.bootstrapShellDeadlineMs
  ).toISOString();
  return {
    schemaVersion: receiptSchemaVersion,
    attemptId: options.attemptId,
    startedAt: options.startedAt,
    updatedAt: options.startedAt,
    supervisionStatus: 'running',
    summary: 'Watching the zero-lineage startup path before bootstrap-shell-succeeded.',
    supervisedProcessId: options.supervisedProcessId,
    statePath: options.statePath,
    receiptPath: options.receiptPath,
    stopFilePath: options.stopFilePath,
    bootstrapStageId,
    bootstrapShellDeadlineMs: options.bootstrapShellDeadlineMs,
    pollIntervalMs: options.pollIntervalMs,
    deadlineAt,
    heartbeatCount: 0,
    lastHeartbeatAt: options.startedAt,
    lastObservedStateUpdatedAt: null,
    lastObservedOverallStatus: null,
    lastObservedBootstrapStageStatus: null,
    classification: null
  };
}

function findStage(state, stageId) {
  return Array.isArray(state?.stages)
    ? state.stages.find((entry) => entry.id === stageId) ?? null
    : null;
}

function isProcessRunning(processId, deps = {}) {
  const processRunningImpl = deps.processRunningImpl;
  if (typeof processRunningImpl === 'function') {
    return Boolean(processRunningImpl(processId));
  }

  const killImpl = deps.killImpl ?? process.kill;
  try {
    killImpl(processId, 0);
    return true;
  } catch {
    return false;
  }
}

function updateStateForBootstrapStall(options, observedState, deadlineAt, deps = {}) {
  const nowIso = (deps.nowImpl ? deps.nowImpl() : deps.now ?? new Date()).toISOString();
  const deadlineMs = Date.parse(String(deadlineAt ?? ''));
  const nowMs = Date.parse(nowIso);
  const stalledAfterMilliseconds =
    Number.isFinite(deadlineMs) && Number.isFinite(nowMs) && nowMs > deadlineMs
      ? Math.max(0, nowMs - deadlineMs)
      : null;
  return updateVmLiveProgressState(
    options.statePath,
    (state) => {
      state.overallStatus = 'poisoned';
      state.summary =
        'Zero-lineage startup watchdog classified the attempt as stalled before fresh VM shell bootstrap completed.';
      setCurrentPhase(state, {
        id: 'kickoff',
        label: 'Kickoff',
        status: 'failed',
        detail:
          'Bootstrap-shell supervision deadline expired before the fresh VM shell was retained.',
        progressPercent: 5
      });
      upsertStage(state, bootstrapStageId, {
        label: 'VM shell bootstrap',
        status: 'failed',
        detail: `Bootstrap-shell supervision deadline expired at ${deadlineAt}.`,
        progressPercent: 0,
        deadlineAt,
        stalledAfterMilliseconds,
        failureClass: 'bootstrap-shell-deadline-exceeded'
      });
      setOperatorAction(
        state,
        'restart',
        'Stop waiting. The zero-lineage startup stalled before fresh VM shell bootstrap completed; restart the attempt.'
      );
      pushLiveProgressEvent(
        state,
        'Zero-lineage startup watchdog classified the kickoff as stalled before bootstrap-shell-succeeded.',
        'error'
      );
      return state;
    },
    {
      initialState: buildInitialVmLiveProgressState({
        attemptId: options.attemptId,
        laneId: 'virtualbox-vm-guest-kickoff',
        procedureLabel: 'VIHS VirtualBox VM guest kickoff',
        outputDirectory: path.dirname(options.statePath),
        statePath: options.statePath
      })
    },
    deps
  );
}

function updateWatchdogReceipt(receiptPath, updater, deps = {}) {
  const existing = readJsonIfExists(receiptPath, deps);
  if (!existing) {
    throw new Error(`Startup watchdog receipt does not exist: ${receiptPath}`);
  }
  const draft = JSON.parse(JSON.stringify(existing));
  const next = typeof updater === 'function' ? updater(draft) ?? draft : draft;
  next.updatedAt = (deps.nowImpl ? deps.nowImpl() : deps.now ?? new Date()).toISOString();
  writeJson(receiptPath, next, deps);
  return next;
}

function classifyWatchdogObservation(options, observedState, currentReceipt, deps = {}) {
  const now = deps.nowImpl ? deps.nowImpl() : deps.now ?? new Date();
  const nowIso = now.toISOString();
  const bootstrapStage = findStage(observedState, bootstrapStageId);
  const stopRequested = Boolean(readJsonIfExists(options.stopFilePath, deps));
  const supervisedRunning = isProcessRunning(options.supervisedProcessId, deps);
  const deadlineAtMs = Date.parse(currentReceipt.deadlineAt);
  const timedOut = Number.isFinite(deadlineAtMs) ? now.getTime() > deadlineAtMs : false;

  const nextReceipt = {
    ...currentReceipt,
    lastHeartbeatAt: nowIso,
    heartbeatCount: (currentReceipt.heartbeatCount ?? 0) + 1,
    lastObservedStateUpdatedAt: observedState?.updatedAt ?? null,
    lastObservedOverallStatus: observedState?.overallStatus ?? null,
    lastObservedBootstrapStageStatus: bootstrapStage?.status ?? null
  };

  if (bootstrapStage?.status === 'completed') {
    nextReceipt.supervisionStatus = 'completed';
    nextReceipt.summary = 'Bootstrap-shell supervision completed before the deadline.';
    nextReceipt.classification = {
      outcome: 'completed',
      completedStageId: bootstrapStageId,
      observedAt: nowIso
    };
    return {
      receipt: nextReceipt,
      done: true,
      shouldTerminateSupervisedProcess: false,
      updateState: false
    };
  }

  if (stopRequested) {
    nextReceipt.supervisionStatus = 'stopped';
    nextReceipt.summary = 'Startup watchdog stopped after the supervised stage completed or the lane exited normally.';
    nextReceipt.classification = {
      outcome: 'stopped',
      observedAt: nowIso
    };
    return {
      receipt: nextReceipt,
      done: true,
      shouldTerminateSupervisedProcess: false,
      updateState: false
    };
  }

  if (!supervisedRunning) {
    nextReceipt.supervisionStatus = 'supervised-process-exited';
    nextReceipt.summary =
      'The supervised zero-lineage startup process exited before bootstrap-shell supervision completed.';
    nextReceipt.classification = {
      outcome: 'supervised-process-exited',
      observedAt: nowIso
    };
    return {
      receipt: nextReceipt,
      done: true,
      shouldTerminateSupervisedProcess: false,
      updateState: false
    };
  }

  if (timedOut) {
    nextReceipt.supervisionStatus = 'poisoned';
    nextReceipt.summary =
      'Bootstrap-shell supervision deadline exceeded before the fresh VM shell was retained.';
    nextReceipt.classification = {
      outcome: 'bootstrap-shell-deadline-exceeded',
      observedAt: nowIso,
      deadlineAt: currentReceipt.deadlineAt,
      bootstrapStageStatus: bootstrapStage?.status ?? null,
      lastObservedStateUpdatedAt: observedState?.updatedAt ?? null
    };
    return {
      receipt: nextReceipt,
      done: true,
      shouldTerminateSupervisedProcess: true,
      updateState: true
    };
  }

  nextReceipt.supervisionStatus = 'running';
  return {
    receipt: nextReceipt,
    done: false,
    shouldTerminateSupervisedProcess: false,
    updateState: false
  };
}

async function runZeroLineageStartupWatchdog(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  writeJson(options.receiptPath, buildInitialWatchdogReceipt(options), deps);

  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const killImpl = deps.killImpl ?? process.kill;

  while (true) {
    const observedState = readJsonIfExists(options.statePath, deps);
    const currentReceipt = readJsonIfExists(options.receiptPath, deps);
    if (!currentReceipt) {
      throw new Error(`Startup watchdog receipt disappeared: ${options.receiptPath}`);
    }

    const evaluation = classifyWatchdogObservation(options, observedState, currentReceipt, deps);
    writeJson(options.receiptPath, evaluation.receipt, deps);

    if (evaluation.updateState) {
      updateStateForBootstrapStall(options, observedState, evaluation.receipt.deadlineAt, deps);
    }

    if (evaluation.shouldTerminateSupervisedProcess) {
      try {
        killImpl(options.supervisedProcessId, 'SIGTERM');
      } catch {
        // Best-effort termination only. The supervisory receipt is the authoritative outcome.
      }
    }

    if (evaluation.done) {
      return evaluation.receipt;
    }

    await sleepImpl(options.pollIntervalMs);
  }
}

function startZeroLineageStartupWatchdog(options, deps = {}) {
  const nodePath = deps.nodePath ?? process.execPath;
  const spawnImpl = deps.spawnImpl ?? spawn;
  const now = deps.nowImpl ? deps.nowImpl() : deps.now ?? new Date();
  const startedAt = now.toISOString();
  const bootstrapShellDeadlineMs =
    options.bootstrapShellDeadlineMs ?? defaultBootstrapShellDeadlineMs;
  const deadlineAt = new Date(
    Date.parse(startedAt) + bootstrapShellDeadlineMs
  ).toISOString();
  const args = [
    __filename,
    '--attempt-id',
    options.attemptId,
    '--state-path',
    options.statePath,
    '--receipt-path',
    options.receiptPath,
    '--stop-file-path',
    options.stopFilePath,
    '--supervised-process-id',
    String(options.supervisedProcessId),
    '--bootstrap-shell-deadline-ms',
    String(bootstrapShellDeadlineMs),
    '--poll-interval-ms',
    String(options.pollIntervalMs ?? defaultPollIntervalMs),
    '--json'
  ];
  const child = spawnImpl(nodePath, args, {
    detached: true,
    stdio: 'ignore'
  });
  child.unref?.();
  return {
    processId: child.pid,
    receiptPath: options.receiptPath,
    stopFilePath: options.stopFilePath,
    bootstrapShellDeadlineMs,
    pollIntervalMs: options.pollIntervalMs ?? defaultPollIntervalMs,
    startedAt,
    deadlineAt
  };
}

function stopZeroLineageStartupWatchdog(options, deps = {}) {
  writeJson(
    options.stopFilePath,
    {
      schemaVersion: 'zero-lineage-startup-watchdog-stop-v1',
      requestedAt: (deps.nowImpl ? deps.nowImpl() : deps.now ?? new Date()).toISOString(),
      reason: options.reason ?? 'startup-supervision-complete'
    },
    deps
  );

  const stopWaitTimeoutMs = options.stopWaitTimeoutMs ?? 30000;
  const pollIntervalMs = options.pollIntervalMs ?? defaultPollIntervalMs;
  const sleepImpl = deps.sleepImpl ?? ((milliseconds) => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
  });
  const startedAt = Date.now();

  while (Date.now() - startedAt <= stopWaitTimeoutMs) {
    const receipt = readJsonIfExists(options.receiptPath, deps);
    if (receipt && receipt.supervisionStatus && receipt.supervisionStatus !== 'running') {
      return receipt;
    }
    sleepImpl(pollIntervalMs);
  }

  return (
    readJsonIfExists(options.receiptPath, deps) ?? {
      schemaVersion: receiptSchemaVersion,
      supervisionStatus: 'receipt-unavailable',
      receiptPath: options.receiptPath,
      stopFilePath: options.stopFilePath
    }
  );
}

function renderResult(receipt, jsonOutput) {
  if (jsonOutput) {
    return JSON.stringify(receipt, null, 2);
  }
  return [
    `Attempt: ${receipt.attemptId}`,
    `Status: ${receipt.supervisionStatus}`,
    `Receipt: ${receipt.receiptPath}`,
    `Summary: ${receipt.summary}`
  ].join('\n');
}

async function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;
  if (parsed.helpRequested) {
    stdout.write(`${usage()}\n`);
    return;
  }
  const receipt = await runZeroLineageStartupWatchdog(parsed, deps);
  stdout.write(`${renderResult(receipt, parsed.json)}\n`);
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  bootstrapStageId,
  buildInitialWatchdogReceipt,
  buildZeroLineageStartupWatchdogPaths,
  classifyWatchdogObservation,
  parseArgs,
  resolveEffectiveOptions,
  runZeroLineageStartupWatchdog,
  startZeroLineageStartupWatchdog,
  stopZeroLineageStartupWatchdog,
  usage
};
