#!/usr/bin/env node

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
  'mprr-successor-runtime-packet-family-emission-receipt-v1';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorRuntimePacketFamilyEmission.js [--profile-path <path>] [--output-dir <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Retain one governed proof that the successor runtime emits real short, long, and synchronization-pattern packet families on actual successor artifacts.'
  ].join('\n');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function buildProofReceipt(parsed) {
  const writerReceipt = buildRuntimeArtifacts(parsed);
  const packetFamiliesProfile = loadSuccessorFeedbackPacketFamiliesProfile();
  const runtimeManifest = readJson(writerReceipt.runtimeManifestPath);
  const segment = runtimeManifest.segments[0];
  const outputDirectory = writerReceipt.outputDirectory;
  const shortArtifact = readJson(
    path.join(outputDirectory, segment.shortArtifactRelativePath)
  );
  const longArtifact = readJson(
    path.join(outputDirectory, segment.longArtifactRelativePath)
  );

  const shortFrameStartPacket = shortArtifact.packets.find(
    (packet) =>
      packet.packetKind === packetFamiliesProfile.shortPacketFamily.frameStart.packetKind
  );
  const shortFrameEndPacket = shortArtifact.packets.find(
    (packet) =>
      packet.packetKind === packetFamiliesProfile.shortPacketFamily.frameEnd.packetKind
  );
  const longFramePayloadPacket = longArtifact.packets.find(
    (packet) => packet.packetKind === packetFamiliesProfile.longPacketFamily.packetKind
  );

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    attemptId: writerReceipt.attemptId,
    governingRequirements: ['MPRR-REQ-162'],
    governingAdrs: ['ADR-0041', 'ADR-0042'],
    writerReceiptPath: path.join(outputDirectory, 'successor-runtime-self-test-receipt.json'),
    runtimeManifestPath: writerReceipt.runtimeManifestPath,
    segmentId: segment.segmentId,
    packetFamilyEmissionStatus: writerReceipt.packetFamilyEmissionStatus,
    shortPacketFamily: {
      frameStartPacketKind: shortFrameStartPacket.packetKind,
      frameStartPayloadUse: shortFrameStartPacket.payload.benchmarkPayloadUse,
      frameEndPacketKind: shortFrameEndPacket.packetKind,
      frameEndHeaderSummaryFacts: Object.keys(shortFrameEndPacket.headerSummary),
      frameEndPayloadEventFacts: Object.keys(shortFrameEndPacket.payload.events[0]),
      synchronizationPlacement: shortArtifact.packets
        .filter((packet) => packet.packetKind === 'synchronization-pattern')
        .map((packet) => packet.placement)
    },
    longPacketFamily: {
      packetKind: longFramePayloadPacket.packetKind,
      headerPayloadSizeField:
        packetFamiliesProfile.longPacketFamily.headerPayloadSizeField,
      payloadByteCount:
        longFramePayloadPacket[packetFamiliesProfile.longPacketFamily.headerPayloadSizeField],
      imageReconstructionMode:
        packetFamiliesProfile.longPacketFamily.imageReconstructionMode,
      synchronizationPlacement: longArtifact.packets
        .filter((packet) => packet.packetKind === 'synchronization-pattern')
        .map((packet) => packet.placement)
    }
  };

  const receiptPath = path.join(
    outputDirectory,
    'successor-runtime-packet-family-emission-receipt.json'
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
        `Retained successor runtime packet-family emission proof at ${receipt.outputDirectory}\n`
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
