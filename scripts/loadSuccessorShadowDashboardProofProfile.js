#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorShadowDashboardProofProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-shadow.dashboard-proof.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor shadow dashboard proof profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor shadow dashboard proof profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor shadow dashboard proof profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorShadowDashboardProofProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor shadow dashboard proof profile root must be one JSON object.'
    );
  }

  if (payload.schemaVersion !== 'mprr-successor-shadow-dashboard-proof-profile-v1') {
    throw new Error(
      'Successor shadow dashboard proof profile requires schemaVersion mprr-successor-shadow-dashboard-proof-profile-v1,'
      + ` got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const outputContract = payload.outputContract ?? {};
  const prerequisiteProof = payload.prerequisiteProof ?? {};
  const contractExpectations = payload.contractExpectations ?? {};
  const sourceRequirements = payload.sourceRequirements ?? {};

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
      ),
      synchronizedReviewDirectoryName: requireNonEmptyString(
        outputContract.synchronizedReviewDirectoryName,
        'outputContract.synchronizedReviewDirectoryName'
      )
    },
    prerequisiteProof: {
      proofDirectoryName: requireNonEmptyString(
        prerequisiteProof.proofDirectoryName,
        'prerequisiteProof.proofDirectoryName'
      ),
      receiptFileName: requireNonEmptyString(
        prerequisiteProof.receiptFileName,
        'prerequisiteProof.receiptFileName'
      )
    },
    contractExpectations: {
      requiredAuthorityFloorClassification: requireNonEmptyString(
        contractExpectations.requiredAuthorityFloorClassification,
        'contractExpectations.requiredAuthorityFloorClassification'
      ),
      requiredArtifactRootKind: requireNonEmptyString(
        contractExpectations.requiredArtifactRootKind,
        'contractExpectations.requiredArtifactRootKind'
      ),
      requiredReviewMode: requireNonEmptyString(
        contractExpectations.requiredReviewMode,
        'contractExpectations.requiredReviewMode'
      ),
      requiredConsumerMode: requireNonEmptyString(
        contractExpectations.requiredConsumerMode,
        'contractExpectations.requiredConsumerMode'
      ),
      requireShadowPromotionDisabled: requireBoolean(
        contractExpectations.requireShadowPromotionDisabled,
        'contractExpectations.requireShadowPromotionDisabled'
      ),
      requireReadOnlyBoundary: requireBoolean(
        contractExpectations.requireReadOnlyBoundary,
        'contractExpectations.requireReadOnlyBoundary'
      ),
      requireSynchronizedGraphAndImageEvidence: requireBoolean(
        contractExpectations.requireSynchronizedGraphAndImageEvidence,
        'contractExpectations.requireSynchronizedGraphAndImageEvidence'
      )
    },
    sourceRequirements: {
      requiredAdoptionProofRequirement: requireNonEmptyString(
        sourceRequirements.requiredAdoptionProofRequirement,
        'sourceRequirements.requiredAdoptionProofRequirement'
      ),
      requiredSynchronizedReviewRequirement: requireNonEmptyString(
        sourceRequirements.requiredSynchronizedReviewRequirement,
        'sourceRequirements.requiredSynchronizedReviewRequirement'
      ),
      requiredAdrs: requireStringArray(
        sourceRequirements.requiredAdrs,
        'sourceRequirements.requiredAdrs'
      )
    }
  };
}

function loadSuccessorShadowDashboardProofProfile(
  profilePath = defaultSuccessorShadowDashboardProofProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorShadowDashboardProofProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorShadowDashboardProofProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    proofDirectoryName: profile.outputContract.proofDirectoryName,
    requiredArtifactRootKind: profile.contractExpectations.requiredArtifactRootKind,
    requiredReviewMode: profile.contractExpectations.requiredReviewMode,
    requiredConsumerMode: profile.contractExpectations.requiredConsumerMode,
    requiredAdrsCount: profile.sourceRequirements.requiredAdrs.length
  };
}

module.exports = {
  defaultSuccessorShadowDashboardProofProfilePath,
  normalizeSuccessorShadowDashboardProofProfile,
  loadSuccessorShadowDashboardProofProfile,
  summarizeSuccessorShadowDashboardProofProfile
};
