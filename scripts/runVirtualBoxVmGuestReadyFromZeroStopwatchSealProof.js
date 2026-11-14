#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
  loadProcedureProfile,
  summarizeProcedureProfile
} = require('./loadProcedureProfile.js');
const {
  buildVmLiveSelfTestPaths,
  readJsonIfExists
} = require('./vmLiveSelfTestState.js');

const readyReceiptFileName = 'virtualbox-vm-guest-ready-from-zero-receipt.json';
const proofReceiptSchemaVersion = 'mprr-real-vm-stopwatch-seal-proof-receipt-v1';
const defaultProofDirectoryName = 'stopwatch-seal-proof';
const defaultProofReceiptFileName = 'real-vm-stopwatch-seal-proof.json';

function getUsage() {
  return [
    'Usage: node scripts/runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof.js [--procedure-profile <path>] [--attempt-id <id> | --attempt-output-dir <path>] [--output-path <path>] [--json] [--help]',
    '',
    'Retain one combined proof receipt that explains whether the same-attempt real-VM stopwatch timing gate passed or blocked and whether the operator stop path stayed visibly in sealing until completion.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
  }

  return value;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    procedureProfilePath: defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
    attemptId: null,
    attemptOutputDirectory: null,
    outputPath: null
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
    if (current === '--procedure-profile') {
      parsed.procedureProfilePath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue(current, argv[index + 1]);
      index += 1;
      continue;
    }
    if (current === '--attempt-output-dir') {
      parsed.attemptOutputDirectory = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--output-path') {
      parsed.outputPath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJsonRequired(filePath, label, deps = {}) {
  const payload = readJsonIfExists(filePath, deps);
  if (!payload) {
    throw new Error(`${label} is missing at ${filePath}.`);
  }

  return payload;
}

function listAttemptDirectories(rootDirectory, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readdirSyncImpl = deps.readdirSyncImpl ?? fs.readdirSync;
  const statSyncImpl = deps.statSyncImpl ?? fs.statSync;
  if (!rootDirectory || !existsSyncImpl(rootDirectory)) {
    return [];
  }

  return readdirSyncImpl(rootDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const directoryPath = path.join(rootDirectory, entry.name);
      const receiptPath = path.join(directoryPath, readyReceiptFileName);
      const modifiedAtMs = existsSyncImpl(receiptPath)
        ? statSyncImpl(receiptPath).mtimeMs
        : statSyncImpl(directoryPath).mtimeMs;
      return {
        directoryPath,
        receiptPath,
        hasReceipt: existsSyncImpl(receiptPath),
        modifiedAtMs
      };
    })
    .filter((entry) => entry.hasReceipt)
    .sort((left, right) => right.modifiedAtMs - left.modifiedAtMs);
}

function findLatestAttemptOutputDirectory(rootDirectory, deps = {}) {
  const candidates = listAttemptDirectories(rootDirectory, deps);
  if (candidates.length === 0) {
    throw new Error(
      `No retained ready-from-zero attempt receipts were found under ${rootDirectory}.`
    );
  }

  return candidates[0].directoryPath;
}

function buildStopwatchSealProofPaths(attemptOutputDirectory) {
  const outputDirectory = path.resolve(attemptOutputDirectory);
  const liveSelfTestPaths = buildVmLiveSelfTestPaths(outputDirectory);
  const proofDirectory = path.join(outputDirectory, defaultProofDirectoryName);
  return {
    attemptOutputDirectory: outputDirectory,
    readyReceiptPath: path.join(outputDirectory, readyReceiptFileName),
    proofDirectory,
    proofReceiptPath: path.join(proofDirectory, defaultProofReceiptFileName),
    ...liveSelfTestPaths
  };
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const procedureProfile = (deps.loadProcedureProfileImpl ?? loadProcedureProfile)(
    parsed.procedureProfilePath ?? defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
    deps
  );
  const outputRoot = procedureProfile.fixtureArtifactRoots?.vmGuestReadyReceiptRoot;
  if (!outputRoot) {
    throw new Error('Procedure profile is missing fixtureArtifactRoots.vmGuestReadyReceiptRoot.');
  }

  const attemptOutputDirectory = parsed.attemptOutputDirectory
    ? path.resolve(parsed.attemptOutputDirectory)
    : parsed.attemptId
      ? path.join(outputRoot, parsed.attemptId)
      : findLatestAttemptOutputDirectory(outputRoot, deps);
  const paths = buildStopwatchSealProofPaths(attemptOutputDirectory);

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    procedureProfile,
    attemptOutputDirectory,
    outputPath: parsed.outputPath ?? paths.proofReceiptPath,
    paths
  };
}

function pathExists(filePath, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  return Boolean(filePath) && existsSyncImpl(filePath);
}

function normalizeBlockingReasons(values) {
  return Array.from(
    new Set(
      (Array.isArray(values) ? values : [values])
        .filter((value) => value !== null && value !== undefined && value !== '')
        .map((value) => String(value))
    )
  );
}

function summarizeEvidenceFile(filePath, deps = {}) {
  return {
    path: filePath ?? null,
    exists: pathExists(filePath, deps)
  };
}

function classifyStopwatchTimingGate(paths, deps = {}) {
  const fiducialReceipt = readJsonIfExists(paths.liveFiducialReceiptPath, deps);
  const stopwatchReceipt = readJsonIfExists(paths.liveStopwatchReceiptPath, deps);
  const timingValidationReceipt = readJsonIfExists(
    paths.liveStopwatchTimingValidationReceiptPath,
    deps
  );
  const gateReceipt = readJsonIfExists(paths.liveSelfTestGateReceiptPath, deps);
  const blockingReasons = [];

  if (!gateReceipt) {
    blockingReasons.push('live-self-test-gate-receipt-missing');
  } else if (gateReceipt.gateStatus !== 'authoritative') {
    blockingReasons.push(
      ...(gateReceipt.blockingReasons?.length
        ? gateReceipt.blockingReasons
        : ['live-self-test-gate-not-authoritative'])
    );
  }

  if (fiducialReceipt?.receiptStatus !== 'completed') {
    blockingReasons.push('live-fiducial-receipt-missing-or-incomplete');
  }
  if (stopwatchReceipt?.receiptStatus !== 'completed') {
    blockingReasons.push('live-stopwatch-receipt-missing-or-incomplete');
  }
  if (
    timingValidationReceipt?.receiptStatus !== 'authoritative'
    || timingValidationReceipt?.validationOutcome?.authorityStatus !== 'authoritative'
  ) {
    blockingReasons.push('live-stopwatch-timing-validation-not-authoritative');
  }

  const observedWindowMilliseconds = Number(timingValidationReceipt?.observedWindowMilliseconds);
  const minimumVisibleMilliseconds = Number(
    timingValidationReceipt?.visibilityWindowSeconds?.minimumVisibleSeconds
  ) * 1000;
  const maximumVisibleMilliseconds = Number(
    timingValidationReceipt?.visibilityWindowSeconds?.maximumVisibleSeconds
  ) * 1000;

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

  const evidenceFiles = {
    gateReceipt: summarizeEvidenceFile(paths.liveSelfTestGateReceiptPath, deps),
    liveFiducialReceipt: summarizeEvidenceFile(paths.liveFiducialReceiptPath, deps),
    liveStopwatchReceipt: summarizeEvidenceFile(paths.liveStopwatchReceiptPath, deps),
    timingValidationReceipt: summarizeEvidenceFile(
      paths.liveStopwatchTimingValidationReceiptPath,
      deps
    ),
    imageDerivedStopwatchProgression: summarizeEvidenceFile(
      timingValidationReceipt?.evidencePaths?.imageDerivedStopwatchProgressionPath,
      deps
    ),
    shortPacketTimingEvidence: summarizeEvidenceFile(
      timingValidationReceipt?.evidencePaths?.shortPacketTimingEvidencePath,
      deps
    ),
    longPacketTimingEvidence: summarizeEvidenceFile(
      timingValidationReceipt?.evidencePaths?.longPacketTimingEvidencePath,
      deps
    )
  };

  if (!evidenceFiles.imageDerivedStopwatchProgression.exists) {
    blockingReasons.push('imageDerivedStopwatchProgressionPath-missing');
  }
  if (!evidenceFiles.shortPacketTimingEvidence.exists) {
    blockingReasons.push('shortPacketTimingEvidencePath-missing');
  }
  if (!evidenceFiles.longPacketTimingEvidence.exists) {
    blockingReasons.push('longPacketTimingEvidencePath-missing');
  }

  const normalizedBlockingReasons = normalizeBlockingReasons([
    ...(gateReceipt?.blockingReasons ?? []),
    ...(timingValidationReceipt?.blockingReasons ?? []),
    ...blockingReasons
  ]);
  const status = normalizedBlockingReasons.length === 0 ? 'authoritative' : 'blocked';

  return {
    status,
    gateStatus: gateReceipt?.gateStatus ?? null,
    receiptStatus: timingValidationReceipt?.receiptStatus ?? null,
    authorityStatus: timingValidationReceipt?.validationOutcome?.authorityStatus ?? null,
    observedWindowMilliseconds: Number.isFinite(observedWindowMilliseconds)
      ? observedWindowMilliseconds
      : null,
    visibilityWindowSeconds: timingValidationReceipt?.visibilityWindowSeconds ?? null,
    driftClassification: timingValidationReceipt?.validationOutcome?.driftClassification ?? null,
    jitterClassification: timingValidationReceipt?.validationOutcome?.jitterClassification ?? null,
    orderingClassification:
      timingValidationReceipt?.validationOutcome?.orderingClassification ?? null,
    reason:
      status === 'authoritative'
        ? (timingValidationReceipt?.validationOutcome?.reason
          ?? 'authoritative-same-attempt-stopwatch-timing-validation-retained')
        : normalizedBlockingReasons[0],
    blockingReasons: normalizedBlockingReasons,
    preKickoffSequence: gateReceipt?.preKickoffSequence ?? [],
    evidenceFiles
  };
}

function findStage(progressState, stageId) {
  return (Array.isArray(progressState?.stages) ? progressState.stages : []).find(
    (entry) => entry.id === stageId
  ) ?? null;
}

function summarizeStage(stage) {
  return {
    id: stage?.id ?? null,
    label: stage?.label ?? null,
    status: stage?.status ?? null,
    detail: stage?.detail ?? null,
    progressPercent: stage?.progressPercent ?? null,
    startedAt: stage?.startedAt ?? null,
    lastAdvancedAt: stage?.lastAdvancedAt ?? null
  };
}

function hasOperatorStopEvidence(readyReceipt = {}) {
  const nonAuthoritativeReasons = Array.isArray(readyReceipt.nonAuthoritativeReasons)
    ? readyReceipt.nonAuthoritativeReasons
    : [];
  const finalStopDisposition = readyReceipt.operatorControl?.finalStopDisposition ?? null;
  return {
    finalStopDisposition,
    nonAuthoritativeReasons,
    operatorStopObserved:
      finalStopDisposition === 'operator-stop-requested'
      || nonAuthoritativeReasons.some((reason) => String(reason).includes('operator-control-stop-requested'))
  };
}

function classifyStopSealVisibility(readyReceipt, progressStatePath, deps = {}) {
  const progressState = progressStatePath
    ? readJsonIfExists(progressStatePath, deps)
    : null;
  const stopEvidence = hasOperatorStopEvidence(readyReceipt);
  const reviewCaptureStage = findStage(progressState, 'review-capture-stop');
  const operatorEventRecorderStage = findStage(progressState, 'operator-event-recorder-stop');
  const cleanupStage = findStage(progressState, 'cleanup');
  const blockingReasons = [];

  if (!stopEvidence.operatorStopObserved) {
    blockingReasons.push('operator-stop-evidence-missing');
  }
  if (!progressStatePath) {
    blockingReasons.push('live-progress-state-path-missing');
  }
  if (!progressState) {
    blockingReasons.push('live-progress-state-missing');
  } else {
    if (progressState.overallStatus !== 'stopped') {
      blockingReasons.push('live-progress-overall-status-not-stopped-after-operator-stop');
    }
    if (progressState.currentPhase?.id !== 'stop-seal-complete') {
      blockingReasons.push('live-progress-final-phase-not-stop-seal-complete');
    }
    if (progressState.currentPhase?.status !== 'completed') {
      blockingReasons.push('live-progress-final-phase-not-completed');
    }
    if (!String(progressState.summary ?? '').includes('Operator stop acknowledged')) {
      blockingReasons.push('live-progress-summary-missing-operator-stop-acknowledgement');
    }
    if (
      String(progressState.summary ?? '').toLowerCase().includes('poisoned')
      || String(progressState.summary ?? '').toLowerCase().includes('failed')
    ) {
      blockingReasons.push('live-progress-collapsed-into-failure-summary');
    }
  }

  if (reviewCaptureStage?.status !== 'completed') {
    blockingReasons.push('review-capture-stop-stage-not-completed');
  }
  if (operatorEventRecorderStage?.status !== 'completed') {
    blockingReasons.push('operator-event-recorder-stop-stage-not-completed');
  }
  if (cleanupStage?.status !== 'completed') {
    blockingReasons.push('cleanup-stage-not-completed');
  }

  const cleanup = readyReceipt.supportingRuntimeCleanup ?? {};
  const reviewCaptureStop = cleanup.reviewCaptureStop ?? null;
  const operatorEventRecorderStop = cleanup.operatorEventRecorderStop ?? null;
  if (!reviewCaptureStop) {
    blockingReasons.push('review-capture-stop-receipt-missing');
  } else {
    if (reviewCaptureStop.authorityStatus !== 'authoritative') {
      blockingReasons.push('review-capture-stop-not-authoritative');
    }
    const reviewCaptureStopStatus =
      reviewCaptureStop.finalStatus ?? reviewCaptureStop.status ?? null;
    if (reviewCaptureStopStatus !== 'sealed' && reviewCaptureStopStatus !== 'completed') {
      blockingReasons.push('review-capture-stop-not-sealed');
    }
  }

  if (!operatorEventRecorderStop) {
    blockingReasons.push('operator-event-recorder-stop-receipt-missing');
  } else {
    if (operatorEventRecorderStop.authorityStatus !== 'authoritative') {
      blockingReasons.push('operator-event-recorder-stop-not-authoritative');
    }
    const operatorEventRecorderStopStatus =
      operatorEventRecorderStop.finalStatus ?? operatorEventRecorderStop.status ?? null;
    if (
      operatorEventRecorderStopStatus !== 'sealed'
      && operatorEventRecorderStopStatus !== 'completed'
    ) {
      blockingReasons.push('operator-event-recorder-stop-not-sealed');
    }
  }

  const normalizedBlockingReasons = normalizeBlockingReasons(blockingReasons);
  const status = normalizedBlockingReasons.length === 0 ? 'authoritative' : 'blocked';

  return {
    status,
    finalStopDisposition: stopEvidence.finalStopDisposition,
    nonAuthoritativeReasons: stopEvidence.nonAuthoritativeReasons,
    overallStatus: progressState?.overallStatus ?? null,
    summary: progressState?.summary ?? null,
    currentPhase: progressState?.currentPhase ?? null,
    reason:
      status === 'authoritative'
        ? 'operator-stop-path-remained-visibly-in-sealing-until-completion'
        : normalizedBlockingReasons[0],
    blockingReasons: normalizedBlockingReasons,
    stageResults: {
      reviewCaptureStop: summarizeStage(reviewCaptureStage),
      operatorEventRecorderStop: summarizeStage(operatorEventRecorderStage),
      cleanup: summarizeStage(cleanupStage)
    },
    cleanupReceipts: {
      reviewCaptureStop,
      operatorEventRecorderStop,
      seedServerTermination: cleanup.seedServerTermination ?? null
    },
    progressStatePath: progressStatePath ?? null
  };
}

function buildProofSummary(attemptId, laneAuthorityStatus, timingGate, stopSealVisibility) {
  if (timingGate.status === 'authoritative' && stopSealVisibility.status === 'authoritative') {
    return `Attempt ${attemptId} retained one authoritative same-attempt stopwatch timing gate with ${timingGate.observedWindowMilliseconds} ms visibility and one authoritative operator-stop seal visibility proof even though the lane authority status is ${laneAuthorityStatus ?? 'unknown'}.`;
  }

  return `Attempt ${attemptId} did not retain one complete stopwatch/seal proof package: timingGate=${timingGate.reason ?? timingGate.status}; stopSealVisibility=${stopSealVisibility.reason ?? stopSealVisibility.status}.`;
}

function runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof(parsedOptions = {}, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const readyReceipt = readJsonRequired(
    options.paths.readyReceiptPath,
    'VirtualBox VM guest ready-from-zero receipt',
    deps
  );
  const progressStatePath = readyReceipt.kickoff?.progressSurface?.statePath ?? null;
  const timingGate = classifyStopwatchTimingGate(options.paths, deps);
  const stopSealVisibility = classifyStopSealVisibility(
    readyReceipt,
    progressStatePath,
    deps
  );
  const proofStatus =
    timingGate.status === 'authoritative' && stopSealVisibility.status === 'authoritative'
      ? 'authoritative'
      : 'blocked';
  const proofReceipt = {
    schemaVersion: proofReceiptSchemaVersion,
    generatedAtUtc: (deps.now ?? new Date()).toISOString(),
    attemptId: readyReceipt.attemptId ?? path.basename(options.attemptOutputDirectory),
    proofStatus,
    nextAdvisedAction:
      proofStatus === 'authoritative'
        ? 'retain-proof-package'
        : 'inspect-attempt-artifacts-before-next-real-vm-attempt',
    procedure: summarizeProcedureProfile(options.procedureProfile),
    attemptOutputDirectory: options.attemptOutputDirectory,
    laneAuthorityStatus: readyReceipt.authorityStatus ?? null,
    laneReadyStatus: readyReceipt.readyStatus ?? null,
    proofSummary: buildProofSummary(
      readyReceipt.attemptId ?? path.basename(options.attemptOutputDirectory),
      readyReceipt.authorityStatus ?? null,
      timingGate,
      stopSealVisibility
    ),
    files: {
      proofReceiptPath: options.outputPath,
      readyReceiptPath: options.paths.readyReceiptPath,
      liveProgressStatePath: progressStatePath,
      liveFiducialReceiptPath: options.paths.liveFiducialReceiptPath,
      liveStopwatchReceiptPath: options.paths.liveStopwatchReceiptPath,
      liveStopwatchTimingValidationReceiptPath:
        options.paths.liveStopwatchTimingValidationReceiptPath,
      liveSelfTestGateReceiptPath: options.paths.liveSelfTestGateReceiptPath
    },
    timingGate,
    stopSealVisibility
  };
  writeJson(options.outputPath, proofReceipt, deps);
  return proofReceipt;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;
  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const receipt = runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof(parsed, deps);
  stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
}

module.exports = {
  buildStopwatchSealProofPaths,
  classifyStopwatchTimingGate,
  classifyStopSealVisibility,
  findLatestAttemptOutputDirectory,
  parseArgs,
  proofReceiptSchemaVersion,
  readyReceiptFileName,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof
};

if (require.main === module) {
  try {
    main();
  } catch (error) {
    const stderr = process.stderr;
    stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
