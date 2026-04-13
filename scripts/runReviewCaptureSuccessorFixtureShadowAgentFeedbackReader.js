#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath,
  loadSuccessorFixtureShadowAgentFeedbackReaderProfile
} = require('./loadSuccessorFixtureShadowAgentFeedbackReaderProfile.js');
const {
  defaultSuccessorFixtureShadowSegmentEmissionProfilePath,
  runSuccessorFixtureShadowSegmentEmission
} = require('./runReviewCaptureSuccessorFixtureShadowSegmentEmission.js');
const {
  loadSuccessorFeedbackPacketFamiliesProfile
} = require('./loadSuccessorFeedbackPacketFamiliesProfile.js');

const expectedSuccessorFixtureShadowAgentFeedbackReaderReceiptSchema =
  'mprr-successor-fixture-shadow-agent-feedback-reader-receipt-v1';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorFixtureShadowAgentFeedbackReader.js [--profile-path <path>] [--segment-emission-profile-path <path>] [--attempt-root <path>] [--output-root <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Retain one governed advisory proof that the real VM successor shadow artifacts resolve one packet timestamp to one published-readable segment, reconstruct one byte-equivalent packet-derived image, and cross-check it against the same-segment screenshot fallback.'
  ].join('\n');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath,
    segmentEmissionProfilePath: defaultSuccessorFixtureShadowSegmentEmissionProfilePath,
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
    if (current === '--segment-emission-profile-path') {
      parsed.segmentEmissionProfilePath = path.resolve(
        requireValue('--segment-emission-profile-path')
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

function resolveAttemptRoot(options, profile, attemptId) {
  if (options.attemptRoot) {
    return path.resolve(options.attemptRoot);
  }

  return path.join(path.resolve(options.outputRoot ?? profile.outputContract.outputRoot), attemptId);
}

function resolveShadowReceipt(options, profile, deps = {}) {
  if (options.shadowReceipt) {
    return options.shadowReceipt;
  }

  const runShadowEmissionImpl =
    deps.runSuccessorFixtureShadowSegmentEmissionImpl
    ?? runSuccessorFixtureShadowSegmentEmission;
  const attemptId = resolveAttemptId(options, profile);
  const attemptRoot = resolveAttemptRoot(options, profile, attemptId);
  return runShadowEmissionImpl(
    {
      attemptId,
      attemptRoot,
      profilePath:
        options.segmentEmissionProfilePath
        ?? defaultSuccessorFixtureShadowSegmentEmissionProfilePath
    },
    deps
  );
}

function resolveLongPacketByTimestamp(
  outputDirectory,
  runtimeManifest,
  packetFamiliesProfile,
  requiredPublicationState,
  packetTimestamp
) {
  for (const segment of runtimeManifest.segments) {
    if (segment.publicationState !== requiredPublicationState) {
      continue;
    }

    const longArtifact = readJson(path.join(outputDirectory, segment.longArtifactRelativePath));
    const packetIndex = longArtifact.packets.findIndex(
      (packet) =>
        packet.packetKind === packetFamiliesProfile.longPacketFamily.packetKind
        && packet.packetTimestamp === packetTimestamp
    );
    if (packetIndex >= 0) {
      return {
        segment,
        packetIndex,
        packet: longArtifact.packets[packetIndex]
      };
    }
  }

  throw new Error(
    `Successor fixture shadow agent feedback reader could not resolve packet timestamp ${packetTimestamp} to one published-readable shadow segment.`
  );
}

function buildProofReceipt(options = {}, deps = {}) {
  const loadProfileImpl =
    deps.loadSuccessorFixtureShadowAgentFeedbackReaderProfileImpl
    ?? loadSuccessorFixtureShadowAgentFeedbackReaderProfile;
  const loadPacketFamiliesProfileImpl =
    deps.loadSuccessorFeedbackPacketFamiliesProfileImpl
    ?? loadSuccessorFeedbackPacketFamiliesProfile;
  const profile = loadProfileImpl(
    options.profilePath ?? defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath
  );
  const shadowReceipt = resolveShadowReceipt(options, profile, deps);
  const packetFamiliesProfile = loadPacketFamiliesProfileImpl();
  const runtimeManifestPath = shadowReceipt.runtimeManifestPath;
  if (typeof runtimeManifestPath !== 'string' || runtimeManifestPath.length === 0) {
    throw new Error(
      'Successor fixture shadow agent feedback reader requires one retained shadow runtime manifest path.'
    );
  }

  const runtimeManifest = readJson(runtimeManifestPath);
  const outputDirectory = path.dirname(runtimeManifestPath);
  const requiredPublicationState = profile.proofLookup.requiredPublicationState;
  const resolvedSegment = runtimeManifest.segments.find(
    (segment) =>
      segment.publicationState === requiredPublicationState
      && typeof segment.screenshotFallbackPacketTimestamp === 'string'
      && segment.screenshotFallbackPacketTimestamp.length > 0
  );
  if (!resolvedSegment) {
    throw new Error(
      `Successor fixture shadow agent feedback reader requires at least one ${requiredPublicationState} shadow segment with one screenshot fallback packet timestamp.`
    );
  }

  const packetTimestamp = resolvedSegment.screenshotFallbackPacketTimestamp;
  const resolved = resolveLongPacketByTimestamp(
    outputDirectory,
    runtimeManifest,
    packetFamiliesProfile,
    requiredPublicationState,
    packetTimestamp
  );
  const shadowDirectory = shadowReceipt.shadowDirectory ?? outputDirectory;
  const payloadBuffer = Buffer.from(resolved.packet.payloadBytesBase64, 'base64');
  const screenshotFallbackPath = path.join(
    outputDirectory,
    resolved.segment.screenshotFallbackRelativePath
  );
  const screenshotFallbackBuffer = fs.readFileSync(screenshotFallbackPath);
  const reconstructedImagePath = path.join(
    shadowDirectory,
    profile.outputContract.reconstructedImageFileName
  );
  const crossCheckProofPath = path.join(
    shadowDirectory,
    profile.outputContract.crossCheckProofFileName
  );
  const retainedProfilePath = path.join(
    shadowDirectory,
    profile.outputContract.retainedProfileFileName
  );

  fs.writeFileSync(reconstructedImagePath, payloadBuffer);
  writeJson(retainedProfilePath, profile);

  const reconstructedImageSha256 = sha256(payloadBuffer);
  const screenshotFallbackSha256 = sha256(screenshotFallbackBuffer);
  const byteEquivalent = reconstructedImageSha256 === screenshotFallbackSha256;
  if (profile.packetDerivedImage.byteEquivalenceRequired && !byteEquivalent) {
    throw new Error(
      'Successor fixture shadow agent feedback reader requires the reconstructed image and same-segment screenshot fallback to remain byte-equivalent.'
    );
  }

  const crossCheckProof = {
    classification: profile.feedbackClassification.classification,
    primaryLookupKey: profile.proofLookup.primaryLookupKey,
    segmentId: resolved.segment.segmentId,
    packetTimestamp,
    publicationState: resolved.segment.publicationState,
    reconstructedImagePath,
    screenshotFallbackPath,
    reconstructedImageSha256,
    screenshotFallbackSha256,
    byteEquivalent,
    sameSegment: true
  };
  writeJson(crossCheckProofPath, crossCheckProof);

  const receipt = {
    schemaVersion: expectedSuccessorFixtureShadowAgentFeedbackReaderReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    attemptId: shadowReceipt.attemptId ?? options.attemptId ?? null,
    attemptRoot: shadowReceipt.attemptRoot ?? path.dirname(shadowDirectory),
    shadowDirectory,
    governingRequirements: ['MPRR-REQ-169'],
    governingAdrs: ['ADR-0043'],
    shadowSegmentEmissionReceiptPath: shadowReceipt.receiptPath ?? null,
    runtimeManifestPath,
    retainedProfilePath,
    feedbackClassification: {
      classification: profile.feedbackClassification.classification,
      advisorySurface: profile.feedbackClassification.advisorySurface,
      authoritativeCaptureTruth: profile.feedbackClassification.authoritativeCaptureTruth,
      preserveAuthorityFloor: profile.feedbackClassification.preserveAuthorityFloor
    },
    primaryLookupKey: profile.proofLookup.primaryLookupKey,
    resolvedSegmentId: resolved.segment.segmentId,
    resolvedPacketTimestamp: packetTimestamp,
    publicationState: resolved.segment.publicationState,
    longPacketIndex: resolved.packetIndex,
    payloadByteCount:
      resolved.packet[packetFamiliesProfile.longPacketFamily.headerPayloadSizeField],
    sameSegmentCrossCheck: profile.feedbackClassification.sameSegmentCrossCheckRequired,
    byteEquivalent,
    proofArtifacts: {
      reconstructedImagePath,
      screenshotFallbackPath,
      crossCheckProofPath
    },
    digests: {
      algorithm: profile.packetDerivedImage.digestAlgorithm,
      reconstructedImageSha256,
      screenshotFallbackSha256
    }
  };

  const receiptPath = path.join(shadowDirectory, profile.outputContract.receiptFileName);
  writeJson(receiptPath, receipt);
  return {
    ...receipt,
    receiptPath
  };
}

function runReviewCaptureSuccessorFixtureShadowAgentFeedbackReader(options = {}, deps = {}) {
  return buildProofReceipt(options, deps);
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = runReviewCaptureSuccessorFixtureShadowAgentFeedbackReader(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor fixture shadow agent feedback reader proof at ${receipt.shadowDirectory}\n`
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
  buildProofReceipt,
  expectedSuccessorFixtureShadowAgentFeedbackReaderReceiptSchema,
  getUsage,
  parseArgs,
  runReviewCaptureSuccessorFixtureShadowAgentFeedbackReader
};
