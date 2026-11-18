#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
  loadProcedureProfile
} = require('./loadProcedureProfile.js');
const {
  defaultSuccessorShadowLiveTailDashboardProofProfilePath,
  loadSuccessorShadowLiveTailDashboardProofProfile
} = require('./loadSuccessorShadowLiveTailDashboardProofProfile.js');
const {
  runSuccessorShadowLiveTailLagGate
} = require('./runReviewCaptureSuccessorShadowLiveTailLagGate.js');

const readyReceiptFileName = 'virtualbox-vm-guest-ready-from-zero-receipt.json';
const expectedReadyReceiptSchema = 'virtualbox-vm-guest-ready-from-zero-procedure-lane-v1';
const expectedSuccessorShadowLiveTailDashboardProofReceiptSchema =
  'mprr-real-vm-successor-shadow-live-tail-dashboard-proof-receipt-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('successor-shadow-live-tail-dashboard-proof');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorShadowLiveTailDashboardProof.js'
      + ' [--procedure-profile <path>] [--profile-path <path>]'
      + ' [--artifact-root <path> | --attempt-id <id> | --attempt-output-dir <path>]'
      + ' [--output-dir <path>] [--json] [--help]',
    '',
    'Retain one governed proof for the first advisory live-tail successor shadow dashboard package on the Windows workstation.'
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
    profilePath: defaultSuccessorShadowLiveTailDashboardProofProfilePath,
    artifactRoot: null,
    attemptId: null,
    attemptOutputDirectory: null,
    outputDir: null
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
    if (current === '--artifact-root') {
      parsed.artifactRoot = path.resolve(requireValue(current, argv[index + 1]));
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
    if (current === '--output-dir') {
      parsed.outputDir = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJsonIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return null;
  }

  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function pathExists(filePath) {
  return Boolean(filePath) && fs.existsSync(filePath);
}

function listAttemptDirectories(rootDirectory) {
  if (!rootDirectory || !fs.existsSync(rootDirectory)) {
    return [];
  }

  return fs.readdirSync(rootDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const directoryPath = path.join(rootDirectory, entry.name);
      const receiptPath = path.join(directoryPath, readyReceiptFileName);
      const modifiedAtMs = fs.existsSync(receiptPath)
        ? fs.statSync(receiptPath).mtimeMs
        : fs.statSync(directoryPath).mtimeMs;
      return {
        directoryPath,
        receiptPath,
        hasReceipt: fs.existsSync(receiptPath),
        modifiedAtMs
      };
    })
    .filter((entry) => entry.hasReceipt)
    .sort((left, right) => right.modifiedAtMs - left.modifiedAtMs);
}

function findLatestAttemptOutputDirectory(rootDirectory) {
  const candidates = listAttemptDirectories(rootDirectory);
  if (candidates.length === 0) {
    throw new Error(
      `No retained ready-from-zero attempt receipts were found under ${rootDirectory}.`
    );
  }

  return candidates[0].directoryPath;
}

function resolveArtifactRoot(parsed, procedureProfile) {
  if (parsed.artifactRoot) {
    return parsed.artifactRoot;
  }
  if (parsed.attemptOutputDirectory) {
    return parsed.attemptOutputDirectory;
  }

  const outputRoot = procedureProfile.fixtureArtifactRoots?.vmGuestReadyReceiptRoot;
  if (!outputRoot) {
    throw new Error('Procedure profile is missing fixtureArtifactRoots.vmGuestReadyReceiptRoot.');
  }

  if (parsed.attemptId) {
    return path.join(outputRoot, parsed.attemptId);
  }

  return findLatestAttemptOutputDirectory(outputRoot);
}

function resolveOutputDirectory(parsed) {
  if (parsed.outputDir) {
    return parsed.outputDir;
  }

  return path.join(
    defaultOutputRoot,
    `successor-shadow-live-tail-dashboard-proof-${timestampForPath()}`
  );
}

function buildBlockingReason(reason, details = {}) {
  return { reason, ...details };
}

function findSelectedPoint(shellState) {
  if (!Array.isArray(shellState?.points)) {
    return null;
  }

  return shellState.points.find((point) => point.streamPointId === shellState.selectedPointId)
    ?? shellState.points[shellState.points.length - 1]
    ?? null;
}

function resolveReadyReceiptPath(lagGateReceipt) {
  if (lagGateReceipt?.artifactRoot?.kind !== 'attempt-output-directory') {
    return null;
  }
  if (typeof lagGateReceipt.artifactRoot.path !== 'string' || !lagGateReceipt.artifactRoot.path) {
    return null;
  }

  return path.join(path.resolve(lagGateReceipt.artifactRoot.path), readyReceiptFileName);
}

function isRetainedReadyReceipt(readyReceipt) {
  return Boolean(readyReceipt)
    && typeof readyReceipt === 'object'
    && !Array.isArray(readyReceipt)
    && readyReceipt.schemaVersion === expectedReadyReceiptSchema
    && typeof readyReceipt.attemptId === 'string'
    && readyReceipt.attemptId.trim().length > 0;
}

function evaluateBoundary(
  profile,
  lagGateReceipt,
  lagGateState,
  shellReceipt,
  shellState,
  readyReceipt
) {
  const blockingReasons = [];
  const allowedArtifactRootKinds = new Set(profile.contractExpectations.allowedArtifactRootKinds);
  const allowedLiveTailModes = new Set(
    profile.contractExpectations.allowedLiveTailModeClassifications
  );

  // MPRR-REQ-181 requires evidence from one retained ready-from-zero attempt, independent of the profile allow-list.
  if (!isRetainedReadyReceipt(readyReceipt)) {
    blockingReasons.push(
      buildBlockingReason('ready-receipt-missing', {
        actualArtifactRootKind: lagGateReceipt.artifactRoot?.kind ?? null
      })
    );
  }

  if (lagGateReceipt.authoritativeOutcome !== 'authoritative') {
    blockingReasons.push(
      buildBlockingReason('live-tail-lag-gate-non-authoritative', {
        authoritativeOutcome: lagGateReceipt.authoritativeOutcome ?? null
      })
    );
  }
  if (
    !Array.isArray(lagGateReceipt.governingRequirements)
    || !lagGateReceipt.governingRequirements.includes(
      profile.sourceRequirements.requiredLagGateRequirement
    )
  ) {
    blockingReasons.push(buildBlockingReason('live-tail-lag-gate-requirement-missing'));
  }
  if (
    profile.contractExpectations.requireFailClosedFalse
    && lagGateReceipt.failClosed !== false
  ) {
    blockingReasons.push(
      buildBlockingReason('live-tail-lag-gate-fail-closed', {
        liveTailModeClassification: lagGateReceipt.liveTailModeClassification ?? null
      })
    );
  }
  if (!allowedLiveTailModes.has(lagGateReceipt.liveTailModeClassification)) {
    blockingReasons.push(
      buildBlockingReason('live-tail-mode-not-eligible-for-proof', {
        liveTailModeClassification: lagGateReceipt.liveTailModeClassification ?? null
      })
    );
  }
  if (
    !allowedArtifactRootKinds.has(lagGateReceipt.artifactRoot?.kind ?? '')
  ) {
    blockingReasons.push(
      buildBlockingReason('live-tail-artifact-root-kind-mismatch', {
        actualArtifactRootKind: lagGateReceipt.artifactRoot?.kind ?? null
      })
    );
  }

  if (
    lagGateReceipt.authorityPresentation?.authoritativeAttemptClassification
    !== profile.contractExpectations.requiredAuthorityFloorClassification
  ) {
    blockingReasons.push(
      buildBlockingReason('live-tail-authority-floor-classification-mismatch', {
        actualClassification:
          lagGateReceipt.authorityPresentation?.authoritativeAttemptClassification ?? null
      })
    );
  }
  if (
    profile.contractExpectations.requireShadowPromotionDisabled
    && lagGateReceipt.authorityPresentation?.shadowPromotionAllowed !== false
  ) {
    blockingReasons.push(buildBlockingReason('live-tail-shadow-promotion-not-disabled'));
  }

  if (
    !Array.isArray(shellReceipt?.governingRequirements)
    || !shellReceipt.governingRequirements.includes(profile.sourceRequirements.requiredShellRequirement)
  ) {
    blockingReasons.push(buildBlockingReason('live-tail-shell-requirement-missing'));
  }
  if (shellReceipt?.authoritativeOutcome !== 'authoritative') {
    blockingReasons.push(
      buildBlockingReason('live-tail-shell-non-authoritative', {
        authoritativeOutcome: shellReceipt?.authoritativeOutcome ?? null
      })
    );
  }
  if (
    shellState?.reviewBoundary?.reviewMode
    !== profile.contractExpectations.requiredReviewMode
  ) {
    blockingReasons.push(
      buildBlockingReason('live-tail-review-mode-mismatch', {
        actualReviewMode: shellState?.reviewBoundary?.reviewMode ?? null
      })
    );
  }
  if (
    shellState?.reviewBoundary?.consumerMode
    !== profile.contractExpectations.requiredConsumerMode
  ) {
    blockingReasons.push(
      buildBlockingReason('live-tail-consumer-mode-mismatch', {
        actualConsumerMode: shellState?.reviewBoundary?.consumerMode ?? null
      })
    );
  }
  if (
    profile.contractExpectations.requirePublishedReadableEvidence
    && (!pathExists(lagGateReceipt.sourceArtifacts?.writerPublicationReceiptPath)
      || !pathExists(lagGateReceipt.sourceArtifacts?.readerEvidenceReceiptPath))
  ) {
    blockingReasons.push(buildBlockingReason('published-readable-evidence-missing'));
  }

  const selectedPoint = findSelectedPoint(shellState);
  if (!selectedPoint) {
    blockingReasons.push(buildBlockingReason('live-tail-selected-point-missing'));
  } else if (profile.contractExpectations.requireSynchronizedGraphAndImageEvidence) {
    const hasGraphValue = typeof selectedPoint.metricValue === 'number';
    const hasPacketTimestamp = typeof selectedPoint.selectedPacketTimestamp === 'string';
    const hasBenchmarkTimestamp = typeof selectedPoint.benchmarkPacketTimestamp === 'string';
    const hasPacketImage = pathExists(selectedPoint.packetDerivedImagePath);
    const hasScreenshotFallback = pathExists(selectedPoint.screenshotFallbackPath);
    const sameSegment = selectedPoint.sameSegment === true;

    if (
      !hasGraphValue
      || !hasPacketTimestamp
      || !hasBenchmarkTimestamp
      || !hasPacketImage
      || !hasScreenshotFallback
      || !sameSegment
    ) {
      blockingReasons.push(
        buildBlockingReason('live-tail-synchronized-graph-image-evidence-missing', {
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

  if ((shellState?.integratedSegmentCount ?? 0) < 1) {
    blockingReasons.push(buildBlockingReason('live-tail-no-integrated-segments'));
  }

  return {
    blockingReasons,
    selectedPoint
  };
}

function buildCharacterization(artifactRoot, lagGateReceipt, lagGateState, shellState, selectedPoint) {
  return {
    artifactRoot,
    artifactRootKind: lagGateReceipt?.artifactRoot?.kind ?? null,
    liveTailModeClassification: lagGateReceipt?.liveTailModeClassification ?? null,
    failClosed: lagGateReceipt?.failClosed ?? null,
    measuredRefreshLagMilliseconds:
      lagGateReceipt?.refreshBoundary?.measuredRefreshLagMilliseconds ?? null,
    healthyMaxRefreshLagMilliseconds:
      lagGateReceipt?.refreshBoundary?.healthyMaxRefreshLagMilliseconds ?? null,
    maxRefreshLagMilliseconds:
      lagGateReceipt?.refreshBoundary?.maxRefreshLagMilliseconds ?? null,
    latestIntegratedSegmentId: lagGateState.latestIntegratedSegmentId ?? null,
    latestIntegratedSegmentOrdinal: lagGateState.latestIntegratedSegmentOrdinal ?? null,
    selectedPointId: lagGateState.selectedPointId ?? null,
    selectedPacketTimestamp:
      selectedPoint?.selectedPacketTimestamp ?? lagGateState.selectedPacketTimestamp ?? null,
    synchronizedPointCount: Array.isArray(shellState?.points) ? shellState.points.length : 0,
    authorityPresentation: lagGateReceipt?.authorityPresentation ?? null
  };
}

function runSuccessorShadowLiveTailDashboardProof(parsed) {
  const procedureProfile = loadProcedureProfile(parsed.procedureProfilePath);
  const proofProfile = loadSuccessorShadowLiveTailDashboardProofProfile(parsed.profilePath);
  const artifactRoot = resolveArtifactRoot(parsed, procedureProfile);
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const lagGateOutputDirectory = path.join(
    outputDirectory,
    proofProfile.outputContract.lagGateDirectoryName
  );
  let lagGateReceipt = null;
  let lagGateState = {};
  let shellReceipt = {};
  let shellState = {};
  let selectedPoint = null;
  let readyReceiptPath = null;
  let readyReceipt = null;
  let blockingReasons = [];

  try {
    lagGateReceipt = runSuccessorShadowLiveTailLagGate({
      artifactRoot,
      outputDir: lagGateOutputDirectory
    });
    lagGateState = readJsonIfExists(lagGateReceipt.gateArtifacts?.gateStatePath) ?? {};
    shellReceipt =
      readJsonIfExists(lagGateReceipt.sourceArtifacts?.liveTailShellReceiptPath) ?? {};
    shellState =
      readJsonIfExists(lagGateReceipt.sourceArtifacts?.liveTailShellStatePath) ?? {};
    readyReceiptPath = resolveReadyReceiptPath(lagGateReceipt);
    readyReceipt = readJsonIfExists(readyReceiptPath);

    const evaluation = evaluateBoundary(
      proofProfile,
      lagGateReceipt,
      lagGateState,
      shellReceipt,
      shellState,
      readyReceipt
    );
    blockingReasons = evaluation.blockingReasons;
    selectedPoint = evaluation.selectedPoint;
  } catch (error) {
    lagGateReceipt = {
      authoritativeOutcome: 'blocked',
      artifactRoot: {
        path: artifactRoot,
        kind: null
      },
      liveTailModeClassification: 'sealed-only-fallback',
      failClosed: true,
      authorityPresentation: null,
      refreshBoundary: null,
      sourceArtifacts: {},
      gateArtifacts: {}
    };
    blockingReasons = [
      buildBlockingReason('live-tail-lag-gate-failed', {
        message: error.message
      })
    ];
  }

  const characterization = buildCharacterization(
    artifactRoot,
    lagGateReceipt ?? {},
    lagGateState,
    shellState,
    selectedPoint
  );
  const retainedProfilePath = path.join(
    outputDirectory,
    proofProfile.outputContract.retainedProfileFileName
  );
  const characterizationPath = path.join(
    outputDirectory,
    proofProfile.outputContract.characterizationFileName
  );
  const receiptPath = path.join(outputDirectory, proofProfile.outputContract.receiptFileName);

  writeJson(retainedProfilePath, proofProfile);
  writeJson(characterizationPath, characterization);

  const proofBoundary = {
    consumedFromRetainedReadyFromZeroAttempt: isRetainedReadyReceipt(readyReceipt),
    liveTailSegmentsConsumedFromArtifactRoot: (shellState.integratedSegmentCount ?? 0) > 0,
    explicitAuthorityFloorClassification:
      lagGateReceipt?.authorityPresentation?.authoritativeAttemptClassification
      === proofProfile.contractExpectations.requiredAuthorityFloorClassification,
    synchronizedGraphAndImageEvidence:
      Boolean(selectedPoint)
      && typeof selectedPoint.metricValue === 'number'
      && typeof selectedPoint.selectedPacketTimestamp === 'string'
      && pathExists(selectedPoint.packetDerivedImagePath)
      && pathExists(selectedPoint.screenshotFallbackPath)
      && selectedPoint.sameSegment === true,
    stayedWithinCharacterizedRefreshBoundary:
      lagGateReceipt?.failClosed === false
      && proofProfile.contractExpectations.allowedLiveTailModeClassifications.includes(
        lagGateReceipt?.liveTailModeClassification
      )
  };

  const receipt = {
    schemaVersion: expectedSuccessorShadowLiveTailDashboardProofReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    status: blockingReasons.length === 0 ? 'authoritative' : 'blocked',
    artifactRoot,
    outputDirectory,
    receiptPath,
    retainedProfilePath,
    characterizationPath,
    governingRequirements: ['MPRR-REQ-181'],
    governingAdrs: proofProfile.sourceRequirements.requiredAdrs,
    proofBoundary,
    liveTailModeClassification: lagGateReceipt?.liveTailModeClassification ?? null,
    failClosed: lagGateReceipt?.failClosed ?? null,
    blockingReasons,
    authorityPresentation: lagGateReceipt?.authorityPresentation ?? null,
    synchronizedSelection: {
      selectedPointId: lagGateState.selectedPointId ?? null,
      selectedPacketTimestamp:
        selectedPoint?.selectedPacketTimestamp ?? lagGateState.selectedPacketTimestamp ?? null,
      selectedSegmentId: lagGateState.latestIntegratedSegmentId ?? null
    },
    refreshBoundary: lagGateReceipt?.refreshBoundary ?? null,
    sourceArtifacts: {
      readyReceiptPath: readyReceipt ? readyReceiptPath : null,
      lagGateReceiptPath: lagGateReceipt?.outputDirectory
        ? path.join(lagGateReceipt.outputDirectory, 'successor-shadow-live-tail-lag-gate-receipt.json')
        : null,
      lagGateStatePath: lagGateReceipt?.gateArtifacts?.gateStatePath ?? null,
      characterizationPath: lagGateReceipt?.gateArtifacts?.characterizationPath ?? null,
      liveTailShellReceiptPath: lagGateReceipt?.sourceArtifacts?.liveTailShellReceiptPath ?? null,
      liveTailShellStatePath: lagGateReceipt?.sourceArtifacts?.liveTailShellStatePath ?? null,
      liveTailShellHtmlPath: lagGateReceipt?.sourceArtifacts?.liveTailShellHtmlPath ?? null,
      writerPublicationReceiptPath:
        lagGateReceipt?.sourceArtifacts?.writerPublicationReceiptPath ?? null,
      readerEvidenceReceiptPath:
        lagGateReceipt?.sourceArtifacts?.readerEvidenceReceiptPath ?? null
    }
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = runSuccessorShadowLiveTailDashboardProof(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor shadow live-tail dashboard proof at ${receipt.receiptPath}\n`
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
  expectedSuccessorShadowLiveTailDashboardProofReceiptSchema,
  parseArgs,
  runSuccessorShadowLiveTailDashboardProof
};
