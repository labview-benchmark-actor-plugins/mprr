#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  loadSuccessorRuntimeSelfTestProofProfile,
  defaultSuccessorRuntimeSelfTestProofProfilePath
} = require('./loadSuccessorRuntimeSelfTestProofProfile.js');
const {
  defaultSuccessorRuntimeSelfTestWriterProfilePath
} = require('./loadSuccessorRuntimeSelfTestWriterProfile.js');
const { loadSuccessorFeedbackSchemaProfile } = require('./loadSuccessorFeedbackSchemaProfile.js');
const {
  loadSuccessorFeedbackPairedSealedSegmentProfile
} = require('./loadSuccessorFeedbackPairedSealedSegmentProfile.js');
const {
  loadSuccessorFeedbackPacketFamiliesProfile
} = require('./loadSuccessorFeedbackPacketFamiliesProfile.js');
const {
  loadSuccessorFeedbackBenchmarkOverlayRetentionProfile
} = require('./loadSuccessorFeedbackBenchmarkOverlayRetentionProfile.js');
const {
  loadSuccessorFeedbackSealedPublicationHandshakeProfile
} = require('./loadSuccessorFeedbackSealedPublicationHandshakeProfile.js');
const {
  buildProofReceipt: buildPacketDerivedImageReaderProof,
  expectedReceiptSchema: expectedPacketDerivedImageReaderReceiptSchema
} = require('./runReviewCaptureSuccessorRuntimePacketDerivedImageReader.js');

const expectedReceiptSchema = 'mprr-successor-runtime-self-test-proof-receipt-v1';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorRuntimeSelfTestProof.js [--profile-path <path>] [--runtime-profile-path <path>] [--output-dir <path>] [--attempt-id <id>] [--existing-output-dir <path>] [--json] [--help]',
    '',
    'Retain one governed machine-characterization proof for successor runtime sealed feedback lag and fail closed on budget overrun or successor contract drift.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDir: null,
    attemptId: null,
    existingOutputDir: null,
    profilePath: defaultSuccessorRuntimeSelfTestProofProfilePath,
    runtimeProfilePath: defaultSuccessorRuntimeSelfTestWriterProfilePath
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
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue('--attempt-id');
      continue;
    }
    if (current === '--existing-output-dir') {
      parsed.existingOutputDir = path.resolve(requireValue('--existing-output-dir'));
      continue;
    }
    if (current === '--profile-path') {
      parsed.profilePath = path.resolve(requireValue('--profile-path'));
      continue;
    }
    if (current === '--runtime-profile-path') {
      parsed.runtimeProfilePath = path.resolve(requireValue('--runtime-profile-path'));
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (parsed.existingOutputDir && (parsed.outputDir || parsed.attemptId)) {
    throw new Error(
      'Successor runtime self-test proof cannot combine --existing-output-dir with --output-dir or --attempt-id.'
    );
  }

  return parsed;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function requireSegment(runtimeManifest, segmentId) {
  const segment = runtimeManifest.segments.find((candidate) => candidate.segmentId === segmentId);
  if (!segment) {
    throw new Error(
      `Successor runtime self-test proof could not resolve retained segment ${segmentId} from the runtime manifest.`
    );
  }

  return segment;
}

function assertContractDrift(
  proofProfile,
  schemaProfile,
  pairedProfile,
  packetFamiliesProfile,
  benchmarkOverlayProfile,
  handshakeProfile,
  writerReceipt,
  runtimeManifest,
  retentionManifest,
  handshakeManifest,
  resolvedSegment,
  segmentManifest,
  writerPublicationReceipt,
  readerEvidenceReceipt,
  packetDerivedReceipt
) {
  if (writerReceipt.runtimeMode !== proofProfile.contractExpectations.requiredRuntimeMode) {
    throw new Error('Successor runtime self-test proof detected contract drift in runtimeMode.');
  }
  if (writerReceipt.activationMode !== proofProfile.contractExpectations.requiredActivationMode) {
    throw new Error('Successor runtime self-test proof detected contract drift in activationMode.');
  }
  if (
    writerReceipt.governedTransportSchemaId !==
    proofProfile.contractExpectations.requiredGovernedTransportSchemaId
  ) {
    throw new Error(
      'Successor runtime self-test proof detected contract drift in governedTransportSchemaId.'
    );
  }
  if (
    writerReceipt.successorExperimentalSchemaId !==
    proofProfile.contractExpectations.requiredSuccessorExperimentalSchemaId
  ) {
    throw new Error(
      'Successor runtime self-test proof detected contract drift in successorExperimentalSchemaId.'
    );
  }
  if (
    writerReceipt.governedTransportSchemaId !==
      schemaProfile.transportSchemaBoundary.currentFrozenTransportSchemaId ||
    writerReceipt.successorExperimentalSchemaId !==
      schemaProfile.transportSchemaBoundary.successorExperimentalSchemaId
  ) {
    throw new Error(
      'Successor runtime self-test proof detected runtime drift from the successor schema boundary frozen by ADR-0041.'
    );
  }
  if (writerReceipt.publicationMode !== pairedProfile.publicationBoundary.publicationMode) {
    throw new Error(
      'Successor runtime self-test proof detected contract drift in publicationMode.'
    );
  }
  if (
    writerReceipt.targetSegmentDurationSeconds !==
      proofProfile.contractExpectations.requiredTargetSegmentDurationSeconds ||
    writerReceipt.targetSegmentDurationSeconds !==
      pairedProfile.publicationBoundary.targetSegmentDurationSeconds ||
    retentionManifest.targetSegmentDurationSeconds !==
      pairedProfile.publicationBoundary.targetSegmentDurationSeconds
  ) {
    throw new Error(
      'Successor runtime self-test proof detected contract drift in targetSegmentDurationSeconds.'
    );
  }
  if (
    runtimeManifest.segmentCount < proofProfile.contractExpectations.minimumRetainedSegmentCount
  ) {
    throw new Error(
      'Successor runtime self-test proof requires at least the governed minimum retained segment count.'
    );
  }
  if (
    runtimeManifest.segmentCount !== retentionManifest.retainedSegmentCount ||
    runtimeManifest.writerPublicationReceiptCount !== handshakeManifest.writerPublicationReceiptCount ||
    runtimeManifest.readerEvidenceReceiptCount !== handshakeManifest.readerEvidenceReceiptCount
  ) {
    throw new Error(
      'Successor runtime self-test proof detected drift between runtime, retention, and handshake manifests.'
    );
  }
  if (handshakeManifest.phaseModel !== proofProfile.contractExpectations.requiredPhaseModel) {
    throw new Error('Successor runtime self-test proof detected contract drift in phaseModel.');
  }
  if (
    handshakeManifest.phaseModel !== handshakeProfile.sealedPublicationHandshake.phaseModel ||
    handshakeManifest.publishedReadableState !==
      proofProfile.contractExpectations.requiredPublicationState
  ) {
    throw new Error(
      'Successor runtime self-test proof detected drift in the sealed-publication handshake boundary.'
    );
  }
  if (
    resolvedSegment.publicationState !== proofProfile.contractExpectations.requiredPublicationState ||
    segmentManifest.publicationState !== proofProfile.contractExpectations.requiredPublicationState ||
    writerPublicationReceipt.publicationState !==
      proofProfile.contractExpectations.requiredPublicationState ||
    readerEvidenceReceipt.consumedPublicationState !==
      proofProfile.contractExpectations.requiredPublicationState
  ) {
    throw new Error(
      'Successor runtime self-test proof detected publication-state drift on retained successor artifacts.'
    );
  }
  if (
    writerPublicationReceipt.receiptType !==
      proofProfile.contractExpectations.requiredWriterReceiptType ||
    readerEvidenceReceipt.evidenceType !==
      proofProfile.contractExpectations.requiredReaderEvidenceType
  ) {
    throw new Error(
      'Successor runtime self-test proof detected contract drift in handshake receipt types.'
    );
  }
  if (
    segmentManifest.sharedSegmentIdentityField !==
      proofProfile.contractExpectations.requiredSharedSegmentIdentityField
  ) {
    throw new Error(
      'Successor runtime self-test proof detected contract drift in the shared segment identity field.'
    );
  }
  if (
    segmentManifest.packetFamilyEmissionStatus !==
      proofProfile.contractExpectations.requiredPacketFamilyEmissionStatus ||
    writerReceipt.packetFamilyEmissionStatus !==
      proofProfile.contractExpectations.requiredPacketFamilyEmissionStatus
  ) {
    throw new Error(
      'Successor runtime self-test proof detected contract drift in packet-family emission status.'
    );
  }
  const expectedFreshnessStates = [
    benchmarkOverlayProfile.benchmarkOverlay.freshnessSemantics.measuredState,
    benchmarkOverlayProfile.benchmarkOverlay.freshnessSemantics.propagatedState
  ];
  if (
    JSON.stringify(segmentManifest.benchmarkFreshnessStates) !==
      JSON.stringify(expectedFreshnessStates) ||
    JSON.stringify(resolvedSegment.benchmarkFreshnessStates) !==
      JSON.stringify(expectedFreshnessStates)
  ) {
    throw new Error(
      'Successor runtime self-test proof detected drift in benchmark freshness semantics.'
    );
  }
  if (
    packetDerivedReceipt.imageReconstructionMode !==
      proofProfile.contractExpectations.requiredImageReconstructionMode ||
    packetDerivedReceipt.imageReconstructionMode !==
      packetFamiliesProfile.longPacketFamily.imageReconstructionMode
  ) {
    throw new Error(
      'Successor runtime self-test proof detected contract drift in image reconstruction mode.'
    );
  }
  if (
    packetDerivedReceipt.byteEquivalent !==
      proofProfile.contractExpectations.requireByteEquivalent ||
    packetDerivedReceipt.sameSegmentCrossCheck !==
      proofProfile.contractExpectations.requireSameSegmentCrossCheck
  ) {
    throw new Error(
      'Successor runtime self-test proof detected drift in the packet-derived image cross-check guarantees.'
    );
  }
  if (packetDerivedReceipt.schemaVersion !== expectedPacketDerivedImageReaderReceiptSchema) {
    throw new Error(
      'Successor runtime self-test proof requires the retained packet-derived image reader receipt schema to remain authoritative.'
    );
  }
  if (
    !resolvedSegment.shortArtifactRelativePath.endsWith(pairedProfile.artifactContract.shortArtifactFileName) ||
    !resolvedSegment.longArtifactRelativePath.endsWith(pairedProfile.artifactContract.longArtifactFileName)
  ) {
    throw new Error(
      'Successor runtime self-test proof detected artifact filename drift against the paired sealed segment contract.'
    );
  }
}

function loadProofInputs(parsed) {
  if (parsed.existingOutputDir) {
    const outputDirectory = parsed.existingOutputDir;
    const packetDerivedReceiptPath = path.join(
      outputDirectory,
      'successor-runtime-packet-derived-image-reader-receipt.json'
    );
    const writerReceiptPath = path.join(outputDirectory, 'successor-runtime-self-test-receipt.json');
    if (!fs.existsSync(packetDerivedReceiptPath) || !fs.existsSync(writerReceiptPath)) {
      throw new Error(
        'Successor runtime self-test proof requires an existing output directory with retained successor-runtime-self-test and packet-derived-image-reader receipts.'
      );
    }

    return {
      outputDirectory,
      packetDerivedReceipt: readJson(packetDerivedReceiptPath),
      writerReceiptPath,
      packetDerivedReceiptPath
    };
  }

  const packetDerivedReceipt = buildPacketDerivedImageReaderProof({
    helpRequested: false,
    json: false,
    outputDir: parsed.outputDir,
    attemptId: parsed.attemptId,
    profilePath: parsed.runtimeProfilePath
  });

  return {
    outputDirectory: packetDerivedReceipt.outputDirectory,
    packetDerivedReceipt,
    writerReceiptPath: packetDerivedReceipt.writerReceiptPath,
    packetDerivedReceiptPath: path.join(
      packetDerivedReceipt.outputDirectory,
      'successor-runtime-packet-derived-image-reader-receipt.json'
    )
  };
}

function buildProofReceipt(parsed) {
  const proofProfile = loadSuccessorRuntimeSelfTestProofProfile(parsed.profilePath);
  const schemaProfile = loadSuccessorFeedbackSchemaProfile();
  const pairedProfile = loadSuccessorFeedbackPairedSealedSegmentProfile();
  const packetFamiliesProfile = loadSuccessorFeedbackPacketFamiliesProfile();
  const benchmarkOverlayProfile = loadSuccessorFeedbackBenchmarkOverlayRetentionProfile();
  const handshakeProfile = loadSuccessorFeedbackSealedPublicationHandshakeProfile();
  const proofInputs = loadProofInputs(parsed);
  const outputDirectory = proofInputs.outputDirectory;
  const writerReceipt = readJson(proofInputs.writerReceiptPath);
  const packetDerivedReceipt = proofInputs.packetDerivedReceipt;
  const runtimeManifest = readJson(writerReceipt.runtimeManifestPath);
  const retentionManifest = readJson(writerReceipt.retentionManifestPath);
  const handshakeManifest = readJson(writerReceipt.handshakeManifestPath);
  const resolvedSegment = requireSegment(runtimeManifest, packetDerivedReceipt.resolvedSegmentId);
  const segmentManifest = readJson(
    path.join(outputDirectory, resolvedSegment.segmentManifestRelativePath)
  );
  const writerPublicationReceipt = readJson(
    path.join(outputDirectory, resolvedSegment.writerPublicationReceiptRelativePath)
  );
  const readerEvidenceReceipt = readJson(
    path.join(outputDirectory, resolvedSegment.readerEvidenceReceiptRelativePath)
  );

  assertContractDrift(
    proofProfile,
    schemaProfile,
    pairedProfile,
    packetFamiliesProfile,
    benchmarkOverlayProfile,
    handshakeProfile,
    writerReceipt,
    runtimeManifest,
    retentionManifest,
    handshakeManifest,
    resolvedSegment,
    segmentManifest,
    writerPublicationReceipt,
    readerEvidenceReceipt,
    packetDerivedReceipt
  );

  const publicationTimestamp = Date.parse(writerPublicationReceipt.generatedAtUtc);
  const readerEvidenceTimestamp = Date.parse(readerEvidenceReceipt.generatedAtUtc);
  const packetDerivedTimestamp = Date.parse(packetDerivedReceipt.generatedAtUtc);
  const measuredReaderEvidenceLagMilliseconds = readerEvidenceTimestamp - publicationTimestamp;
  const measuredFeedbackLagMilliseconds = packetDerivedTimestamp - publicationTimestamp;

  if (
    !Number.isFinite(publicationTimestamp) ||
    !Number.isFinite(readerEvidenceTimestamp) ||
    !Number.isFinite(packetDerivedTimestamp) ||
    measuredReaderEvidenceLagMilliseconds < 0 ||
    measuredFeedbackLagMilliseconds < 0
  ) {
    throw new Error(
      'Successor runtime self-test proof requires monotonic retained timestamps across publication, reader evidence, and packet-derived proof.'
    );
  }

  const maxFeedbackLagMilliseconds = proofProfile.feedbackBudget.maxFeedbackLagSeconds * 1000;
  if (measuredFeedbackLagMilliseconds > maxFeedbackLagMilliseconds) {
    throw new Error(
      `Successor runtime self-test proof exceeded the governed ${proofProfile.feedbackBudget.maxFeedbackLagSeconds}-second feedback budget with ${measuredFeedbackLagMilliseconds} ms.`
    );
  }

  const retainedProfilePath = path.join(
    outputDirectory,
    proofProfile.outputContract.retainedProfileFileName
  );
  const characterizationPath = path.join(
    outputDirectory,
    proofProfile.outputContract.characterizationFileName
  );
  const receiptPath = path.join(outputDirectory, proofProfile.outputContract.receiptFileName);
  writeJson(retainedProfilePath, proofProfile);

  const characterization = {
    resolvedSegmentId: resolvedSegment.segmentId,
    characterizationBasis: proofProfile.feedbackBudget.characterizationBasis,
    maxFeedbackLagSeconds: proofProfile.feedbackBudget.maxFeedbackLagSeconds,
    publicationReceiptGeneratedAtUtc: writerPublicationReceipt.generatedAtUtc,
    readerEvidenceReceiptGeneratedAtUtc: readerEvidenceReceipt.generatedAtUtc,
    packetDerivedProofGeneratedAtUtc: packetDerivedReceipt.generatedAtUtc,
    measuredReaderEvidenceLagMilliseconds,
    measuredFeedbackLagMilliseconds,
    measuredFeedbackLagSeconds: Number((measuredFeedbackLagMilliseconds / 1000).toFixed(6)),
    withinBudget: true
  };
  writeJson(characterizationPath, characterization);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    attemptId: writerReceipt.attemptId,
    governingRequirements: ['MPRR-REQ-166'],
    governingAdrs: ['ADR-0041', 'ADR-0042'],
    retainedProfilePath,
    writerReceiptPath: proofInputs.writerReceiptPath,
    packetDerivedImageReaderReceiptPath: proofInputs.packetDerivedReceiptPath,
    runtimeManifestPath: writerReceipt.runtimeManifestPath,
    retentionManifestPath: writerReceipt.retentionManifestPath,
    handshakeManifestPath: writerReceipt.handshakeManifestPath,
    characterizedSegmentId: resolvedSegment.segmentId,
    feedbackBudget: characterization,
    proofArtifacts: {
      characterizationPath,
      packetDerivedImagePath: packetDerivedReceipt.proofArtifacts.reconstructedImagePath,
      screenshotFallbackPath: packetDerivedReceipt.proofArtifacts.screenshotFallbackPath,
      crossCheckProofPath: packetDerivedReceipt.proofArtifacts.crossCheckProofPath
    },
    contractDriftChecks: {
      runtimeMode: writerReceipt.runtimeMode,
      publicationState: resolvedSegment.publicationState,
      writerReceiptType: writerPublicationReceipt.receiptType,
      readerEvidenceType: readerEvidenceReceipt.evidenceType,
      imageReconstructionMode: packetDerivedReceipt.imageReconstructionMode,
      byteEquivalent: packetDerivedReceipt.byteEquivalent,
      sameSegmentCrossCheck: packetDerivedReceipt.sameSegmentCrossCheck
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

    const receipt = buildProofReceipt(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor runtime self-test proof at ${receipt.outputDirectory}\n`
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
  getUsage,
  parseArgs
};
