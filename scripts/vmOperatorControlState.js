#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const stateSchemaVersion = 'vm-operator-control-state-v1';
const requestSchemaVersion = 'vm-operator-control-request-v1';
const defaultStateFileName = 'vm-operator-control-state.json';
const defaultSurfaceSessionFileName = 'vm-operator-control-surface-session.json';
const defaultSurfaceReadyReceiptFileName = 'vm-operator-control-surface-ready.json';
const defaultSurfaceHeartbeatFileName = 'vm-operator-control-surface-heartbeat.json';
const defaultSurfaceCrashReceiptFileName = 'vm-operator-control-surface-crash.json';
const defaultActionJournalFileName = 'vm-operator-control-action-journal.jsonl';
const terminalControlSessionStates = new Set([
  'cancelled-before-start',
  'sealed',
  'aborted',
  'failed-closed',
  'handoff-complete'
]);

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJsonIfExists(filePath, deps = {}) {
  if (!filePath) {
    return null;
  }

  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  if (!existsSyncImpl(filePath)) {
    return null;
  }

  return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')).replace(/^\uFEFF/, ''));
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

function buildVmOperatorControlPaths(attemptOutputDirectory) {
  const outputDirectory = path.resolve(attemptOutputDirectory);
  const controlDirectory = path.join(outputDirectory, 'operator-control');
  const surfaceDirectory = path.join(controlDirectory, 'surface');
  const requestDirectory = path.join(controlDirectory, 'requests');
  return {
    outputDirectory,
    controlDirectory,
    surfaceDirectory,
    requestDirectory,
    statePath: path.join(controlDirectory, defaultStateFileName),
    actionJournalPath: path.join(controlDirectory, defaultActionJournalFileName),
    surfaceSessionReceiptPath: path.join(surfaceDirectory, defaultSurfaceSessionFileName),
    surfaceReadyReceiptPath: path.join(surfaceDirectory, defaultSurfaceReadyReceiptFileName),
    surfaceHeartbeatPath: path.join(surfaceDirectory, defaultSurfaceHeartbeatFileName),
    surfaceCrashReceiptPath: path.join(surfaceDirectory, defaultSurfaceCrashReceiptFileName),
    startRequestPath: path.join(requestDirectory, 'start-request.json'),
    stopRequestPath: path.join(requestDirectory, 'stop-request.json'),
    abortRequestPath: path.join(requestDirectory, 'abort-request.json')
  };
}

function buildInitialVmOperatorControlState(options = {}) {
  const nowIso = (options.now ?? new Date()).toISOString();
  const outputDirectory = path.resolve(options.outputDirectory ?? process.cwd());
  return {
    schemaVersion: stateSchemaVersion,
    startedAt: nowIso,
    updatedAt: nowIso,
    attemptId: options.attemptId ?? null,
    laneId: options.laneId ?? 'virtualbox-vm-operator-control',
    procedureLabel: options.procedureLabel ?? 'MPRR VM operator control',
    windowTitle: options.windowTitle ?? 'MPRR Operator Control',
    outputDirectory,
    overallStatus: 'armed',
    summary:
      options.summary ??
      'MPRR operator control is armed. Press Start on the target monitor to allow the zero-lineage VM attempt to begin.',
    operatorInstruction:
      options.operatorInstruction ??
      'Press Start on the laptop screen when you want MPRR to begin the zero-lineage VM procedure.',
    controlSessionState: 'armed',
    countdownSeconds: options.countdownSeconds ?? 5,
    countdownRemainingSeconds: null,
    countdownEndsAtUtc: null,
    countdownStartedAtUtc: null,
    countdownCompletedAtUtc: null,
    startAcceptedAtUtc: null,
    triggerIssuedAtUtc: null,
    captureLiveAtUtc: null,
    stopRequestedAtUtc: null,
    abortRequestedAtUtc: null,
    stopAcknowledgedAtUtc: null,
    finalStopDisposition: null,
    authoritativeOutcome: 'pending',
    surfaceStatus: 'launching',
    surfaceProcessId: null,
    surfaceReadyAtUtc: null,
    surfaceLastSeenAliveAtUtc: null,
    surfaceCrashAtUtc: null,
    operatorPromptEligible: false,
    targetMonitorControlId: options.targetMonitorControlId ?? 'target-monitor-start-control',
    offTargetStopControlId: options.offTargetStopControlId ?? 'off-target-stop-control',
    emergencyAbortHotkey: options.emergencyAbortHotkey ?? 'Ctrl+Shift+F12',
    preKickoffSequence: [],
    lowerLayerLiveSelfTest: null,
    stateTimeline: [
      {
        state: 'armed',
        capturedAt: nowIso,
        actor: 'system',
        detail: 'VM operator control armed before the zero-lineage kickoff begins.'
      }
    ],
    files: {
      statePath: options.statePath ?? path.join(outputDirectory, 'operator-control', defaultStateFileName),
      actionJournalPath:
        options.actionJournalPath ??
        path.join(outputDirectory, 'operator-control', defaultActionJournalFileName),
      surfaceSessionReceiptPath:
        options.surfaceSessionReceiptPath ??
        path.join(outputDirectory, 'operator-control', 'surface', defaultSurfaceSessionFileName),
      surfaceReadyReceiptPath:
        options.surfaceReadyReceiptPath ??
        path.join(outputDirectory, 'operator-control', 'surface', defaultSurfaceReadyReceiptFileName),
      surfaceHeartbeatPath:
        options.surfaceHeartbeatPath ??
        path.join(outputDirectory, 'operator-control', 'surface', defaultSurfaceHeartbeatFileName),
      surfaceCrashReceiptPath:
        options.surfaceCrashReceiptPath ??
        path.join(outputDirectory, 'operator-control', 'surface', defaultSurfaceCrashReceiptFileName),
      startRequestPath:
        options.startRequestPath ??
        path.join(outputDirectory, 'operator-control', 'requests', 'start-request.json'),
      stopRequestPath:
        options.stopRequestPath ??
        path.join(outputDirectory, 'operator-control', 'requests', 'stop-request.json'),
      abortRequestPath:
        options.abortRequestPath ??
        path.join(outputDirectory, 'operator-control', 'requests', 'abort-request.json')
    }
  };
}

function pushStateTimelineEvent(state, nextState, detail, actor = 'system', capturedAt = new Date().toISOString()) {
  state.stateTimeline = Array.isArray(state.stateTimeline) ? state.stateTimeline : [];
  state.stateTimeline.push({
    state: nextState,
    capturedAt,
    actor,
    detail: detail ?? null
  });
  return state.stateTimeline;
}

function mapOverallStatus(nextState) {
  switch (nextState) {
    case 'armed':
      return 'armed';
    case 'countdown-running':
      return 'countdown-running';
    case 'start-accepted':
    case 'trigger-issued':
    case 'capture-live':
      return 'running';
    case 'stop-requested':
    case 'abort-requested':
    case 'stop-acknowledged':
      return 'stopping';
    case 'cancelled-before-start':
      return 'cancelled';
    case 'sealed':
    case 'handoff-complete':
      return 'completed';
    case 'aborted':
      return 'aborted';
    case 'failed-closed':
      return 'failed-closed';
    default:
      return 'running';
  }
}

function setVmOperatorControlSessionState(
  state,
  nextState,
  options = {},
  capturedAt = new Date().toISOString()
) {
  state.controlSessionState = nextState;
  state.overallStatus = mapOverallStatus(nextState);
  state.updatedAt = capturedAt;

  if (Object.prototype.hasOwnProperty.call(options, 'summary')) {
    state.summary = options.summary;
  }
  if (Object.prototype.hasOwnProperty.call(options, 'operatorInstruction')) {
    state.operatorInstruction = options.operatorInstruction;
  }
  if (Object.prototype.hasOwnProperty.call(options, 'countdownRemainingSeconds')) {
    state.countdownRemainingSeconds =
      options.countdownRemainingSeconds === null
        ? null
        : Math.max(0, Math.trunc(Number(options.countdownRemainingSeconds)));
  }
  if (Object.prototype.hasOwnProperty.call(options, 'countdownEndsAtUtc')) {
    state.countdownEndsAtUtc = options.countdownEndsAtUtc ? String(options.countdownEndsAtUtc) : null;
  }

  switch (nextState) {
    case 'countdown-running':
      state.countdownStartedAtUtc = capturedAt;
      break;
    case 'start-accepted':
      state.countdownCompletedAtUtc = capturedAt;
      state.startAcceptedAtUtc = capturedAt;
      state.countdownRemainingSeconds = 0;
      break;
    case 'trigger-issued':
      state.triggerIssuedAtUtc = capturedAt;
      break;
    case 'capture-live':
      state.captureLiveAtUtc = capturedAt;
      break;
    case 'stop-requested':
      state.stopRequestedAtUtc = capturedAt;
      break;
    case 'abort-requested':
      state.abortRequestedAtUtc = capturedAt;
      break;
    case 'stop-acknowledged':
      state.stopAcknowledgedAtUtc = capturedAt;
      break;
    case 'cancelled-before-start':
    case 'sealed':
    case 'aborted':
    case 'failed-closed':
    case 'handoff-complete':
      state.countdownRemainingSeconds = null;
      state.countdownEndsAtUtc = null;
      state.finalStopDisposition =
        options.finalStopDisposition ??
        (nextState === 'cancelled-before-start'
          ? 'cancelled-before-start'
          : nextState === 'sealed'
            ? 'sealed'
            : nextState === 'handoff-complete'
              ? 'handoff-complete'
              : nextState);
      state.authoritativeOutcome =
        options.authoritativeOutcome ??
        (nextState === 'sealed' || nextState === 'handoff-complete'
          ? 'authoritative'
          : 'non-authoritative');
      break;
    default:
      break;
  }

  pushStateTimelineEvent(state, nextState, options.detail ?? null, options.actor ?? 'system', capturedAt);
  return state;
}

function updateVmOperatorControlState(statePath, updater, options = {}, deps = {}) {
  const existing =
    readJsonIfExists(statePath, deps) ??
    buildInitialVmOperatorControlState({
      ...options.initialState,
      statePath
    });
  const draft = JSON.parse(JSON.stringify(existing));
  const result = typeof updater === 'function' ? updater(draft) ?? draft : draft;
  const derivedPaths = buildVmOperatorControlPaths(path.dirname(path.dirname(statePath)));
  result.schemaVersion = stateSchemaVersion;
  result.updatedAt = (options.now ?? new Date()).toISOString();
  result.files = {
    ...derivedPaths,
    ...(result.files ?? {}),
    statePath
  };
  writeJson(statePath, result, deps);
  return result;
}

function buildOperatorControlRequest(requestType, sourceControlId, detail = null, now = new Date()) {
  return {
    schemaVersion: requestSchemaVersion,
    requestType,
    requestedAtUtc: now.toISOString(),
    sourceControlId,
    detail
  };
}

function writeOperatorControlRequest(requestPath, requestType, sourceControlId, detail = null, deps = {}) {
  const request = buildOperatorControlRequest(requestType, sourceControlId, detail, deps.now ?? new Date());
  writeJson(requestPath, request, deps);
  return request;
}

function appendOperatorControlActionJournalEntry(actionJournalPath, entry, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const appendFileSyncImpl = deps.appendFileSync ?? fs.appendFileSync;
  mkdirSyncImpl(path.dirname(actionJournalPath), { recursive: true });
  appendFileSyncImpl(actionJournalPath, `${JSON.stringify(entry)}\n`, 'utf8');
  return entry;
}

function resolveActionJournalPath(requestPath, deps = {}) {
  if (deps.actionJournalPath) {
    return path.resolve(String(deps.actionJournalPath));
  }

  const requestDirectory = path.dirname(path.resolve(requestPath));
  const controlDirectory = path.dirname(requestDirectory);
  return path.join(controlDirectory, defaultActionJournalFileName);
}

function consumeOperatorControlRequest(requestPath, deps = {}) {
  const request = readJsonIfExists(requestPath, deps);
  if (!request) {
    return null;
  }

  const actionJournalPath = resolveActionJournalPath(requestPath, deps);
  appendOperatorControlActionJournalEntry(
    actionJournalPath,
    {
      schemaVersion: 'vm-operator-control-action-journal-entry-v1',
      requestType: request.requestType ?? null,
      requestedAtUtc: request.requestedAtUtc ?? null,
      consumedAtUtc: (deps.now ?? new Date()).toISOString(),
      sourceControlId: request.sourceControlId ?? null,
      detail: request.detail ?? null,
      requestPath
    },
    deps
  );
  removeFileIfExists(requestPath, deps);
  return {
    ...request,
    requestPath,
    actionJournalPath
  };
}

module.exports = {
  appendOperatorControlActionJournalEntry,
  buildInitialVmOperatorControlState,
  buildOperatorControlRequest,
  buildVmOperatorControlPaths,
  consumeOperatorControlRequest,
  defaultActionJournalFileName,
  defaultSurfaceCrashReceiptFileName,
  defaultSurfaceHeartbeatFileName,
  defaultSurfaceReadyReceiptFileName,
  defaultStateFileName,
  defaultSurfaceSessionFileName,
  readJsonIfExists,
  resolveActionJournalPath,
  requestSchemaVersion,
  setVmOperatorControlSessionState,
  stateSchemaVersion,
  terminalControlSessionStates,
  updateVmOperatorControlState,
  writeJson,
  writeOperatorControlRequest
};
