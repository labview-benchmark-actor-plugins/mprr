#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  buildRuntimeArtifacts,
  parseArgs: parseWriterArgs
} = require('./runReviewCaptureSuccessorRuntimeSelfTestWriter.js');

const expectedReceiptSchema =
  'mprr-successor-runtime-handshake-reader-receipts-receipt-v1';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorRuntimeHandshakeReaderReceipts.js [--profile-path <path>] [--output-dir <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Retain one governed proof that the successor runtime implements the 4-phase publish-consume handshake with writer publication receipts and reader evidence receipts on real paired sealed segments.'
  ].join('\n');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function buildProofReceipt(parsed) {
  const writerReceipt = buildRuntimeArtifacts(parsed);
  const outputDirectory = writerReceipt.outputDirectory;
  const runtimeManifest = readJson(writerReceipt.runtimeManifestPath);
  const handshakeManifest = readJson(writerReceipt.handshakeManifestPath);

  if (runtimeManifest.segments.length === 0) {
    throw new Error(
      'Successor runtime handshake proof requires at least one retained published-readable segment.'
    );
  }

  const publicationReceipts = runtimeManifest.segments.map((segment) =>
    readJson(path.join(outputDirectory, segment.writerPublicationReceiptRelativePath))
  );
  const readerEvidenceReceipts = runtimeManifest.segments.map((segment) =>
    readJson(path.join(outputDirectory, segment.readerEvidenceReceiptRelativePath))
  );

  for (const segment of runtimeManifest.segments) {
    if (segment.publicationState !== 'published-readable') {
      throw new Error(
        'Successor runtime handshake proof requires retained runtime segments to be published-readable before consumption.'
      );
    }
  }

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    attemptId: writerReceipt.attemptId,
    governingRequirements: ['MPRR-REQ-164'],
    governingAdrs: ['ADR-0041', 'ADR-0042'],
    writerReceiptPath: path.join(outputDirectory, 'successor-runtime-self-test-receipt.json'),
    runtimeManifestPath: writerReceipt.runtimeManifestPath,
    handshakeManifestPath: writerReceipt.handshakeManifestPath,
    phaseModel: handshakeManifest.phaseModel,
    phaseIds: handshakeManifest.phaseIds,
    publishedReadableState: handshakeManifest.publishedReadableState,
    writerPublicationReceiptCount: publicationReceipts.length,
    readerEvidenceReceiptCount: readerEvidenceReceipts.length,
    retainedSegmentIds: handshakeManifest.retainedSegmentIds,
    firstPublishedReadableReceipt: {
      phaseId: publicationReceipts[0].phaseId,
      segmentId: publicationReceipts[0].segmentId,
      receiptType: publicationReceipts[0].receiptType,
      publicationState: publicationReceipts[0].publicationState
    },
    firstReaderEvidenceReceipt: {
      segmentId: readerEvidenceReceipts[0].segmentId,
      evidenceType: readerEvidenceReceipts[0].evidenceType,
      consumerId: readerEvidenceReceipts[0].consumerId,
      consumedPublicationState: readerEvidenceReceipts[0].consumedPublicationState,
      phaseThreeId: readerEvidenceReceipts[0].phaseThree.phaseId,
      phaseFourId: readerEvidenceReceipts[0].phaseFour.phaseId,
      readPosition: readerEvidenceReceipts[0].readPosition
    }
  };

  const receiptPath = path.join(
    outputDirectory,
    'successor-runtime-handshake-reader-receipts-receipt.json'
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
        `Retained successor runtime handshake proof at ${receipt.outputDirectory}\n`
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
