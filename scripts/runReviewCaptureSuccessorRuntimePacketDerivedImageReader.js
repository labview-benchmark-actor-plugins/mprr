#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const {
  buildRuntimeArtifacts,
  parseArgs: parseWriterArgs
} = require('./runReviewCaptureSuccessorRuntimeSelfTestWriter.js');
const {
  loadSuccessorFeedbackPacketFamiliesProfile
} = require('./loadSuccessorFeedbackPacketFamiliesProfile.js');

const expectedReceiptSchema =
  'mprr-successor-runtime-packet-derived-image-reader-receipt-v1';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorRuntimePacketDerivedImageReader.js [--profile-path <path>] [--output-dir <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Retain one governed proof that the successor runtime resolves a real packet timestamp to a published-readable paired segment, reconstructs a byte-equivalent image from long-packet payload, and cross-checks it against the same-segment screenshot fallback.'
  ].join('\n');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function resolveLongPacketByTimestamp(outputDirectory, runtimeManifest, packetFamiliesProfile, packetTimestamp) {
  for (const segment of runtimeManifest.segments) {
    if (segment.publicationState !== 'published-readable') {
      continue;
    }

    const longArtifact = readJson(path.join(outputDirectory, segment.longArtifactRelativePath));
    const packetIndex = longArtifact.packets.findIndex(
      (packet) =>
        packet.packetKind === packetFamiliesProfile.longPacketFamily.packetKind &&
        packet.packetTimestamp === packetTimestamp
    );
    if (packetIndex >= 0) {
      return {
        segment,
        longArtifact,
        packetIndex,
        packet: longArtifact.packets[packetIndex]
      };
    }
  }

  throw new Error(
    `Successor runtime packet-derived image reader could not resolve packet timestamp ${packetTimestamp} to one published-readable paired segment.`
  );
}

function buildProofReceipt(parsed) {
  const writerReceipt = buildRuntimeArtifacts(parsed);
  const packetFamiliesProfile = loadSuccessorFeedbackPacketFamiliesProfile();
  const outputDirectory = writerReceipt.outputDirectory;
  const runtimeManifest = readJson(writerReceipt.runtimeManifestPath);

  if (runtimeManifest.segments.length === 0) {
    throw new Error(
      'Successor runtime packet-derived image reader requires at least one retained published-readable segment.'
    );
  }

  const packetTimestamp = runtimeManifest.segments[0].screenshotFallbackPacketTimestamp;
  const resolved = resolveLongPacketByTimestamp(
    outputDirectory,
    runtimeManifest,
    packetFamiliesProfile,
    packetTimestamp
  );

  const payloadBuffer = Buffer.from(resolved.packet.payloadBytesBase64, 'base64');
  const screenshotFallbackPath = path.join(
    outputDirectory,
    resolved.segment.screenshotFallbackRelativePath
  );
  const screenshotFallbackBuffer = fs.readFileSync(screenshotFallbackPath);
  const reconstructedImagePath = path.join(
    outputDirectory,
    'successor-runtime-packet-derived-image.png'
  );
  const crossCheckProofPath = path.join(
    outputDirectory,
    'successor-runtime-packet-derived-image-cross-check.proof.json'
  );

  fs.writeFileSync(reconstructedImagePath, payloadBuffer);

  const reconstructedImageSha256 = sha256(payloadBuffer);
  const screenshotFallbackSha256 = sha256(screenshotFallbackBuffer);
  const byteEquivalent = reconstructedImageSha256 === screenshotFallbackSha256;
  if (!byteEquivalent) {
    throw new Error(
      'Successor runtime packet-derived image reader requires the reconstructed image and same-segment screenshot fallback to remain byte-equivalent.'
    );
  }

  const crossCheckProof = {
    segmentId: resolved.segment.segmentId,
    packetTimestamp,
    publicationState: resolved.segment.publicationState,
    reconstructedImagePath,
    screenshotFallbackPath,
    reconstructedImageSha256,
    screenshotFallbackSha256,
    byteEquivalent: true,
    sameSegment: true
  };
  fs.writeFileSync(crossCheckProofPath, `${JSON.stringify(crossCheckProof, null, 2)}\n`, 'utf8');

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    attemptId: writerReceipt.attemptId,
    governingRequirements: ['MPRR-REQ-165'],
    governingAdrs: ['ADR-0041', 'ADR-0042'],
    writerReceiptPath: path.join(outputDirectory, 'successor-runtime-self-test-receipt.json'),
    runtimeManifestPath: writerReceipt.runtimeManifestPath,
    resolvedSegmentId: resolved.segment.segmentId,
    resolvedPacketTimestamp: packetTimestamp,
    publicationState: resolved.segment.publicationState,
    longPacketIndex: resolved.packetIndex,
    payloadByteCount:
      resolved.packet[packetFamiliesProfile.longPacketFamily.headerPayloadSizeField],
    imageReconstructionMode: packetFamiliesProfile.longPacketFamily.imageReconstructionMode,
    screenshotFallbackRelativePath: resolved.segment.screenshotFallbackRelativePath,
    proofArtifacts: {
      reconstructedImagePath,
      screenshotFallbackPath,
      crossCheckProofPath
    },
    digests: {
      reconstructedImageSha256,
      screenshotFallbackSha256
    },
    byteEquivalent: true,
    sameSegmentCrossCheck: true
  };

  const receiptPath = path.join(
    outputDirectory,
    'successor-runtime-packet-derived-image-reader-receipt.json'
  );
  fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  return receipt;
}

function main() {
  try {
    const parsed = parseWriterArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = buildProofReceipt(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor runtime packet-derived image reader proof at ${receipt.outputDirectory}\n`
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
  expectedReceiptSchema,
  getUsage
};
