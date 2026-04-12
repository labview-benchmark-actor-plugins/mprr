#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const expectedShadowActivationContractSchema =
  'mprr-successor-fixture-shadow-activation-contract-v1';
const expectedAuthorityFloorContractSchema =
  'mprr-successor-fixture-shadow-authority-floor-contract-v1';
const expectedAttemptRootBoundaryContractSchema =
  'mprr-successor-fixture-shadow-attempt-root-contract-v1';
const expectedShadowContractReceiptSchema =
  'mprr-successor-fixture-shadow-contract-receipt-v1';

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJsonIfExists(filePath, deps = {}) {
  if (!filePath) {
    return null;
  }

  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  if (!existsSyncImpl(filePath)) {
    return null;
  }

  return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')).replace(/^\uFEFF/, ''));
}

function buildVmSuccessorShadowPaths(attemptRoot, profile = {}) {
  const attemptRootPath = path.resolve(attemptRoot);
  const attemptRootContract = profile.attemptRootContract ?? {};
  const shadowDirectory = path.join(
    attemptRootPath,
    attemptRootContract.shadowDirectoryName ?? 'successor-shadow'
  );

  return {
    attemptRoot: attemptRootPath,
    shadowDirectory,
    segmentsDirectory: path.join(
      shadowDirectory,
      attemptRootContract.segmentsDirectoryName ?? 'segments'
    ),
    writerPublicationReceiptsDirectory: path.join(
      shadowDirectory,
      attemptRootContract.writerPublicationReceiptsDirectoryName ?? 'writer-publication-receipts'
    ),
    readerEvidenceReceiptsDirectory: path.join(
      shadowDirectory,
      attemptRootContract.readerEvidenceReceiptsDirectoryName ?? 'reader-evidence-receipts'
    ),
    shadowActivationContractPath: path.join(
      shadowDirectory,
      attemptRootContract.shadowActivationContractFileName
        ?? 'successor-fixture-shadow-activation.contract.json'
    ),
    authorityFloorContractPath: path.join(
      shadowDirectory,
      attemptRootContract.authorityFloorContractFileName
        ?? 'successor-fixture-shadow-authority-floor.contract.json'
    ),
    attemptRootBoundaryContractPath: path.join(
      shadowDirectory,
      attemptRootContract.attemptRootBoundaryContractFileName
        ?? 'successor-fixture-shadow-attempt-root.contract.json'
    ),
    receiptPath: path.join(
      shadowDirectory,
      attemptRootContract.contractReceiptFileName
        ?? 'successor-fixture-shadow-contract-receipt.json'
    ),
    retainedProfilePath: path.join(
      shadowDirectory,
      attemptRootContract.retainedProfileFileName
        ?? 'successor-fixture-shadow-contract-profile.json'
    )
  };
}

function buildShadowActivationContract(profile) {
  return {
    schemaVersion: expectedShadowActivationContractSchema,
    fixtureLaneBoundary: {
      laneId: profile.fixtureLaneBoundary.laneId,
      procedureKind: profile.fixtureLaneBoundary.procedureKind,
      shadowActivationMode: profile.fixtureLaneBoundary.shadowActivationMode,
      defaultShadowMode: profile.fixtureLaneBoundary.defaultShadowMode,
      enabledShadowMode: profile.fixtureLaneBoundary.enabledShadowMode,
      captureActivationPhase: profile.fixtureLaneBoundary.captureActivationPhase,
      sameAttemptRootRequired: profile.fixtureLaneBoundary.sameAttemptRootRequired,
      activationInputs: profile.fixtureLaneBoundary.activationInputs
    },
    schemaBoundary: {
      governedTransportSchemaId: profile.schemaBoundary.governedTransportSchemaId,
      successorExperimentalSchemaId: profile.schemaBoundary.successorExperimentalSchemaId,
      mutatesGovernedTransportSchemaInPlace:
        profile.schemaBoundary.mutatesGovernedTransportSchemaInPlace
    }
  };
}

function buildShadowAuthorityFloorContract(profile) {
  return {
    schemaVersion: expectedAuthorityFloorContractSchema,
    authorityFloor: {
      requiredAuthoritativeSurfaces: profile.authorityFloor.requiredAuthoritativeSurfaces,
      shadowClassification: profile.authorityFloor.shadowClassification,
      allowsShadowToReplaceAuthorityFloor:
        profile.authorityFloor.allowsShadowToReplaceAuthorityFloor,
      requiresExplicitShadowOutcomeRetention:
        profile.authorityFloor.requiresExplicitShadowOutcomeRetention
    },
    invariants: [
      'successor shadow adoption shall not mutate governed transport schema 1.0',
      'successor shadow adoption shall not replace the current raw replay family as authority floor',
      'successor shadow feedback remains advisory until follow-on governance promotes it'
    ]
  };
}

function buildShadowAttemptRootBoundaryContract(profile, paths, options = {}) {
  return {
    schemaVersion: expectedAttemptRootBoundaryContractSchema,
    attemptId: options.attemptId ?? null,
    laneId: profile.fixtureLaneBoundary.laneId,
    procedureKind: profile.fixtureLaneBoundary.procedureKind,
    attemptRoot: paths.attemptRoot,
    shadowDirectory: paths.shadowDirectory,
    siblingAuthoritativeFloor: profile.authorityFloor.requiredAuthoritativeSurfaces,
    coLocatedShadowArtifacts: {
      segmentsDirectory: paths.segmentsDirectory,
      writerPublicationReceiptsDirectory: paths.writerPublicationReceiptsDirectory,
      readerEvidenceReceiptsDirectory: paths.readerEvidenceReceiptsDirectory
    },
    sameAttemptRootRequired: profile.fixtureLaneBoundary.sameAttemptRootRequired
  };
}

function buildShadowContractReceipt(profile, paths, options = {}, now = new Date()) {
  return {
    schemaVersion: expectedShadowContractReceiptSchema,
    generatedAtUtc: now.toISOString(),
    authoritativeOutcome: 'authoritative',
    attemptId: options.attemptId ?? null,
    attemptRoot: paths.attemptRoot,
    shadowDirectory: paths.shadowDirectory,
    governingRequirements: ['MPRR-REQ-167'],
    governingAdrs: ['ADR-0043'],
    fixtureLaneBoundary: {
      laneId: profile.fixtureLaneBoundary.laneId,
      procedureKind: profile.fixtureLaneBoundary.procedureKind,
      shadowActivationMode: profile.fixtureLaneBoundary.shadowActivationMode,
      defaultShadowMode: profile.fixtureLaneBoundary.defaultShadowMode,
      enabledShadowMode: profile.fixtureLaneBoundary.enabledShadowMode,
      captureActivationPhase: profile.fixtureLaneBoundary.captureActivationPhase
    },
    schemaBoundary: {
      governedTransportSchemaId: profile.schemaBoundary.governedTransportSchemaId,
      successorExperimentalSchemaId: profile.schemaBoundary.successorExperimentalSchemaId,
      mutatesGovernedTransportSchemaInPlace:
        profile.schemaBoundary.mutatesGovernedTransportSchemaInPlace,
      replacesCurrentRawReplayAuthorityFloor:
        profile.schemaBoundary.replacesCurrentRawReplayAuthorityFloor
    },
    authorityFloor: {
      requiredAuthoritativeSurfaces: profile.authorityFloor.requiredAuthoritativeSurfaces,
      shadowClassification: profile.authorityFloor.shadowClassification,
      allowsShadowToReplaceAuthorityFloor:
        profile.authorityFloor.allowsShadowToReplaceAuthorityFloor
    },
    provenRuntimeSource: profile.provenRuntimeSource,
    contractArtifacts: {
      shadowActivationContractPath: paths.shadowActivationContractPath,
      authorityFloorContractPath: paths.authorityFloorContractPath,
      attemptRootBoundaryContractPath: paths.attemptRootBoundaryContractPath
    },
    retainedProfilePath: paths.retainedProfilePath
  };
}

function initializeVmSuccessorShadowContract(profile, options = {}, deps = {}) {
  const now = deps.now ?? new Date();
  const paths =
    options.paths
    ?? buildVmSuccessorShadowPaths(options.attemptRoot ?? process.cwd(), profile);
  const shadowActivationContract = buildShadowActivationContract(profile);
  const authorityFloorContract = buildShadowAuthorityFloorContract(profile);
  const attemptRootBoundaryContract = buildShadowAttemptRootBoundaryContract(
    profile,
    paths,
    options
  );
  const receipt = buildShadowContractReceipt(profile, paths, options, now);

  writeJson(paths.shadowActivationContractPath, shadowActivationContract, deps);
  writeJson(paths.authorityFloorContractPath, authorityFloorContract, deps);
  writeJson(paths.attemptRootBoundaryContractPath, attemptRootBoundaryContract, deps);
  writeJson(paths.retainedProfilePath, profile, deps);
  writeJson(paths.receiptPath, receipt, deps);

  return {
    paths,
    shadowActivationContract,
    authorityFloorContract,
    attemptRootBoundaryContract,
    receipt
  };
}

function summarizeVmSuccessorShadowContract(contractOrPaths, deps = {}) {
  if (!contractOrPaths) {
    return null;
  }

  const paths = contractOrPaths.paths ?? contractOrPaths;
  const receipt = contractOrPaths.receipt ?? readJsonIfExists(paths.receiptPath, deps);
  if (!receipt) {
    return null;
  }

  return {
    attemptRoot: paths.attemptRoot ?? receipt.attemptRoot ?? null,
    shadowDirectory: paths.shadowDirectory ?? receipt.shadowDirectory ?? null,
    receiptPath: paths.receiptPath ?? null,
    retainedProfilePath: paths.retainedProfilePath ?? receipt.retainedProfilePath ?? null,
    authoritativeOutcome: receipt.authoritativeOutcome ?? null,
    laneId: receipt.fixtureLaneBoundary?.laneId ?? null,
    shadowActivationMode: receipt.fixtureLaneBoundary?.shadowActivationMode ?? null,
    captureActivationPhase: receipt.fixtureLaneBoundary?.captureActivationPhase ?? null
  };
}

module.exports = {
  expectedShadowActivationContractSchema,
  expectedAuthorityFloorContractSchema,
  expectedAttemptRootBoundaryContractSchema,
  expectedShadowContractReceiptSchema,
  buildVmSuccessorShadowPaths,
  buildShadowActivationContract,
  buildShadowAuthorityFloorContract,
  buildShadowAttemptRootBoundaryContract,
  buildShadowContractReceipt,
  initializeVmSuccessorShadowContract,
  summarizeVmSuccessorShadowContract,
  readJsonIfExists
};
