#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorShadowLiveTailLagGateProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-shadow.live-tail-lag-gate.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor shadow live-tail lag-gate profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor shadow live-tail lag-gate profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requirePositiveNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(
      `Successor shadow live-tail lag-gate profile requires ${label} to be one number >= 0.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor shadow live-tail lag-gate profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorShadowLiveTailLagGateProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor shadow live-tail lag-gate profile root must be one JSON object.'
    );
  }

  if (payload.schemaVersion !== 'mprr-successor-shadow-live-tail-lag-gate-profile-v1') {
    throw new Error(
      'Successor shadow live-tail lag-gate profile requires schemaVersion mprr-successor-shadow-live-tail-lag-gate-profile-v1,'
      + ` got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const dashboardBoundary = payload.dashboardBoundary ?? {};
  const refreshBoundary = payload.refreshBoundary ?? {};
  const outputContract = payload.outputContract ?? {};
  const sourceRequirements = payload.sourceRequirements ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    dashboardBoundary: {
      hostPlatform: requireNonEmptyString(
        dashboardBoundary.hostPlatform,
        'dashboardBoundary.hostPlatform'
      ),
      consumerMode: requireNonEmptyString(
        dashboardBoundary.consumerMode,
        'dashboardBoundary.consumerMode'
      ),
      reviewMode: requireNonEmptyString(
        dashboardBoundary.reviewMode,
        'dashboardBoundary.reviewMode'
      ),
      mutatesRetainedAttemptArtifactsInPlace: requireBoolean(
        dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace,
        'dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace'
      ),
      artifactRootSelectionMode: requireNonEmptyString(
        dashboardBoundary.artifactRootSelectionMode,
        'dashboardBoundary.artifactRootSelectionMode'
      )
    },
    refreshBoundary: {
      healthyMaxRefreshLagSeconds: requirePositiveNumber(
        refreshBoundary.healthyMaxRefreshLagSeconds,
        'refreshBoundary.healthyMaxRefreshLagSeconds'
      ),
      maxRefreshLagSeconds: requirePositiveNumber(
        refreshBoundary.maxRefreshLagSeconds,
        'refreshBoundary.maxRefreshLagSeconds'
      ),
      characterizationBasis: requireNonEmptyString(
        refreshBoundary.characterizationBasis,
        'refreshBoundary.characterizationBasis'
      ),
      healthyMode: requireNonEmptyString(
        refreshBoundary.healthyMode,
        'refreshBoundary.healthyMode'
      ),
      degradedMode: requireNonEmptyString(
        refreshBoundary.degradedMode,
        'refreshBoundary.degradedMode'
      ),
      fallbackMode: requireNonEmptyString(
        refreshBoundary.fallbackMode,
        'refreshBoundary.fallbackMode'
      ),
      requireLatestIntegratedSegment: requireBoolean(
        refreshBoundary.requireLatestIntegratedSegment,
        'refreshBoundary.requireLatestIntegratedSegment'
      ),
      requireScreenshotFallback: requireBoolean(
        refreshBoundary.requireScreenshotFallback,
        'refreshBoundary.requireScreenshotFallback'
      ),
      requireSynchronizedReviewState: requireBoolean(
        refreshBoundary.requireSynchronizedReviewState,
        'refreshBoundary.requireSynchronizedReviewState'
      ),
      requireAuthorityFloorExplicit: requireBoolean(
        refreshBoundary.requireAuthorityFloorExplicit,
        'refreshBoundary.requireAuthorityFloorExplicit'
      ),
      requiredAuthorityFloorClassification: requireNonEmptyString(
        refreshBoundary.requiredAuthorityFloorClassification,
        'refreshBoundary.requiredAuthorityFloorClassification'
      ),
      requireShadowPromotionDisabled: requireBoolean(
        refreshBoundary.requireShadowPromotionDisabled,
        'refreshBoundary.requireShadowPromotionDisabled'
      )
    },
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
      ),
      gateStateFileName: requireNonEmptyString(
        outputContract.gateStateFileName,
        'outputContract.gateStateFileName'
      ),
      liveTailShellDirectoryName: requireNonEmptyString(
        outputContract.liveTailShellDirectoryName,
        'outputContract.liveTailShellDirectoryName'
      )
    },
    sourceRequirements: {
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

function loadSuccessorShadowLiveTailLagGateProfile(
  profilePath = defaultSuccessorShadowLiveTailLagGateProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorShadowLiveTailLagGateProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorShadowLiveTailLagGateProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    hostPlatform: profile.dashboardBoundary.hostPlatform,
    consumerMode: profile.dashboardBoundary.consumerMode,
    reviewMode: profile.dashboardBoundary.reviewMode,
    healthyMaxRefreshLagSeconds: profile.refreshBoundary.healthyMaxRefreshLagSeconds,
    maxRefreshLagSeconds: profile.refreshBoundary.maxRefreshLagSeconds,
    requiredAdrsCount: profile.sourceRequirements.requiredAdrs.length
  };
}

module.exports = {
  defaultSuccessorShadowLiveTailLagGateProfilePath,
  loadSuccessorShadowLiveTailLagGateProfile,
  summarizeSuccessorShadowLiveTailLagGateProfile
};
