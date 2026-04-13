#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorShadowLiveTailDashboardProofProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-shadow.live-tail-dashboard-proof.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor shadow live-tail dashboard proof profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor shadow live-tail dashboard proof profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor shadow live-tail dashboard proof profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorShadowLiveTailDashboardProofProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor shadow live-tail dashboard proof profile root must be one JSON object.'
    );
  }

  if (payload.schemaVersion !== 'mprr-successor-shadow-live-tail-dashboard-proof-profile-v1') {
    throw new Error(
      'Successor shadow live-tail dashboard proof profile requires schemaVersion'
      + ' mprr-successor-shadow-live-tail-dashboard-proof-profile-v1,'
      + ` got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const outputContract = payload.outputContract ?? {};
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
      lagGateDirectoryName: requireNonEmptyString(
        outputContract.lagGateDirectoryName,
        'outputContract.lagGateDirectoryName'
      )
    },
    contractExpectations: {
      allowedArtifactRootKinds: requireStringArray(
        contractExpectations.allowedArtifactRootKinds,
        'contractExpectations.allowedArtifactRootKinds'
      ),
      allowedLiveTailModeClassifications: requireStringArray(
        contractExpectations.allowedLiveTailModeClassifications,
        'contractExpectations.allowedLiveTailModeClassifications'
      ),
      requiredAuthorityFloorClassification: requireNonEmptyString(
        contractExpectations.requiredAuthorityFloorClassification,
        'contractExpectations.requiredAuthorityFloorClassification'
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
      requireSynchronizedGraphAndImageEvidence: requireBoolean(
        contractExpectations.requireSynchronizedGraphAndImageEvidence,
        'contractExpectations.requireSynchronizedGraphAndImageEvidence'
      ),
      requirePublishedReadableEvidence: requireBoolean(
        contractExpectations.requirePublishedReadableEvidence,
        'contractExpectations.requirePublishedReadableEvidence'
      ),
      requireFailClosedFalse: requireBoolean(
        contractExpectations.requireFailClosedFalse,
        'contractExpectations.requireFailClosedFalse'
      )
    },
    sourceRequirements: {
      requiredLagGateRequirement: requireNonEmptyString(
        sourceRequirements.requiredLagGateRequirement,
        'sourceRequirements.requiredLagGateRequirement'
      ),
      requiredShellRequirement: requireNonEmptyString(
        sourceRequirements.requiredShellRequirement,
        'sourceRequirements.requiredShellRequirement'
      ),
      requiredAdrs: requireStringArray(
        sourceRequirements.requiredAdrs,
        'sourceRequirements.requiredAdrs'
      )
    }
  };
}

function loadSuccessorShadowLiveTailDashboardProofProfile(
  profilePath = defaultSuccessorShadowLiveTailDashboardProofProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorShadowLiveTailDashboardProofProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorShadowLiveTailDashboardProofProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    proofDirectoryName: profile.outputContract.proofDirectoryName,
    allowedArtifactRootKinds: profile.contractExpectations.allowedArtifactRootKinds,
    allowedLiveTailModeClassifications:
      profile.contractExpectations.allowedLiveTailModeClassifications,
    requiredReviewMode: profile.contractExpectations.requiredReviewMode,
    requiredConsumerMode: profile.contractExpectations.requiredConsumerMode,
    requiredAdrsCount: profile.sourceRequirements.requiredAdrs.length
  };
}

module.exports = {
  defaultSuccessorShadowLiveTailDashboardProofProfilePath,
  normalizeSuccessorShadowLiveTailDashboardProofProfile,
  loadSuccessorShadowLiveTailDashboardProofProfile,
  summarizeSuccessorShadowLiveTailDashboardProofProfile
};
