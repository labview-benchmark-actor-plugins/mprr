#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
  loadProcedureProfile
} = require('./loadProcedureProfile.js');
const {
  defaultSuccessorFixtureShadowAdoptionProofProfilePath,
  loadSuccessorFixtureShadowAdoptionProofProfile
} = require('./loadSuccessorFixtureShadowAdoptionProofProfile.js');

const readyReceiptFileName = 'virtualbox-vm-guest-ready-from-zero-receipt.json';
const expectedSuccessorFixtureShadowAdoptionProofReceiptSchema =
  'mprr-real-vm-successor-shadow-adoption-proof-receipt-v1';
const shadowAgentFeedbackReceiptFileName =
  'successor-fixture-shadow-agent-feedback-reader-receipt.json';
const shadowAuthorityFloorReceiptFileName =
  'successor-fixture-shadow-authority-floor-gate-receipt.json';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorFixtureShadowAdoptionProof.js [--procedure-profile <path>] [--profile-path <path>] [--attempt-id <id> | --attempt-output-dir <path>] [--output-path <path>] [--json] [--help]',
    '',
    'Retain one downstream real-attempt proof that explains whether successor shadow adoption met the governed proof boundary on the VM ready-from-zero lane.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
  }

  return value;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    procedureProfilePath: defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
    profilePath: defaultSuccessorFixtureShadowAdoptionProofProfilePath,
    attemptId: null,
    attemptOutputDirectory: null,
    outputPath: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--procedure-profile') {
      parsed.procedureProfilePath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--profile-path') {
      parsed.profilePath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue(current, argv[index + 1]);
      index += 1;
      continue;
    }
    if (current === '--attempt-output-dir') {
      parsed.attemptOutputDirectory = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--output-path') {
      parsed.outputPath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function readJsonIfExists(filePath, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  if (!filePath || !existsSyncImpl(filePath)) {
    return null;
  }

  return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')).replace(/^\uFEFF/, ''));
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function pathExists(filePath, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  return Boolean(filePath) && existsSyncImpl(filePath);
}

function summarizeEvidenceFile(filePath, deps = {}) {
  return {
    path: filePath ?? null,
    exists: pathExists(filePath, deps)
  };
}

function listAttemptDirectories(rootDirectory, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readdirSyncImpl = deps.readdirSyncImpl ?? fs.readdirSync;
  const statSyncImpl = deps.statSyncImpl ?? fs.statSync;
  if (!rootDirectory || !existsSyncImpl(rootDirectory)) {
    return [];
  }

  return readdirSyncImpl(rootDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const directoryPath = path.join(rootDirectory, entry.name);
      const receiptPath = path.join(directoryPath, readyReceiptFileName);
      const modifiedAtMs = existsSyncImpl(receiptPath)
        ? statSyncImpl(receiptPath).mtimeMs
        : statSyncImpl(directoryPath).mtimeMs;
      return {
        directoryPath,
        receiptPath,
        hasReceipt: existsSyncImpl(receiptPath),
        modifiedAtMs
      };
    })
    .filter((entry) => entry.hasReceipt)
    .sort((left, right) => right.modifiedAtMs - left.modifiedAtMs);
}

function findLatestAttemptOutputDirectory(rootDirectory, deps = {}) {
  const candidates = listAttemptDirectories(rootDirectory, deps);
  if (candidates.length === 0) {
    throw new Error(
      `No retained ready-from-zero attempt receipts were found under ${rootDirectory}.`
    );
  }

  return candidates[0].directoryPath;
}

function buildProofPaths(attemptOutputDirectory, profile) {
  const outputDirectory = path.resolve(attemptOutputDirectory);
  const proofDirectory = path.join(outputDirectory, profile.outputContract.proofDirectoryName);
  return {
    attemptOutputDirectory: outputDirectory,
    readyReceiptPath: path.join(outputDirectory, readyReceiptFileName),
    proofDirectory,
    proofReceiptPath: path.join(proofDirectory, profile.outputContract.receiptFileName),
    retainedProfilePath: path.join(proofDirectory, profile.outputContract.retainedProfileFileName),
    characterizationPath: path.join(
      proofDirectory,
      profile.outputContract.characterizationFileName
    )
  };
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const procedureProfile = (deps.loadProcedureProfileImpl ?? loadProcedureProfile)(
    parsed.procedureProfilePath ?? defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
    deps
  );
  const proofProfile =
    (deps.loadSuccessorFixtureShadowAdoptionProofProfileImpl
      ?? loadSuccessorFixtureShadowAdoptionProofProfile)(
      parsed.profilePath ?? defaultSuccessorFixtureShadowAdoptionProofProfilePath,
      deps
    );
  const outputRoot = procedureProfile.fixtureArtifactRoots?.vmGuestReadyReceiptRoot;
  if (!outputRoot) {
    throw new Error('Procedure profile is missing fixtureArtifactRoots.vmGuestReadyReceiptRoot.');
  }

  const attemptOutputDirectory = parsed.attemptOutputDirectory
    ? path.resolve(parsed.attemptOutputDirectory)
    : parsed.attemptId
      ? path.join(outputRoot, parsed.attemptId)
      : findLatestAttemptOutputDirectory(outputRoot, deps);
  const paths = buildProofPaths(attemptOutputDirectory, proofProfile);

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    procedureProfile,
    proofProfile,
    attemptOutputDirectory,
    outputPath: parsed.outputPath ?? paths.proofReceiptPath,
    paths
  };
}

function buildBlockingReason(message, extra = {}) {
  return { reason: message, ...extra };
}

function resolveShadowEvidence(readyReceipt, deps = {}) {
  const embeddedShadowReceipt = readyReceipt?.successorShadow ?? null;
  const shadowReceipt = (() => {
    const receiptPath = embeddedShadowReceipt?.receiptPath ?? null;
    const loadedReceipt = readJsonIfExists(receiptPath, deps);
    if (loadedReceipt) {
      return {
        ...loadedReceipt,
        receiptPath: loadedReceipt.receiptPath ?? receiptPath
      };
    }
    return embeddedShadowReceipt;
  })();
  const shadowDirectory =
    shadowReceipt?.shadowDirectory
    ?? (shadowReceipt?.runtimeManifestPath
      ? path.dirname(shadowReceipt.runtimeManifestPath)
      : shadowReceipt?.receiptPath
        ? path.dirname(shadowReceipt.receiptPath)
        : null);
  const embeddedAgentFeedbackReceipt = readyReceipt?.successorShadowAgentFeedback ?? null;
  const agentFeedbackReceipt = (() => {
    const receiptPath =
      embeddedAgentFeedbackReceipt?.receiptPath
      ?? (shadowDirectory
        ? path.join(shadowDirectory, shadowAgentFeedbackReceiptFileName)
        : null);
    const loadedReceipt = readJsonIfExists(receiptPath, deps);
    if (loadedReceipt) {
      return {
        ...loadedReceipt,
        receiptPath: loadedReceipt.receiptPath ?? receiptPath
      };
    }
    return embeddedAgentFeedbackReceipt;
  })();
  const embeddedAuthorityFloorReceipt = readyReceipt?.successorShadowAuthorityFloor ?? null;
  const authorityFloorReceipt = (() => {
    const receiptPath =
      embeddedAuthorityFloorReceipt?.receiptPath
      ?? (shadowDirectory
        ? path.join(shadowDirectory, shadowAuthorityFloorReceiptFileName)
        : null);
    const loadedReceipt = readJsonIfExists(receiptPath, deps);
    if (loadedReceipt) {
      return {
        ...loadedReceipt,
        receiptPath: loadedReceipt.receiptPath ?? receiptPath
      };
    }
    return embeddedAuthorityFloorReceipt;
  })();
  const runtimeManifest = shadowReceipt?.runtimeManifestPath
    ? readJsonIfExists(shadowReceipt.runtimeManifestPath, deps)
    : null;
  const resolvedSegment = runtimeManifest?.segments?.find(
    (segment) => segment.segmentId === agentFeedbackReceipt?.resolvedSegmentId
  ) ?? null;
  const writerPublicationReceipt = (() => {
    if (
      !runtimeManifest
      || !agentFeedbackReceipt?.resolvedSegmentId
    ) {
      return null;
    }
    if (!resolvedSegment?.writerPublicationReceiptRelativePath) {
      return null;
    }
    return readJsonIfExists(
      path.join(path.dirname(shadowReceipt.runtimeManifestPath), resolvedSegment.writerPublicationReceiptRelativePath),
      deps
    );
  })();
  const readerEvidenceReceipt = (() => {
    if (
      !runtimeManifest
      || !agentFeedbackReceipt?.resolvedSegmentId
    ) {
      return null;
    }
    if (!resolvedSegment?.readerEvidenceReceiptRelativePath) {
      return null;
    }
    return readJsonIfExists(
      path.join(path.dirname(shadowReceipt.runtimeManifestPath), resolvedSegment.readerEvidenceReceiptRelativePath),
      deps
    );
  })();

  return {
    shadowReceipt,
    agentFeedbackReceipt,
    authorityFloorReceipt,
    runtimeManifest,
    resolvedSegment,
    writerPublicationReceipt,
    readerEvidenceReceipt
  };
}

function evaluateAttemptProof(readiness, proofProfile, deps = {}) {
  const blockingReasons = [];
  const readyReceipt = readiness.readyReceipt;
  const {
    shadowReceipt,
    agentFeedbackReceipt,
    authorityFloorReceipt,
    runtimeManifest,
    resolvedSegment,
    writerPublicationReceipt,
    readerEvidenceReceipt
  } = resolveShadowEvidence(readyReceipt, deps);

  if (!readyReceipt) {
    blockingReasons.push(buildBlockingReason('ready-receipt-missing'));
  }

  if (!shadowReceipt) {
    blockingReasons.push(buildBlockingReason('successor-shadow-receipt-missing'));
  } else if (shadowReceipt.authoritativeOutcome !== 'authoritative') {
    blockingReasons.push(
      buildBlockingReason('successor-shadow-not-authoritative', {
        authoritativeOutcome: shadowReceipt.authoritativeOutcome ?? null
      })
    );
  }

  if (!agentFeedbackReceipt) {
    blockingReasons.push(buildBlockingReason('successor-shadow-agent-feedback-receipt-missing'));
  } else if (agentFeedbackReceipt.authoritativeOutcome !== 'authoritative') {
    blockingReasons.push(
      buildBlockingReason('successor-shadow-agent-feedback-not-authoritative', {
        authoritativeOutcome: agentFeedbackReceipt.authoritativeOutcome ?? null
      })
    );
  } else {
    if (
      agentFeedbackReceipt.feedbackClassification?.classification
      !== proofProfile.contractExpectations.requiredAdvisoryClassification
    ) {
      blockingReasons.push(
        buildBlockingReason('successor-shadow-advisory-classification-mismatch', {
          classification:
            agentFeedbackReceipt.feedbackClassification?.classification ?? null
        })
      );
    }
    if (
      proofProfile.contractExpectations.requireSameSegmentCrossCheck
      && agentFeedbackReceipt.sameSegmentCrossCheck !== true
    ) {
      blockingReasons.push(buildBlockingReason('successor-shadow-same-segment-cross-check-missing'));
    }
    if (
      proofProfile.contractExpectations.requireByteEquivalent
      && agentFeedbackReceipt.byteEquivalent !== true
    ) {
      blockingReasons.push(buildBlockingReason('successor-shadow-byte-equivalence-missing'));
    }
  }

  if (!authorityFloorReceipt) {
    blockingReasons.push(buildBlockingReason('successor-shadow-authority-floor-receipt-missing'));
  } else if (authorityFloorReceipt.authoritativeOutcome !== 'authoritative') {
    blockingReasons.push(
      buildBlockingReason('successor-shadow-authority-floor-not-authoritative', {
        authoritativeOutcome: authorityFloorReceipt.authoritativeOutcome ?? null
      })
    );
  } else {
    if (
      authorityFloorReceipt.authoritativeAttemptClassification
      !== proofProfile.contractExpectations.requiredAuthorityFloorClassification
    ) {
      blockingReasons.push(
        buildBlockingReason('successor-shadow-authority-floor-classification-mismatch', {
          authoritativeAttemptClassification:
            authorityFloorReceipt.authoritativeAttemptClassification ?? null
        })
      );
    }
    if (
      proofProfile.contractExpectations.requireShadowPromotionDisabled
      && authorityFloorReceipt.shadowPromotionAllowed !== false
    ) {
      blockingReasons.push(buildBlockingReason('successor-shadow-promotion-not-disabled'));
    }
    if (authorityFloorReceipt.shadowOutcomeRetainedExplicitly !== true) {
      blockingReasons.push(buildBlockingReason('successor-shadow-outcome-not-retained-explicitly'));
    }
  }

  if (!runtimeManifest) {
    blockingReasons.push(buildBlockingReason('successor-shadow-runtime-manifest-missing'));
  }
  if (runtimeManifest && !resolvedSegment) {
    blockingReasons.push(buildBlockingReason('successor-shadow-resolved-segment-missing'));
  }
  if (!writerPublicationReceipt) {
    blockingReasons.push(buildBlockingReason('successor-shadow-writer-publication-receipt-missing'));
  }
  if (!readerEvidenceReceipt) {
    blockingReasons.push(buildBlockingReason('successor-shadow-reader-evidence-receipt-missing'));
  }
  if (
    resolvedSegment
    && resolvedSegment.publicationState !== proofProfile.contractExpectations.requiredPublicationState
  ) {
    blockingReasons.push(
      buildBlockingReason('successor-shadow-publication-state-mismatch', {
        publicationState: resolvedSegment.publicationState ?? null,
        requiredPublicationState: proofProfile.contractExpectations.requiredPublicationState
      })
    );
  }
  if (
    writerPublicationReceipt
    && writerPublicationReceipt.publicationState !== proofProfile.contractExpectations.requiredPublicationState
  ) {
    blockingReasons.push(
      buildBlockingReason('successor-shadow-writer-publication-state-mismatch', {
        publicationState: writerPublicationReceipt.publicationState ?? null,
        requiredPublicationState: proofProfile.contractExpectations.requiredPublicationState
      })
    );
  }

  let characterization = null;
  if (writerPublicationReceipt && agentFeedbackReceipt) {
    const publicationTimestamp = Date.parse(writerPublicationReceipt.generatedAtUtc);
    const readerEvidenceTimestamp = Date.parse(readerEvidenceReceipt?.generatedAtUtc ?? '');
    const advisoryFeedbackTimestamp = Date.parse(agentFeedbackReceipt.generatedAtUtc);
    const measuredReaderEvidenceLagMilliseconds = readerEvidenceTimestamp - publicationTimestamp;
    const measuredFeedbackLagMilliseconds = advisoryFeedbackTimestamp - publicationTimestamp;

    if (
      !Number.isFinite(publicationTimestamp)
      || !Number.isFinite(readerEvidenceTimestamp)
      || !Number.isFinite(advisoryFeedbackTimestamp)
      || measuredReaderEvidenceLagMilliseconds < 0
      || measuredFeedbackLagMilliseconds < 0
    ) {
      blockingReasons.push(buildBlockingReason('successor-shadow-feedback-timestamps-not-monotonic'));
    } else {
      characterization = {
        characterizationBasis: proofProfile.feedbackBudget.characterizationBasis,
        maxFeedbackLagSeconds: proofProfile.feedbackBudget.maxFeedbackLagSeconds,
        publicationReceiptGeneratedAtUtc: writerPublicationReceipt.generatedAtUtc,
        readerEvidenceReceiptGeneratedAtUtc: readerEvidenceReceipt.generatedAtUtc,
        advisoryFeedbackReceiptGeneratedAtUtc: agentFeedbackReceipt.generatedAtUtc,
        measuredReaderEvidenceLagMilliseconds,
        measuredFeedbackLagMilliseconds,
        measuredFeedbackLagSeconds: Number((measuredFeedbackLagMilliseconds / 1000).toFixed(6)),
        withinBudget:
          measuredFeedbackLagMilliseconds
          <= proofProfile.feedbackBudget.maxFeedbackLagSeconds * 1000
      };
      if (!characterization.withinBudget) {
        blockingReasons.push(
          buildBlockingReason('successor-shadow-feedback-lag-over-budget', {
            measuredFeedbackLagMilliseconds,
            maxFeedbackLagMilliseconds:
              proofProfile.feedbackBudget.maxFeedbackLagSeconds * 1000
          })
        );
      }
    }
  }

  return {
    status: blockingReasons.length === 0 ? 'authoritative' : 'blocked',
    blockingReasons,
    characterization,
    evidence: {
      readyReceipt,
      shadowReceipt,
      agentFeedbackReceipt,
      authorityFloorReceipt,
      runtimeManifest,
      resolvedSegment,
      writerPublicationReceipt,
      readerEvidenceReceipt
    }
  };
}

function buildProofReceipt(options = {}, deps = {}) {
  const effective = resolveEffectiveOptions(options, deps);
  const readyReceipt = readJsonIfExists(effective.paths.readyReceiptPath, deps);
  const evaluation = evaluateAttemptProof({ readyReceipt }, effective.proofProfile, deps);
  writeJson(effective.paths.retainedProfilePath, effective.proofProfile, deps);
  if (evaluation.characterization) {
    writeJson(effective.paths.characterizationPath, evaluation.characterization, deps);
  }

  const receipt = {
    schemaVersion: expectedSuccessorFixtureShadowAdoptionProofReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    status: evaluation.status,
    attemptOutputDirectory: effective.attemptOutputDirectory,
    attemptId: path.basename(effective.attemptOutputDirectory),
    governingRequirements: ['MPRR-REQ-171'],
    governingAdrs: ['ADR-0043'],
    message:
      evaluation.status === 'authoritative'
        ? 'Real successor shadow adoption proof is authoritative.'
        : `Proof blocked: ${evaluation.blockingReasons.map((entry) => entry.reason).join(', ')}.`,
    retainedProfilePath: effective.paths.retainedProfilePath,
    characterizationPath: evaluation.characterization ? effective.paths.characterizationPath : null,
    blockingReasons: evaluation.blockingReasons,
    evidence: {
      readyReceipt: summarizeEvidenceFile(effective.paths.readyReceiptPath, deps),
      shadowReceipt: summarizeEvidenceFile(
        evaluation.evidence.shadowReceipt?.receiptPath ?? null,
        deps
      ),
      agentFeedbackReceipt: summarizeEvidenceFile(
        evaluation.evidence.agentFeedbackReceipt?.receiptPath ?? null,
        deps
      ),
      authorityFloorReceipt: summarizeEvidenceFile(
        evaluation.evidence.authorityFloorReceipt?.receiptPath ?? null,
        deps
      ),
      runtimeManifest: summarizeEvidenceFile(
        evaluation.evidence.shadowReceipt?.runtimeManifestPath ?? null,
        deps
      ),
      writerPublicationReceipt: summarizeEvidenceFile(
        evaluation.evidence.resolvedSegment?.writerPublicationReceiptRelativePath
          ? path.join(
              path.dirname(evaluation.evidence.shadowReceipt.runtimeManifestPath),
              evaluation.evidence.resolvedSegment.writerPublicationReceiptRelativePath
            )
          : null,
        deps
      ),
      readerEvidenceReceipt: summarizeEvidenceFile(
        evaluation.evidence.resolvedSegment?.readerEvidenceReceiptRelativePath
          ? path.join(
              path.dirname(evaluation.evidence.shadowReceipt.runtimeManifestPath),
              evaluation.evidence.resolvedSegment.readerEvidenceReceiptRelativePath
            )
          : null,
        deps
      )
    },
    proofBoundary: {
      shadowArtifactsRetained:
        evaluation.evidence.shadowReceipt?.authoritativeOutcome === 'authoritative',
      advisoryFeedbackRetained:
        evaluation.evidence.agentFeedbackReceipt?.authoritativeOutcome === 'authoritative',
      authorityFloorRetained:
        evaluation.evidence.authorityFloorReceipt?.authoritativeOutcome === 'authoritative',
      sameSegmentCrossCheck:
        evaluation.evidence.agentFeedbackReceipt?.sameSegmentCrossCheck ?? null,
      byteEquivalent: evaluation.evidence.agentFeedbackReceipt?.byteEquivalent ?? null,
      publicationState: evaluation.evidence.resolvedSegment?.publicationState ?? null,
      authoritativeAttemptClassification:
        evaluation.evidence.authorityFloorReceipt?.authoritativeAttemptClassification ?? null
    },
    feedbackBudget: evaluation.characterization
  };
  writeJson(effective.outputPath, receipt, deps);
  return {
    ...receipt,
    receiptPath: effective.outputPath
  };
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
        `Retained successor fixture shadow adoption proof at ${receipt.receiptPath}\n`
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
  expectedSuccessorFixtureShadowAdoptionProofReceiptSchema,
  getUsage,
  parseArgs
};
