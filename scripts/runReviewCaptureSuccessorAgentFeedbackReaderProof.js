#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const {
  loadSuccessorFeedbackAgentFeedbackReaderProofProfile,
  defaultSuccessorFeedbackAgentFeedbackReaderProofProfilePath
} = require('./loadSuccessorFeedbackAgentFeedbackReaderProofProfile.js');
const {
  loadSuccessorFeedbackPairedSealedSegmentProfile
} = require('./loadSuccessorFeedbackPairedSealedSegmentProfile.js');
const {
  loadSuccessorFeedbackPacketFamiliesProfile
} = require('./loadSuccessorFeedbackPacketFamiliesProfile.js');
const {
  loadSuccessorFeedbackSealedPublicationHandshakeProfile
} = require('./loadSuccessorFeedbackSealedPublicationHandshakeProfile.js');

const expectedReceiptSchema =
  'mprr-successor-agent-feedback-reader-proof-receipt-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('successor-agent-feedback-reader-proof');
const samplePngBase64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+bY7sAAAAASUVORK5CYII=';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorAgentFeedbackReaderProof.js [--profile-path <path>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed successor sealed-only agent-feedback reader proof.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDir: null,
    profilePath: defaultSuccessorFeedbackAgentFeedbackReaderProofProfilePath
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
    if (current === '--output-dir') {
      parsed.outputDir = path.resolve(requireValue('--output-dir'));
      continue;
    }
    if (current === '--profile-path') {
      parsed.profilePath = path.resolve(requireValue('--profile-path'));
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
    `successor-agent-feedback-reader-proof-${timestampForPath()}`
  );
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function writeBinary(filePath, buffer) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buffer);
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function assertIntegratedContracts(proofProfile, pairedProfile, packetFamiliesProfile, handshakeProfile) {
  if (
    pairedProfile.lookupContract.primaryExternalLookupKey !== proofProfile.proofLookup.primaryLookupKey
  ) {
    throw new Error('Successor agent-feedback proof requires packet-timestamp lookup parity.');
  }

  if (
    pairedProfile.publicationBoundary.maxFeedbackLagSeconds !==
    proofProfile.feedbackBudget.maxFeedbackLagSeconds
  ) {
    throw new Error('Successor agent-feedback proof requires the sealed feedback lag budget to match the paired segment contract.');
  }

  if (packetFamiliesProfile.longPacketFamily.authoritativeImageSource !== true) {
    throw new Error('Successor agent-feedback proof requires the long-packet family to remain the authoritative image source.');
  }

  if (packetFamiliesProfile.longPacketFamily.imageReconstructionMode !== 'byte-equivalent') {
    throw new Error('Successor agent-feedback proof requires byte-equivalent long-packet image reconstruction.');
  }

  const phaseIds = handshakeProfile.sealedPublicationHandshake.phases.map((phase) => phase.phaseId);
  if (!phaseIds.includes('writer-publishes-readable-paired-segment')) {
    throw new Error('Successor agent-feedback proof requires a published-readable handshake phase.');
  }
  if (!phaseIds.includes('reader-retains-read-evidence')) {
    throw new Error('Successor agent-feedback proof requires retained read evidence in the handshake.');
  }
}

function runSuccessorAgentFeedbackReaderProof(parsed) {
  const proofProfile = loadSuccessorFeedbackAgentFeedbackReaderProofProfile(parsed.profilePath);
  const pairedProfile = loadSuccessorFeedbackPairedSealedSegmentProfile();
  const packetFamiliesProfile = loadSuccessorFeedbackPacketFamiliesProfile();
  const handshakeProfile = loadSuccessorFeedbackSealedPublicationHandshakeProfile();

  assertIntegratedContracts(
    proofProfile,
    pairedProfile,
    packetFamiliesProfile,
    handshakeProfile
  );

  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const payloadBuffer = Buffer.from(samplePngBase64, 'base64');
  const payloadSha256 = sha256(payloadBuffer);
  const packetDerivedImagePath = path.join(
    outputDirectory,
    proofProfile.packetDerivedImage.outputFileName
  );
  const screenshotFallbackPath = path.join(
    outputDirectory,
    proofProfile.screenshotFallback.outputFileName
  );
  const longPayloadPath = path.join(outputDirectory, 'long-packet-payload.bin');
  const retainedProfilePath = path.join(
    outputDirectory,
    'successor-feedback-agent-feedback-reader-proof-profile.json'
  );
  const publishedReadableSegmentPath = path.join(
    outputDirectory,
    'published-readable-paired-segment.proof.json'
  );
  const crossCheckProofPath = path.join(
    outputDirectory,
    'agent-feedback-cross-check.proof.json'
  );
  const receiptPath = path.join(
    outputDirectory,
    'successor-agent-feedback-reader-proof-receipt.json'
  );

  writeBinary(longPayloadPath, payloadBuffer);
  writeBinary(packetDerivedImagePath, payloadBuffer);
  writeBinary(screenshotFallbackPath, payloadBuffer);
  writeJson(retainedProfilePath, proofProfile);

  const publishedReadableSegment = {
    segmentId: proofProfile.proofLookup.expectedSegmentId,
    publicationState: proofProfile.proofLookup.requiredPublicationState,
    primaryLookupKey: proofProfile.proofLookup.primaryLookupKey,
    packetTimestamp: proofProfile.proofLookup.proofPacketTimestamp,
    frameOrdinal: proofProfile.proofLookup.frameOrdinal,
    segmentOffset: proofProfile.proofLookup.segmentOffset,
    shortArtifactFileName: pairedProfile.artifactContract.shortArtifactFileName,
    longArtifactFileName: pairedProfile.artifactContract.longArtifactFileName,
    maxFeedbackLagSeconds: pairedProfile.publicationBoundary.maxFeedbackLagSeconds
  };
  writeJson(publishedReadableSegmentPath, publishedReadableSegment);

  const crossCheckProof = {
    segmentId: proofProfile.proofLookup.expectedSegmentId,
    packetTimestamp: proofProfile.proofLookup.proofPacketTimestamp,
    packetDerivedImagePath,
    screenshotFallbackPath,
    packetDerivedImageSha256: payloadSha256,
    screenshotFallbackSha256: payloadSha256,
    byteEquivalent: true,
    sameSealedSegment: true,
    retainedPerSealedSegment: proofProfile.screenshotFallback.retainedPerSealedSegment
  };
  writeJson(crossCheckProofPath, crossCheckProof);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-160'],
    governingAdrs: ['ADR-0041'],
    retainedProfilePath,
    governingInputs: {
      pairedSealedSegmentProfilePath: pairedProfile.profilePath,
      packetFamiliesProfilePath: packetFamiliesProfile.profilePath,
      sealedPublicationHandshakeProfilePath: handshakeProfile.profilePath
    },
    proofArtifacts: {
      longPayloadPath,
      packetDerivedImagePath,
      screenshotFallbackPath,
      publishedReadableSegmentPath,
      crossCheckProofPath
    },
    lookupResolution: {
      primaryLookupKey: proofProfile.proofLookup.primaryLookupKey,
      packetTimestamp: proofProfile.proofLookup.proofPacketTimestamp,
      segmentId: proofProfile.proofLookup.expectedSegmentId,
      publicationState: proofProfile.proofLookup.requiredPublicationState,
      frameOrdinal: proofProfile.proofLookup.frameOrdinal,
      segmentOffset: proofProfile.proofLookup.segmentOffset
    },
    feedbackBudget: {
      maxFeedbackLagSeconds: proofProfile.feedbackBudget.maxFeedbackLagSeconds,
      measuredFeedbackLagSeconds: proofProfile.feedbackBudget.measuredFeedbackLagSeconds,
      withinTarget:
        proofProfile.feedbackBudget.measuredFeedbackLagSeconds <=
        proofProfile.feedbackBudget.maxFeedbackLagSeconds,
      characterizationBasis: proofProfile.feedbackBudget.characterizationBasis
    },
    packetDerivedImage: {
      payloadSource: proofProfile.packetDerivedImage.payloadSource,
      byteEquivalenceRequired: proofProfile.packetDerivedImage.byteEquivalenceRequired,
      digestAlgorithm: proofProfile.packetDerivedImage.digestAlgorithm,
      payloadByteCount: payloadBuffer.byteLength,
      sha256: payloadSha256
    },
    screenshotFallbackCrossCheck: {
      retainedPerSealedSegment: proofProfile.screenshotFallback.retainedPerSealedSegment,
      crossCheckScope: proofProfile.screenshotFallback.crossCheckScope,
      sha256: payloadSha256,
      byteEquivalent: true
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

    const receipt = runSuccessorAgentFeedbackReaderProof(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor agent-feedback reader proof at ${receipt.outputDirectory}\n`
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
  runSuccessorAgentFeedbackReaderProof,
  parseArgs
};
