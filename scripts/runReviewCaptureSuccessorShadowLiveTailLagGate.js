#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSuccessorShadowLiveTailLagGateProfilePath,
  loadSuccessorShadowLiveTailLagGateProfile
} = require('./loadSuccessorShadowLiveTailLagGateProfile.js');
const {
  runSuccessorShadowLiveTailWindowsShell
} = require('./runReviewCaptureSuccessorShadowLiveTailWindowsShell.js');

const expectedReceiptSchema =
  'mprr-successor-shadow-live-tail-lag-gate-receipt-v1';
const expectedCharacterizationSchema =
  'mprr-successor-shadow-live-tail-refresh-characterization-v1';
const expectedGateStateSchema =
  'mprr-successor-shadow-live-tail-lag-gate-state-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('successor-shadow-live-tail-lag-gate');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorShadowLiveTailLagGate.js [--profile-path <path>] [--artifact-root <path>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain one machine-characterized lag gate for the advisory successor shadow live-tail dashboard package.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorShadowLiveTailLagGateProfilePath,
    artifactRoot: null,
    outputDir: null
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
    if (current === '--profile-path') {
      parsed.profilePath = path.resolve(requireValue('--profile-path'));
      continue;
    }
    if (current === '--artifact-root') {
      parsed.artifactRoot = path.resolve(requireValue('--artifact-root'));
      continue;
    }
    if (current === '--output-dir') {
      parsed.outputDir = path.resolve(requireValue('--output-dir'));
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function resolveOutputDirectory(parsed) {
  if (parsed.outputDir) {
    return parsed.outputDir;
  }

  return path.join(
    defaultOutputRoot,
    `successor-shadow-live-tail-lag-gate-${timestampForPath()}`
  );
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function pathExists(filePath) {
  return Boolean(filePath) && fs.existsSync(filePath);
}

function parseIsoMilliseconds(value) {
  const parsed = Date.parse(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function assertReceipt(receipt, requirement, label) {
  if (receipt.authoritativeOutcome !== 'authoritative') {
    throw new Error(`${label} requires authoritative outcome.`);
  }
  if (!Array.isArray(receipt.governingRequirements) || !receipt.governingRequirements.includes(requirement)) {
    throw new Error(`${label} requires governing requirement ${requirement}.`);
  }
}

function findLatestIntegratedSegment(shellState) {
  const integrationOrder = Array.isArray(shellState.integrationOrder)
    ? shellState.integrationOrder
    : [];
  const latestIntegratedSegment = integrationOrder[integrationOrder.length - 1] ?? null;
  if (!latestIntegratedSegment) {
    throw new Error('Live-tail lag gate requires at least one integrated segment.');
  }

  return latestIntegratedSegment;
}

function findSelectedPoint(shellState) {
  const points = Array.isArray(shellState.points) ? shellState.points : [];
  const selected = points.find((point) => point.streamPointId === shellState.selectedPointId)
    ?? points[points.length - 1]
    ?? null;
  if (!selected) {
    throw new Error('Live-tail lag gate requires at least one synchronized review point.');
  }

  return selected;
}

function findEligibleSegmentForLatest(shellReceipt) {
  const shellContract = readJson(shellReceipt.shellArtifacts.shellContractPath);
  const resolverReceipt = readJson(shellContract.sourceArtifacts.streamResolverReceiptPath);
  const watcherContract = readJson(resolverReceipt.sourceArtifacts.watcherContractPath);
  const shellState = readJson(shellReceipt.shellArtifacts.shellStatePath);
  const latestIntegratedSegment = findLatestIntegratedSegment(shellState);
  const eligibleSegments = watcherContract.segmentSelection?.eligibleSegments ?? [];
  const eligibleSegment = eligibleSegments.find(
    (segment) => segment.segmentId === latestIntegratedSegment.segmentId
  );

  if (!eligibleSegment) {
    throw new Error(
      `Live-tail lag gate could not resolve eligible watcher segment for ${latestIntegratedSegment.segmentId}.`
    );
  }

  return {
    shellContract,
    resolverReceipt,
    watcherContract,
    shellState,
    latestIntegratedSegment,
    eligibleSegment,
    selectedPoint: findSelectedPoint(shellState)
  };
}

function classifyLagGate(profile, shellReceipt, sourceContext) {
  const healthyMaxRefreshLagMilliseconds =
    profile.refreshBoundary.healthyMaxRefreshLagSeconds * 1000;
  const maxRefreshLagMilliseconds =
    profile.refreshBoundary.maxRefreshLagSeconds * 1000;

  const shellGeneratedAtMilliseconds = parseIsoMilliseconds(shellReceipt.generatedAtUtc);
  const readerEvidenceReceipt = sourceContext.eligibleSegment.readerEvidenceReceiptPath
    ? readJson(sourceContext.eligibleSegment.readerEvidenceReceiptPath)
    : null;
  const writerPublicationReceipt = sourceContext.eligibleSegment.writerPublicationReceiptPath
    ? readJson(sourceContext.eligibleSegment.writerPublicationReceiptPath)
    : null;
  const readerEvidenceGeneratedAtMilliseconds = parseIsoMilliseconds(
    readerEvidenceReceipt?.generatedAtUtc
  );
  const writerPublicationGeneratedAtMilliseconds = parseIsoMilliseconds(
    writerPublicationReceipt?.generatedAtUtc
  );
  const measuredRefreshLagMilliseconds =
    shellGeneratedAtMilliseconds !== null && readerEvidenceGeneratedAtMilliseconds !== null
      ? shellGeneratedAtMilliseconds - readerEvidenceGeneratedAtMilliseconds
      : null;

  const blockingReasons = [];
  const degradedReasons = [];
  const evidenceChecks = {
    writerPublicationReceiptPresent: pathExists(
      sourceContext.eligibleSegment.writerPublicationReceiptPath
    ),
    readerEvidenceReceiptPresent: pathExists(
      sourceContext.eligibleSegment.readerEvidenceReceiptPath
    ),
    screenshotFallbackPresent: pathExists(sourceContext.selectedPoint.screenshotFallbackPath),
    packetDerivedImagePresent: pathExists(sourceContext.selectedPoint.packetDerivedImagePath),
    synchronizedReviewStatePresent:
      Array.isArray(sourceContext.shellState.points)
      && sourceContext.shellState.points.length > 0
      && Boolean(sourceContext.shellState.selectedPointId),
    authorityFloorExplicit:
      shellReceipt.authorityPresentation?.authoritativeAttemptClassification
      === profile.refreshBoundary.requiredAuthorityFloorClassification,
    shadowPromotionDisabled:
      shellReceipt.authorityPresentation?.shadowPromotionAllowed === false
  };

  if (!evidenceChecks.writerPublicationReceiptPresent) {
    blockingReasons.push('writer-publication-receipt-missing');
  }
  if (!evidenceChecks.readerEvidenceReceiptPresent) {
    blockingReasons.push('reader-evidence-receipt-missing');
  }
  if (profile.refreshBoundary.requireScreenshotFallback && !evidenceChecks.screenshotFallbackPresent) {
    blockingReasons.push('screenshot-fallback-missing');
  }
  if (!evidenceChecks.packetDerivedImagePresent) {
    blockingReasons.push('packet-derived-image-missing');
  }
  if (
    profile.refreshBoundary.requireSynchronizedReviewState
    && !evidenceChecks.synchronizedReviewStatePresent
  ) {
    blockingReasons.push('synchronized-review-state-missing');
  }
  if (
    profile.refreshBoundary.requireAuthorityFloorExplicit
    && !evidenceChecks.authorityFloorExplicit
  ) {
    blockingReasons.push('authority-floor-classification-missing-or-drifted');
  }
  if (
    profile.refreshBoundary.requireShadowPromotionDisabled
    && !evidenceChecks.shadowPromotionDisabled
  ) {
    blockingReasons.push('shadow-promotion-enabled');
  }
  if (
    profile.refreshBoundary.requireLatestIntegratedSegment
    && sourceContext.shellState.latestResolvedSegmentId !== sourceContext.latestIntegratedSegment.segmentId
  ) {
    blockingReasons.push('latest-integrated-segment-drifted');
  }
  if (
    readerEvidenceReceipt?.authoritativeOutcome !== 'authoritative'
    || writerPublicationReceipt?.authoritativeOutcome !== 'authoritative'
  ) {
    blockingReasons.push('published-readable-evidence-non-authoritative');
  }

  if (measuredRefreshLagMilliseconds === null) {
    blockingReasons.push('live-tail-refresh-lag-unmeasurable');
  } else if (measuredRefreshLagMilliseconds > maxRefreshLagMilliseconds) {
    blockingReasons.push('live-tail-refresh-lag-over-budget');
  } else if (measuredRefreshLagMilliseconds > healthyMaxRefreshLagMilliseconds) {
    degradedReasons.push('live-tail-refresh-lag-degraded');
  }

  let liveTailModeClassification = profile.refreshBoundary.healthyMode;
  let failClosed = false;
  let nextAdvisedAction = 'continue-live-tail-review';
  if (blockingReasons.length > 0) {
    liveTailModeClassification = profile.refreshBoundary.fallbackMode;
    failClosed = true;
    nextAdvisedAction = 'fail-closed-to-sealed-only-review';
  } else if (degradedReasons.length > 0) {
    liveTailModeClassification = profile.refreshBoundary.degradedMode;
    nextAdvisedAction = 'surface-degraded-live-tail-review';
  }

  return {
    healthyMaxRefreshLagMilliseconds,
    maxRefreshLagMilliseconds,
    measuredRefreshLagMilliseconds,
    shellGeneratedAtUtc: shellReceipt.generatedAtUtc,
    writerPublicationReceiptPath: sourceContext.eligibleSegment.writerPublicationReceiptPath,
    writerPublicationGeneratedAtUtc: writerPublicationReceipt?.generatedAtUtc ?? null,
    writerPublicationGeneratedAtMilliseconds,
    readerEvidenceReceiptPath: sourceContext.eligibleSegment.readerEvidenceReceiptPath,
    readerEvidenceGeneratedAtUtc: readerEvidenceReceipt?.generatedAtUtc ?? null,
    readerEvidenceGeneratedAtMilliseconds,
    liveTailModeClassification,
    failClosed,
    nextAdvisedAction,
    blockingReasons,
    degradedReasons,
    evidenceChecks,
    latestIntegratedSegmentId: sourceContext.latestIntegratedSegment.segmentId,
    latestIntegratedSegmentOrdinal: sourceContext.latestIntegratedSegment.segmentOrdinal,
    selectedPointId: sourceContext.selectedPoint.streamPointId,
    selectedPacketTimestamp: sourceContext.selectedPoint.selectedPacketTimestamp
  };
}

function buildCharacterization(profile, shellReceipt, lagClassification) {
  return {
    schemaVersion: expectedCharacterizationSchema,
    characterizationBasis: profile.refreshBoundary.characterizationBasis,
    healthyMaxRefreshLagMilliseconds:
      lagClassification.healthyMaxRefreshLagMilliseconds,
    maxRefreshLagMilliseconds: lagClassification.maxRefreshLagMilliseconds,
    measuredRefreshLagMilliseconds: lagClassification.measuredRefreshLagMilliseconds,
    withinHealthyBoundary:
      lagClassification.measuredRefreshLagMilliseconds !== null
      && lagClassification.measuredRefreshLagMilliseconds
        <= lagClassification.healthyMaxRefreshLagMilliseconds,
    withinGovernedBoundary:
      lagClassification.measuredRefreshLagMilliseconds !== null
      && lagClassification.measuredRefreshLagMilliseconds
        <= lagClassification.maxRefreshLagMilliseconds,
    shellGeneratedAtUtc: shellReceipt.generatedAtUtc,
    readerEvidenceGeneratedAtUtc: lagClassification.readerEvidenceGeneratedAtUtc,
    writerPublicationGeneratedAtUtc: lagClassification.writerPublicationGeneratedAtUtc,
    latestIntegratedSegmentId: lagClassification.latestIntegratedSegmentId,
    latestIntegratedSegmentOrdinal: lagClassification.latestIntegratedSegmentOrdinal
  };
}

function buildGateState(shellReceipt, lagClassification) {
  return {
    schemaVersion: expectedGateStateSchema,
    artifactRoot: shellReceipt.artifactRoot,
    authorityPresentation: shellReceipt.authorityPresentation,
    liveTailModeClassification: lagClassification.liveTailModeClassification,
    failClosed: lagClassification.failClosed,
    nextAdvisedAction: lagClassification.nextAdvisedAction,
    blockingReasons: lagClassification.blockingReasons,
    degradedReasons: lagClassification.degradedReasons,
    evidenceChecks: lagClassification.evidenceChecks,
    latestIntegratedSegmentId: lagClassification.latestIntegratedSegmentId,
    latestIntegratedSegmentOrdinal: lagClassification.latestIntegratedSegmentOrdinal,
    selectedPointId: lagClassification.selectedPointId,
    selectedPacketTimestamp: lagClassification.selectedPacketTimestamp
  };
}

function runSuccessorShadowLiveTailLagGate(parsed) {
  const profile = loadSuccessorShadowLiveTailLagGateProfile(parsed.profilePath);
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const shellOutputDirectory = path.join(
    outputDirectory,
    profile.outputContract.liveTailShellDirectoryName
  );
  const shellReceipt = runSuccessorShadowLiveTailWindowsShell({
    artifactRoot: parsed.artifactRoot,
    outputDir: shellOutputDirectory
  });
  assertReceipt(
    shellReceipt,
    profile.sourceRequirements.requiredShellRequirement,
    'Live-tail lag gate'
  );

  const sourceContext = findEligibleSegmentForLatest(shellReceipt);
  const lagClassification = classifyLagGate(profile, shellReceipt, sourceContext);
  const characterization = buildCharacterization(profile, shellReceipt, lagClassification);
  const gateState = buildGateState(shellReceipt, lagClassification);

  const characterizationPath = path.join(
    outputDirectory,
    profile.outputContract.characterizationFileName
  );
  const gateStatePath = path.join(outputDirectory, profile.outputContract.gateStateFileName);
  const retainedProfilePath = path.join(
    outputDirectory,
    profile.outputContract.retainedProfileFileName
  );
  writeJson(characterizationPath, characterization);
  writeJson(gateStatePath, gateState);
  writeJson(retainedProfilePath, profile);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-180'],
    governingAdrs: profile.sourceRequirements.requiredAdrs,
    retainedProfilePath,
    sourceArtifacts: {
      liveTailShellReceiptPath: path.join(
        shellReceipt.outputDirectory,
        'successor-shadow-live-tail-windows-shell-receipt.json'
      ),
      liveTailShellStatePath: shellReceipt.shellArtifacts.shellStatePath,
      liveTailShellHtmlPath: shellReceipt.shellArtifacts.shellHtmlPath,
      readerEvidenceReceiptPath: lagClassification.readerEvidenceReceiptPath,
      writerPublicationReceiptPath: lagClassification.writerPublicationReceiptPath
    },
    gateArtifacts: {
      characterizationPath,
      gateStatePath
    },
    artifactRoot: shellReceipt.artifactRoot,
    liveTailModeClassification: lagClassification.liveTailModeClassification,
    failClosed: lagClassification.failClosed,
    nextAdvisedAction: lagClassification.nextAdvisedAction,
    blockingReasons: lagClassification.blockingReasons,
    degradedReasons: lagClassification.degradedReasons,
    authorityPresentation: shellReceipt.authorityPresentation,
    refreshBoundary: {
      healthyMaxRefreshLagMilliseconds:
        lagClassification.healthyMaxRefreshLagMilliseconds,
      maxRefreshLagMilliseconds: lagClassification.maxRefreshLagMilliseconds,
      measuredRefreshLagMilliseconds:
        lagClassification.measuredRefreshLagMilliseconds,
      characterizationBasis: profile.refreshBoundary.characterizationBasis
    }
  };

  const receiptPath = path.join(outputDirectory, profile.outputContract.receiptFileName);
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

    const receipt = runSuccessorShadowLiveTailLagGate(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor shadow live-tail lag gate at ${receipt.outputDirectory}\n`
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
  expectedReceiptSchema,
  expectedCharacterizationSchema,
  expectedGateStateSchema,
  parseArgs,
  runSuccessorShadowLiveTailLagGate
};
