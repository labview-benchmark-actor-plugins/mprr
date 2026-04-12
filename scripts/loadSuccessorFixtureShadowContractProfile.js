#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorFixtureShadowContractProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-fixture-shadow.contract.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor fixture shadow contract profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor fixture shadow contract profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor fixture shadow contract profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorFixtureShadowContractProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Successor fixture shadow contract profile root must be one JSON object.');
  }

  if (payload.schemaVersion !== 'mprr-successor-fixture-shadow-contract-profile-v1') {
    throw new Error(
      `Successor fixture shadow contract profile requires schemaVersion mprr-successor-fixture-shadow-contract-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const fixtureLaneBoundary = payload.fixtureLaneBoundary ?? {};
  const activationInputs = fixtureLaneBoundary.activationInputs ?? {};
  const attemptRootContract = payload.attemptRootContract ?? {};
  const schemaBoundary = payload.schemaBoundary ?? {};
  const authorityFloor = payload.authorityFloor ?? {};
  const provenRuntimeSource = payload.provenRuntimeSource ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    fixtureLaneBoundary: {
      laneId: requireNonEmptyString(fixtureLaneBoundary.laneId, 'fixtureLaneBoundary.laneId'),
      procedureKind: requireNonEmptyString(
        fixtureLaneBoundary.procedureKind,
        'fixtureLaneBoundary.procedureKind'
      ),
      shadowActivationMode: requireNonEmptyString(
        fixtureLaneBoundary.shadowActivationMode,
        'fixtureLaneBoundary.shadowActivationMode'
      ),
      defaultShadowMode: requireNonEmptyString(
        fixtureLaneBoundary.defaultShadowMode,
        'fixtureLaneBoundary.defaultShadowMode'
      ),
      enabledShadowMode: requireNonEmptyString(
        fixtureLaneBoundary.enabledShadowMode,
        'fixtureLaneBoundary.enabledShadowMode'
      ),
      captureActivationPhase: requireNonEmptyString(
        fixtureLaneBoundary.captureActivationPhase,
        'fixtureLaneBoundary.captureActivationPhase'
      ),
      sameAttemptRootRequired: requireBoolean(
        fixtureLaneBoundary.sameAttemptRootRequired,
        'fixtureLaneBoundary.sameAttemptRootRequired'
      ),
      activationInputs: {
        profileFlag: requireNonEmptyString(
          activationInputs.profileFlag,
          'fixtureLaneBoundary.activationInputs.profileFlag'
        ),
        profileEnvVar: requireNonEmptyString(
          activationInputs.profileEnvVar,
          'fixtureLaneBoundary.activationInputs.profileEnvVar'
        )
      }
    },
    attemptRootContract: {
      shadowDirectoryName: requireNonEmptyString(
        attemptRootContract.shadowDirectoryName,
        'attemptRootContract.shadowDirectoryName'
      ),
      segmentsDirectoryName: requireNonEmptyString(
        attemptRootContract.segmentsDirectoryName,
        'attemptRootContract.segmentsDirectoryName'
      ),
      writerPublicationReceiptsDirectoryName: requireNonEmptyString(
        attemptRootContract.writerPublicationReceiptsDirectoryName,
        'attemptRootContract.writerPublicationReceiptsDirectoryName'
      ),
      readerEvidenceReceiptsDirectoryName: requireNonEmptyString(
        attemptRootContract.readerEvidenceReceiptsDirectoryName,
        'attemptRootContract.readerEvidenceReceiptsDirectoryName'
      ),
      contractReceiptFileName: requireNonEmptyString(
        attemptRootContract.contractReceiptFileName,
        'attemptRootContract.contractReceiptFileName'
      ),
      retainedProfileFileName: requireNonEmptyString(
        attemptRootContract.retainedProfileFileName,
        'attemptRootContract.retainedProfileFileName'
      ),
      shadowActivationContractFileName: requireNonEmptyString(
        attemptRootContract.shadowActivationContractFileName,
        'attemptRootContract.shadowActivationContractFileName'
      ),
      authorityFloorContractFileName: requireNonEmptyString(
        attemptRootContract.authorityFloorContractFileName,
        'attemptRootContract.authorityFloorContractFileName'
      ),
      attemptRootBoundaryContractFileName: requireNonEmptyString(
        attemptRootContract.attemptRootBoundaryContractFileName,
        'attemptRootContract.attemptRootBoundaryContractFileName'
      )
    },
    schemaBoundary: {
      governedTransportSchemaId: requireNonEmptyString(
        schemaBoundary.governedTransportSchemaId,
        'schemaBoundary.governedTransportSchemaId'
      ),
      successorExperimentalSchemaId: requireNonEmptyString(
        schemaBoundary.successorExperimentalSchemaId,
        'schemaBoundary.successorExperimentalSchemaId'
      ),
      mutatesGovernedTransportSchemaInPlace: requireBoolean(
        schemaBoundary.mutatesGovernedTransportSchemaInPlace,
        'schemaBoundary.mutatesGovernedTransportSchemaInPlace'
      ),
      replacesCurrentRawReplayAuthorityFloor: requireBoolean(
        schemaBoundary.replacesCurrentRawReplayAuthorityFloor,
        'schemaBoundary.replacesCurrentRawReplayAuthorityFloor'
      )
    },
    authorityFloor: {
      requiredAuthoritativeSurfaces: requireStringArray(
        authorityFloor.requiredAuthoritativeSurfaces,
        'authorityFloor.requiredAuthoritativeSurfaces'
      ),
      shadowClassification: requireNonEmptyString(
        authorityFloor.shadowClassification,
        'authorityFloor.shadowClassification'
      ),
      allowsShadowToReplaceAuthorityFloor: requireBoolean(
        authorityFloor.allowsShadowToReplaceAuthorityFloor,
        'authorityFloor.allowsShadowToReplaceAuthorityFloor'
      ),
      requiresExplicitShadowOutcomeRetention: requireBoolean(
        authorityFloor.requiresExplicitShadowOutcomeRetention,
        'authorityFloor.requiresExplicitShadowOutcomeRetention'
      )
    },
    provenRuntimeSource: {
      runtimeScope: requireNonEmptyString(
        provenRuntimeSource.runtimeScope,
        'provenRuntimeSource.runtimeScope'
      ),
      sourceProfileId: requireNonEmptyString(
        provenRuntimeSource.sourceProfileId,
        'provenRuntimeSource.sourceProfileId'
      ),
      sourceProofRequirement: requireNonEmptyString(
        provenRuntimeSource.sourceProofRequirement,
        'provenRuntimeSource.sourceProofRequirement'
      )
    }
  };
}

function loadSuccessorFixtureShadowContractProfile(
  profilePath = defaultSuccessorFixtureShadowContractProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorFixtureShadowContractProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorFixtureShadowContractProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    laneId: profile.fixtureLaneBoundary.laneId,
    shadowActivationMode: profile.fixtureLaneBoundary.shadowActivationMode,
    defaultShadowMode: profile.fixtureLaneBoundary.defaultShadowMode,
    enabledShadowMode: profile.fixtureLaneBoundary.enabledShadowMode,
    authorityFloorCount: profile.authorityFloor.requiredAuthoritativeSurfaces.length,
    shadowDirectoryName: profile.attemptRootContract.shadowDirectoryName
  };
}

module.exports = {
  defaultSuccessorFixtureShadowContractProfilePath,
  normalizeSuccessorFixtureShadowContractProfile,
  loadSuccessorFixtureShadowContractProfile,
  summarizeSuccessorFixtureShadowContractProfile
};
