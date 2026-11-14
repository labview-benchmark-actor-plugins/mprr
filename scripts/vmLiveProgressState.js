#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const stateSchemaVersion = 'vm-live-progress-state-v1';
const defaultStateFileName = 'vm-live-progress-state.json';
const defaultSurfaceSessionFileName = 'vm-live-progress-surface-session.json';
const defaultSurfaceReadyReceiptFileName = 'vm-live-progress-surface-ready.json';
const defaultSurfaceHeartbeatFileName = 'vm-live-progress-surface-heartbeat.json';
const defaultSurfaceCrashReceiptFileName = 'vm-live-progress-surface-crash.json';
const defaultSurfaceFailureReceiptFileName = 'vm-live-progress-surface-failure.json';
const defaultSurfaceLaunchBoundaryReceiptFileName =
  'vm-live-progress-surface-launch-boundary.json';
const defaultSurfacePublishedBinaryDirectoryName = 'published-binary';
const defaultSurfacePublishedBinaryManifestFileName =
  'vm-live-progress-surface-published-binary-manifest.json';
const maxRetainedEvents = 20;
const recoveryManagedStageIds = new Set([
  'progress-surface',
  'kickoff',
  'bootstrap-shell',
  'seed-server',
  'review-capture',
  'operator-event-recorder',
  'vm-frontend',
  'grub-route',
  'post-seal-consolidation',
  'review-capture-stop',
  'operator-event-recorder-stop',
  'cleanup'
]);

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
    surfaceSessionReceiptPath: path.join(surfaceDirectory, defaultSurfaceSessionFileName),
    surfaceReadyReceiptPath: path.join(surfaceDirectory, defaultSurfaceReadyReceiptFileName),
    surfaceHeartbeatPath: path.join(surfaceDirectory, defaultSurfaceHeartbeatFileName),
    surfaceCrashReceiptPath: path.join(surfaceDirectory, defaultSurfaceCrashReceiptFileName),
    surfaceFailureReceiptPath: path.join(surfaceDirectory, defaultSurfaceFailureReceiptFileName),
    surfaceLaunchBoundaryReceiptPath: path.join(
      surfaceDirectory,
      defaultSurfaceLaunchBoundaryReceiptFileName
    ),
    surfacePublishedBinaryDirectory: path.join(
      surfaceDirectory,
      defaultSurfacePublishedBinaryDirectoryName
    ),
    surfacePublishedBinaryManifestPath: path.join(
      surfaceDirectory,
      defaultSurfacePublishedBinaryDirectoryName,
      defaultSurfacePublishedBinaryManifestFileName
    )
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

function parseTimestampMilliseconds(value) {
  const parsed = Date.parse(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function deriveLatenessBudgetMilliseconds(stage = {}) {
  const startedAtMs = parseTimestampMilliseconds(stage.startedAt);
  const deadlineAtMs = parseTimestampMilliseconds(stage.deadlineAt);
  if (startedAtMs === null || deadlineAtMs === null || deadlineAtMs < startedAtMs) {
    return null;
  }

  return deadlineAtMs - startedAtMs;
}

function deriveRecoveryAction(stage = {}) {
  if (!recoveryManagedStageIds.has(stage.id)) {
    return null;
  }

  const overrunMs = toNullableInteger(stage.stalledAfterMilliseconds);
  const budgetMs = deriveLatenessBudgetMilliseconds(stage);
  const isFailed = stage.status === 'failed';
  const isLateRunning = stage.status === 'running' && overrunMs !== null && overrunMs > 0;
  const hasFailureEvidence = isFailed && (stage.failureClass || stage.deadlineAt || overrunMs !== null);
  if (!hasFailureEvidence && !isLateRunning) {
    return null;
  }

  const label = stage.label ?? stage.id ?? 'Unknown stage';
  const advice =
    stage.id === 'review-capture-stop'
    || stage.id === 'operator-event-recorder-stop'
    || stage.id === 'cleanup'
      ? {
          status: 'blocked',
          nextAction: 'Inspect the retained receipts and start a fresh attempt instead of reusing this lineage.'
        }
      : {
          status: 'restart',
          nextAction: 'Restart the attempt.'
        };

  let latenessMessage = null;
  if (budgetMs !== null && overrunMs !== null) {
    latenessMessage = `${label} exceeded its ${budgetMs} ms lateness budget by ${overrunMs} ms.`;
  } else if (budgetMs !== null) {
    latenessMessage = `${label} consumed its ${budgetMs} ms lateness budget.`;
  } else if (overrunMs !== null) {
    latenessMessage = `${label} is late by ${overrunMs} ms.`;
  } else {
    latenessMessage = `${label} is late or stalled.`;
  }

  return {
    status: advice.status,
    message: `Stop waiting. ${latenessMessage} ${advice.nextAction}`
  };
}

function applyDerivedRecoveryOperatorAction(state) {
  const currentStatus = state.operatorAction?.status ?? 'wait';
  if (currentStatus !== 'wait') {
    return state.operatorAction;
  }

  const stages = Array.isArray(state.stages) ? state.stages : [];
  const candidates = stages
    .map((stage) => normalizeStage(stage))
    .filter((stage) => deriveRecoveryAction(stage) !== null)
    .sort((left, right) => {
      const leftFailed = left.status === 'failed' ? 1 : 0;
      const rightFailed = right.status === 'failed' ? 1 : 0;
      if (leftFailed !== rightFailed) {
        return rightFailed - leftFailed;
      }

      const leftOverrun = toNullableInteger(left.stalledAfterMilliseconds) ?? -1;
      const rightOverrun = toNullableInteger(right.stalledAfterMilliseconds) ?? -1;
      if (leftOverrun !== rightOverrun) {
        return rightOverrun - leftOverrun;
      }

      const leftAdvancedAt = parseTimestampMilliseconds(left.lastAdvancedAt) ?? -1;
      const rightAdvancedAt = parseTimestampMilliseconds(right.lastAdvancedAt) ?? -1;
      return rightAdvancedAt - leftAdvancedAt;
    });

  if (candidates.length === 0) {
    return state.operatorAction;
  }

  const nextAction = deriveRecoveryAction(candidates[0]);
  if (!nextAction) {
    return state.operatorAction;
  }

  state.operatorAction = nextAction;
  return state.operatorAction;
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
          createStage('post-seal-consolidation', 'Post-seal consolidation', 'pending', null, null, {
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
        path.join(outputDirectory, 'live-progress-surface', defaultSurfaceSessionFileName),
      surfaceReadyReceiptPath:
        options.surfaceReadyReceiptPath ??
        path.join(outputDirectory, 'live-progress-surface', defaultSurfaceReadyReceiptFileName),
      surfaceHeartbeatPath:
        options.surfaceHeartbeatPath ??
        path.join(outputDirectory, 'live-progress-surface', defaultSurfaceHeartbeatFileName),
      surfaceCrashReceiptPath:
        options.surfaceCrashReceiptPath ??
        path.join(outputDirectory, 'live-progress-surface', defaultSurfaceCrashReceiptFileName),
      surfaceFailureReceiptPath:
        options.surfaceFailureReceiptPath ??
        path.join(outputDirectory, 'live-progress-surface', defaultSurfaceFailureReceiptFileName),
      surfaceLaunchBoundaryReceiptPath:
        options.surfaceLaunchBoundaryReceiptPath ??
        path.join(
          outputDirectory,
          'live-progress-surface',
          defaultSurfaceLaunchBoundaryReceiptFileName
        ),
      surfacePublishedBinaryDirectory:
        options.surfacePublishedBinaryDirectory ??
        path.join(
          outputDirectory,
          'live-progress-surface',
          defaultSurfacePublishedBinaryDirectoryName
        ),
      surfacePublishedBinaryManifestPath:
        options.surfacePublishedBinaryManifestPath ??
        path.join(
          outputDirectory,
          'live-progress-surface',
          defaultSurfacePublishedBinaryDirectoryName,
          defaultSurfacePublishedBinaryManifestFileName
        )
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
  applyDerivedRecoveryOperatorAction(result);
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
  defaultSurfaceCrashReceiptFileName,
  defaultSurfaceFailureReceiptFileName,
  defaultSurfaceHeartbeatFileName,
  defaultSurfaceLaunchBoundaryReceiptFileName,
  defaultSurfaceReadyReceiptFileName,
  defaultStateFileName,
  defaultSurfaceSessionFileName,
  deriveRecoveryAction,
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
