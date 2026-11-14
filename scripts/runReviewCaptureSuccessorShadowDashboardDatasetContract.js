#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSuccessorShadowDashboardDatasetProfilePath,
  loadSuccessorShadowDashboardDatasetProfile
} = require('./loadSuccessorShadowDashboardDatasetProfile.js');

const expectedReceiptSchema =
  'mprr-successor-shadow-dashboard-dataset-contract-receipt-v1';
const expectedDatasetBoundaryContractSchema =
  'mprr-successor-shadow-dashboard-dataset-contract-v1';
const expectedWorkstationBoundaryContractSchema =
  'mprr-successor-shadow-dashboard-workstation-boundary-contract-v1';
const {
  resolvePortableSelfTestSurfaceRoot
} = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot(
  '/mnt/e/MPRR/review-capture-self-test-surface/successor-shadow-dashboard-dataset-contract'
);

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorShadowDashboardDatasetContract.js [--profile-path <path>] [--artifact-root <path>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the sealed-only Windows workstation dataset contract for successor shadow dashboard review.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorShadowDashboardDatasetProfilePath,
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

function materializeSyntheticDataset(outputDirectory, profile) {
  const attemptId = `vihs-vm-guest-ready-from-zero-dashboard-dataset-${timestampForPath()}`;
  const attemptOutputDirectory = path.join(outputDirectory, 'retained-attempts', attemptId);
  const fullAttemptRoot = path.join(attemptOutputDirectory, 'full-attempt-2026-04-13T00-52-43-367Z');
  const shadowDirectory = path.join(fullAttemptRoot, profile.datasetContract.shadowDirectoryName);
  const runtimeManifestPath = path.join(
    shadowDirectory,
    profile.datasetContract.runtimeManifestFileName
  );
  const shadowReceiptPath = path.join(
    shadowDirectory,
    profile.datasetContract.shadowReceiptFileName
  );
  const authorityFloorReceiptPath = path.join(
    shadowDirectory,
    profile.datasetContract.authorityFloorReceiptFileName
  );
  const readyReceiptPath = path.join(
    attemptOutputDirectory,
    profile.datasetContract.readyReceiptFileName
  );
  const writerReceiptPath = path.join(
    shadowDirectory,
    'writer-publication-receipts',
    'published-readable-receipt-0001.json'
  );
  const readerEvidencePath = path.join(
    shadowDirectory,
    'reader-evidence-receipts',
    'reader-evidence-receipt-0001.json'
  );
  const segmentManifestPath = path.join(
    shadowDirectory,
    'segments',
    'segment-0001',
    'successor-shadow-segment-manifest.json'
  );

  writeJson(runtimeManifestPath, {
    segments: [
      {
        segmentId: `${attemptId}-segment-0001`,
        segmentOrdinal: 1,
        publicationState: 'published-readable',
        writerPublicationReceiptRelativePath:
          'writer-publication-receipts/published-readable-receipt-0001.json',
        readerEvidenceReceiptRelativePath:
          'reader-evidence-receipts/reader-evidence-receipt-0001.json',
        segmentManifestPath,
        screenshotFallbackPath: path.join(
          shadowDirectory,
          'segments',
          'segment-0001',
          'successor-shadow-segment-screenshot-fallback.png'
        )
      }
    ]
  });
  writeJson(writerReceiptPath, {
    generatedAtUtc: '2026-04-13T00:00:00.000Z',
    publicationState: 'published-readable'
  });
  writeJson(readerEvidencePath, {
    generatedAtUtc: '2026-04-13T00:00:00.005Z',
    evidenceType: 'read-position'
  });
  writeJson(segmentManifestPath, {
    segmentId: `${attemptId}-segment-0001`,
    publicationState: 'published-readable'
  });
  writeJson(shadowReceiptPath, {
    schemaVersion: 'mprr-successor-fixture-shadow-segment-emission-receipt-v1',
    authoritativeOutcome: 'authoritative',
    attemptId,
    attemptRoot: fullAttemptRoot,
    shadowDirectory,
    runtimeManifestPath,
    publicationMode: 'sealed-only',
    targetSegmentDurationSeconds: 10,
    sharedSegmentIdentityField: 'segmentId',
    writerPublicationReceiptCount: 1,
    readerEvidenceReceiptCount: 1,
    sameSegmentScreenshotFallbackCount: 1,
    retainedSegments: [
      {
        segmentId: `${attemptId}-segment-0001`,
        segmentOrdinal: 1,
        segmentManifestPath,
        writerPublicationReceiptPath: writerReceiptPath,
        readerEvidenceReceiptPath: readerEvidencePath
      }
    ],
    fixtureLaneBoundary: {
      laneId: 'virtualbox-vm-guest-ready-from-zero',
      procedureKind: 'virtualbox-vm-guest-ready-from-zero',
      shadowActivationMode: 'explicit-opt-in-only'
    },
    receiptPath: shadowReceiptPath
  });
  writeJson(authorityFloorReceiptPath, {
    schemaVersion: 'mprr-successor-fixture-shadow-authority-floor-gate-receipt-v1',
    authoritativeOutcome: 'authoritative',
    authoritativeAttemptClassification:
      profile.authorityPresentation.requiredAuthorityFloorClassification,
    requiredAuthoritativeSurfaces:
      profile.authorityPresentation.requiredAuthoritativeSurfaces,
    shadowPromotionAllowed: false,
    shadowOutcomeRetainedExplicitly: true,
    shadowFeedbackClassification: 'advisory-agent-feedback',
    receiptPath: authorityFloorReceiptPath
  });
  writeJson(readyReceiptPath, {
    schemaVersion: 'virtualbox-vm-guest-ready-from-zero-procedure-lane-v1',
    attemptId,
    successorShadow: {
      receiptPath: shadowReceiptPath,
      shadowDirectory,
      attemptRoot: fullAttemptRoot,
      authoritativeOutcome: 'authoritative',
      runtimeManifestPath
    },
    successorShadowAuthorityFloor: {
      receiptPath: authorityFloorReceiptPath,
      authoritativeOutcome: 'authoritative',
      authoritativeAttemptClassification:
        profile.authorityPresentation.requiredAuthorityFloorClassification
    }
  });

  return attemptOutputDirectory;
}

function resolveOutputDirectory(parsed) {
  if (parsed.outputDir) {
    return parsed.outputDir;
  }

  return path.join(
    defaultOutputRoot,
    `successor-shadow-dashboard-dataset-contract-${timestampForPath()}`
  );
}

function inferArtifactRootKind(artifactRoot, profile) {
  const readyReceiptPath = path.join(artifactRoot, profile.datasetContract.readyReceiptFileName);
  const fullAttemptShadowPath = path.join(
    artifactRoot,
    profile.datasetContract.shadowDirectoryName,
    profile.datasetContract.shadowReceiptFileName
  );
  const directShadowPath = path.join(artifactRoot, profile.datasetContract.shadowReceiptFileName);

  if (fs.existsSync(readyReceiptPath)) {
    return 'attempt-output-directory';
  }
  if (fs.existsSync(fullAttemptShadowPath)) {
    return 'full-attempt-root';
  }
  if (fs.existsSync(directShadowPath)) {
    return 'successor-shadow-directory';
  }

  throw new Error(
    `Artifact root ${artifactRoot} is not a retained attempt-output directory, full-attempt root, or successor-shadow directory.`
  );
}

function resolveDatasetSource(profile, artifactRoot) {
  const artifactRootPath = path.resolve(artifactRoot);
  const artifactRootKind = inferArtifactRootKind(artifactRootPath, profile);
  const readyReceiptPath =
    artifactRootKind === 'attempt-output-directory'
      ? path.join(artifactRootPath, profile.datasetContract.readyReceiptFileName)
      : null;
  const readyReceipt = readJsonIfExists(readyReceiptPath);

  const shadowDirectory =
    artifactRootKind === 'successor-shadow-directory'
      ? artifactRootPath
      : artifactRootKind === 'full-attempt-root'
        ? path.join(artifactRootPath, profile.datasetContract.shadowDirectoryName)
        : readyReceipt?.successorShadow?.shadowDirectory
          ? path.resolve(readyReceipt.successorShadow.shadowDirectory)
          : readyReceipt?.successorShadow?.attemptRoot
            ? path.join(
                path.resolve(readyReceipt.successorShadow.attemptRoot),
                profile.datasetContract.shadowDirectoryName
              )
            : null;

  if (!shadowDirectory) {
    throw new Error('Dashboard dataset contract could not resolve successor-shadow directory.');
  }

  const shadowReceiptPath = path.join(
    shadowDirectory,
    profile.datasetContract.shadowReceiptFileName
  );
  const authorityFloorReceiptPath = path.join(
    shadowDirectory,
    profile.datasetContract.authorityFloorReceiptFileName
  );
  const runtimeManifestPath = path.join(
    shadowDirectory,
    profile.datasetContract.runtimeManifestFileName
  );
  const shadowReceipt = readJsonIfExists(shadowReceiptPath);
  const authorityFloorReceipt = readJsonIfExists(authorityFloorReceiptPath);
  const runtimeManifest = readJsonIfExists(runtimeManifestPath);

  if (!shadowReceipt) {
    throw new Error(`Dashboard dataset contract requires retained shadow receipt at ${shadowReceiptPath}.`);
  }
  if (!authorityFloorReceipt) {
    throw new Error(
      `Dashboard dataset contract requires retained authority-floor receipt at ${authorityFloorReceiptPath}.`
    );
  }
  if (!runtimeManifest) {
    throw new Error(
      `Dashboard dataset contract requires retained runtime manifest at ${runtimeManifestPath}.`
    );
  }

  return {
    artifactRootPath,
    artifactRootKind,
    attemptOutputDirectory:
      artifactRootKind === 'attempt-output-directory' ? artifactRootPath : null,
    fullAttemptRoot:
      artifactRootKind === 'full-attempt-root'
        ? artifactRootPath
        : artifactRootKind === 'successor-shadow-directory'
          ? path.dirname(artifactRootPath)
          : shadowReceipt.attemptRoot ?? null,
    shadowDirectory,
    readyReceiptPath,
    readyReceipt,
    shadowReceiptPath,
    shadowReceipt,
    authorityFloorReceiptPath,
    authorityFloorReceipt,
    runtimeManifestPath,
    runtimeManifest
  };
}

function buildDatasetBoundaryContract(profile, source) {
  return {
    schemaVersion: expectedDatasetBoundaryContractSchema,
    artifactRoot: {
      path: source.artifactRootPath,
      kind: source.artifactRootKind
    },
    canonicalDataset: {
      attemptId: source.shadowReceipt.attemptId ?? source.readyReceipt?.attemptId ?? null,
      attemptOutputDirectory: source.attemptOutputDirectory,
      fullAttemptRoot: source.fullAttemptRoot,
      shadowDirectory: source.shadowDirectory,
      readyReceiptPath: source.readyReceiptPath,
      shadowReceiptPath: source.shadowReceiptPath,
      authorityFloorReceiptPath: source.authorityFloorReceiptPath,
      runtimeManifestPath: source.runtimeManifestPath
    },
    datasetBoundary: {
      consumerMode: profile.dashboardBoundary.consumerMode,
      reviewMode: profile.dashboardBoundary.reviewMode,
      requiresSealedArtifactsOnly: profile.datasetContract.requiresSealedArtifactsOnly,
      requiresSameAttemptRoot: profile.datasetContract.requiresSameAttemptRoot,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    retainedShadowDataset: {
      publicationMode: source.shadowReceipt.publicationMode ?? null,
      targetSegmentDurationSeconds: source.shadowReceipt.targetSegmentDurationSeconds ?? null,
      sharedSegmentIdentityField: source.shadowReceipt.sharedSegmentIdentityField ?? null,
      retainedSegmentCount: Array.isArray(source.runtimeManifest.segments)
        ? source.runtimeManifest.segments.length
        : 0,
      writerPublicationReceiptCount: source.shadowReceipt.writerPublicationReceiptCount ?? 0,
      readerEvidenceReceiptCount: source.shadowReceipt.readerEvidenceReceiptCount ?? 0,
      sameSegmentScreenshotFallbackCount:
        source.shadowReceipt.sameSegmentScreenshotFallbackCount ?? 0
    }
  };
}

function buildWorkstationBoundaryContract(profile, source) {
  return {
    schemaVersion: expectedWorkstationBoundaryContractSchema,
    workstationBoundary: {
      hostPlatform: profile.dashboardBoundary.hostPlatform,
      consumerMode: profile.dashboardBoundary.consumerMode,
      reviewMode: profile.dashboardBoundary.reviewMode,
      artifactRootSelectionMode: profile.dashboardBoundary.artifactRootSelectionMode,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    authorityPresentation: {
      authoritativeAttemptClassification:
        source.authorityFloorReceipt.authoritativeAttemptClassification,
      requiredAuthoritativeSurfaces:
        source.authorityFloorReceipt.requiredAuthoritativeSurfaces
        ?? profile.authorityPresentation.requiredAuthoritativeSurfaces,
      shadowPromotionAllowed: source.authorityFloorReceipt.shadowPromotionAllowed,
      shadowFeedbackClassification:
        source.authorityFloorReceipt.shadowFeedbackClassification ?? null
    }
  };
}

function buildContractReceipt(profile, outputDirectory, source) {
  const datasetBoundaryContractPath = path.join(
    outputDirectory,
    profile.outputContract.datasetBoundaryContractFileName
  );
  const workstationBoundaryContractPath = path.join(
    outputDirectory,
    profile.outputContract.workstationBoundaryContractFileName
  );
  const retainedProfilePath = path.join(
    outputDirectory,
    profile.outputContract.retainedProfileFileName
  );
  const receiptPath = path.join(outputDirectory, profile.outputContract.receiptFileName);

  writeJson(datasetBoundaryContractPath, buildDatasetBoundaryContract(profile, source));
  writeJson(workstationBoundaryContractPath, buildWorkstationBoundaryContract(profile, source));
  writeJson(retainedProfilePath, profile);

  const retainedSegmentCount = Array.isArray(source.runtimeManifest.segments)
    ? source.runtimeManifest.segments.length
    : 0;
  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-172'],
    governingAdrs: ['ADR-0044'],
    retainedProfilePath,
    contractArtifacts: {
      datasetBoundaryContractPath,
      workstationBoundaryContractPath
    },
    artifactRoot: {
      path: source.artifactRootPath,
      kind: source.artifactRootKind
    },
    dashboardBoundary: {
      hostPlatform: profile.dashboardBoundary.hostPlatform,
      consumerMode: profile.dashboardBoundary.consumerMode,
      reviewMode: profile.dashboardBoundary.reviewMode,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    datasetSummary: {
      attemptId: source.shadowReceipt.attemptId ?? source.readyReceipt?.attemptId ?? null,
      fullAttemptRoot: source.fullAttemptRoot,
      shadowDirectory: source.shadowDirectory,
      retainedSegmentCount,
      publicationMode: source.shadowReceipt.publicationMode ?? null,
      targetSegmentDurationSeconds: source.shadowReceipt.targetSegmentDurationSeconds ?? null
    },
    authorityPresentation: {
      authoritativeAttemptClassification:
        source.authorityFloorReceipt.authoritativeAttemptClassification,
      requiredAuthoritativeSurfaces:
        source.authorityFloorReceipt.requiredAuthoritativeSurfaces
        ?? profile.authorityPresentation.requiredAuthoritativeSurfaces,
      shadowPromotionAllowed: source.authorityFloorReceipt.shadowPromotionAllowed
    }
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function assertDatasetMeetsContract(profile, source) {
  if (source.shadowReceipt.authoritativeOutcome !== 'authoritative') {
    throw new Error('Dashboard dataset contract requires authoritative successor shadow emission.');
  }
  if (source.authorityFloorReceipt.authoritativeOutcome !== 'authoritative') {
    throw new Error('Dashboard dataset contract requires authoritative shadow authority-floor retention.');
  }
  if (
    source.authorityFloorReceipt.authoritativeAttemptClassification
    !== profile.authorityPresentation.requiredAuthorityFloorClassification
  ) {
    throw new Error('Dashboard dataset contract requires governed capture floor classification.');
  }
  if (
    JSON.stringify(source.authorityFloorReceipt.requiredAuthoritativeSurfaces ?? [])
    !== JSON.stringify(profile.authorityPresentation.requiredAuthoritativeSurfaces)
  ) {
    throw new Error('Dashboard dataset contract requires the current governed authority floor surface set.');
  }
  if (
    profile.authorityPresentation.requireShadowPromotionDisabled
    && source.authorityFloorReceipt.shadowPromotionAllowed !== false
  ) {
    throw new Error('Dashboard dataset contract requires shadow promotion to remain disabled.');
  }
  if (profile.datasetContract.requiresSealedArtifactsOnly) {
    if (source.shadowReceipt.publicationMode !== 'sealed-only') {
      throw new Error('Dashboard dataset contract requires sealed-only successor shadow artifacts.');
    }
  }
  if (!Array.isArray(source.runtimeManifest.segments) || source.runtimeManifest.segments.length === 0) {
    throw new Error('Dashboard dataset contract requires at least one retained successor shadow segment.');
  }
  if (profile.dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace !== false) {
    throw new Error('Dashboard dataset contract requires read-only retained attempt artifacts.');
  }
}

function runSuccessorShadowDashboardDatasetContract(parsed) {
  const profile = loadSuccessorShadowDashboardDatasetProfile(parsed.profilePath);
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });
  const artifactRoot = parsed.artifactRoot ?? materializeSyntheticDataset(outputDirectory, profile);
  const source = resolveDatasetSource(profile, artifactRoot);
  assertDatasetMeetsContract(profile, source);
  return buildContractReceipt(profile, outputDirectory, source);
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = runSuccessorShadowDashboardDatasetContract(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor shadow dashboard dataset contract at ${receipt.outputDirectory}\n`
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
  expectedDatasetBoundaryContractSchema,
  expectedWorkstationBoundaryContractSchema,
  runSuccessorShadowDashboardDatasetContract,
  parseArgs
};
