#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  buildInitialVmLiveProgressState,
  pushLiveProgressEvent,
  setCurrentPhase,
  setOperatorAction,
  updateVmLiveProgressState,
  upsertStage
} = require('./vmLiveProgressState.js');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const exporterProject = path.join(
  repoRoot,
  'tools',
  'review-capture-real-attempt-dual-packet-exporter',
  'ReviewCaptureRealAttemptDualPacketExporter.csproj'
);
const exporterAssembly = path.join(
  repoRoot,
  'tools',
  'review-capture-real-attempt-dual-packet-exporter',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureRealAttemptDualPacketExporter.dll'
);

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureRealAttemptDualPacketExport.js --review-capture-final-receipt-path <path> --operator-event-final-receipt-path <path> [--output-dir <path>] [--attempt-id <id>] [--state-path <path>] [--json] [--help]',
    '',
    'Bridge one sealed real attempt into the governed dual-packet raw export family.'
  ].join('\n');
}

function requireValue(argv, index, flag) {
  const candidate = argv[index + 1];
  if (!candidate || candidate.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
  }

  return candidate;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    reviewCaptureFinalReceiptPath: null,
    operatorEventFinalReceiptPath: null,
    outputDirectory: null,
    attemptId: null,
    statePath: null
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
    if (current === '--review-capture-final-receipt-path') {
      parsed.reviewCaptureFinalReceiptPath = path.resolve(
        requireValue(argv, index, '--review-capture-final-receipt-path')
      );
      index += 1;
      continue;
    }
    if (current === '--operator-event-final-receipt-path') {
      parsed.operatorEventFinalReceiptPath = path.resolve(
        requireValue(argv, index, '--operator-event-final-receipt-path')
      );
      index += 1;
      continue;
    }
    if (current === '--output-dir') {
      parsed.outputDirectory = path.resolve(requireValue(argv, index, '--output-dir'));
      index += 1;
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue(argv, index, '--attempt-id');
      index += 1;
      continue;
    }
    if (current === '--state-path') {
      parsed.statePath = path.resolve(requireValue(argv, index, '--state-path'));
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested) {
    if (!parsed.reviewCaptureFinalReceiptPath) {
      throw new Error(`--review-capture-final-receipt-path is required.\n\n${getUsage()}`);
    }
    if (!parsed.operatorEventFinalReceiptPath) {
      throw new Error(`--operator-event-final-receipt-path is required.\n\n${getUsage()}`);
    }
  }

  return parsed;
}

function readJsonRequired(filePath, description) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${description} is missing at ${filePath}.`);
  }

  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function resolveOptions(parsed) {
  const reviewCaptureFinal = readJsonRequired(
    parsed.reviewCaptureFinalReceiptPath,
    'Review-capture final receipt'
  );
  const operatorEventFinal = readJsonRequired(
    parsed.operatorEventFinalReceiptPath,
    'Operator-event final receipt'
  );

  const attemptId = parsed.attemptId ?? reviewCaptureFinal.attemptId ?? operatorEventFinal.attemptId;
  if (!attemptId) {
    throw new Error('Attempt id could not be resolved from the retained final receipts.');
  }

  const outputDirectory = parsed.outputDirectory ?? reviewCaptureFinal.outputDirectory;
  if (!outputDirectory) {
    throw new Error('Output directory could not be resolved from the review-capture final receipt.');
  }

  return {
    ...parsed,
    attemptId,
    outputDirectory: path.resolve(outputDirectory)
  };
}

function buildExporterExecutable(deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const result = spawnSyncImpl('dotnet', ['build', exporterProject, '-nologo'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to build the real-attempt dual-packet exporter.');
  }

  if (!existsSyncImpl(exporterAssembly)) {
    throw new Error(`Real-attempt dual-packet exporter build did not retain ${exporterAssembly}.`);
  }

  return exporterAssembly;
}

function initializeExportProgress(statePath, attemptId, outputDirectory, deps = {}) {
  if (!statePath) {
    return;
  }

  updateVmLiveProgressState(
    statePath,
    (state) => {
      state.attemptId = attemptId;
      state.outputDirectory = outputDirectory;
      state.summary = 'Exporting the sealed attempt into the dual-packet replay artifact family.';
      setCurrentPhase(state, {
        id: 'dual-packet-export',
        label: 'Dual-packet export',
        status: 'running',
        detail: 'Writing short-packet and long-packet TDMS artifacts from the sealed review-capture attempt.',
        progressPercent: 96
      });
      upsertStage(state, 'dual-packet-export', {
        label: 'Dual-packet export',
        status: 'running',
        detail: 'Writing short-packet and long-packet TDMS artifacts from the sealed review-capture attempt.',
        progressPercent: 96
      });
      setOperatorAction(
        state,
        'wait',
        'Wait while MPRR exports the sealed attempt into the dual-packet replay artifact family.'
      );
      pushLiveProgressEvent(state, 'Dual-packet export started.', 'info');
      return state;
    },
    {
      initialState: buildInitialVmLiveProgressState({
        attemptId,
        laneId: 'review-capture-real-attempt-dual-packet-export',
        procedureLabel: 'Review-capture real-attempt dual-packet export',
        windowTitle: `MPRR Live Progress · ${attemptId}`,
        outputDirectory
      })
    },
    deps
  );
}

function finalizeExportProgress(statePath, summary, deps = {}) {
  if (!statePath) {
    return;
  }

  updateVmLiveProgressState(statePath, (state) => {
    const status = summary.authoritativeOutcome === 'authoritative' ? 'completed' : 'failed';
    state.summary =
      status === 'completed'
        ? 'Dual-packet export completed.'
        : `Dual-packet export completed as ${summary.authoritativeOutcome}.`;
    setCurrentPhase(state, {
      id: 'dual-packet-export',
      label: 'Dual-packet export',
      status,
      detail: `Short packets: ${summary.shortPacketCount}. Long packets: ${summary.longPacketCount}.`,
      progressPercent: 100
    });
    upsertStage(state, 'dual-packet-export', {
      label: 'Dual-packet export',
      status,
      detail: `Short packets: ${summary.shortPacketCount}. Long packets: ${summary.longPacketCount}.`,
      progressPercent: 100,
      failureClass:
        status === 'failed' ? 'dual-packet-export-non-authoritative' : null
    });
    pushLiveProgressEvent(
      state,
      `Dual-packet export finished with ${summary.authoritativeOutcome}.`,
      status === 'failed' ? 'error' : 'info'
    );
    return state;
  }, {}, deps);
}

function runRealAttemptDualPacketExporter(options, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const buildExporterExecutableImpl =
    deps.buildExporterExecutableImpl ?? buildExporterExecutable;
  const assemblyPath = buildExporterExecutableImpl(deps);
  const result = spawnSyncImpl(
    'dotnet',
    [
      assemblyPath,
      '--review-capture-final-receipt-path',
      options.reviewCaptureFinalReceiptPath,
      '--operator-event-final-receipt-path',
      options.operatorEventFinalReceiptPath,
      '--output-dir',
      options.outputDirectory,
      '--attempt-id',
      options.attemptId
    ],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to run the real-attempt dual-packet exporter.');
  }

  return JSON.parse(String(result.stdout ?? '').trim());
}

function runReviewCaptureRealAttemptDualPacketExport(parsed, deps = {}) {
  const options = resolveOptions(parsed);
  fs.mkdirSync(options.outputDirectory, { recursive: true });
  initializeExportProgress(options.statePath, options.attemptId, options.outputDirectory, deps);

  let summary;
  try {
    summary = (deps.runRealAttemptDualPacketExporterImpl ?? runRealAttemptDualPacketExporter)(
      options,
      deps
    );
  } catch (error) {
    if (options.statePath) {
      updateVmLiveProgressState(options.statePath, (state) => {
        state.summary = `Dual-packet export failed: ${error instanceof Error ? error.message : String(error)}`;
        setCurrentPhase(state, {
          id: 'dual-packet-export',
          label: 'Dual-packet export',
          status: 'failed',
          detail: error instanceof Error ? error.message : String(error),
          progressPercent: 100
        });
        upsertStage(state, 'dual-packet-export', {
          label: 'Dual-packet export',
          status: 'failed',
          detail: error instanceof Error ? error.message : String(error),
          progressPercent: 100,
          failureClass: 'dual-packet-export-failed'
        });
        pushLiveProgressEvent(
          state,
          `Dual-packet export failed: ${error instanceof Error ? error.message : String(error)}`,
          'error'
        );
        return state;
      }, {}, deps);
    }
    throw error;
  }

  finalizeExportProgress(options.statePath, summary, deps);
  return {
    attempted: true,
    status: 'completed',
    attemptId: options.attemptId,
    outputDirectory: options.outputDirectory,
    statePath: options.statePath,
    ...summary
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ? deps.parseArgsImpl(argv) : parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const payload = runReviewCaptureRealAttemptDualPacketExport(parsed, deps);
  (deps.stdout ?? process.stdout).write(
    `${JSON.stringify(payload, null, parsed.json ? 2 : 0)}\n`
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
  buildExporterExecutable,
  getUsage,
  initializeExportProgress,
  finalizeExportProgress,
  main,
  parseArgs,
  resolveOptions,
  runRealAttemptDualPacketExporter,
  runReviewCaptureRealAttemptDualPacketExport
};
