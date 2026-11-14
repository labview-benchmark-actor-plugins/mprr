#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  buildRuntimeArtifacts,
  parseArgs: parseWriterArgs
} = require('./runReviewCaptureSuccessorRuntimeSelfTestWriter.js');
const {
  loadSuccessorFeedbackBenchmarkOverlayRetentionProfile
} = require('./loadSuccessorFeedbackBenchmarkOverlayRetentionProfile.js');

const expectedReceiptSchema =
  'mprr-successor-runtime-retention-eviction-receipt-v1';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorRuntimeRetentionEviction.js [--profile-path <path>] [--output-dir <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Retain one governed proof that the successor runtime applies time-based segmentation, storage-budget-based eviction, and explicit benchmark freshness semantics on actual successor artifacts.'
  ].join('\n');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function buildProofReceipt(parsed) {
  const writerReceipt = buildRuntimeArtifacts(parsed);
  const benchmarkOverlayProfile = loadSuccessorFeedbackBenchmarkOverlayRetentionProfile();
  const outputDirectory = writerReceipt.outputDirectory;
  const runtimeManifest = readJson(writerReceipt.runtimeManifestPath);
  const retentionManifest = readJson(writerReceipt.retentionManifestPath);
  const retainedShortArtifacts = runtimeManifest.segments.map((segment) =>
    readJson(path.join(outputDirectory, segment.shortArtifactRelativePath))
  );
  const preservedFreshnessStates = Array.from(
    new Set(
      retainedShortArtifacts.flatMap((artifact) =>
        artifact.packets
          .filter((packet) => packet.packetKind === 'frame-start')
          .map((packet) => packet.payload.samplingStatus)
      )
    )
  ).sort();
  const evictionReceipts = retentionManifest.evictionReceiptRelativePaths.map((receiptRelativePath) =>
    readJson(path.join(outputDirectory, receiptRelativePath))
  );

  if (!preservedFreshnessStates.includes('fresh') || !preservedFreshnessStates.includes('carried-forward')) {
    throw new Error(
      'Successor runtime retention proof requires retained short artifacts to preserve explicit fresh and carried-forward benchmark states.'
    );
  }
  if (evictionReceipts.length === 0) {
    throw new Error(
      'Successor runtime retention proof requires at least one retained eviction receipt.'
    );
  }

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    attemptId: writerReceipt.attemptId,
    governingRequirements: ['MPRR-REQ-163'],
    governingAdrs: ['ADR-0041', 'ADR-0042'],
    writerReceiptPath: path.join(outputDirectory, 'successor-runtime-self-test-receipt.json'),
    runtimeManifestPath: writerReceipt.runtimeManifestPath,
    retentionManifestPath: writerReceipt.retentionManifestPath,
    segmentationMode: retentionManifest.segmentationMode,
    targetSegmentDurationSeconds: retentionManifest.targetSegmentDurationSeconds,
    storageBudgetBytes: retentionManifest.storageBudgetBytes,
    storageBudgetScope: retentionManifest.storageBudgetScope,
    evictionPolicy: retentionManifest.evictionPolicy,
    benchmarkFreshnessSemantics: {
      measuredState: benchmarkOverlayProfile.benchmarkOverlay.freshnessSemantics.measuredState,
      propagatedState:
        benchmarkOverlayProfile.benchmarkOverlay.freshnessSemantics.propagatedState,
      preservedStates: preservedFreshnessStates
    },
    emittedSegmentCount: retentionManifest.emittedSegmentCount,
    retainedSegmentCount: retentionManifest.retainedSegmentCount,
    evictedSegmentCount: retentionManifest.evictedSegmentCount,
    retainedSegmentIds: retentionManifest.retainedSegmentIds,
    evictedSegmentIds: retentionManifest.evictedSegmentIds,
    evictionReceipts: evictionReceipts.map((evictionReceipt) => ({
      evictionOrdinal: evictionReceipt.evictionOrdinal,
      evictedSegmentId: evictionReceipt.evictedSegment.segmentId,
      totalRetainedBytesBeforeEviction: evictionReceipt.totalRetainedBytesBeforeEviction,
      totalRetainedBytesAfterEviction: evictionReceipt.totalRetainedBytesAfterEviction
    }))
  };

  const receiptPath = path.join(
    outputDirectory,
    'successor-runtime-retention-eviction-receipt.json'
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
        `Retained successor runtime retention-and-eviction proof at ${receipt.outputDirectory}\n`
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
