#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
  loadProcedureProfile
} = require('./loadProcedureProfile.js');
const {
  defaultSuccessorShadowDashboardProofProfilePath,
  loadSuccessorShadowDashboardProofProfile
} = require('./loadSuccessorShadowDashboardProofProfile.js');
const {
  runSuccessorShadowDashboardSynchronizedReviewSurface
} = require('./runReviewCaptureSuccessorShadowDashboardSynchronizedReviewSurface.js');

const readyReceiptFileName = 'virtualbox-vm-guest-ready-from-zero-receipt.json';
const expectedSuccessorShadowDashboardProofReceiptSchema =
  'mprr-real-vm-successor-shadow-dashboard-proof-receipt-v1';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorShadowDashboardProof.js [--procedure-profile <path>] [--profile-path <path>] [--attempt-id <id> | --attempt-output-dir <path>] [--packet-timestamp <timestamp>] [--output-path <path>] [--json] [--help]',
    '',
    'Retain one governed proof for the first sealed-only Windows workstation dashboard over successor shadow artifacts.'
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
    profilePath: defaultSuccessorShadowDashboardProofProfilePath,
    attemptId: null,
    attemptOutputDirectory: null,
    packetTimestamp: null,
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
    if (current === '--profile-path') {
      parsed.profilePath = path.resolve(requireValue(current, argv[index + 1]));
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
    if (current === '--packet-timestamp') {
      parsed.packetTimestamp = requireValue(current, argv[index + 1]);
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

function readJsonIfExists(filePath, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  if (!filePath || !existsSyncImpl(filePath)) {
    return null;
  }

  return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')).replace(/^\uFEFF/, ''));
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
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

function buildProofPaths(attemptOutputDirectory, profile, outputPath = null) {
  const normalizedAttemptOutputDirectory = path.resolve(attemptOutputDirectory);
  const defaultProofDirectory = path.join(
    normalizedAttemptOutputDirectory,
    profile.outputContract.proofDirectoryName
  );
  const proofReceiptPath = outputPath
    ? path.resolve(outputPath)
    : path.join(defaultProofDirectory, profile.outputContract.receiptFileName);
  const proofDirectory = path.dirname(proofReceiptPath);

  return {
    attemptOutputDirectory: normalizedAttemptOutputDirectory,
    readyReceiptPath: path.join(normalizedAttemptOutputDirectory, readyReceiptFileName),
    proofDirectory,
    proofReceiptPath,
    retainedProfilePath: path.join(
      proofDirectory,
      profile.outputContract.retainedProfileFileName
    ),
    characterizationPath: path.join(
      proofDirectory,
      profile.outputContract.characterizationFileName
    ),
    synchronizedReviewDirectory: path.join(
      proofDirectory,
      profile.outputContract.synchronizedReviewDirectoryName
    ),
    adoptionProofReceiptPath: path.join(
      normalizedAttemptOutputDirectory,
      profile.prerequisiteProof.proofDirectoryName,
      profile.prerequisiteProof.receiptFileName
    )
  };
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const procedureProfile = (deps.loadProcedureProfileImpl ?? loadProcedureProfile)(
    parsed.procedureProfilePath ?? defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
    deps
  );
  const proofProfile = (deps.loadSuccessorShadowDashboardProofProfileImpl
    ?? loadSuccessorShadowDashboardProofProfile)(
    parsed.profilePath ?? defaultSuccessorShadowDashboardProofProfilePath,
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
  const paths = buildProofPaths(attemptOutputDirectory, proofProfile, parsed.outputPath);

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    procedureProfile,
    proofProfile,
    attemptOutputDirectory,
    packetTimestamp: parsed.packetTimestamp,
    paths
  };
}

function buildBlockingReason(reason, details = {}) {
  return { reason, ...details };
}

function readJsonRequired(filePath, label) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function findSelectedPoint(surfaceState) {
  if (!Array.isArray(surfaceState.points)) {
    return null;
  }

  return surfaceState.points.find((point) => point.pointId === surfaceState.selectedPointId) ?? null;
}

function resolveProofArtifacts(synchronizedReceipt) {
  const shellReceiptPath = synchronizedReceipt.sourceArtifacts?.shellReceiptPath ?? null;
  const shellStatePath = synchronizedReceipt.sourceArtifacts?.shellStatePath ?? null;
  const timepointResolutionPath = synchronizedReceipt.sourceArtifacts?.timepointResolutionPath ?? null;
  const surfaceContractPath = synchronizedReceipt.surfaceArtifacts?.surfaceContractPath ?? null;
  const surfaceStatePath = synchronizedReceipt.surfaceArtifacts?.surfaceStatePath ?? null;
  const surfaceHtmlPath = synchronizedReceipt.surfaceArtifacts?.surfaceHtmlPath ?? null;

  const shellReceipt = readJsonRequired(shellReceiptPath, 'shell receipt');
  const shellState = readJsonRequired(shellStatePath, 'shell state');
  const surfaceContract = readJsonRequired(surfaceContractPath, 'surface contract');
  const surfaceState = readJsonRequired(surfaceStatePath, 'surface state');
  const timepointResolution = readJsonRequired(timepointResolutionPath, 'timepoint resolution');
  const selectedPoint = findSelectedPoint(surfaceState);

  return {
    shellReceiptPath,
    shellStatePath,
    timepointResolutionPath,
    surfaceContractPath,
    surfaceStatePath,
    surfaceHtmlPath,
    shellReceipt,
    shellState,
    surfaceContract,
    surfaceState,
    timepointResolution,
    selectedPoint
  };
}

function evaluateProofBoundary(options, evidence, synchronizedReceipt, synchronizedArtifacts) {
  const { proofProfile, attemptOutputDirectory } = options;
  const blockingReasons = [];

  if (!evidence.readyReceipt) {
    blockingReasons.push(buildBlockingReason('ready-receipt-missing'));
  }

  if (!evidence.adoptionProofReceipt) {
    blockingReasons.push(buildBlockingReason('dashboard-prerequisite-adoption-proof-missing'));
  } else {
    if (evidence.adoptionProofReceipt.status !== 'authoritative') {
      blockingReasons.push(
        buildBlockingReason('dashboard-prerequisite-adoption-proof-non-authoritative', {
          status: evidence.adoptionProofReceipt.status ?? null
        })
      );
    }
    if (
      !Array.isArray(evidence.adoptionProofReceipt.governingRequirements)
      || !evidence.adoptionProofReceipt.governingRequirements.includes(
        proofProfile.sourceRequirements.requiredAdoptionProofRequirement
      )
    ) {
      blockingReasons.push(
        buildBlockingReason('dashboard-prerequisite-adoption-proof-requirement-missing')
      );
    }
  }

  if (!synchronizedReceipt) {
    blockingReasons.push(buildBlockingReason('dashboard-synchronized-review-receipt-missing'));
    return blockingReasons;
  }

  if (synchronizedReceipt.authoritativeOutcome !== 'authoritative') {
    blockingReasons.push(
      buildBlockingReason('dashboard-synchronized-review-non-authoritative', {
        authoritativeOutcome: synchronizedReceipt.authoritativeOutcome ?? null
      })
    );
  }
  if (
    !Array.isArray(synchronizedReceipt.governingRequirements)
    || !synchronizedReceipt.governingRequirements.includes(
      proofProfile.sourceRequirements.requiredSynchronizedReviewRequirement
    )
  ) {
    blockingReasons.push(
      buildBlockingReason('dashboard-synchronized-review-requirement-missing')
    );
  }
  if (
    synchronizedReceipt.artifactRoot?.kind
    !== proofProfile.contractExpectations.requiredArtifactRootKind
  ) {
    blockingReasons.push(
      buildBlockingReason('dashboard-artifact-root-kind-mismatch', {
        actualArtifactRootKind: synchronizedReceipt.artifactRoot?.kind ?? null
      })
    );
  }
  if (path.resolve(synchronizedReceipt.artifactRoot?.path ?? '') !== attemptOutputDirectory) {
    blockingReasons.push(
      buildBlockingReason('dashboard-artifact-root-path-mismatch', {
        actualArtifactRootPath: synchronizedReceipt.artifactRoot?.path ?? null
      })
    );
  }

  if (
    synchronizedArtifacts.shellState?.readOnlyBoundary?.reviewMode
    !== proofProfile.contractExpectations.requiredReviewMode
  ) {
    blockingReasons.push(
      buildBlockingReason('dashboard-review-mode-mismatch', {
        actualReviewMode: synchronizedArtifacts.shellState?.readOnlyBoundary?.reviewMode ?? null
      })
    );
  }
  if (
    synchronizedArtifacts.shellState?.readOnlyBoundary?.consumerMode
    !== proofProfile.contractExpectations.requiredConsumerMode
  ) {
    blockingReasons.push(
      buildBlockingReason('dashboard-consumer-mode-mismatch', {
        actualConsumerMode: synchronizedArtifacts.shellState?.readOnlyBoundary?.consumerMode ?? null
      })
    );
  }
  if (
    synchronizedArtifacts.surfaceContract?.surfaceBoundary?.consumerMode
    !== proofProfile.contractExpectations.requiredConsumerMode
  ) {
    blockingReasons.push(
      buildBlockingReason('dashboard-surface-consumer-mode-mismatch', {
        actualConsumerMode:
          synchronizedArtifacts.surfaceContract?.surfaceBoundary?.consumerMode ?? null
      })
    );
  }
  if (
    proofProfile.contractExpectations.requireReadOnlyBoundary
    && (
      synchronizedArtifacts.shellState?.readOnlyBoundary?.mutatesRetainedAttemptArtifactsInPlace
      !== false
      || synchronizedArtifacts.surfaceContract?.surfaceBoundary?.mutatesRetainedAttemptArtifactsInPlace
      !== false
    )
  ) {
    blockingReasons.push(buildBlockingReason('dashboard-read-only-boundary-violated'));
  }

  if (
    synchronizedArtifacts.shellState?.authorityPresentation?.authoritativeAttemptClassification
    !== proofProfile.contractExpectations.requiredAuthorityFloorClassification
  ) {
    blockingReasons.push(
      buildBlockingReason('dashboard-authority-floor-classification-mismatch', {
        actualClassification:
          synchronizedArtifacts.shellState?.authorityPresentation?.authoritativeAttemptClassification
          ?? null
      })
    );
  }
  if (
    proofProfile.contractExpectations.requireShadowPromotionDisabled
    && synchronizedArtifacts.shellState?.authorityPresentation?.shadowPromotionAllowed !== false
  ) {
    blockingReasons.push(buildBlockingReason('dashboard-shadow-promotion-not-disabled'));
  }

  const selectedPoint = synchronizedArtifacts.selectedPoint;
  if (!selectedPoint) {
    blockingReasons.push(buildBlockingReason('dashboard-selected-point-missing'));
  } else if (proofProfile.contractExpectations.requireSynchronizedGraphAndImageEvidence) {
    const hasGraphValue = typeof selectedPoint.metricValue === 'number';
    const hasPacketTimestamp = typeof selectedPoint.selectedPacketTimestamp === 'string';
    const hasBenchmarkTimestamp = typeof selectedPoint.benchmarkPacketTimestamp === 'string';
    const hasPacketImage = pathExists(selectedPoint.packetDerivedImagePath);
    const hasScreenshotFallback = pathExists(selectedPoint.screenshotFallbackPath);
    const sameSegment = selectedPoint.sameSegment === true;

    if (!hasGraphValue || !hasPacketTimestamp || !hasBenchmarkTimestamp || !hasPacketImage || !hasScreenshotFallback || !sameSegment) {
      blockingReasons.push(
        buildBlockingReason('dashboard-synchronized-graph-image-evidence-missing', {
          hasGraphValue,
          hasPacketTimestamp,
          hasBenchmarkTimestamp,
          hasPacketImage,
          hasScreenshotFallback,
          sameSegment
        })
      );
    }
  }

  return blockingReasons;
}

function buildCharacterization(options, synchronizedReceipt, synchronizedArtifacts) {
  const selectedPoint = synchronizedArtifacts.selectedPoint;
  return {
    attemptOutputDirectory: options.attemptOutputDirectory,
    selectedPacketTimestamp:
      synchronizedReceipt?.synchronizedSurface?.selectedPacketTimestamp
      ?? selectedPoint?.selectedPacketTimestamp
      ?? null,
    selectedSegmentId:
      synchronizedReceipt?.synchronizedSurface?.selectedSegmentId
      ?? selectedPoint?.segmentId
      ?? null,
    synchronizedPointCount: synchronizedReceipt?.synchronizedSurface?.synchronizedPointCount ?? 0,
    dashboardBoundary: {
      reviewMode: synchronizedArtifacts.shellState?.readOnlyBoundary?.reviewMode ?? null,
      consumerMode: synchronizedArtifacts.shellState?.readOnlyBoundary?.consumerMode ?? null,
      mutatesRetainedAttemptArtifactsInPlace:
        synchronizedArtifacts.shellState?.readOnlyBoundary?.mutatesRetainedAttemptArtifactsInPlace
        ?? null
    },
    authorityPresentation: synchronizedArtifacts.shellState?.authorityPresentation ?? null
  };
}

function runSuccessorShadowDashboardProof(parsed, deps = {}) {
  const options = resolveEffectiveOptions(parsed, deps);
  const { proofProfile, paths, attemptOutputDirectory, packetTimestamp } = options;

  const readyReceipt = readJsonIfExists(paths.readyReceiptPath, deps);
  const adoptionProofReceipt = readJsonIfExists(paths.adoptionProofReceiptPath, deps);

  let synchronizedReceipt = null;
  let synchronizedArtifacts = null;
  let blockingReasons = [];

  if (readyReceipt && adoptionProofReceipt?.status === 'authoritative') {
    try {
      synchronizedReceipt = runSuccessorShadowDashboardSynchronizedReviewSurface({
        artifactRoot: attemptOutputDirectory,
        packetTimestamp,
        outputDir: paths.synchronizedReviewDirectory
      });
      synchronizedArtifacts = resolveProofArtifacts(synchronizedReceipt);
    } catch (error) {
      blockingReasons.push(
        buildBlockingReason('dashboard-synchronized-review-failed', {
          message: error.message
        })
      );
    }
  }

  blockingReasons = blockingReasons.concat(
    evaluateProofBoundary(
      options,
      { readyReceipt, adoptionProofReceipt },
      synchronizedReceipt,
      synchronizedArtifacts ?? {}
    )
  );

  const characterization = synchronizedArtifacts
    ? buildCharacterization(options, synchronizedReceipt, synchronizedArtifacts)
    : null;
  if (characterization) {
    writeJson(paths.characterizationPath, characterization, deps);
  }

  writeJson(paths.retainedProfilePath, proofProfile, deps);

  const proofBoundary = synchronizedArtifacts
    ? {
        realAttemptDatasetConsumedReadOnly:
          synchronizedArtifacts.shellState?.readOnlyBoundary?.mutatesRetainedAttemptArtifactsInPlace
          === false,
        explicitAuthorityFloorClassification:
          synchronizedArtifacts.shellState?.authorityPresentation?.authoritativeAttemptClassification
          === proofProfile.contractExpectations.requiredAuthorityFloorClassification,
        synchronizedGraphAndImageEvidence:
          Boolean(synchronizedArtifacts.selectedPoint)
          && typeof synchronizedArtifacts.selectedPoint.metricValue === 'number'
          && pathExists(synchronizedArtifacts.selectedPoint.packetDerivedImagePath, deps)
          && pathExists(synchronizedArtifacts.selectedPoint.screenshotFallbackPath, deps)
          && synchronizedArtifacts.selectedPoint.sameSegment === true,
        sealedOnlyConsumerBoundary:
          synchronizedArtifacts.shellState?.readOnlyBoundary?.consumerMode
          === proofProfile.contractExpectations.requiredConsumerMode
      }
    : {
        realAttemptDatasetConsumedReadOnly: false,
        explicitAuthorityFloorClassification: false,
        synchronizedGraphAndImageEvidence: false,
        sealedOnlyConsumerBoundary: false
      };

  const receipt = {
    schemaVersion: expectedSuccessorShadowDashboardProofReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    status: blockingReasons.length === 0 ? 'authoritative' : 'blocked',
    attemptOutputDirectory,
    attemptId: readyReceipt?.attemptId ?? path.basename(attemptOutputDirectory),
    governingRequirements: ['MPRR-REQ-176'],
    governingAdrs: proofProfile.sourceRequirements.requiredAdrs,
    message:
      blockingReasons.length === 0
        ? 'Real successor shadow dashboard proof is authoritative.'
        : 'Real successor shadow dashboard proof is blocked.',
    retainedProfilePath: paths.retainedProfilePath,
    characterizationPath: characterization ? paths.characterizationPath : null,
    blockingReasons,
    evidence: {
      readyReceipt: summarizeEvidenceFile(paths.readyReceiptPath, deps),
      adoptionProofReceipt: summarizeEvidenceFile(paths.adoptionProofReceiptPath, deps),
      synchronizedReviewReceipt: summarizeEvidenceFile(
        path.join(
          paths.synchronizedReviewDirectory,
          'successor-shadow-dashboard-synchronized-review-receipt.json'
        ),
        deps
      ),
      synchronizedReviewState: summarizeEvidenceFile(
        synchronizedArtifacts?.surfaceStatePath ?? null,
        deps
      ),
      synchronizedReviewContract: summarizeEvidenceFile(
        synchronizedArtifacts?.surfaceContractPath ?? null,
        deps
      ),
      synchronizedReviewHtml: summarizeEvidenceFile(
        synchronizedArtifacts?.surfaceHtmlPath ?? null,
        deps
      ),
      shellReceipt: summarizeEvidenceFile(synchronizedArtifacts?.shellReceiptPath ?? null, deps),
      shellState: summarizeEvidenceFile(synchronizedArtifacts?.shellStatePath ?? null, deps),
      timepointResolution: summarizeEvidenceFile(
        synchronizedArtifacts?.timepointResolutionPath ?? null,
        deps
      )
    },
    proofBoundary,
    synchronizedSelection: synchronizedArtifacts?.selectedPoint
      ? {
          pointId: synchronizedArtifacts.selectedPoint.pointId,
          segmentId: synchronizedArtifacts.selectedPoint.segmentId,
          selectedPacketTimestamp: synchronizedArtifacts.selectedPoint.selectedPacketTimestamp,
          benchmarkPacketTimestamp:
            synchronizedArtifacts.selectedPoint.benchmarkPacketTimestamp,
          graphMetricField: synchronizedReceipt?.synchronizedSurface?.graphMetricField ?? null
        }
      : null
  };

  writeJson(paths.proofReceiptPath, receipt, deps);
  return {
    ...receipt,
    receiptPath: paths.proofReceiptPath
  };
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = runSuccessorShadowDashboardProof(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor shadow dashboard proof at ${receipt.receiptPath}\n`
      );
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  expectedSuccessorShadowDashboardProofReceiptSchema,
  parseArgs,
  runSuccessorShadowDashboardProof
};
