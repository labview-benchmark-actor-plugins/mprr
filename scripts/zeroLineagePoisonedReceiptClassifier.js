#!/usr/bin/env node

const { readJsonIfExists } = require('./vmLiveProgressState.js');

const fallbackStageLabels = {
  'progress-surface': 'Live progress surface',
  kickoff: 'Kickoff',
  'bootstrap-shell': 'VM shell bootstrap',
  'seed-server': 'Seed server',
  'review-capture': 'Review capture',
  'operator-event-recorder': 'Operator-event recorder',
  'vm-frontend': 'VM frontend',
  'grub-route': 'GRUB proof route',
  preparation: 'Preparation',
  'guest-ready': 'Guest-ready proof',
  cleanup: 'Cleanup'
};

const stageOrders = {
  kickoff: [
    'progress-surface',
    'bootstrap-shell',
    'seed-server',
    'review-capture',
    'operator-event-recorder',
    'vm-frontend',
    'grub-route',
    'kickoff'
  ],
  'ready-from-zero': [
    'progress-surface',
    'bootstrap-shell',
    'seed-server',
    'review-capture',
    'operator-event-recorder',
    'vm-frontend',
    'grub-route',
    'kickoff',
    'preparation',
    'guest-ready'
  ]
};

function fallbackLabel(stageId) {
  return fallbackStageLabels[stageId] ?? stageId ?? 'unknown-stage';
}

function summarizeStage(stage, overrides = {}) {
  const stageId = overrides.stageId ?? stage?.id ?? 'unknown-stage';
  return {
    stageId,
    label: overrides.label ?? stage?.label ?? fallbackLabel(stageId),
    status: overrides.status ?? stage?.status ?? 'missing',
    detail: overrides.detail ?? stage?.detail ?? null,
    startedAt: overrides.startedAt ?? stage?.startedAt ?? null,
    lastAdvancedAt: overrides.lastAdvancedAt ?? stage?.lastAdvancedAt ?? stage?.updatedAt ?? null,
    deadlineAt: overrides.deadlineAt ?? stage?.deadlineAt ?? null,
    stalledAfterMilliseconds:
      overrides.stalledAfterMilliseconds ?? stage?.stalledAfterMilliseconds ?? null,
    failureClass: overrides.failureClass ?? stage?.failureClass ?? null
  };
}

function deriveOrderedStageProgress(stageOrder, state) {
  const stagesById = new Map(
    Array.isArray(state?.stages)
      ? state.stages
          .filter((stage) => stage && stage.id)
          .map((stage) => [stage.id, stage])
      : []
  );

  let lastCompletedStage = null;
  let firstMissingOrFailedStage = null;

  for (const stageId of stageOrder) {
    const stage = stagesById.get(stageId);
    if (stage?.status === 'completed') {
      lastCompletedStage = summarizeStage(stage);
      continue;
    }

    if (!stage) {
      firstMissingOrFailedStage = summarizeStage(null, {
        stageId,
        label: fallbackLabel(stageId),
        status: 'missing',
        detail: `No retained stage entry was present for ${fallbackLabel(stageId)}.`
      });
      break;
    }

    firstMissingOrFailedStage = summarizeStage(stage);
    break;
  }

  return {
    lastCompletedStage,
    firstMissingOrFailedStage
  };
}

function classifyEvidenceBoundary(firstMissingOrFailedStage, lastCompletedStage, startupWatchdogReceipt) {
  const watchdogClassification = startupWatchdogReceipt?.classification ?? null;
  if (firstMissingOrFailedStage?.stageId === 'bootstrap-shell' && watchdogClassification) {
    return {
      kind: 'watchdog-supervision',
      stageId: firstMissingOrFailedStage.stageId,
      label: firstMissingOrFailedStage.label,
      detail:
        watchdogClassification.outcome === 'bootstrap-shell-deadline-exceeded'
          ? `The watchdog retained ${watchdogClassification.outcome} before bootstrap-shell-succeeded.`
          : `The watchdog retained ${watchdogClassification.outcome ?? 'unknown-watchdog-outcome'} during bootstrap supervision.`,
      sourceReceiptPath: startupWatchdogReceipt.receiptPath ?? null,
      watchdogOutcome: watchdogClassification.outcome ?? null
    };
  }

  if (!firstMissingOrFailedStage) {
    return {
      kind: 'unknown-boundary',
      stageId: null,
      label: null,
      detail: 'No missing or failed stage could be derived from the retained progress state.',
      sourceReceiptPath: null,
      watchdogOutcome: watchdogClassification?.outcome ?? null
    };
  }

  if (firstMissingOrFailedStage.status === 'failed') {
    return {
      kind: 'failed-stage-evidence',
      stageId: firstMissingOrFailedStage.stageId,
      label: firstMissingOrFailedStage.label,
      detail:
        firstMissingOrFailedStage.detail
        ?? firstMissingOrFailedStage.failureClass
        ?? `The retained stage failed before ${firstMissingOrFailedStage.label} completed.`,
      sourceReceiptPath: null,
      watchdogOutcome: watchdogClassification?.outcome ?? null
    };
  }

  if (firstMissingOrFailedStage.status === 'running' || firstMissingOrFailedStage.status === 'pending') {
    return {
      kind: 'late-stage-evidence',
      stageId: firstMissingOrFailedStage.stageId,
      label: firstMissingOrFailedStage.label,
      detail:
        firstMissingOrFailedStage.detail
        ?? `The retained stage never advanced to completed before the attempt poisoned.`,
      sourceReceiptPath: null,
      watchdogOutcome: watchdogClassification?.outcome ?? null
    };
  }

  return {
    kind: 'missing-stage-evidence',
    stageId: firstMissingOrFailedStage.stageId,
    label: firstMissingOrFailedStage.label,
    detail:
      firstMissingOrFailedStage.detail
      ?? `No retained completion evidence existed beyond ${lastCompletedStage?.label ?? 'attempt start'}.`,
    sourceReceiptPath: null,
    watchdogOutcome: watchdogClassification?.outcome ?? null
  };
}

function summarizeCleanupComponent(componentId, value) {
  if (!value || typeof value !== 'object') {
    return {
      componentId,
      attempted: false,
      status: 'missing',
      detail: 'No cleanup result was retained for this component.'
    };
  }

  const status = value.status ?? value.finalStatus ?? value.authorityStatus ?? 'unknown';
  const attempted = typeof value.attempted === 'boolean' ? value.attempted : status !== 'skipped';
  const detail = value.reason ?? value.detail ?? value.poisonReason ?? null;
  return {
    componentId,
    attempted,
    status,
    detail
  };
}

function classifyCleanupOutcome(cleanup) {
  if (!cleanup) {
    return {
      status: 'not-started',
      detail: 'No cleanup record was retained for the poisoned attempt.',
      components: []
    };
  }

  const components = Object.entries(cleanup).map(([componentId, value]) =>
    summarizeCleanupComponent(componentId, value)
  );
  const anyAttempted = components.some((component) => component.attempted);
  const allSkipped = components.length > 0 && components.every((component) => component.status === 'skipped');
  const hasFailure = components.some((component) =>
    ['error', 'failed', 'unknown', 'missing'].includes(component.status)
  );

  if (allSkipped && !anyAttempted) {
    return {
      status: 'not-required',
      detail: 'Cleanup was not required because no governed supporting runtime had to be stopped.',
      components
    };
  }

  if (hasFailure) {
    return {
      status: 'partial',
      detail: 'Cleanup retained at least one missing or failed component outcome.',
      components
    };
  }

  return {
    status: 'completed',
    detail: 'Cleanup retained a result for every governed component without cleanup failure.',
    components
  };
}

function classifyZeroLineagePoisonedReceipt(options = {}, deps = {}) {
  const now = deps.nowImpl ? deps.nowImpl() : deps.now ?? new Date();
  const lane = options.lane === 'ready-from-zero' ? 'ready-from-zero' : 'kickoff';
  const stageOrder = stageOrders[lane];
  const progressState =
    options.progressStatePath ? readJsonIfExists(options.progressStatePath, deps) : null;
  const useFallbackClassification = !progressState && Boolean(options.fallbackClassification);
  const derivedStageProgress = useFallbackClassification
    ? { lastCompletedStage: null, firstMissingOrFailedStage: null }
    : deriveOrderedStageProgress(stageOrder, progressState);
  const lastCompletedStage = useFallbackClassification
    ? (options.fallbackClassification?.lastCompletedStage ?? null)
    : (derivedStageProgress.lastCompletedStage ?? options.fallbackClassification?.lastCompletedStage ?? null);
  const firstMissingOrFailedStage = useFallbackClassification
    ? (options.fallbackClassification?.firstMissingOrFailedStage ?? null)
    : (
        derivedStageProgress.firstMissingOrFailedStage
        ?? options.fallbackClassification?.firstMissingOrFailedStage
        ?? null
      );
  const evidenceBoundary =
    useFallbackClassification && options.fallbackClassification?.evidenceBoundary
      ? options.fallbackClassification.evidenceBoundary
      : classifyEvidenceBoundary(
          firstMissingOrFailedStage,
          lastCompletedStage,
          options.startupWatchdogReceipt ?? null
        );

  return {
    lane,
    classifiedAt: now.toISOString(),
    progressStatePath: options.progressStatePath ?? null,
    lastCompletedStage,
    firstMissingOrFailedStage,
    evidenceBoundary,
    cleanupOutcome: classifyCleanupOutcome(options.cleanup ?? null)
  };
}

module.exports = {
  classifyCleanupOutcome,
  classifyZeroLineagePoisonedReceipt
};
