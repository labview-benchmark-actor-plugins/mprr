#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorFixtureShadowAdoptionProofProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-fixture-shadow.adoption-proof.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor fixture shadow adoption proof profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor fixture shadow adoption proof profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireNonNegativeInteger(value, label) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(
      `Successor fixture shadow adoption proof profile requires ${label} to be one integer >= 0.`
    );
  }

  return value;
}

function normalizeSuccessorFixtureShadowAdoptionProofProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor fixture shadow adoption proof profile root must be one JSON object.'
    );
  }

  if (payload.schemaVersion !== 'mprr-successor-fixture-shadow-adoption-proof-profile-v1') {
    throw new Error(
      `Successor fixture shadow adoption proof profile requires schemaVersion mprr-successor-fixture-shadow-adoption-proof-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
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
      proofDirectoryName: requireNonEmptyString(
        outputContract.proofDirectoryName,
        'outputContract.proofDirectoryName'
      ),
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
      requiredAdvisoryClassification: requireNonEmptyString(
        contractExpectations.requiredAdvisoryClassification,
        'contractExpectations.requiredAdvisoryClassification'
      ),
      requiredAuthorityFloorClassification: requireNonEmptyString(
        contractExpectations.requiredAuthorityFloorClassification,
        'contractExpectations.requiredAuthorityFloorClassification'
      ),
      requireSameSegmentCrossCheck: requireBoolean(
        contractExpectations.requireSameSegmentCrossCheck,
        'contractExpectations.requireSameSegmentCrossCheck'
      ),
      requireByteEquivalent: requireBoolean(
        contractExpectations.requireByteEquivalent,
        'contractExpectations.requireByteEquivalent'
      ),
      requireShadowPromotionDisabled: requireBoolean(
        contractExpectations.requireShadowPromotionDisabled,
        'contractExpectations.requireShadowPromotionDisabled'
      )
    }
  };
}

function loadSuccessorFixtureShadowAdoptionProofProfile(
  profilePath = defaultSuccessorFixtureShadowAdoptionProofProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorFixtureShadowAdoptionProofProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorFixtureShadowAdoptionProofProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    maxFeedbackLagSeconds: profile.feedbackBudget.maxFeedbackLagSeconds,
    requiredPublicationState: profile.contractExpectations.requiredPublicationState,
    requiredAdvisoryClassification:
      profile.contractExpectations.requiredAdvisoryClassification,
    requiredAuthorityFloorClassification:
      profile.contractExpectations.requiredAuthorityFloorClassification
  };
}

module.exports = {
  defaultSuccessorFixtureShadowAdoptionProofProfilePath,
  normalizeSuccessorFixtureShadowAdoptionProofProfile,
  loadSuccessorFixtureShadowAdoptionProofProfile,
  summarizeSuccessorFixtureShadowAdoptionProofProfile
};
