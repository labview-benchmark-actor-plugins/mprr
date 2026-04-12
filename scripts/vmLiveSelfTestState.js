#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSurfaceMetadataPath: defaultCalibrationMetadataPath
} = require('./startReviewCaptureWindowsHostCalibrationSurface.js');

const liveFiducialReceiptSchemaVersion = 'mprr-real-vm-live-fiducial-receipt-v1';
const liveStopwatchReceiptSchemaVersion = 'mprr-real-vm-live-stopwatch-receipt-v1';
const liveSelfTestGateReceiptSchemaVersion = 'mprr-real-vm-live-self-test-gate-receipt-v1';
const defaultStopwatchMetadataPath =
  '/mnt/e/VI History Suite/review-capture-stopwatch-surface/surface-metadata.json';
const defaultFiducialSurfaceId = 'windows-host-primary-monitor-calibration-surface';
const defaultStopwatchSurfaceId = 'windows-host-stopwatch-primary-monitor';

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
  return {
    outputDirectory,
    liveSelfTestDirectory,
    liveFiducialReceiptPath: path.join(liveSelfTestDirectory, 'live-fiducial-receipt.json'),
    liveStopwatchReceiptPath: path.join(liveSelfTestDirectory, 'live-stopwatch-receipt.json'),
    liveSelfTestGateReceiptPath: path.join(liveSelfTestDirectory, 'live-self-test-gate.json')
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
    requiredReceiptPaths: {
      liveFiducialReceiptPath: paths.liveFiducialReceiptPath,
      liveStopwatchReceiptPath: paths.liveStopwatchReceiptPath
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
  const gateReceipt = buildPendingLiveSelfTestGateReceipt(options, paths, now);
  writeJson(paths.liveFiducialReceiptPath, fiducialReceipt, deps);
  writeJson(paths.liveStopwatchReceiptPath, stopwatchReceipt, deps);
  writeJson(paths.liveSelfTestGateReceiptPath, gateReceipt, deps);
  return {
    paths,
    fiducialReceipt,
    stopwatchReceipt,
    gateReceipt
  };
}

function summarizeVmLiveSelfTestContract(contractOrPaths, deps = {}) {
  if (!contractOrPaths) {
    return null;
  }

  const paths = contractOrPaths.paths ?? contractOrPaths;
  const gateReceipt =
    contractOrPaths.gateReceipt ?? readJsonIfExists(paths.liveSelfTestGateReceiptPath, deps);
  return {
    liveSelfTestDirectory: paths.liveSelfTestDirectory ?? null,
    liveFiducialReceiptPath: paths.liveFiducialReceiptPath ?? null,
    liveStopwatchReceiptPath: paths.liveStopwatchReceiptPath ?? null,
    liveSelfTestGateReceiptPath: paths.liveSelfTestGateReceiptPath ?? null,
    gateStatus: gateReceipt?.gateStatus ?? null,
    priorRetainedProofPolicy: gateReceipt?.priorRetainedProofPolicy ?? null,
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
  const gateReceipt = readJsonIfExists(paths.liveSelfTestGateReceiptPath, deps) ?? {};
  const startAcceptedAtEpoch = options.startAcceptedAtUtc
    ? Date.parse(options.startAcceptedAtUtc)
    : Number.NaN;
  const fiducialCompletedAtEpoch = Date.parse(
    fiducialReceipt?.completedAtUtc ?? fiducialReceipt?.metadataUpdatedAtUtc ?? ''
  );
  const stopwatchCompletedAtEpoch = Date.parse(
    stopwatchReceipt?.completedAtUtc ?? stopwatchReceipt?.metadataUpdatedAtUtc ?? ''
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

  const nextAdvisedAction =
    blockingReasons.length === 0
      ? 'allow-zero-lineage-kickoff'
      : 'restart-real-vm-attempt-with-live-self-test';
  const updatedGateReceipt = {
    ...gateReceipt,
    evaluatedAtUtc: nowIso,
    gateStatus: blockingReasons.length === 0 ? 'authoritative' : 'blocked',
    nextAdvisedAction,
    blockingReasons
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
  buildVmLiveSelfTestPaths,
  defaultCalibrationMetadataPath,
  defaultFiducialSurfaceId,
  defaultStopwatchMetadataPath,
  defaultStopwatchSurfaceId,
  evaluateVmLiveSelfTestGate,
  initializeVmLiveSelfTestContract,
  liveFiducialReceiptSchemaVersion,
  liveSelfTestGateReceiptSchemaVersion,
  liveStopwatchReceiptSchemaVersion,
  markLiveSelfTestGateStep,
  markLiveSelfTestSurfaceCompleted,
  readJsonIfExists,
  summarizeVmLiveSelfTestContract,
  updateLiveSelfTestReceipt,
  waitForSurfaceMetadata,
  writeJson
};
