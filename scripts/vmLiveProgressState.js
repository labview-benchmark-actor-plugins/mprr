#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const stateSchemaVersion = 'vm-live-progress-state-v1';
const defaultStateFileName = 'vm-live-progress-state.json';
const defaultSurfaceSessionFileName = 'vm-live-progress-surface-session.json';
const maxRetainedEvents = 20;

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

  return JSON.parse(readFileSyncImpl(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function buildVmLiveProgressPaths(attemptOutputDirectory) {
  const outputDirectory = path.resolve(attemptOutputDirectory);
  const surfaceDirectory = path.join(outputDirectory, 'live-progress-surface');
  return {
    outputDirectory,
    statePath: path.join(outputDirectory, defaultStateFileName),
    surfaceDirectory,
    surfaceSessionReceiptPath: path.join(surfaceDirectory, defaultSurfaceSessionFileName)
  };
}

function createStage(id, label, status = 'pending', detail = null, progressPercent = null) {
  return {
    id,
    label,
    status,
    detail,
    progressPercent,
    updatedAt: null
  };
}

function pushLiveProgressEvent(
  state,
  message,
  level = 'info',
  capturedAt = new Date().toISOString()
) {
  state.events = Array.isArray(state.events) ? state.events : [];
  state.events.push({
    capturedAt,
    level,
    message
  });
  if (state.events.length > maxRetainedEvents) {
    state.events = state.events.slice(-maxRetainedEvents);
  }
  return state.events;
}

function setCurrentPhase(state, patch = {}) {
  state.currentPhase = {
    id: state.currentPhase?.id ?? 'initializing',
    label: state.currentPhase?.label ?? 'Initializing',
    status: state.currentPhase?.status ?? 'pending',
    detail: state.currentPhase?.detail ?? null,
    progressPercent: state.currentPhase?.progressPercent ?? null,
    ...patch
  };
  return state.currentPhase;
}

function setOperatorAction(state, status, message) {
  state.operatorAction = {
    status,
    message
  };
  return state.operatorAction;
}

function upsertStage(
  state,
  stageId,
  patch = {},
  capturedAt = new Date().toISOString()
) {
  state.stages = Array.isArray(state.stages) ? state.stages : [];
  const existingIndex = state.stages.findIndex((entry) => entry.id === stageId);
  const nextStage = {
    id: stageId,
    label: patch.label ?? state.stages[existingIndex]?.label ?? stageId,
    status: patch.status ?? state.stages[existingIndex]?.status ?? 'pending',
    detail:
      Object.prototype.hasOwnProperty.call(patch, 'detail')
        ? patch.detail
        : (state.stages[existingIndex]?.detail ?? null),
    progressPercent:
      Object.prototype.hasOwnProperty.call(patch, 'progressPercent')
        ? patch.progressPercent
        : (state.stages[existingIndex]?.progressPercent ?? null),
    updatedAt: capturedAt
  };
  if (existingIndex >= 0) {
    state.stages[existingIndex] = nextStage;
  } else {
    state.stages.push(nextStage);
  }
  return nextStage;
}

function buildInitialVmLiveProgressState(options = {}) {
  const nowIso = (options.now ?? new Date()).toISOString();
  const outputDirectory = path.resolve(options.outputDirectory ?? process.cwd());
  return {
    schemaVersion: stateSchemaVersion,
    startedAt: nowIso,
    updatedAt: nowIso,
    attemptId: options.attemptId ?? null,
    laneId: options.laneId ?? 'vm-live-progress',
    procedureLabel: options.procedureLabel ?? 'MPRR live progress',
    windowTitle: options.windowTitle ?? 'MPRR Live Progress',
    outputDirectory,
    overallStatus: options.overallStatus ?? 'running',
    summary: options.summary ?? 'Initializing governed progress tracking.',
    currentPhase: {
      id: 'initializing',
      label: 'Initializing',
      status: 'running',
      detail: 'Starting the governed live progress surface.',
      progressPercent: 0
    },
    operatorAction: {
      status: 'wait',
      message:
        options.operatorMessage ??
        'Wait for the current governed attempt to publish the next operator handoff.'
    },
    stages: Array.isArray(options.stages)
      ? options.stages
      : [
          createStage('progress-surface', 'Live progress surface', 'running'),
          createStage('kickoff', 'Kickoff'),
          createStage('bootstrap-shell', 'VM shell bootstrap'),
          createStage('preparation', 'Preparation'),
          createStage('guest-ready', 'Guest-ready proof'),
          createStage('review-capture-stop', 'Review-capture sealing'),
          createStage('operator-event-recorder-stop', 'Operator-event transport sealing'),
          createStage('cleanup', 'Cleanup')
        ],
    events: [],
    progressSurface: null,
    files: {
      statePath: options.statePath ?? path.join(outputDirectory, defaultStateFileName),
      surfaceSessionReceiptPath:
        options.surfaceSessionReceiptPath ??
        path.join(outputDirectory, 'live-progress-surface', defaultSurfaceSessionFileName)
    }
  };
}

function updateVmLiveProgressState(statePath, updater, options = {}, deps = {}) {
  const existing =
    readJsonIfExists(statePath, deps) ??
    buildInitialVmLiveProgressState({
      ...options.initialState,
      statePath
    });
  const draft = JSON.parse(JSON.stringify(existing));
  const result = typeof updater === 'function' ? updater(draft) ?? draft : draft;
  result.schemaVersion = stateSchemaVersion;
  result.files = {
    ...(result.files ?? {}),
    statePath
  };
  result.updatedAt = (options.now ?? new Date()).toISOString();
  if (Array.isArray(result.events) && result.events.length > maxRetainedEvents) {
    result.events = result.events.slice(-maxRetainedEvents);
  }
  writeJson(statePath, result, deps);
  return result;
}

module.exports = {
  buildInitialVmLiveProgressState,
  buildVmLiveProgressPaths,
  createStage,
  defaultStateFileName,
  defaultSurfaceSessionFileName,
  pushLiveProgressEvent,
  readJsonIfExists,
  setCurrentPhase,
  setOperatorAction,
  stateSchemaVersion,
  updateVmLiveProgressState,
  upsertStage,
  writeJson
};
