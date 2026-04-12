#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorRuntimeSelfTestProofProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-runtime.self-test-proof.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor runtime self-test proof profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor runtime self-test proof profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireInteger(value, label) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(
      `Successor runtime self-test proof profile requires ${label} to be one integer >= 1.`
    );
  }

  return value;
}

function requireNonNegativeInteger(value, label) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(
      `Successor runtime self-test proof profile requires ${label} to be one integer >= 0.`
    );
  }

  return value;
}

function normalizeSuccessorRuntimeSelfTestProofProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Successor runtime self-test proof profile root must be one JSON object.');
  }

  if (payload.schemaVersion !== 'mprr-successor-runtime-self-test-proof-profile-v1') {
    throw new Error(
      `Successor runtime self-test proof profile requires schemaVersion mprr-successor-runtime-self-test-proof-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const outputContract = payload.outputContract ?? {};
  const feedbackBudget = payload.feedbackBudget ?? {};
  const contractExpectations = payload.contractExpectations ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    outputContract: {
      receiptFileName: requireNonEmptyString(
        outputContract.receiptFileName,
        'outputContract.receiptFileName'
      ),
      retainedProfileFileName: requireNonEmptyString(
        outputContract.retainedProfileFileName,
        'outputContract.retainedProfileFileName'
      ),
      characterizationFileName: requireNonEmptyString(
        outputContract.characterizationFileName,
        'outputContract.characterizationFileName'
      )
    },
    feedbackBudget: {
      maxFeedbackLagSeconds: requireNonNegativeInteger(
        feedbackBudget.maxFeedbackLagSeconds,
        'feedbackBudget.maxFeedbackLagSeconds'
      ),
      characterizationBasis: requireNonEmptyString(
        feedbackBudget.characterizationBasis,
        'feedbackBudget.characterizationBasis'
      )
    },
    contractExpectations: {
      requiredPublicationState: requireNonEmptyString(
        contractExpectations.requiredPublicationState,
        'contractExpectations.requiredPublicationState'
      ),
      requiredWriterReceiptType: requireNonEmptyString(
        contractExpectations.requiredWriterReceiptType,
        'contractExpectations.requiredWriterReceiptType'
      ),
      requiredReaderEvidenceType: requireNonEmptyString(
        contractExpectations.requiredReaderEvidenceType,
        'contractExpectations.requiredReaderEvidenceType'
      ),
      requiredImageReconstructionMode: requireNonEmptyString(
        contractExpectations.requiredImageReconstructionMode,
        'contractExpectations.requiredImageReconstructionMode'
      ),
      requiredPacketFamilyEmissionStatus: requireNonEmptyString(
        contractExpectations.requiredPacketFamilyEmissionStatus,
        'contractExpectations.requiredPacketFamilyEmissionStatus'
      ),
      requiredSharedSegmentIdentityField: requireNonEmptyString(
        contractExpectations.requiredSharedSegmentIdentityField,
        'contractExpectations.requiredSharedSegmentIdentityField'
      ),
      requiredRuntimeMode: requireNonEmptyString(
        contractExpectations.requiredRuntimeMode,
        'contractExpectations.requiredRuntimeMode'
      ),
      requiredActivationMode: requireNonEmptyString(
        contractExpectations.requiredActivationMode,
        'contractExpectations.requiredActivationMode'
      ),
      requiredGovernedTransportSchemaId: requireNonEmptyString(
        contractExpectations.requiredGovernedTransportSchemaId,
        'contractExpectations.requiredGovernedTransportSchemaId'
      ),
      requiredSuccessorExperimentalSchemaId: requireNonEmptyString(
        contractExpectations.requiredSuccessorExperimentalSchemaId,
        'contractExpectations.requiredSuccessorExperimentalSchemaId'
      ),
      requiredPhaseModel: requireNonEmptyString(
        contractExpectations.requiredPhaseModel,
        'contractExpectations.requiredPhaseModel'
      ),
      requiredTargetSegmentDurationSeconds: requireInteger(
        contractExpectations.requiredTargetSegmentDurationSeconds,
        'contractExpectations.requiredTargetSegmentDurationSeconds'
      ),
      minimumRetainedSegmentCount: requireInteger(
        contractExpectations.minimumRetainedSegmentCount,
        'contractExpectations.minimumRetainedSegmentCount'
      ),
      requireSameSegmentCrossCheck: requireBoolean(
        contractExpectations.requireSameSegmentCrossCheck,
        'contractExpectations.requireSameSegmentCrossCheck'
      ),
      requireByteEquivalent: requireBoolean(
        contractExpectations.requireByteEquivalent,
        'contractExpectations.requireByteEquivalent'
      )
    }
  };
}

function loadSuccessorRuntimeSelfTestProofProfile(
  profilePath = defaultSuccessorRuntimeSelfTestProofProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorRuntimeSelfTestProofProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorRuntimeSelfTestProofProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    maxFeedbackLagSeconds: profile.feedbackBudget.maxFeedbackLagSeconds,
    characterizationBasis: profile.feedbackBudget.characterizationBasis,
    requiredPublicationState: profile.contractExpectations.requiredPublicationState,
    requiredImageReconstructionMode: profile.contractExpectations.requiredImageReconstructionMode,
    requiredPhaseModel: profile.contractExpectations.requiredPhaseModel
  };
}

module.exports = {
  defaultSuccessorRuntimeSelfTestProofProfilePath,
  normalizeSuccessorRuntimeSelfTestProofProfile,
  loadSuccessorRuntimeSelfTestProofProfile,
  summarizeSuccessorRuntimeSelfTestProofProfile
};
