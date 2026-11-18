#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSuccessorShadowLiveTailDatasetWatcherProfilePath,
  loadSuccessorShadowLiveTailDatasetWatcherProfile
} = require('./loadSuccessorShadowLiveTailDatasetWatcherProfile.js');
const {
  runSuccessorShadowDashboardDatasetContract
} = require('./runReviewCaptureSuccessorShadowDashboardDatasetContract.js');

const expectedReceiptSchema =
  'mprr-successor-shadow-live-tail-dataset-watcher-contract-receipt-v1';
const expectedWatcherContractSchema =
  'mprr-successor-shadow-live-tail-dataset-watcher-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('successor-shadow-live-tail-dataset-watcher-contract');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorShadowLiveTailDatasetWatcherContract.js [--profile-path <path>] [--artifact-root <path>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the advisory live-tail watcher contract over published-readable successor shadow segments.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorShadowLiveTailDatasetWatcherProfilePath,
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
    `successor-shadow-live-tail-dataset-watcher-contract-${timestampForPath()}`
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

function assertReceipt(receipt, requirement, label) {
  if (receipt.authoritativeOutcome !== 'authoritative') {
    throw new Error(`${label} requires authoritative outcome.`);
  }
  if (!Array.isArray(receipt.governingRequirements) || !receipt.governingRequirements.includes(requirement)) {
    throw new Error(`${label} requires governing requirement ${requirement}.`);
  }
}

function classifySegment(profile, shadowDirectory, segment) {
  const writerReceiptPath = segment.writerPublicationReceiptRelativePath
    ? path.join(shadowDirectory, segment.writerPublicationReceiptRelativePath)
    : null;
  const readerEvidenceReceiptPath = segment.readerEvidenceReceiptRelativePath
    ? path.join(shadowDirectory, segment.readerEvidenceReceiptRelativePath)
    : null;
  const screenshotFallbackPath = segment.screenshotFallbackRelativePath
    ? path.join(shadowDirectory, segment.screenshotFallbackRelativePath)
    : segment.screenshotFallbackPath ?? null;

  const publishedReadable =
    segment.publicationState === profile.watcherContract.requiredPublicationState;
  const writerReceiptExists = !profile.watcherContract.requireWriterPublicationReceipt
    || pathExists(writerReceiptPath);
  const readerEvidenceReceiptExists = !profile.watcherContract.requireReaderEvidenceReceipt
    || pathExists(readerEvidenceReceiptPath);

  const eligible = publishedReadable && writerReceiptExists && readerEvidenceReceiptExists;
  let ignoredReason = null;
  if (!publishedReadable) {
    ignoredReason = 'publication-state-not-published-readable';
  } else if (!writerReceiptExists) {
    ignoredReason = 'writer-publication-receipt-missing';
  } else if (!readerEvidenceReceiptExists) {
    ignoredReason = 'reader-evidence-receipt-missing';
  }

  return {
    segmentId: segment.segmentId ?? null,
    segmentOrdinal: segment.segmentOrdinal ?? null,
    publicationState: segment.publicationState ?? null,
    writerPublicationReceiptPath: writerReceiptPath,
    readerEvidenceReceiptPath: readerEvidenceReceiptPath,
    screenshotFallbackPath: screenshotFallbackPath,
    eligible,
    ignoredReason
  };
}

function buildWatcherContract(profile, datasetReceipt, datasetBoundaryContract, eligibleSegments, ignoredSegments) {
  return {
    schemaVersion: expectedWatcherContractSchema,
    watcherBoundary: {
      hostPlatform: profile.watcherBoundary.hostPlatform,
      consumerMode: profile.watcherBoundary.consumerMode,
      reviewMode: profile.watcherBoundary.reviewMode,
      artifactRootSelectionMode: profile.watcherBoundary.artifactRootSelectionMode,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.watcherBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    sourceContracts: {
      datasetReceiptPath: path.join(
        datasetReceipt.outputDirectory,
        'successor-shadow-dashboard-dataset-contract-receipt.json'
      ),
      datasetBoundaryContractPath: datasetReceipt.contractArtifacts.datasetBoundaryContractPath
    },
    canonicalDataset: datasetBoundaryContract.canonicalDataset,
    authorityPresentation: {
      authoritativeAttemptClassification:
        datasetReceipt.authorityPresentation.authoritativeAttemptClassification,
      shadowPromotionAllowed: datasetReceipt.authorityPresentation.shadowPromotionAllowed
    },
    segmentSelection: {
      requiredPublicationState: profile.watcherContract.requiredPublicationState,
      eligibleSegments,
      ignoredSegments
    }
  };
}

function runSuccessorShadowLiveTailDatasetWatcherContract(parsed) {
  const profile = loadSuccessorShadowLiveTailDatasetWatcherProfile(parsed.profilePath);
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const datasetOutputDirectory = path.join(
    outputDirectory,
    profile.outputContract.datasetContractDirectoryName
  );
  const datasetReceipt = runSuccessorShadowDashboardDatasetContract({
    artifactRoot: parsed.artifactRoot,
    outputDir: datasetOutputDirectory
  });
  assertReceipt(
    datasetReceipt,
    profile.sourceRequirements.requiredDatasetRequirement,
    'Live-tail dataset watcher contract'
  );

  const datasetBoundaryContract = readJson(
    datasetReceipt.contractArtifacts.datasetBoundaryContractPath
  );
  const runtimeManifest = readJson(datasetBoundaryContract.canonicalDataset.runtimeManifestPath);
  const shadowDirectory = datasetBoundaryContract.canonicalDataset.shadowDirectory;

  const classifications = runtimeManifest.segments.map((segment) =>
    classifySegment(profile, shadowDirectory, segment)
  );
  const eligibleSegments = classifications.filter((segment) => segment.eligible);
  const ignoredSegments = classifications.filter((segment) => !segment.eligible);

  if (eligibleSegments.length === 0) {
    throw new Error(
      'Live-tail dataset watcher contract requires at least one published-readable successor shadow segment with completed writer and reader receipts.'
    );
  }
  if (
    profile.watcherContract.requireAuthorityFloorExplicit
    && datasetReceipt.authorityPresentation.authoritativeAttemptClassification
      !== profile.watcherContract.requiredAuthorityFloorClassification
  ) {
    throw new Error(
      'Live-tail dataset watcher contract requires governed capture floor classification.'
    );
  }
  if (
    profile.watcherContract.requireShadowPromotionDisabled
    && datasetReceipt.authorityPresentation.shadowPromotionAllowed !== false
  ) {
    throw new Error(
      'Live-tail dataset watcher contract requires shadow promotion to remain disabled.'
    );
  }

  const watcherContractPath = path.join(
    outputDirectory,
    profile.outputContract.watcherContractFileName
  );
  const retainedProfilePath = path.join(
    outputDirectory,
    profile.outputContract.retainedProfileFileName
  );

  const watcherContract = buildWatcherContract(
    profile,
    datasetReceipt,
    datasetBoundaryContract,
    eligibleSegments,
    ignoredSegments
  );

  writeJson(watcherContractPath, watcherContract);
  writeJson(retainedProfilePath, profile);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-177'],
    governingAdrs: profile.sourceRequirements.requiredAdrs,
    retainedProfilePath,
    sourceArtifacts: {
      datasetReceiptPath: watcherContract.sourceContracts.datasetReceiptPath,
      datasetBoundaryContractPath: watcherContract.sourceContracts.datasetBoundaryContractPath
    },
    contractArtifacts: {
      watcherContractPath
    },
    artifactRoot: datasetReceipt.artifactRoot,
    watcherBoundary: {
      hostPlatform: profile.watcherBoundary.hostPlatform,
      consumerMode: profile.watcherBoundary.consumerMode,
      reviewMode: profile.watcherBoundary.reviewMode,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.watcherBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    authorityPresentation: datasetReceipt.authorityPresentation,
    datasetSummary: {
      attemptId: datasetReceipt.datasetSummary.attemptId,
      retainedSegmentCount: runtimeManifest.segments.length,
      eligibleSegmentCount: eligibleSegments.length,
      ignoredSegmentCount: ignoredSegments.length,
      requiredPublicationState: profile.watcherContract.requiredPublicationState
    },
    eligibleSegments,
    ignoredSegments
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

    const receipt = runSuccessorShadowLiveTailDatasetWatcherContract(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor shadow live-tail dataset watcher contract at ${receipt.outputDirectory}\n`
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
  expectedWatcherContractSchema,
  parseArgs,
  runSuccessorShadowLiveTailDatasetWatcherContract
};
