#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultViHistorySuiteFixtureProfilePath,
  loadFixtureProfile
} = require('./loadFixtureProfile.js');

const hostStopReceiptFileName = 'windows-host-capture-procedure-lane-stop.json';
const guestStopReceiptFileName = 'virtualbox-vm-guest-capture-procedure-lane-stop.json';
const readyReceiptFileName = 'virtualbox-vm-guest-ready-from-zero-receipt.json';
const proofReceiptSchemaVersion = 'mprr-real-attempt-streaming-consolidation-proof-receipt-v1';
const defaultProofDirectoryName = 'streaming-consolidation-proof';
const defaultProofReceiptFileName = 'real-attempt-streaming-consolidation-proof.json';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureRealAttemptStreamingConsolidationProof.js [--fixture-profile <path>] [--attempt-id <id> | --attempt-output-dir <path>] [--output-path <path>] [--json] [--help]',
    '',
    'Retain one real-attempt portability proof receipt that explains whether the raw replay boundary was preserved, whether portable replay was authoritative/non-authoritative/failed/deferred, and whether the ready-from-zero lane retained visible post-seal consolidation state.'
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
    fixtureProfilePath: defaultViHistorySuiteFixtureProfilePath,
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
    if (current === '--fixture-profile') {
      parsed.fixtureProfilePath = path.resolve(requireValue(current, argv[index + 1]));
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

function readJsonIfExists(filePath, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  if (!filePath || !existsSyncImpl(filePath)) {
    return null;
  }

  return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')).replace(/^\uFEFF/, ''));
}

function pathExists(filePath, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  return Boolean(filePath) && existsSyncImpl(filePath);
}

function summarizeEvidenceFile(filePath, deps = {}) {
  return {
    path: filePath ?? null,
    exists: pathExists(filePath, deps)
  };
}

function resolveEvidencePath(baseDirectory, candidate) {
  if (!candidate) {
    return null;
  }

  return path.isAbsolute(candidate)
    ? path.resolve(candidate)
    : path.resolve(baseDirectory, candidate);
}

function firstDefined(record, ...keys) {
  for (const key of keys) {
    if (record && Object.prototype.hasOwnProperty.call(record, key) && record[key] !== undefined) {
      return record[key];
    }
  }

  return undefined;
}

function normalizeAttemptId(attemptId) {
  return String(attemptId ?? '').trim();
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
      const receiptPaths = [
        path.join(directoryPath, hostStopReceiptFileName),
        path.join(directoryPath, guestStopReceiptFileName),
        path.join(directoryPath, readyReceiptFileName)
      ];
      const matchedReceiptPath = receiptPaths.find((candidate) => existsSyncImpl(candidate)) ?? null;
      const modifiedAtMs = matchedReceiptPath
        ? statSyncImpl(matchedReceiptPath).mtimeMs
        : statSyncImpl(directoryPath).mtimeMs;
      return {
        directoryPath,
        matchedReceiptPath,
        modifiedAtMs
      };
    })
    .filter((entry) => entry.matchedReceiptPath)
    .sort((left, right) => right.modifiedAtMs - left.modifiedAtMs);
}

function findAttemptOutputDirectoryById(fixtureProfile, attemptId, deps = {}) {
  const normalizedAttemptId = normalizeAttemptId(attemptId);
  const roots = [
    fixtureProfile.artifactRoots.vmAttemptReviewCaptureRoot,
    fixtureProfile.artifactRoots.vmGuestReadyReceiptRoot
  ];
  const candidates = roots
    .flatMap((rootDirectory) => listAttemptDirectories(rootDirectory, deps))
    .filter((entry) => path.basename(entry.directoryPath) === normalizedAttemptId)
    .sort((left, right) => right.modifiedAtMs - left.modifiedAtMs);

  if (candidates.length === 0) {
    throw new Error(
      `No retained real-attempt portability receipts were found for ${normalizedAttemptId}.`
    );
  }

  return candidates[0].directoryPath;
}

function findLatestAttemptOutputDirectory(fixtureProfile, deps = {}) {
  const roots = [
    fixtureProfile.artifactRoots.vmAttemptReviewCaptureRoot,
    fixtureProfile.artifactRoots.vmGuestReadyReceiptRoot
  ];
  const candidates = roots
    .flatMap((rootDirectory) => listAttemptDirectories(rootDirectory, deps))
    .sort((left, right) => right.modifiedAtMs - left.modifiedAtMs);

  if (candidates.length === 0) {
    throw new Error('No retained real-attempt portability receipts were found in the fixture roots.');
  }

  return candidates[0].directoryPath;
}

function buildRealAttemptStreamingConsolidationProofPaths(attemptOutputDirectory) {
  const outputDirectory = path.resolve(attemptOutputDirectory);
  const proofDirectory = path.join(outputDirectory, defaultProofDirectoryName);
  return {
    attemptOutputDirectory: outputDirectory,
    hostStopReceiptPath: path.join(outputDirectory, hostStopReceiptFileName),
    guestStopReceiptPath: path.join(outputDirectory, guestStopReceiptFileName),
    readyReceiptPath: path.join(outputDirectory, readyReceiptFileName),
    proofDirectory,
    proofReceiptPath: path.join(proofDirectory, defaultProofReceiptFileName)
  };
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const fixtureProfile = (deps.loadFixtureProfileImpl ?? loadFixtureProfile)(
    parsed.fixtureProfilePath ?? defaultViHistorySuiteFixtureProfilePath,
    deps
  );
  const attemptOutputDirectory = parsed.attemptOutputDirectory
    ? path.resolve(parsed.attemptOutputDirectory)
    : parsed.attemptId
      ? findAttemptOutputDirectoryById(fixtureProfile, parsed.attemptId, deps)
      : findLatestAttemptOutputDirectory(fixtureProfile, deps);
  const paths = buildRealAttemptStreamingConsolidationProofPaths(attemptOutputDirectory);

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    fixtureProfile,
    attemptOutputDirectory,
    outputPath: parsed.outputPath ?? paths.proofReceiptPath,
    paths
  };
}

function selectSourceLane(paths, deps = {}) {
  const candidates = [
    {
      laneId: 'windows-host-capture-stop',
      receiptPath: paths.hostStopReceiptPath
    },
    {
      laneId: 'virtualbox-vm-guest-capture-stop',
      receiptPath: paths.guestStopReceiptPath
    },
    {
      laneId: 'virtualbox-vm-guest-ready-from-zero',
      receiptPath: paths.readyReceiptPath
    }
  ];
  const selected = candidates.find((candidate) => pathExists(candidate.receiptPath, deps));
  if (!selected) {
    throw new Error(`No governed real-attempt source receipt was found under ${paths.attemptOutputDirectory}.`);
  }

  return {
    laneId: selected.laneId,
    receiptPath: selected.receiptPath,
    receipt: readJsonIfExists(selected.receiptPath, deps)
  };
}

function getRawReplaySource(laneId, receipt) {
  if (laneId === 'virtualbox-vm-guest-ready-from-zero') {
    return receipt?.supportingRuntimeCleanup?.dualPacketExport ?? null;
  }

  return receipt?.dualPacketExport ?? null;
}

function getPortableReplaySource(laneId, receipt) {
  if (laneId === 'virtualbox-vm-guest-ready-from-zero') {
    return receipt?.supportingRuntimeCleanup?.postSealConsolidation ?? null;
  }

  return receipt?.postSealConsolidation ?? null;
}

function getRawReplayRootDirectory(laneId, receipt, attemptOutputDirectory) {
  if (laneId === 'virtualbox-vm-guest-ready-from-zero') {
    return receipt?.supportingRuntimeCleanup?.reviewCaptureStop?.outputDirectory ?? null;
  }

  return receipt?.reviewCapture?.outputDirectory ?? attemptOutputDirectory;
}

function getProgressStatePath(laneId, receipt) {
  if (laneId !== 'virtualbox-vm-guest-ready-from-zero') {
    return null;
  }

  return receipt?.kickoff?.progressSurface?.statePath ?? null;
}

function getStreamRelativePath(exportReceipt, streamId, fallbackPath) {
  const streamSummaries = firstDefined(exportReceipt, 'StreamSummaries', 'streamSummaries');
  if (!Array.isArray(streamSummaries)) {
    return fallbackPath;
  }

  const match = streamSummaries.find((entry) => {
    const currentStreamId = firstDefined(entry, 'StreamId', 'streamId');
    return currentStreamId === streamId;
  });
  if (!match) {
    return fallbackPath;
  }

  return firstDefined(match, 'RelativePath', 'relativePath') ?? fallbackPath;
}

function classifyRawReplayBoundary(laneId, receipt, attemptOutputDirectory, deps = {}) {
  const source = getRawReplaySource(laneId, receipt);
  const rawReplayRootDirectory = getRawReplayRootDirectory(laneId, receipt, attemptOutputDirectory);
  const exportReceiptPath = rawReplayRootDirectory
    ? path.join(rawReplayRootDirectory, 'real-attempt-dual-packet-export-receipt.json')
    : null;
  const exportReceipt = readJsonIfExists(exportReceiptPath, deps);
  const authoritativeOutcome = source?.authoritativeOutcome
    ?? firstDefined(exportReceipt, 'AuthoritativeOutcome', 'authoritativeOutcome')
    ?? null;
  const manifestPath = resolveEvidencePath(
    rawReplayRootDirectory,
    source?.manifestPath
      ?? firstDefined(exportReceipt, 'ManifestPath', 'manifestPath')
      ?? 'dual-packet-manifest.json'
  );
  const correlationReceiptPath = resolveEvidencePath(
    rawReplayRootDirectory,
    source?.correlationReceiptPath
      ?? firstDefined(exportReceipt, 'CorrelationReceiptPath', 'correlationReceiptPath')
      ?? 'dual-packet-correlation-receipt.json'
  );
  const shortPacketAnalysisSummaryPath = resolveEvidencePath(
    rawReplayRootDirectory,
    source?.shortPacketAnalysisSummaryPath
      ?? firstDefined(exportReceipt, 'ShortPacketAnalysisSummaryPath', 'shortPacketAnalysisSummaryPath')
      ?? 'short-packet-analysis-summary.json'
  );
  const shortPacketPath = resolveEvidencePath(
    rawReplayRootDirectory,
    getStreamRelativePath(exportReceipt, 'short-packet', 'short.tdms')
  );
  const longPacketPath = resolveEvidencePath(
    rawReplayRootDirectory,
    getStreamRelativePath(exportReceipt, 'long-packet', 'long.tdms')
  );

  const requiredEvidence = [
    exportReceiptPath,
    shortPacketPath,
    longPacketPath,
    manifestPath,
    correlationReceiptPath,
    shortPacketAnalysisSummaryPath
  ];
  const missingEvidencePaths = requiredEvidence.filter((candidate) => !pathExists(candidate, deps));

  let status = 'missing';
  let reason = 'raw-replay-boundary-summary-missing';
  if (rawReplayRootDirectory && authoritativeOutcome && missingEvidencePaths.length === 0) {
    status = authoritativeOutcome === 'authoritative' ? 'authoritative' : 'non-authoritative';
    reason = `${status}-raw-replay-boundary-retained`;
  } else if (!rawReplayRootDirectory) {
    reason = 'raw-replay-output-directory-missing';
  } else if (!authoritativeOutcome) {
    reason = 'raw-replay-authority-summary-missing';
  } else if (missingEvidencePaths.length > 0) {
    reason = 'raw-replay-evidence-missing';
  }

  return {
    status,
    reason,
    rawReplayRootDirectory: rawReplayRootDirectory ? path.resolve(rawReplayRootDirectory) : null,
    authoritativeOutcome,
    exportReceiptPath,
    manifestPath,
    correlationReceiptPath,
    shortPacketAnalysisSummaryPath,
    shortPacketPath,
    longPacketPath,
    shortPacketCount: source?.shortPacketCount
      ?? firstDefined(exportReceipt, 'ShortPacketCount', 'shortPacketCount')
      ?? null,
    longPacketCount: source?.longPacketCount
      ?? firstDefined(exportReceipt, 'LongPacketCount', 'longPacketCount', 'LongPacketFrameCount')
      ?? null,
    missingEvidencePaths,
    evidence: {
      exportReceipt: summarizeEvidenceFile(exportReceiptPath, deps),
      shortPacket: summarizeEvidenceFile(shortPacketPath, deps),
      longPacket: summarizeEvidenceFile(longPacketPath, deps),
      manifest: summarizeEvidenceFile(manifestPath, deps),
      correlationReceipt: summarizeEvidenceFile(correlationReceiptPath, deps),
      shortPacketAnalysisSummary: summarizeEvidenceFile(shortPacketAnalysisSummaryPath, deps)
    }
  };
}

function classifyPortableReplay(laneId, receipt, rawReplayBoundary, deps = {}) {
  const source = getPortableReplaySource(laneId, receipt);
  if (!source) {
    return {
      status: 'missing',
      reason: 'post-seal-consolidation-summary-missing',
      portabilityOutcome: null,
      mergeAuthorityClass: null,
      verificationOutcome: null,
      consolidatedArtifactPath: null,
      consolidationReceiptPath: null,
      verificationReceiptPath: null,
      evidence: {
        consolidatedArtifact: summarizeEvidenceFile(null, deps),
        consolidationReceipt: summarizeEvidenceFile(null, deps),
        verificationReceipt: summarizeEvidenceFile(null, deps)
      }
    };
  }

  const portabilityOutcome = source.portabilityOutcome ?? source.status ?? null;
  const consolidatedArtifactPath = resolveEvidencePath(
    rawReplayBoundary.rawReplayRootDirectory,
    source.consolidatedArtifactPath
  );
  const consolidationReceiptPath = resolveEvidencePath(
    rawReplayBoundary.rawReplayRootDirectory,
    source.consolidationReceiptPath
  );
  const verificationReceiptPath = resolveEvidencePath(
    rawReplayBoundary.rawReplayRootDirectory,
    source.verificationReceiptPath
  );

  const requiredArtifactPaths = portabilityOutcome === 'authoritative' || portabilityOutcome === 'non-authoritative'
    ? [consolidatedArtifactPath, consolidationReceiptPath, verificationReceiptPath]
    : [];
  const missingEvidencePaths = requiredArtifactPaths.filter((candidate) => !pathExists(candidate, deps));

  let status = 'missing';
  let reason = source.reason ?? 'post-seal-consolidation-outcome-missing';
  if (
    ['authoritative', 'non-authoritative', 'failed', 'deferred'].includes(portabilityOutcome)
    && missingEvidencePaths.length === 0
  ) {
    status = portabilityOutcome;
    if (!source.reason) {
      reason =
        portabilityOutcome === 'authoritative'
          ? 'portable-replay-retained-authoritatively'
          : portabilityOutcome === 'non-authoritative'
            ? 'portable-replay-retained-as-non-authoritative'
            : portabilityOutcome === 'failed'
              ? 'portable-replay-failed-after-raw-boundary'
              : 'portable-replay-explicitly-deferred';
    }
  } else if (!['authoritative', 'non-authoritative', 'failed', 'deferred'].includes(portabilityOutcome)) {
    reason = 'post-seal-consolidation-outcome-missing';
  } else if (missingEvidencePaths.length > 0) {
    reason = 'portable-replay-artifacts-missing';
  }

  return {
    status,
    reason,
    portabilityOutcome,
    mergeAuthorityClass: source.mergeAuthorityClass ?? null,
    verificationOutcome: source.verificationOutcome ?? null,
    consolidatedArtifactPath,
    consolidationReceiptPath,
    verificationReceiptPath,
    missingEvidencePaths,
    evidence: {
      consolidatedArtifact: summarizeEvidenceFile(consolidatedArtifactPath, deps),
      consolidationReceipt: summarizeEvidenceFile(consolidationReceiptPath, deps),
      verificationReceipt: summarizeEvidenceFile(verificationReceiptPath, deps)
    }
  };
}

function classifyReadyLaneVisibility(laneId, receipt, portableReplay, deps = {}) {
  if (laneId !== 'virtualbox-vm-guest-ready-from-zero') {
    return {
      status: 'not-applicable',
      reason: 'shared-live-progress-surface-is-only-governed-for-ready-from-zero-cleanup',
      progressStatePath: null,
      currentPhaseId: null,
      stageStatus: null,
      stageDetail: null
    };
  }

  const progressStatePath = getProgressStatePath(laneId, receipt);
  const progressState = readJsonIfExists(progressStatePath, deps);
  if (!progressStatePath || !progressState) {
    return {
      status: 'missing',
      reason: 'ready-lane-live-progress-state-missing',
      progressStatePath: progressStatePath ?? null,
      currentPhaseId: null,
      stageStatus: null,
      stageDetail: null
    };
  }

  const stages = Array.isArray(progressState.stages) ? progressState.stages : [];
  const postSealStage = stages.find((stage) => stage?.id === 'post-seal-consolidation') ?? null;
  const currentPhaseId = progressState.currentPhase?.id ?? null;
  if (!postSealStage) {
    return {
      status: portableReplay.status === 'missing' ? 'missing' : 'missing',
      reason: 'ready-lane-post-seal-consolidation-stage-missing',
      progressStatePath,
      currentPhaseId,
      stageStatus: null,
      stageDetail: null
    };
  }
  if (postSealStage.status === 'pending' || !postSealStage.detail) {
    return {
      status: 'missing',
      reason: 'ready-lane-post-seal-consolidation-stage-incomplete',
      progressStatePath,
      currentPhaseId,
      stageStatus: postSealStage.status ?? null,
      stageDetail: postSealStage.detail ?? null
    };
  }

  return {
    status: 'authoritative',
    reason:
      currentPhaseId === 'post-seal-consolidation'
        ? 'visible-post-seal-consolidation-phase-retained'
        : 'visible-post-seal-consolidation-stage-retained-through-completion',
    progressStatePath,
    currentPhaseId,
    stageStatus: postSealStage.status ?? null,
    stageDetail: postSealStage.detail ?? null
  };
}

function runReviewCaptureRealAttemptStreamingConsolidationProof(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const sourceLane = selectSourceLane(options.paths, deps);
  const rawReplayBoundary = classifyRawReplayBoundary(
    sourceLane.laneId,
    sourceLane.receipt,
    options.attemptOutputDirectory,
    deps
  );
  const portableReplay = classifyPortableReplay(
    sourceLane.laneId,
    sourceLane.receipt,
    rawReplayBoundary,
    deps
  );
  const readyLaneVisibility = classifyReadyLaneVisibility(
    sourceLane.laneId,
    sourceLane.receipt,
    portableReplay,
    deps
  );

  const blockingReasons = [];
  if (rawReplayBoundary.status === 'missing') {
    blockingReasons.push(rawReplayBoundary.reason);
  }
  if (portableReplay.status === 'missing') {
    blockingReasons.push(portableReplay.reason);
  }
  if (readyLaneVisibility.status === 'missing') {
    blockingReasons.push(readyLaneVisibility.reason);
  }

  const proofStatus = blockingReasons.length === 0 ? 'authoritative' : 'blocked';
  const receipt = {
    schemaVersion: proofReceiptSchemaVersion,
    generatedAt: (deps.now ?? new Date()).toISOString(),
    attemptId: sourceLane.receipt?.attemptId ?? path.basename(options.attemptOutputDirectory),
    laneId: sourceLane.laneId,
    laneAuthorityStatus: sourceLane.receipt?.authorityStatus ?? null,
    attemptOutputDirectory: options.attemptOutputDirectory,
    sourceReceiptPath: sourceLane.receiptPath,
    fixtureProfilePath: options.fixtureProfile.profilePath,
    proofStatus,
    blockingReasons,
    summary:
      proofStatus === 'authoritative'
        ? `Raw replay boundary is ${rawReplayBoundary.status}; portable replay is ${portableReplay.status}; ready-lane visibility is ${readyLaneVisibility.status}.`
        : `Proof blocked: ${blockingReasons.join(', ')}.`,
    rawReplayBoundary,
    portableReplay,
    readyLaneVisibility
  };

  writeJson(options.outputPath, receipt, deps);
  return receipt;
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }

  return [
    `Real-attempt streaming-consolidation proof for ${receipt.attemptId}`,
    `lane=${receipt.laneId}`,
    `proof=${receipt.proofStatus}`,
    `raw=${receipt.rawReplayBoundary.status}`,
    `portable=${receipt.portableReplay.status}`,
    `visibility=${receipt.readyLaneVisibility.status}`
  ].join('\n');
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ? deps.parseArgsImpl(argv) : parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const receipt = (deps.runReviewCaptureRealAttemptStreamingConsolidationProofImpl
    ?? runReviewCaptureRealAttemptStreamingConsolidationProof)(parsed, deps);
  (deps.stdout ?? process.stdout).write(`${renderResult(receipt, parsed.json)}\n`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  buildRealAttemptStreamingConsolidationProofPaths,
  parseArgs,
  resolveEffectiveOptions,
  classifyRawReplayBoundary,
  classifyPortableReplay,
  classifyReadyLaneVisibility,
  runReviewCaptureRealAttemptStreamingConsolidationProof,
  renderResult,
  main
};
