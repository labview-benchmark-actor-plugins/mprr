#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const stateSchemaVersion = 'vm-live-progress-state-v1';
const defaultStateFileName = 'vm-live-progress-state.json';
const defaultSurfaceSessionFileName = 'vm-live-progress-surface-session.json';
const maxRetainedEvents = 20;

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value ?? {}, key);
}

function toIsoStringOrNull(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return String(value);
}

function toNullableInteger(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return null;
  }

  return Math.max(0, Math.trunc(numeric));
}

function deriveStalledAfterMilliseconds(deadlineAt, lastAdvancedAt) {
  const deadlineMs = Date.parse(String(deadlineAt ?? ''));
  const lastAdvancedAtMs = Date.parse(String(lastAdvancedAt ?? ''));
  if (!Number.isFinite(deadlineMs) || !Number.isFinite(lastAdvancedAtMs)) {
    return null;
  }

  return lastAdvancedAtMs > deadlineMs
    ? Math.max(0, Math.trunc(lastAdvancedAtMs - deadlineMs))
    : null;
}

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

function createStage(
  id,
  label,
  status = 'pending',
  detail = null,
  progressPercent = null,
  options = {}
) {
  const capturedAt = toIsoStringOrNull(options.capturedAt);
  const startedAt =
    hasOwn(options, 'startedAt')
      ? toIsoStringOrNull(options.startedAt)
      : (capturedAt && status !== 'pending' ? capturedAt : null);
  const lastAdvancedAt =
    hasOwn(options, 'lastAdvancedAt')
      ? toIsoStringOrNull(options.lastAdvancedAt)
      : (capturedAt && status !== 'pending' ? capturedAt : null);
  const deadlineAt = hasOwn(options, 'deadlineAt')
    ? toIsoStringOrNull(options.deadlineAt)
    : null;
  const stalledAfterMilliseconds = hasOwn(options, 'stalledAfterMilliseconds')
    ? toNullableInteger(options.stalledAfterMilliseconds)
    : deriveStalledAfterMilliseconds(deadlineAt, lastAdvancedAt);
  const failureClass = hasOwn(options, 'failureClass')
    ? toIsoStringOrNull(options.failureClass)
    : null;
  return {
    id,
    label,
    status,
    detail,
    progressPercent,
    startedAt,
    lastAdvancedAt,
    deadlineAt,
    stalledAfterMilliseconds,
    failureClass,
    updatedAt: lastAdvancedAt
  };
}

function normalizeStage(stage = {}) {
  const normalizedId = stage.id ?? 'unknown-stage';
  return createStage(
    normalizedId,
    stage.label ?? normalizedId,
    stage.status ?? 'pending',
    stage.detail ?? null,
    stage.progressPercent ?? null,
    {
      startedAt:
        hasOwn(stage, 'startedAt')
          ? stage.startedAt
          : (stage.status !== 'pending' ? stage.updatedAt ?? null : null),
      lastAdvancedAt:
        hasOwn(stage, 'lastAdvancedAt')
          ? stage.lastAdvancedAt
          : (stage.updatedAt ?? null),
      deadlineAt: hasOwn(stage, 'deadlineAt') ? stage.deadlineAt : null,
      stalledAfterMilliseconds:
        hasOwn(stage, 'stalledAfterMilliseconds')
          ? stage.stalledAfterMilliseconds
          : deriveStalledAfterMilliseconds(stage.deadlineAt ?? null, stage.updatedAt ?? null),
      failureClass: hasOwn(stage, 'failureClass') ? stage.failureClass : null
    }
  );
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
  const existingStage = existingIndex >= 0 ? state.stages[existingIndex] : null;
  const nextStatus = patch.status ?? existingStage?.status ?? 'pending';
  const nextStartedAt = hasOwn(patch, 'startedAt')
    ? toIsoStringOrNull(patch.startedAt)
    : (existingStage?.startedAt ?? (nextStatus !== 'pending' ? capturedAt : null));
  const nextLastAdvancedAt = hasOwn(patch, 'lastAdvancedAt')
    ? toIsoStringOrNull(patch.lastAdvancedAt)
    : toIsoStringOrNull(capturedAt);
  const nextDeadlineAt = hasOwn(patch, 'deadlineAt')
    ? toIsoStringOrNull(patch.deadlineAt)
    : (existingStage?.deadlineAt ?? null);
  const nextFailureClass = hasOwn(patch, 'failureClass')
    ? toIsoStringOrNull(patch.failureClass)
    : (hasOwn(patch, 'status') && nextStatus !== 'failed'
        ? null
        : (existingStage?.failureClass ?? null));
  const nextStalledAfterMilliseconds = hasOwn(patch, 'stalledAfterMilliseconds')
    ? toNullableInteger(patch.stalledAfterMilliseconds)
    : (existingStage?.stalledAfterMilliseconds ??
        deriveStalledAfterMilliseconds(nextDeadlineAt, nextLastAdvancedAt));
  const nextStage = {
    id: stageId,
    label: patch.label ?? existingStage?.label ?? stageId,
    status: nextStatus,
    detail:
      Object.prototype.hasOwnProperty.call(patch, 'detail')
        ? patch.detail
        : (existingStage?.detail ?? null),
    progressPercent:
      Object.prototype.hasOwnProperty.call(patch, 'progressPercent')
        ? patch.progressPercent
        : (existingStage?.progressPercent ?? null),
    startedAt: nextStartedAt,
    lastAdvancedAt: nextLastAdvancedAt,
    deadlineAt: nextDeadlineAt,
    stalledAfterMilliseconds: nextStalledAfterMilliseconds,
    failureClass: nextFailureClass,
    updatedAt: nextLastAdvancedAt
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
      ? options.stages.map((stage) => normalizeStage(stage))
      : [
          createStage('progress-surface', 'Live progress surface', 'running', null, null, {
            capturedAt: nowIso
          }),
          createStage('kickoff', 'Kickoff', 'pending', null, null, {
            capturedAt: nowIso
          }),
          createStage('bootstrap-shell', 'VM shell bootstrap', 'pending', null, null, {
            capturedAt: nowIso
          }),
          createStage('preparation', 'Preparation', 'pending', null, null, {
            capturedAt: nowIso
          }),
          createStage('guest-ready', 'Guest-ready proof', 'pending', null, null, {
            capturedAt: nowIso
          }),
          createStage('review-capture-stop', 'Review-capture sealing', 'pending', null, null, {
            capturedAt: nowIso
          }),
          createStage(
            'operator-event-recorder-stop',
            'Operator-event transport sealing',
            'pending',
            null,
            null,
            {
              capturedAt: nowIso
            }
          ),
          createStage('cleanup', 'Cleanup', 'pending', null, null, {
            capturedAt: nowIso
          })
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
  if (Array.isArray(result.stages)) {
    result.stages = result.stages.map((stage) => normalizeStage(stage));
  }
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
  normalizeStage,
  writeJson
};
