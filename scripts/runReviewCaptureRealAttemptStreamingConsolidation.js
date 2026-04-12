#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  buildConsolidatorExecutable,
  runConsolidator
} = require('./runReviewCaptureDualPacketPostSealConsolidation.js');
const {
  buildInitialVmLiveProgressState,
  pushLiveProgressEvent,
  setCurrentPhase,
  setOperatorAction,
  updateVmLiveProgressState,
  upsertStage
} = require('./vmLiveProgressState.js');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureRealAttemptStreamingConsolidation.js --input-dir <path> [--output-dir <path>] [--state-path <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Run the governed real-attempt streaming consolidation step over one retained raw replay family.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    inputDirectory: null,
    outputDirectory: null,
    statePath: null,
    attemptId: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requireValue = (flag) => {
      const candidate = argv[index + 1];
      if (!candidate || candidate.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
      }

      index += 1;
      return candidate;
    };

    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--input-dir') {
      parsed.inputDirectory = path.resolve(requireValue('--input-dir'));
      continue;
    }
    if (current === '--output-dir') {
      parsed.outputDirectory = path.resolve(requireValue('--output-dir'));
      continue;
    }
    if (current === '--state-path') {
      parsed.statePath = path.resolve(requireValue('--state-path'));
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue('--attempt-id');
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested && !parsed.inputDirectory) {
    throw new Error(`--input-dir is required.\n\n${getUsage()}`);
  }

  return parsed;
}

function resolveAttemptId(parsed) {
  if (parsed.attemptId) {
    return parsed.attemptId;
  }

  const manifestPath = path.join(parsed.inputDirectory, 'dual-packet-manifest.json');
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
    if (manifest.attemptId) {
      return String(manifest.attemptId);
    }
  }

  return path.basename(parsed.inputDirectory);
}

function resolveOutputDirectory(parsed) {
  return parsed.outputDirectory ?? parsed.inputDirectory;
}

function estimateEtaSeconds(inputDirectory) {
  let totalBytes = 0;
  for (const fileName of ['short.tdms', 'long.tdms']) {
    const filePath = path.join(inputDirectory, fileName);
    if (!fs.existsSync(filePath)) {
      continue;
    }
    totalBytes += fs.statSync(filePath).size;
  }

  return Math.max(1, Math.ceil(totalBytes / 250000));
}

function buildProgressDetail(status, etaSeconds, portabilityOutcome = null) {
  const portabilitySuffix =
    portabilityOutcome === null ? '' : ` Portability outcome: ${portabilityOutcome}.`;
  return `Merge status: ${status}. ETA ${etaSeconds}s.${portabilitySuffix}`;
}

function classifyPortabilityOutcome(summary) {
  switch (summary?.mergeAuthorityClass) {
    case 'authoritative-merge':
      return 'authoritative';
    case 'non-authoritative-merge':
      return 'non-authoritative';
    case 'failed-merge':
      return 'failed';
    default:
      return 'failed';
  }
}

function initializeProgress(statePath, attemptId, outputDirectory, etaSeconds, deps = {}) {
  if (!statePath) {
    return;
  }

  updateVmLiveProgressState(
    statePath,
    (state) => {
      state.attemptId = attemptId;
      state.outputDirectory = outputDirectory;
      state.summary = 'Running real-attempt streaming post-seal consolidation for portable replay.';
      setCurrentPhase(state, {
        id: 'post-seal-consolidation',
        label: 'Post-seal consolidation',
        status: 'running',
        detail: buildProgressDetail('reading raw packet streams', etaSeconds),
        progressPercent: 97
      });
      upsertStage(state, 'post-seal-consolidation', {
        label: 'Post-seal consolidation',
        status: 'running',
        detail: buildProgressDetail('reading raw packet streams', etaSeconds),
        progressPercent: 97,
        deadlineAt: new Date(Date.now() + Math.max(etaSeconds * 1000 * 4, 10000)).toISOString()
      });
      setOperatorAction(
        state,
        'wait',
        'Wait while MPRR verifies the raw replay family and writes the portable consolidated artifact.'
      );
      pushLiveProgressEvent(state, `Real-attempt streaming consolidation started with ETA ${etaSeconds}s.`, 'info');
      return state;
    },
    {
      initialState: buildInitialVmLiveProgressState({
        attemptId,
        laneId: 'review-capture-real-attempt-streaming-consolidation',
        procedureLabel: 'Review-capture real-attempt streaming consolidation',
        windowTitle: `MPRR Live Progress · ${attemptId}`,
        outputDirectory
      })
    },
    deps
  );
}

function finalizeProgress(statePath, summary, deps = {}) {
  if (!statePath) {
    return;
  }

  const portabilityOutcome = classifyPortabilityOutcome(summary);
  const stageStatus = portabilityOutcome === 'failed' ? 'failed' : 'completed';
  updateVmLiveProgressState(statePath, (state) => {
    state.summary =
      portabilityOutcome === 'authoritative'
        ? 'Streaming post-seal consolidation completed with authoritative portable replay.'
        : portabilityOutcome === 'non-authoritative'
          ? 'Streaming post-seal consolidation completed with non-authoritative portable replay.'
          : 'Streaming post-seal consolidation failed before portable replay became authoritative.';
    setCurrentPhase(state, {
      id: 'post-seal-consolidation',
      label: 'Post-seal consolidation',
      status: stageStatus,
      detail: buildProgressDetail(
        portabilityOutcome === 'failed' ? 'failed' : 'verified',
        0,
        portabilityOutcome
      ),
      progressPercent: 100
    });
    upsertStage(state, 'post-seal-consolidation', {
      label: 'Post-seal consolidation',
      status: stageStatus,
      detail: buildProgressDetail(
        portabilityOutcome === 'failed' ? 'failed' : 'verified',
        0,
        portabilityOutcome
      ),
      progressPercent: 100,
      failureClass: portabilityOutcome === 'failed' ? 'streaming-consolidation-failed' : null
    });
    pushLiveProgressEvent(
      state,
      `Real-attempt streaming consolidation finished with ${summary.mergeAuthorityClass}.`,
      portabilityOutcome === 'authoritative' ? 'info' : 'warning'
    );
    return state;
  }, {}, deps);
}

function finalizeFailureProgress(statePath, errorMessage, deps = {}) {
  if (!statePath) {
    return;
  }

  updateVmLiveProgressState(statePath, (state) => {
    state.summary = `Streaming post-seal consolidation failed: ${errorMessage}`;
    setCurrentPhase(state, {
      id: 'post-seal-consolidation',
      label: 'Post-seal consolidation',
      status: 'failed',
      detail: `Merge status: failed. ETA 0s. Failure: ${errorMessage}`,
      progressPercent: 100
    });
    upsertStage(state, 'post-seal-consolidation', {
      label: 'Post-seal consolidation',
      status: 'failed',
      detail: `Merge status: failed. ETA 0s. Failure: ${errorMessage}`,
      progressPercent: 100,
      failureClass: 'streaming-consolidation-execution-failed'
    });
    pushLiveProgressEvent(
      state,
      `Real-attempt streaming consolidation failed: ${errorMessage}`,
      'error'
    );
    return state;
  }, {}, deps);
}

function finalizeDeferredProgress(statePath, reason, deps = {}) {
  if (!statePath) {
    return;
  }

  updateVmLiveProgressState(statePath, (state) => {
    state.summary =
      'Streaming post-seal consolidation was deferred. The raw replay family remains the minimum replay boundary.';
    setCurrentPhase(state, {
      id: 'post-seal-consolidation',
      label: 'Post-seal consolidation',
      status: 'completed',
      detail: buildProgressDetail('deferred', 0, 'deferred'),
      progressPercent: 100
    });
    upsertStage(state, 'post-seal-consolidation', {
      label: 'Post-seal consolidation',
      status: 'completed',
      detail: `Merge status: deferred. ETA 0s. Reason: ${reason}. Portability outcome: deferred.`,
      progressPercent: 100
    });
    pushLiveProgressEvent(
      state,
      `Real-attempt streaming consolidation deferred: ${reason}`,
      'warning'
    );
    return state;
  }, {}, deps);
}

function buildDeferredPortabilityResult(options, reason, deps = {}) {
  finalizeDeferredProgress(options.statePath ?? null, reason, deps);
  return {
    attempted: false,
    status: 'deferred',
    attemptId: options.attemptId,
    inputDirectory: options.inputDirectory,
    outputDirectory: options.outputDirectory,
    statePath: options.statePath ?? null,
    portabilityOutcome: 'deferred',
    reason,
    mergeAuthorityClass: 'deferred-portability',
    verificationOutcome: 'deferred',
    consolidatedArtifactPath: null,
    consolidationReceiptPath: null,
    verificationReceiptPath: null
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ? deps.parseArgsImpl(argv) : parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const attemptId = deps.resolveAttemptIdImpl ? deps.resolveAttemptIdImpl(parsed) : resolveAttemptId(parsed);
  const outputDirectory = deps.resolveOutputDirectoryImpl
    ? deps.resolveOutputDirectoryImpl(parsed)
    : resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const payload = (deps.runReviewCaptureRealAttemptStreamingConsolidationImpl
    ?? runReviewCaptureRealAttemptStreamingConsolidation)(
    {
      ...parsed,
      attemptId,
      outputDirectory
    },
    deps
  );

  (deps.stdout ?? process.stdout).write(`${JSON.stringify(payload, null, parsed.json ? 2 : 0)}\n`);
}

function runReviewCaptureRealAttemptStreamingConsolidation(parsed, deps = {}) {
  const attemptId = parsed.attemptId ?? resolveAttemptId(parsed);
  const outputDirectory = parsed.outputDirectory ?? resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const etaSeconds = estimateEtaSeconds(parsed.inputDirectory);
  initializeProgress(parsed.statePath ?? null, attemptId, outputDirectory, etaSeconds, deps);

  let summary;
  try {
    summary = (deps.runConsolidatorImpl ?? runConsolidator)(
      parsed,
      attemptId,
      parsed.inputDirectory,
      outputDirectory,
      {
        buildConsolidatorExecutableImpl: deps.buildConsolidatorExecutableImpl ?? buildConsolidatorExecutable,
        spawnImpl: deps.spawnImpl
      }
    );
  } catch (error) {
    finalizeFailureProgress(
      parsed.statePath ?? null,
      error instanceof Error ? error.message : String(error),
      deps
    );
    throw error;
  }

  finalizeProgress(parsed.statePath ?? null, summary, deps);

  return {
    attempted: true,
    status: 'completed',
    attemptId,
    inputDirectory: parsed.inputDirectory,
    outputDirectory,
    statePath: parsed.statePath ?? null,
    portabilityOutcome: classifyPortabilityOutcome(summary),
    reason: null,
    ...summary
  };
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
  buildDeferredPortabilityResult,
  buildProgressDetail,
  classifyPortabilityOutcome,
  estimateEtaSeconds,
  finalizeDeferredProgress,
  finalizeFailureProgress,
  finalizeProgress,
  getUsage,
  initializeProgress,
  main,
  parseArgs,
  resolveAttemptId,
  resolveOutputDirectory,
  runReviewCaptureRealAttemptStreamingConsolidation
};
