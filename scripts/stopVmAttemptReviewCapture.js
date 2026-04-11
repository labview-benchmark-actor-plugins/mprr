#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { captureWindowsPrimaryMonitorReferenceScreenshot } = require('./captureWindowsPrimaryMonitorReferenceScreenshot.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { probeReviewCaptureRuntime } = require('./probeReviewCaptureRuntime.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  verifyReviewCaptureIndependentWitness,
  defaultMaxCandidateFrames
} = require('./verifyReviewCaptureIndependentWitness.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { buildEngineSummary, parseEngineSummary } = require('./reviewCaptureEngineSummary.js');

function getUsage() {
  return [
    'Usage: node scripts/stopVmAttemptReviewCapture.js --session-receipt-path <path> [--reason <text>] [--wait-ms <n>] [--json] [--help]',
    '',
    'Write the retained stop file for one detached attempt-scoped review-capture session, wait for the engine to exit, and retain one final receipt.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    sessionReceiptPath: null,
    reason: 'attempt-sealed',
    waitMs: 300000
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requireValue = (flag) => {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
      }
      index += 1;
      return value;
    };

    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--session-receipt-path') {
      parsed.sessionReceiptPath = path.resolve(requireValue('--session-receipt-path'));
      continue;
    }
    if (current === '--reason') {
      parsed.reason = requireValue('--reason');
      continue;
    }
    if (current === '--wait-ms') {
      parsed.waitMs = Number.parseInt(requireValue('--wait-ms'), 10);
      continue;
    }
    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested) {
    if (!parsed.sessionReceiptPath) {
      throw new Error(`--session-receipt-path is required.\n\n${getUsage()}`);
    }
    if (!Number.isFinite(parsed.waitMs) || parsed.waitMs < 0) {
      throw new Error(`Unsupported --wait-ms value: ${String(parsed.waitMs)}.`);
    }
  }

  return parsed;
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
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

function buildWitnessComparisonOrPending(verifyImpl, witness, candidateFramePaths, ffmpegPath, options, reason) {
  if (!witness) {
    return buildPendingWitnessComparison(null, reason);
  }

  if (!Array.isArray(candidateFramePaths) || candidateFramePaths.length === 0) {
    return buildPendingWitnessComparison(witness, reason);
  }

  return verifyImpl(
    {
      witness,
      candidateFramePaths,
      ffmpegPath
    },
    options
  );
}

function getCandidateFramesFromManifest(manifestPath, outputDirectory, selection = 'last', maxCount = defaultMaxCandidateFrames) {
  if (!manifestPath || !fs.existsSync(manifestPath)) {
    return [];
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const frames = Array.isArray(manifest.frames) ? manifest.frames : [];
  const selectedFrames = selection === 'first' ? frames.slice(0, maxCount) : frames.slice(-maxCount);
  return selectedFrames
    .map((frame) => frame?.imagePath)
    .filter(Boolean)
    .map((relativePath) => path.resolve(outputDirectory, relativePath));
}

function combineAuthorityStatuses(...statuses) {
  const filtered = statuses.filter(Boolean);
  if (filtered.includes('non-authoritative')) {
    return 'non-authoritative';
  }
  if (filtered.includes('diagnostic-only')) {
    return 'diagnostic-only';
  }
  if (filtered.every((status) => status === 'authoritative')) {
    return 'authoritative';
  }
  return 'unknown';
}

function derivePrimaryAuthorityFailureReason(finalReceipt) {
  if (finalReceipt.engineShutdownStatus && finalReceipt.engineShutdownStatus !== 'clean') {
    const suffix = finalReceipt.engineShutdownProcessState
      ? `-${String(finalReceipt.engineShutdownProcessState).toLowerCase()}`
      : '';
    return `review-capture-engine-${finalReceipt.engineShutdownStatus}${suffix}`;
  }

  if (finalReceipt.engineAuthorityStatus && finalReceipt.engineAuthorityStatus !== 'authoritative') {
    return `review-capture-${finalReceipt.engineAuthorityStatus}-frame-ledger`;
  }

  if (
    finalReceipt.calibrationOraclePreflight?.authorityStatus &&
    finalReceipt.calibrationOraclePreflight.authorityStatus !== 'authoritative'
  ) {
    const classification =
      finalReceipt.calibrationOraclePreflight.authoritativeValidation?.classification ??
      finalReceipt.calibrationOraclePreflight.validationAttempts?.[0]?.classification ??
      'unknown';
    return `review-capture-${finalReceipt.calibrationOraclePreflight.authorityStatus}-calibration-oracle-${classification}`;
  }

  return `review-capture-${finalReceipt.authorityStatus}-primary-authority`;
}

function buildPendingWitnessComparison(witness, reason) {
  return {
    authorityStatus: 'unknown',
    reason,
    minimumSsim: null,
    witnessImagePath: witness?.outputPath ?? null,
    witnessGeometry: {
      widthPixels: witness?.screenBounds?.width ?? null,
      heightPixels: witness?.screenBounds?.height ?? null
    },
    comparedFrameCount: 0,
    geometryMatchedFrameCount: 0,
    candidateComparisons: [],
    bestCandidate: null
  };
}

function deriveFinalSessionState(authorityStatus, finalReceipt) {
  if (authorityStatus === 'authoritative') {
    return {
      status: 'sealed',
      timestampKey: 'sealedAt',
      timestampValue: finalReceipt.finalizedAt
    };
  }

  return {
    status: 'poisoned',
    timestampKey: 'poisonedAt',
    timestampValue: finalReceipt.finalizedAt,
    poisonReason: derivePrimaryAuthorityFailureReason(finalReceipt)
  };
}

function stopVmAttemptReviewCapture(options) {
  const session = JSON.parse(fs.readFileSync(options.sessionReceiptPath, 'utf8'));
  if (session.finalReceiptPath && fs.existsSync(session.finalReceiptPath)) {
    return JSON.parse(fs.readFileSync(session.finalReceiptPath, 'utf8'));
  }

  const isProcessRunningImpl = options.isProcessRunningImpl ?? isProcessRunning;
  const getProcessStateImpl = options.getProcessStateImpl ?? getProcessState;
  const processWasRunningAtStopRequest = isProcessRunningImpl(session.processId, options);
  const stuckProcessGraceMs = Number.isFinite(options.stuckProcessGraceMs)
    ? Math.max(0, options.stuckProcessGraceMs)
    : 15000;

  const authoritativeHostScreenshotStop = processWasRunningAtStopRequest
    ? (options.captureAuthoritativeScreenshotImpl ?? captureWindowsPrimaryMonitorReferenceScreenshot)({
        outputPath: path.join(session.outputDirectory, 'authoritative-host-screenshot-stop.png'),
        receiptPath: path.join(session.outputDirectory, 'authoritative-host-screenshot-stop.json')
      })
    : null;

  const stopSignal = {
    requestedAt: new Date().toISOString(),
    reason: options.reason
  };
  writeJson(session.stopFilePath, stopSignal);

  const deadline = Date.now() + options.waitMs;
  let engineShutdownStatus = 'clean';
  let engineShutdownProcessState = getProcessStateImpl(session.processId, options);
  let engineShutdownObservedDState = false;
  let engineShutdownObservedDStateAfterGrace = false;
  const stopRequestedAtMs = Date.now();
  while (isProcessRunningImpl(session.processId, options) && Date.now() <= deadline) {
    engineShutdownProcessState = getProcessStateImpl(session.processId, options);
    if (engineShutdownProcessState === 'D') {
      engineShutdownObservedDState = true;
      if (Date.now() - stopRequestedAtMs >= stuckProcessGraceMs) {
        engineShutdownObservedDStateAfterGrace = true;
      }
    }
    sleepMs(250);
  }

  const processStillRunning = isProcessRunningImpl(session.processId, options);
  if (processStillRunning) {
    engineShutdownStatus = engineShutdownObservedDStateAfterGrace ? 'stuck-d-state' : 'stop-timeout';
    engineShutdownProcessState = getProcessStateImpl(session.processId, options);
  }

  const { engineSummary, engineSummarySource } = buildEngineSummary({
    stdoutLogPath: session.stdoutLogPath,
    manifestPath: session.manifestPath,
    attemptSummaryPath:
      session.expectedAttemptSummaryPath ?? path.join(session.outputDirectory, 'attempt-summary.json'),
    expectedVideoPath: session.expectedVideoPath ?? path.join(session.outputDirectory, 'review-capture.mp4')
  });
  const runtime = (options.probeRuntimeImpl ?? probeReviewCaptureRuntime)();
  const resolvedManifestPath = engineSummary?.manifestPath ?? session.manifestPath;
  const verifyIndependentWitnessImpl =
    options.verifyIndependentWitnessImpl ?? verifyReviewCaptureIndependentWitness;
  const firstCandidateFrames = getCandidateFramesFromManifest(
    resolvedManifestPath,
    session.outputDirectory,
    'first'
  );
  const lastCandidateFrames = getCandidateFramesFromManifest(
    resolvedManifestPath,
    session.outputDirectory,
    'last'
  );
  const finalizedStartWitnessComparison =
    session.independentWitnessStartComparison?.authorityStatus === 'pending' ||
    !session.independentWitnessStartComparison
      ? buildWitnessComparisonOrPending(
          verifyIndependentWitnessImpl,
          session.authoritativeHostScreenshotStart,
          firstCandidateFrames,
          runtime.linuxFfmpeg.path,
          options,
          'awaiting-sealed-first-frame-materialization'
        )
      : session.independentWitnessStartComparison;
  const independentWitnessStopComparison = authoritativeHostScreenshotStop
    ? buildWitnessComparisonOrPending(
        verifyIndependentWitnessImpl,
        authoritativeHostScreenshotStop,
        lastCandidateFrames,
        runtime.linuxFfmpeg.path,
        options,
        'awaiting-sealed-last-frame-materialization'
      )
    : buildPendingWitnessComparison(null, 'capture-process-not-running-at-stop-request');
  const stderr = fs.existsSync(session.stderrLogPath) ? fs.readFileSync(session.stderrLogPath, 'utf8').trim() : '';

  const authorityStatus =
    engineShutdownStatus === 'clean' && engineSummary
      ? combineAuthorityStatuses(
          engineSummary.authorityStatus ?? null,
          session.calibrationOraclePreflight?.authorityStatus ?? null
        )
      : 'non-authoritative';
  const secondaryWitnessAuthorityStatus = combineAuthorityStatuses(
    finalizedStartWitnessComparison.authorityStatus ?? null,
    independentWitnessStopComparison.authorityStatus ?? null
  );

  const finalReceipt = {
    schemaVersion: 'review-capture-attempt-final-v1',
    attemptId: session.attemptId,
    finalizedAt: new Date().toISOString(),
    reason: options.reason,
    sessionReceiptPath: options.sessionReceiptPath,
    processId: session.processId,
    outputDirectory: session.outputDirectory,
    manifestPath: engineSummary?.manifestPath ?? session.manifestPath,
    videoPath: engineSummary?.videoPath ?? session.expectedVideoPath ?? null,
    frameCount: engineSummary?.frameCount ?? null,
    captureMode: engineSummary?.captureMode ?? null,
    lastRelativeMilliseconds: engineSummary?.lastRelativeMilliseconds ?? null,
    authorityStatus,
    finalStatus: authorityStatus === 'authoritative' ? 'sealed' : 'poisoned',
    engineShutdownStatus,
    engineShutdownProcessState,
    engineShutdownObservedDState,
    engineShutdownObservedDStateAfterGrace,
    engineSummarySource,
    calibrationOraclePreflight: session.calibrationOraclePreflight ?? null,
    engineAuthorityStatus:
      engineShutdownStatus === 'clean' && engineSummary
        ? engineSummary.authorityStatus ?? null
        : 'non-authoritative',
    secondaryWitnessAuthorityStatus,
    authoritativeFrameCount: engineSummary?.authoritativeFrameCount ?? null,
    nonAuthoritativeFrameCount: engineSummary?.nonAuthoritativeFrameCount ?? null,
    diagnosticOnlyFrameCount: engineSummary?.diagnosticOnlyFrameCount ?? null,
    firstNonAuthoritativeFrameIndex: engineSummary?.firstNonAuthoritativeFrameIndex ?? null,
    firstDiagnosticOnlyFrameIndex: engineSummary?.firstDiagnosticOnlyFrameIndex ?? null,
    bufferTelemetry: engineSummary?.bufferTelemetry ?? null,
    authoritativeHostScreenshotStart: session.authoritativeHostScreenshotStart ?? null,
    independentWitnessStartComparison: finalizedStartWitnessComparison,
    authoritativeHostScreenshotStop,
    independentWitnessStopComparison,
    engineSummary,
    engineStopFailure:
      engineShutdownStatus === 'clean' && engineSummary
        ? null
        : {
            message:
              engineShutdownStatus !== 'clean'
                ? `Review capture engine did not exit cleanly after stop was requested.${engineSummarySource === 'retained-artifacts' ? ' Summary facts were recovered from retained attempt artifacts.' : ''} ${stderr || 'See session logs for details.'}`
                : `Review capture engine did not retain one readable JSON summary. ${stderr || 'See session logs for details.'}`,
            stderr,
            processStillRunning,
            stopFilePath: session.stopFilePath
          }
  };
  const finalSessionState = deriveFinalSessionState(authorityStatus, finalReceipt);
  writeJson(session.finalReceiptPath, finalReceipt);
  writeJson(options.sessionReceiptPath, {
    ...session,
    status: finalSessionState.status,
    [finalSessionState.timestampKey]: finalSessionState.timestampValue,
    ...(finalSessionState.poisonReason ? { poisonReason: finalSessionState.poisonReason } : {}),
    finalReceiptPath: session.finalReceiptPath
  });
  return finalReceipt;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;

  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const result = stopVmAttemptReviewCapture(parsed, deps);
  if (parsed.json) {
    stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[review-capture-attempt-stop] ${result.attemptId} -> ${result.manifestPath}${result.videoPath ? ` video=${result.videoPath}` : ''}\n`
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
  buildPendingWitnessComparison,
  combineAuthorityStatuses,
  deriveFinalSessionState,
  getProcessState,
  getUsage,
  isProcessRunning,
  getCandidateFramesFromManifest,
  main,
  parseArgs,
  parseEngineSummary,
  stopVmAttemptReviewCapture
};
