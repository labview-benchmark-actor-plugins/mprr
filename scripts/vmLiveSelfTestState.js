#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSurfaceMetadataPath: defaultCalibrationMetadataPath
} = require('./startReviewCaptureWindowsHostCalibrationSurface.js');

const liveFiducialReceiptSchemaVersion = 'mprr-real-vm-live-fiducial-receipt-v1';
const liveStopwatchReceiptSchemaVersion = 'mprr-real-vm-live-stopwatch-receipt-v1';
const liveStopwatchTimingValidationReceiptSchemaVersion =
  'mprr-real-vm-live-stopwatch-timing-validation-receipt-v1';
const liveSelfTestGateReceiptSchemaVersion = 'mprr-real-vm-live-self-test-gate-receipt-v1';
const { resolveViHistorySuiteRoot } = require('./resolvePortableViHistorySuiteRoot.js');
const defaultStopwatchMetadataPath =
  resolveViHistorySuiteRoot('review-capture-stopwatch-surface', 'surface-metadata.json');
const defaultFiducialSurfaceId = 'windows-host-primary-monitor-calibration-surface';
const defaultStopwatchSurfaceId = 'windows-host-stopwatch-primary-monitor';
const defaultStopwatchTimingValidationWindowSeconds = {
  minimumVisibleSeconds: 10,
  targetVisibleSeconds: 12,
  maximumVisibleSeconds: 15
};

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

function buildVmLiveSelfTestPaths(attemptOutputDirectory) {
  const outputDirectory = path.resolve(attemptOutputDirectory);
  const liveSelfTestDirectory = path.join(outputDirectory, 'lower-layer-live-self-test');
  const stopwatchTimingValidationDirectory = path.join(
    liveSelfTestDirectory,
    'stopwatch-timing-validation'
  );
  return {
    outputDirectory,
    liveSelfTestDirectory,
    stopwatchTimingValidationDirectory,
    liveFiducialReceiptPath: path.join(liveSelfTestDirectory, 'live-fiducial-receipt.json'),
    liveStopwatchReceiptPath: path.join(liveSelfTestDirectory, 'live-stopwatch-receipt.json'),
    liveStopwatchTimingValidationReceiptPath: path.join(
      stopwatchTimingValidationDirectory,
      'live-stopwatch-timing-validation-receipt.json'
    ),
    liveSelfTestGateReceiptPath: path.join(liveSelfTestDirectory, 'live-self-test-gate.json')
  };
}

function buildStopwatchTimingValidationEvidencePaths(paths = {}) {
  const stopwatchTimingValidationDirectory =
    paths.stopwatchTimingValidationDirectory
    ?? path.join(paths.liveSelfTestDirectory ?? process.cwd(), 'stopwatch-timing-validation');
  return {
    stopwatchTimingValidationDirectory,
    liveStopwatchTimingValidationReceiptPath:
      paths.liveStopwatchTimingValidationReceiptPath
      ?? path.join(
        stopwatchTimingValidationDirectory,
        'live-stopwatch-timing-validation-receipt.json'
      ),
    imageDerivedStopwatchProgressionPath: path.join(
      stopwatchTimingValidationDirectory,
      'image-derived-stopwatch-progression.json'
    ),
    shortPacketTimingEvidencePath: path.join(
      stopwatchTimingValidationDirectory,
      'short-packet-timing-evidence.json'
    ),
    longPacketTimingEvidencePath: path.join(
      stopwatchTimingValidationDirectory,
      'long-packet-timing-evidence.json'
    )
  };
}

function buildPendingFiducialReceipt(options = {}, now = new Date()) {
  return {
    schemaVersion: liveFiducialReceiptSchemaVersion,
    receiptStatus: 'pending',
    attemptId: options.attemptId ?? null,
    createdAtUtc: now.toISOString(),
    targetMonitor: options.canonicalLiveTarget ?? null,
    sequenceIndex: 2,
    surfaceRole: 'mprr-live-fiducial',
    governedSurfaceId: defaultFiducialSurfaceId,
    governedLauncherScript: 'scripts/startReviewCaptureWindowsHostCalibrationSurface.js',
    metadataPath: options.calibrationMetadataPath ?? defaultCalibrationMetadataPath,
    requiredPredecessor: 'operator-control-start-accepted',
    requiredSuccessor: 'live-stopwatch',
    governedCompletionPoint: 'surface-metadata-retained',
    operatorControlEvidence: {
      statePath: options.operatorControlStatePath ?? null,
      sessionReceiptPath: options.operatorControlSessionReceiptPath ?? null,
      startAcceptedAtUtc: options.startAcceptedAtUtc ?? null
    }
  };
}

function buildPendingStopwatchReceipt(options = {}, now = new Date()) {
  return {
    schemaVersion: liveStopwatchReceiptSchemaVersion,
    receiptStatus: 'pending',
    attemptId: options.attemptId ?? null,
    createdAtUtc: now.toISOString(),
    targetMonitor: options.canonicalLiveTarget ?? null,
    sequenceIndex: 3,
    surfaceRole: 'mprr-live-stopwatch',
    governedSurfaceId: defaultStopwatchSurfaceId,
    governedLauncherScript: 'scripts/startReviewCaptureWindowsHostStopwatchSurface.js',
    metadataPath: options.stopwatchMetadataPath ?? defaultStopwatchMetadataPath,
    requiredPredecessor: 'live-fiducial',
    requiredSuccessor: 'zero-lineage-kickoff',
    governedCompletionPoint: 'surface-metadata-retained',
    operatorControlEvidence: {
      statePath: options.operatorControlStatePath ?? null,
      sessionReceiptPath: options.operatorControlSessionReceiptPath ?? null,
      startAcceptedAtUtc: options.startAcceptedAtUtc ?? null
    }
  };
}

function buildPendingStopwatchTimingValidationReceipt(options = {}, paths = {}, now = new Date()) {
  const evidencePaths = buildStopwatchTimingValidationEvidencePaths(paths);
  return {
    schemaVersion: liveStopwatchTimingValidationReceiptSchemaVersion,
    receiptStatus: 'pending-contract',
    attemptId: options.attemptId ?? null,
    createdAtUtc: now.toISOString(),
    targetMonitor: options.canonicalLiveTarget ?? null,
    surfaceRole: 'mprr-live-stopwatch-timing-validation',
    governedCompletionPoint: 'authoritative-timing-validation-retained',
    enforcementStatus: 'contract-only-until-follow-on-gate',
    visibilityWindowSeconds: {
      ...defaultStopwatchTimingValidationWindowSeconds
    },
    evidencePaths: {
      liveFiducialReceiptPath: paths.liveFiducialReceiptPath ?? null,
      liveStopwatchReceiptPath: paths.liveStopwatchReceiptPath ?? null,
      imageDerivedStopwatchProgressionPath: evidencePaths.imageDerivedStopwatchProgressionPath,
      shortPacketTimingEvidencePath: evidencePaths.shortPacketTimingEvidencePath,
      longPacketTimingEvidencePath: evidencePaths.longPacketTimingEvidencePath
    },
    validationOutcome: {
      authorityStatus: 'pending',
      reason: 'timing-validation-contract-retained',
      driftClassification: null,
      jitterClassification: null,
      orderingClassification: null
    }
  };
}

function buildPendingLiveSelfTestGateReceipt(options = {}, paths, now = new Date()) {
  return {
    schemaVersion: liveSelfTestGateReceiptSchemaVersion,
    gateStatus: 'pending-live-attempt-proof',
    attemptId: options.attemptId ?? null,
    createdAtUtc: now.toISOString(),
    targetMonitor: options.canonicalLiveTarget ?? null,
    priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane',
    authoritativeKickoffRequirement:
      'attempt-scoped-fiducial-and-stopwatch-receipts-after-operator-start-acceptance',
    timingValidationEnforcementStatus: 'contract-only-until-follow-on-gate',
    requiredReceiptPaths: {
      liveFiducialReceiptPath: paths.liveFiducialReceiptPath,
      liveStopwatchReceiptPath: paths.liveStopwatchReceiptPath,
      liveStopwatchTimingValidationReceiptPath:
        paths.liveStopwatchTimingValidationReceiptPath ?? null
    },
    diagnosticLowerLayerSelfTestGate: options.diagnosticLowerLayerSelfTestGate ?? null,
    preKickoffSequence: [
      {
        id: 'operator-control-start-accepted',
        label: 'Operator start acceptance',
        status: 'completed',
        capturedAtUtc: options.startAcceptedAtUtc ?? now.toISOString(),
        evidencePath: options.operatorControlStatePath ?? null
      },
      {
        id: 'live-fiducial',
        label: 'MPRR live fiducial',
        status: 'pending',
        capturedAtUtc: null,
        evidencePath: paths.liveFiducialReceiptPath
      },
      {
        id: 'live-stopwatch',
        label: 'MPRR live stopwatch',
        status: 'pending',
        capturedAtUtc: null,
        evidencePath: paths.liveStopwatchReceiptPath
      },
      {
        id: 'zero-lineage-kickoff',
        label: 'Zero-lineage kickoff',
        status: 'pending',
        capturedAtUtc: null,
        evidencePath: options.expectedKickoffReceiptPath ?? null
      }
    ]
  };
}

function initializeVmLiveSelfTestContract(options = {}, deps = {}) {
  const now = deps.now ?? new Date();
  const paths = options.paths ?? buildVmLiveSelfTestPaths(options.outputDirectory ?? process.cwd());
  const fiducialReceipt = buildPendingFiducialReceipt(options, now);
  const stopwatchReceipt = buildPendingStopwatchReceipt(options, now);
  const stopwatchTimingValidationReceipt = buildPendingStopwatchTimingValidationReceipt(
    options,
    paths,
    now
  );
  const gateReceipt = buildPendingLiveSelfTestGateReceipt(options, paths, now);
  writeJson(paths.liveFiducialReceiptPath, fiducialReceipt, deps);
  writeJson(paths.liveStopwatchReceiptPath, stopwatchReceipt, deps);
  writeJson(paths.liveStopwatchTimingValidationReceiptPath, stopwatchTimingValidationReceipt, deps);
  writeJson(paths.liveSelfTestGateReceiptPath, gateReceipt, deps);
  return {
    paths,
    fiducialReceipt,
    stopwatchReceipt,
    stopwatchTimingValidationReceipt,
    gateReceipt
  };
}

function summarizeVmLiveSelfTestContract(contractOrPaths, deps = {}) {
  if (!contractOrPaths) {
    return null;
  }

  const paths = contractOrPaths.paths ?? contractOrPaths;
  const stopwatchTimingValidationReceipt =
    contractOrPaths.stopwatchTimingValidationReceipt
    ?? readJsonIfExists(paths.liveStopwatchTimingValidationReceiptPath, deps);
  const gateReceipt =
    contractOrPaths.gateReceipt ?? readJsonIfExists(paths.liveSelfTestGateReceiptPath, deps);
  return {
    liveSelfTestDirectory: paths.liveSelfTestDirectory ?? null,
    stopwatchTimingValidationDirectory: paths.stopwatchTimingValidationDirectory ?? null,
    liveFiducialReceiptPath: paths.liveFiducialReceiptPath ?? null,
    liveStopwatchReceiptPath: paths.liveStopwatchReceiptPath ?? null,
    liveStopwatchTimingValidationReceiptPath:
      paths.liveStopwatchTimingValidationReceiptPath ?? null,
    liveSelfTestGateReceiptPath: paths.liveSelfTestGateReceiptPath ?? null,
    gateStatus: gateReceipt?.gateStatus ?? null,
    priorRetainedProofPolicy: gateReceipt?.priorRetainedProofPolicy ?? null,
    timingValidationStatus: stopwatchTimingValidationReceipt?.receiptStatus ?? null,
    timingValidationAuthorityStatus:
      stopwatchTimingValidationReceipt?.validationOutcome?.authorityStatus ?? null,
    timingValidationEnforcementStatus:
      stopwatchTimingValidationReceipt?.enforcementStatus ?? null,
    timingValidationWindowSeconds:
      stopwatchTimingValidationReceipt?.visibilityWindowSeconds ?? null,
    timingValidationObservedWindowMilliseconds:
      stopwatchTimingValidationReceipt?.observedWindowMilliseconds ?? null,
    timingValidationBlockingReasons:
      stopwatchTimingValidationReceipt?.blockingReasons ?? [],
    preKickoffSequence: gateReceipt?.preKickoffSequence ?? []
  };
}

function waitForSurfaceMetadata(metadataPath, surfaceSession = {}, waitMs = 15000, deps = {}) {
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const sleepImpl = deps.sleepImpl ?? ((milliseconds) => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
  });
  const deadline = nowMsImpl() + waitMs;
  const launchedAtEpoch = surfaceSession?.launchedAtUtc
    ? Date.parse(surfaceSession.launchedAtUtc)
    : Number.NaN;
  const expectedFreshFile = Boolean(surfaceSession?.metadataReset?.removedBeforeLaunch)
    || Boolean(surfaceSession?.metadataReset?.existedBeforeLaunch === false);

  while (nowMsImpl() <= deadline) {
    const payload = readJsonIfExists(metadataPath, deps);
    if (payload) {
      const updatedAtEpoch = Date.parse(payload.updatedAtUtc ?? '');
      if (
        expectedFreshFile
        || !Number.isFinite(launchedAtEpoch)
        || !Number.isFinite(updatedAtEpoch)
        || updatedAtEpoch >= launchedAtEpoch
      ) {
        return {
          metadataPath,
          payload
        };
      }
    }

    sleepImpl(250);
  }

  throw new Error(`Surface metadata did not refresh within ${waitMs} ms at ${metadataPath}.`);
}

function updateLiveSelfTestReceipt(receiptPath, updater, deps = {}) {
  const existing = readJsonIfExists(receiptPath, deps) ?? {};
  const draft = JSON.parse(JSON.stringify(existing));
  const nextValue = typeof updater === 'function' ? updater(draft) ?? draft : draft;
  writeJson(receiptPath, nextValue, deps);
  return nextValue;
}

function markLiveSelfTestSurfaceCompleted(receiptPath, surfaceSession, metadata, deps = {}) {
  const completedAtUtc =
    metadata?.payload?.updatedAtUtc ?? (deps.now ?? new Date()).toISOString();
  return updateLiveSelfTestReceipt(
    receiptPath,
    (receipt) => ({
      ...receipt,
      receiptStatus: 'completed',
      launchedAtUtc: surfaceSession?.launchedAtUtc ?? receipt.launchedAtUtc ?? null,
      completedAtUtc,
      processId: surfaceSession?.processId ?? null,
      metadataPath: metadata?.metadataPath ?? receipt.metadataPath ?? null,
      metadataUpdatedAtUtc: metadata?.payload?.updatedAtUtc ?? null,
      metadataPayload: metadata?.payload ?? null,
      metadataReset: surfaceSession?.metadataReset ?? null
    }),
    deps
  );
}

function primeStopwatchTimingValidationContract(paths, stopwatchSession, stopwatchMetadata, deps = {}) {
  const evidencePaths = buildStopwatchTimingValidationEvidencePaths(paths);
  const timingWindowOpenedAtUtc =
    stopwatchMetadata?.payload?.updatedAtUtc
    ?? stopwatchSession?.launchedAtUtc
    ?? (deps.now ?? new Date()).toISOString();
  return updateLiveSelfTestReceipt(
    paths.liveStopwatchTimingValidationReceiptPath,
    (receipt) => ({
      ...receipt,
      receiptStatus: 'pending-follow-on-validation',
      timingWindowOpenedAtUtc,
      timingWindowSource: {
        processId: stopwatchSession?.processId ?? null,
        launchedAtUtc: stopwatchSession?.launchedAtUtc ?? null,
        metadataPath: stopwatchMetadata?.metadataPath ?? null,
        metadataUpdatedAtUtc: stopwatchMetadata?.payload?.updatedAtUtc ?? null
      },
      evidencePaths: {
        ...receipt.evidencePaths,
        ...evidencePaths
      }
    }),
    deps
  );
}

function markLiveSelfTestGateStep(paths, stepId, status, capturedAtUtc, extra = {}, deps = {}) {
  return updateLiveSelfTestReceipt(
    paths.liveSelfTestGateReceiptPath,
    (receipt) => {
      const sequence = Array.isArray(receipt.preKickoffSequence) ? receipt.preKickoffSequence : [];
      return {
        ...receipt,
        updatedAtUtc: capturedAtUtc,
        preKickoffSequence: sequence.map((entry) =>
          entry.id === stepId
            ? {
                ...entry,
                status,
                capturedAtUtc,
                ...extra
              }
            : entry
        )
      };
    },
    deps
  );
}

function evaluateVmLiveSelfTestGate(paths, options = {}, deps = {}) {
  const nowIso = (deps.now ?? new Date()).toISOString();
  const fiducialReceipt = readJsonIfExists(paths.liveFiducialReceiptPath, deps);
  const stopwatchReceipt = readJsonIfExists(paths.liveStopwatchReceiptPath, deps);
  const stopwatchTimingValidationReceipt = readJsonIfExists(
    paths.liveStopwatchTimingValidationReceiptPath,
    deps
  );
  const gateReceipt = readJsonIfExists(paths.liveSelfTestGateReceiptPath, deps) ?? {};
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const startAcceptedAtEpoch = options.startAcceptedAtUtc
    ? Date.parse(options.startAcceptedAtUtc)
    : Number.NaN;
  const fiducialCompletedAtEpoch = Date.parse(
    fiducialReceipt?.completedAtUtc ?? fiducialReceipt?.metadataUpdatedAtUtc ?? ''
  );
  const stopwatchCompletedAtEpoch = Date.parse(
    stopwatchReceipt?.completedAtUtc ?? stopwatchReceipt?.metadataUpdatedAtUtc ?? ''
  );
  const minimumVisibleMilliseconds = Number(
    stopwatchTimingValidationReceipt?.visibilityWindowSeconds?.minimumVisibleSeconds
  ) * 1000;
  const maximumVisibleMilliseconds = Number(
    stopwatchTimingValidationReceipt?.visibilityWindowSeconds?.maximumVisibleSeconds
  ) * 1000;
  const observedWindowMilliseconds = Number(
    stopwatchTimingValidationReceipt?.observedWindowMilliseconds
  );
  const blockingReasons = [];

  if (fiducialReceipt?.receiptStatus !== 'completed') {
    blockingReasons.push('live-fiducial-receipt-missing-or-incomplete');
  }
  if (stopwatchReceipt?.receiptStatus !== 'completed') {
    blockingReasons.push('live-stopwatch-receipt-missing-or-incomplete');
  }
  if (
    Number.isFinite(startAcceptedAtEpoch)
    && Number.isFinite(fiducialCompletedAtEpoch)
    && fiducialCompletedAtEpoch < startAcceptedAtEpoch
  ) {
    blockingReasons.push('live-fiducial-not-after-operator-start-acceptance');
  }
  if (
    Number.isFinite(startAcceptedAtEpoch)
    && Number.isFinite(stopwatchCompletedAtEpoch)
    && stopwatchCompletedAtEpoch < startAcceptedAtEpoch
  ) {
    blockingReasons.push('live-stopwatch-not-after-operator-start-acceptance');
  }
  if (
    Number.isFinite(fiducialCompletedAtEpoch)
    && Number.isFinite(stopwatchCompletedAtEpoch)
    && stopwatchCompletedAtEpoch < fiducialCompletedAtEpoch
  ) {
    blockingReasons.push('live-stopwatch-did-not-follow-live-fiducial');
  }
  if (
    stopwatchTimingValidationReceipt?.receiptStatus !== 'authoritative'
    || stopwatchTimingValidationReceipt?.validationOutcome?.authorityStatus !== 'authoritative'
  ) {
    blockingReasons.push('live-stopwatch-timing-validation-not-authoritative');
  }
  if (!Number.isFinite(observedWindowMilliseconds)) {
    blockingReasons.push('live-stopwatch-observed-window-missing');
  } else {
    if (
      Number.isFinite(minimumVisibleMilliseconds)
      && observedWindowMilliseconds < minimumVisibleMilliseconds
    ) {
      blockingReasons.push('live-stopwatch-visible-window-shorter-than-minimum');
    }
    if (
      Number.isFinite(maximumVisibleMilliseconds)
      && observedWindowMilliseconds > maximumVisibleMilliseconds
    ) {
      blockingReasons.push('live-stopwatch-visible-window-exceeded-maximum');
    }
  }
  const evidencePaths = stopwatchTimingValidationReceipt?.evidencePaths ?? {};
  for (const [evidenceId, evidencePath] of Object.entries({
    imageDerivedStopwatchProgressionPath: evidencePaths.imageDerivedStopwatchProgressionPath,
    shortPacketTimingEvidencePath: evidencePaths.shortPacketTimingEvidencePath,
    longPacketTimingEvidencePath: evidencePaths.longPacketTimingEvidencePath
  })) {
    if (!evidencePath || !existsSyncImpl(evidencePath)) {
      blockingReasons.push(`${evidenceId}-missing`);
    }
  }

  const nextAdvisedAction =
    blockingReasons.length === 0
      ? 'allow-zero-lineage-kickoff'
      : 'restart-real-vm-attempt-with-live-self-test';
  const updatedGateReceipt = {
    ...gateReceipt,
    evaluatedAtUtc: nowIso,
    gateStatus: blockingReasons.length === 0 ? 'authoritative' : 'blocked',
    nextAdvisedAction,
    blockingReasons,
    timingValidationStatus: stopwatchTimingValidationReceipt?.receiptStatus ?? null,
    timingValidationAuthorityStatus:
      stopwatchTimingValidationReceipt?.validationOutcome?.authorityStatus ?? null,
    timingValidationObservedWindowMilliseconds: Number.isFinite(observedWindowMilliseconds)
      ? observedWindowMilliseconds
      : null
  };
  writeJson(paths.liveSelfTestGateReceiptPath, updatedGateReceipt, deps);
  return updatedGateReceipt;
}

function blockVmLiveSelfTestGate(paths, reason, deps = {}) {
  const nowIso = (deps.now ?? new Date()).toISOString();
  const gateReceipt = readJsonIfExists(paths.liveSelfTestGateReceiptPath, deps) ?? {};
  const blockingReason = reason ?? 'live-self-test-sequence-failed';
  const updatedGateReceipt = {
    ...gateReceipt,
    evaluatedAtUtc: nowIso,
    gateStatus: 'blocked',
    nextAdvisedAction: 'restart-real-vm-attempt-with-live-self-test',
    blockingReasons: Array.from(
      new Set([...(gateReceipt.blockingReasons ?? []), blockingReason])
    )
  };
  writeJson(paths.liveSelfTestGateReceiptPath, updatedGateReceipt, deps);
  return updatedGateReceipt;
}

module.exports = {
  blockVmLiveSelfTestGate,
  buildPendingFiducialReceipt,
  buildPendingLiveSelfTestGateReceipt,
  buildPendingStopwatchReceipt,
  buildPendingStopwatchTimingValidationReceipt,
  buildStopwatchTimingValidationEvidencePaths,
  buildVmLiveSelfTestPaths,
  defaultCalibrationMetadataPath,
  defaultFiducialSurfaceId,
  defaultStopwatchMetadataPath,
  defaultStopwatchSurfaceId,
  defaultStopwatchTimingValidationWindowSeconds,
  evaluateVmLiveSelfTestGate,
  initializeVmLiveSelfTestContract,
  liveFiducialReceiptSchemaVersion,
  liveSelfTestGateReceiptSchemaVersion,
  liveStopwatchReceiptSchemaVersion,
  liveStopwatchTimingValidationReceiptSchemaVersion,
  markLiveSelfTestGateStep,
  markLiveSelfTestSurfaceCompleted,
  primeStopwatchTimingValidationContract,
  readJsonIfExists,
  summarizeVmLiveSelfTestContract,
  updateLiveSelfTestReceipt,
  waitForSurfaceMetadata,
  writeJson
};
