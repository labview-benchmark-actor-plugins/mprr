#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const consolidatorProject = path.join(
  repoRoot,
  'tools',
  'review-capture-dual-packet-consolidator',
  'ReviewCaptureDualPacketConsolidator.csproj'
);
const consolidatorAssembly = path.join(
  repoRoot,
  'tools',
  'review-capture-dual-packet-consolidator',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureDualPacketConsolidator.dll'
);
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultInputRoot = resolvePortableSelfTestSurfaceRoot('dual-packet-live-capture');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('dual-packet-post-seal-consolidation');

const {
  buildVmLiveProgressPaths,
  buildInitialVmLiveProgressState,
  setCurrentPhase,
  setOperatorAction,
  pushLiveProgressEvent,
  updateVmLiveProgressState,
  upsertStage
} = require('./vmLiveProgressState.js');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureDualPacketPostSealConsolidation.js [--input-dir <path>] [--output-dir <path>] [--state-path <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Run the governed post-seal dual-packet consolidation step, retain the consolidated TDMS artifact plus receipts, and publish consolidation phase, merge status, and ETA through the live-progress state.'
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

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function resolveLatestInputDirectory(rootDirectory = defaultInputRoot) {
  if (!fs.existsSync(rootDirectory)) {
    throw new Error(`No governed dual-packet live-capture root exists at ${rootDirectory}.`);
  }

  const directories = fs
    .readdirSync(rootDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(rootDirectory, entry.name))
    .sort();
  if (directories.length === 0) {
    throw new Error(`No governed dual-packet live-capture attempts were found under ${rootDirectory}.`);
  }

  return directories[directories.length - 1];
}

function resolveAttemptId(parsed, inputDirectory, date = new Date()) {
  if (parsed.attemptId) {
    return parsed.attemptId;
  }

  return `${path.basename(inputDirectory)}-post-seal-${timestampForPath(date)}`;
}

function resolveOutputDirectory(parsed, attemptId) {
  if (parsed.outputDirectory) {
    return parsed.outputDirectory;
  }

  return path.join(defaultOutputRoot, attemptId);
}

function buildConsolidatorExecutable(spawnImpl = spawnSync, existsImpl = fs.existsSync) {
  const result = spawnImpl('dotnet', ['build', consolidatorProject, '-nologo'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to build the dual-packet consolidator.');
  }

  if (!existsImpl(consolidatorAssembly)) {
    throw new Error(`The dual-packet consolidator build did not retain ${consolidatorAssembly}.`);
  }

  return consolidatorAssembly;
}

function estimateEtaSeconds(inputDirectory) {
  let totalBytes = 0;
  for (const fileName of ['short.tdms', 'long.tdms']) {
    const filePath = path.join(inputDirectory, fileName);
    if (fs.existsSync(filePath)) {
      totalBytes += fs.statSync(filePath).size;
    }
  }

  return Math.max(1, Math.ceil(totalBytes / 250000));
}

function buildProgressDetail(mergeStatus, etaSeconds, verificationOutcome = null) {
  const verificationSuffix =
    verificationOutcome === null ? '' : ` Verification outcome: ${verificationOutcome}.`;
  return `Merge status: ${mergeStatus}. ETA ${etaSeconds}s.${verificationSuffix}`;
}

function initializeConsolidationProgress(statePath, attemptId, outputDirectory, etaSeconds) {
  updateVmLiveProgressState(
    statePath,
    (state) => {
      state.attemptId = attemptId;
      state.laneId = 'dual-packet-post-seal-consolidation';
      state.procedureLabel = 'MPRR dual-packet post-seal consolidation';
      state.windowTitle = 'MPRR Dual-Packet Consolidation';
      state.outputDirectory = outputDirectory;
      state.summary = 'Running the governed post-seal consolidation step.';
      state.overallStatus = 'running';
      setCurrentPhase(state, {
        id: 'post-seal-consolidation',
        label: 'Post-seal consolidation',
        status: 'running',
        detail: buildProgressDetail('reading raw packet streams', etaSeconds),
        progressPercent: 92
      });
      setOperatorAction(
        state,
        'wait',
        'Wait for the post-seal consolidation step to retain the consolidated artifact and verification receipts.'
      );
      upsertStage(state, 'post-seal-consolidation', {
        label: 'Post-seal consolidation',
        status: 'running',
        detail: buildProgressDetail('reading raw packet streams', etaSeconds),
        progressPercent: 92,
        deadlineAt: new Date(Date.now() + Math.max(etaSeconds * 1000 * 4, 10000)).toISOString()
      });
      pushLiveProgressEvent(
        state,
        `Post-seal consolidation started with ETA ${etaSeconds}s.`,
        'info'
      );
      return state;
    },
    {
      initialState: buildInitialVmLiveProgressState({
        attemptId,
        laneId: 'dual-packet-post-seal-consolidation',
        procedureLabel: 'MPRR dual-packet post-seal consolidation',
        windowTitle: 'MPRR Dual-Packet Consolidation',
        outputDirectory,
        statePath
      })
    }
  );
}

function finalizeConsolidationProgress(statePath, summary) {
  updateVmLiveProgressState(statePath, (state) => {
    const verificationOutcome = summary.verificationOutcome;
    const mergeAuthorityClass = summary.mergeAuthorityClass;
    state.summary = `Post-seal consolidation completed with ${mergeAuthorityClass}.`;
    state.overallStatus =
      mergeAuthorityClass === 'failed-merge'
        ? 'failed'
        : 'completed';
    setCurrentPhase(state, {
      id: 'post-seal-consolidation',
      label: 'Post-seal consolidation',
      status: mergeAuthorityClass === 'failed-merge' ? 'failed' : 'completed',
      detail: buildProgressDetail(
        mergeAuthorityClass === 'failed-merge' ? 'failed' : 'verified',
        0,
        verificationOutcome
      ),
      progressPercent: 100
    });
    setOperatorAction(
      state,
      mergeAuthorityClass === 'authoritative-merge' ? 'complete' : 'blocked',
      mergeAuthorityClass === 'authoritative-merge'
        ? 'The post-seal consolidation receipts are authoritative and the next gate can proceed.'
        : 'Inspect the retained consolidation and verification receipts before promoting downstream work.'
    );
    upsertStage(state, 'post-seal-consolidation', {
      label: 'Post-seal consolidation',
      status: mergeAuthorityClass === 'failed-merge' ? 'failed' : 'completed',
      detail: buildProgressDetail(
        mergeAuthorityClass === 'failed-merge' ? 'failed' : 'verified',
        0,
        verificationOutcome
      ),
      progressPercent: 100,
      failureClass: mergeAuthorityClass === 'failed-merge' ? verificationOutcome : null
    });
    pushLiveProgressEvent(
      state,
      `Post-seal consolidation finished with ${mergeAuthorityClass}.`,
      mergeAuthorityClass === 'authoritative-merge' ? 'info' : 'warning'
    );
    return state;
  });
}

function finalizeConsolidationFailureProgress(statePath, errorMessage) {
  updateVmLiveProgressState(statePath, (state) => {
    state.summary = 'Post-seal consolidation failed before governed receipts were retained.';
    state.overallStatus = 'failed';
    setCurrentPhase(state, {
      id: 'post-seal-consolidation',
      label: 'Post-seal consolidation',
      status: 'failed',
      detail: `Merge status: failed. ETA 0s. Failure: ${errorMessage}`,
      progressPercent: 100
    });
    setOperatorAction(
      state,
      'blocked',
      'Inspect the retained failure output and start a fresh post-seal consolidation attempt.'
    );
    upsertStage(state, 'post-seal-consolidation', {
      label: 'Post-seal consolidation',
      status: 'failed',
      detail: `Merge status: failed. ETA 0s. Failure: ${errorMessage}`,
      progressPercent: 100,
      failureClass: 'consolidator-execution-failed'
    });
    pushLiveProgressEvent(
      state,
      `Post-seal consolidation failed before completion: ${errorMessage}`,
      'error'
    );
    return state;
  });
}

function runConsolidator(parsed, attemptId, inputDirectory, outputDirectory, deps = {}) {
  const buildConsolidatorExecutableImpl = deps.buildConsolidatorExecutableImpl ?? buildConsolidatorExecutable;
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const assembly = buildConsolidatorExecutableImpl();
  const result = spawnImpl(
    'dotnet',
    [
      assembly,
      '--input-dir',
      inputDirectory,
      '--output-dir',
      outputDirectory,
      '--attempt-id',
      attemptId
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
    throw new Error(stderr || stdout || 'Failed to run the dual-packet consolidator.');
  }

  return JSON.parse(String(result.stdout ?? '').trim());
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ? deps.parseArgsImpl(argv) : parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const inputDirectory = parsed.inputDirectory ?? resolveLatestInputDirectory();
  const attemptId = deps.resolveAttemptIdImpl
    ? deps.resolveAttemptIdImpl(parsed, inputDirectory)
    : resolveAttemptId(parsed, inputDirectory);
  const outputDirectory = deps.resolveOutputDirectoryImpl
    ? deps.resolveOutputDirectoryImpl(parsed, attemptId)
    : resolveOutputDirectory(parsed, attemptId);
  fs.mkdirSync(outputDirectory, { recursive: true });
  const statePath =
    parsed.statePath ?? buildVmLiveProgressPaths(outputDirectory).statePath;
  const etaSeconds = estimateEtaSeconds(inputDirectory);

  initializeConsolidationProgress(statePath, attemptId, outputDirectory, etaSeconds);
  let consolidationSummary;
  try {
    consolidationSummary = (deps.runConsolidatorImpl ?? runConsolidator)(
      parsed,
      attemptId,
      inputDirectory,
      outputDirectory,
      deps
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    finalizeConsolidationFailureProgress(statePath, message);
    throw error;
  }
  finalizeConsolidationProgress(statePath, consolidationSummary);

  const payload = {
    attemptId,
    inputDirectory,
    outputDirectory,
    statePath,
    ...consolidationSummary
  };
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
  buildConsolidatorExecutable,
  defaultInputRoot,
  defaultOutputRoot,
  estimateEtaSeconds,
  finalizeConsolidationFailureProgress,
  finalizeConsolidationProgress,
  getUsage,
  initializeConsolidationProgress,
  main,
  parseArgs,
  resolveAttemptId,
  resolveLatestInputDirectory,
  resolveOutputDirectory,
  runConsolidator
};
