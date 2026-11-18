#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSuccessorFixtureShadowContractProfilePath,
  loadSuccessorFixtureShadowContractProfile
} = require('./loadSuccessorFixtureShadowContractProfile.js');
const {
  defaultSuccessorRuntimeSelfTestWriterProfilePath,
  loadSuccessorRuntimeSelfTestWriterProfile
} = require('./loadSuccessorRuntimeSelfTestWriterProfile.js');
const {
  buildRuntimeArtifacts
} = require('./runReviewCaptureSuccessorRuntimeSelfTestWriter.js');
const {
  buildVmSuccessorShadowPaths,
  initializeVmSuccessorShadowContract
} = require('./vmSuccessorShadowState.js');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorFixtureShadowSegmentEmissionProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-fixture-shadow.segment-emission.profile.json'
);
const expectedShadowSegmentEmissionReceiptSchema =
  'mprr-successor-fixture-shadow-segment-emission-receipt-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('successor-fixture-shadow-segment-emission');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorFixtureShadowSegmentEmission.js [--profile-path <path>] [--shadow-contract-profile-path <path>] [--attempt-root <path>] [--output-root <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Retain one explicit-opt-in successor shadow paired sealed segment emission beneath one real-attempt-root-shaped fixture boundary.'
  ].join('\n');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorFixtureShadowSegmentEmissionProfilePath,
    shadowContractProfilePath: defaultSuccessorFixtureShadowContractProfilePath,
    attemptRoot: null,
    outputRoot: null,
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
    if (current === '--profile-path') {
      parsed.profilePath = path.resolve(requireValue('--profile-path'));
      continue;
    }
    if (current === '--shadow-contract-profile-path') {
      parsed.shadowContractProfilePath = path.resolve(
        requireValue('--shadow-contract-profile-path')
      );
      continue;
    }
    if (current === '--attempt-root') {
      parsed.attemptRoot = path.resolve(requireValue('--attempt-root'));
      continue;
    }
    if (current === '--output-root') {
      parsed.outputRoot = path.resolve(requireValue('--output-root'));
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

function resolveAttemptId(options, profile, date = new Date()) {
  if (options.attemptId) {
    return options.attemptId;
  }

  return `${profile.outputContract.attemptIdPrefix}-${timestampForPath(date)}`;
}

function resolveAttemptRoot(options, attemptId) {
  if (options.attemptRoot) {
    return path.resolve(options.attemptRoot);
  }

  return path.join(path.resolve(options.outputRoot ?? defaultOutputRoot), attemptId);
}

function buildRetainedSegments(runtimeOutputDirectory, runtimeManifest) {
  return runtimeManifest.segments.map((segment) => ({
    segmentId: segment.segmentId,
    segmentOrdinal: segment.segmentOrdinal,
    segmentManifestPath: path.join(runtimeOutputDirectory, segment.segmentManifestRelativePath),
    shortArtifactPath: path.join(runtimeOutputDirectory, segment.shortArtifactRelativePath),
    longArtifactPath: path.join(runtimeOutputDirectory, segment.longArtifactRelativePath),
    screenshotFallbackPath: path.join(runtimeOutputDirectory, segment.screenshotFallbackRelativePath),
    writerPublicationReceiptPath: path.join(
      runtimeOutputDirectory,
      segment.writerPublicationReceiptRelativePath
    ),
    readerEvidenceReceiptPath: path.join(
      runtimeOutputDirectory,
      segment.readerEvidenceReceiptRelativePath
    )
  }));
}

function buildShadowSegmentEmissionReceipt(
  shadowContractProfile,
  runtimeProfile,
  contract,
  runtimeReceipt
) {
  const runtimeManifest = readJson(runtimeReceipt.runtimeManifestPath);
  const retainedSegments = buildRetainedSegments(runtimeReceipt.outputDirectory, runtimeManifest);
  const receiptPath = path.join(
    contract.paths.shadowDirectory,
    'successor-fixture-shadow-segment-emission-receipt.json'
  );

  const receipt = {
    schemaVersion: expectedShadowSegmentEmissionReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: runtimeReceipt.authoritativeOutcome,
    attemptId: runtimeReceipt.attemptId,
    attemptRoot: contract.paths.attemptRoot,
    shadowDirectory: contract.paths.shadowDirectory,
    governingRequirements: ['MPRR-REQ-168'],
    governingAdrs: ['ADR-0043'],
    shadowContractReceiptPath: contract.paths.receiptPath,
    runtimeReceiptPath: path.join(runtimeReceipt.outputDirectory, runtimeProfile.outputContract.receiptFileName),
    runtimeManifestPath: runtimeReceipt.runtimeManifestPath,
    retentionManifestPath: runtimeReceipt.retentionManifestPath,
    handshakeManifestPath: runtimeReceipt.handshakeManifestPath,
    fixtureLaneBoundary: {
      laneId: shadowContractProfile.fixtureLaneBoundary.laneId,
      procedureKind: shadowContractProfile.fixtureLaneBoundary.procedureKind,
      shadowActivationMode: shadowContractProfile.fixtureLaneBoundary.shadowActivationMode,
      captureActivationPhase: shadowContractProfile.fixtureLaneBoundary.captureActivationPhase
    },
    publicationMode: runtimeProfile.segmentFoundation.publicationMode,
    targetSegmentDurationSeconds: runtimeProfile.segmentFoundation.targetSegmentDurationSeconds,
    sharedSegmentIdentityField: runtimeProfile.segmentFoundation.sharedSegmentIdentityField,
    writerPublicationReceiptCount: runtimeReceipt.writerPublicationReceiptCount,
    readerEvidenceReceiptCount: runtimeReceipt.readerEvidenceReceiptCount,
    sameSegmentScreenshotFallbackCount: retainedSegments.filter(
      (segment) => typeof segment.screenshotFallbackPath === 'string' && segment.screenshotFallbackPath.length > 0
    ).length,
    retainedSegments
  };

  writeJson(receiptPath, receipt);
  return { receiptPath, receipt };
}

function runSuccessorFixtureShadowSegmentEmission(options = {}, deps = {}) {
  const loadShadowContractProfileImpl =
    deps.loadSuccessorFixtureShadowContractProfileImpl
    ?? loadSuccessorFixtureShadowContractProfile;
  const loadRuntimeProfileImpl =
    deps.loadSuccessorRuntimeSelfTestWriterProfileImpl
    ?? loadSuccessorRuntimeSelfTestWriterProfile;
  const initializeVmSuccessorShadowContractImpl =
    deps.initializeVmSuccessorShadowContractImpl
    ?? initializeVmSuccessorShadowContract;
  const buildRuntimeArtifactsImpl = deps.buildRuntimeArtifactsImpl ?? buildRuntimeArtifacts;

  const shadowContractProfile = loadShadowContractProfileImpl(
    options.shadowContractProfilePath ?? defaultSuccessorFixtureShadowContractProfilePath
  );
  const runtimeProfile = loadRuntimeProfileImpl(
    options.profilePath ?? defaultSuccessorFixtureShadowSegmentEmissionProfilePath
  );
  const attemptId = resolveAttemptId(options, runtimeProfile);
  const attemptRoot = resolveAttemptRoot(options, attemptId);
  const contract =
    options.contract
    ?? initializeVmSuccessorShadowContractImpl(shadowContractProfile, { attemptId, attemptRoot });
  const paths = options.paths ?? buildVmSuccessorShadowPaths(attemptRoot, shadowContractProfile);

  const runtimeReceipt = buildRuntimeArtifactsImpl({
    attemptId,
    outputDir: paths.shadowDirectory,
    profilePath: options.profilePath ?? defaultSuccessorFixtureShadowSegmentEmissionProfilePath
  });
  const emission = buildShadowSegmentEmissionReceipt(
    shadowContractProfile,
    runtimeProfile,
    contract,
    runtimeReceipt
  );
  return {
    ...emission.receipt,
    receiptPath: emission.receiptPath
  };
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = runSuccessorFixtureShadowSegmentEmission(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor fixture shadow segment emission at ${receipt.shadowDirectory}\n`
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
  defaultSuccessorFixtureShadowSegmentEmissionProfilePath,
  expectedShadowSegmentEmissionReceiptSchema,
  runSuccessorFixtureShadowSegmentEmission,
  parseArgs
};
