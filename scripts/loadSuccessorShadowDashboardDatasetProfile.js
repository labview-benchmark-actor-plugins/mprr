#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorShadowDashboardDatasetProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-shadow.dashboard-dataset.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor shadow dashboard dataset profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor shadow dashboard dataset profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor shadow dashboard dataset profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorShadowDashboardDatasetProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Successor shadow dashboard dataset profile root must be one JSON object.');
  }

  if (payload.schemaVersion !== 'mprr-successor-shadow-dashboard-dataset-profile-v1') {
    throw new Error(
      `Successor shadow dashboard dataset profile requires schemaVersion mprr-successor-shadow-dashboard-dataset-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const dashboardBoundary = payload.dashboardBoundary ?? {};
  const datasetContract = payload.datasetContract ?? {};
  const authorityPresentation = payload.authorityPresentation ?? {};
  const outputContract = payload.outputContract ?? {};
  const sourceProofRequirement = payload.sourceProofRequirement ?? {};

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
    datasetContract: {
      readyReceiptFileName: requireNonEmptyString(
        datasetContract.readyReceiptFileName,
        'datasetContract.readyReceiptFileName'
      ),
      shadowDirectoryName: requireNonEmptyString(
        datasetContract.shadowDirectoryName,
        'datasetContract.shadowDirectoryName'
      ),
      shadowReceiptFileName: requireNonEmptyString(
        datasetContract.shadowReceiptFileName,
        'datasetContract.shadowReceiptFileName'
      ),
      authorityFloorReceiptFileName: requireNonEmptyString(
        datasetContract.authorityFloorReceiptFileName,
        'datasetContract.authorityFloorReceiptFileName'
      ),
      runtimeManifestFileName: requireNonEmptyString(
        datasetContract.runtimeManifestFileName,
        'datasetContract.runtimeManifestFileName'
      ),
      requiresSealedArtifactsOnly: requireBoolean(
        datasetContract.requiresSealedArtifactsOnly,
        'datasetContract.requiresSealedArtifactsOnly'
      ),
      requiresSameAttemptRoot: requireBoolean(
        datasetContract.requiresSameAttemptRoot,
        'datasetContract.requiresSameAttemptRoot'
      )
    },
    authorityPresentation: {
      requiredAuthorityFloorClassification: requireNonEmptyString(
        authorityPresentation.requiredAuthorityFloorClassification,
        'authorityPresentation.requiredAuthorityFloorClassification'
      ),
      requiredAuthoritativeSurfaces: requireStringArray(
        authorityPresentation.requiredAuthoritativeSurfaces,
        'authorityPresentation.requiredAuthoritativeSurfaces'
      ),
      requiredShadowClassification: requireNonEmptyString(
        authorityPresentation.requiredShadowClassification,
        'authorityPresentation.requiredShadowClassification'
      ),
      requireShadowPromotionDisabled: requireBoolean(
        authorityPresentation.requireShadowPromotionDisabled,
        'authorityPresentation.requireShadowPromotionDisabled'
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
      datasetBoundaryContractFileName: requireNonEmptyString(
        outputContract.datasetBoundaryContractFileName,
        'outputContract.datasetBoundaryContractFileName'
      ),
      workstationBoundaryContractFileName: requireNonEmptyString(
        outputContract.workstationBoundaryContractFileName,
        'outputContract.workstationBoundaryContractFileName'
      )
    },
    sourceProofRequirement: {
      requiredDashboardGateRequirement: requireNonEmptyString(
        sourceProofRequirement.requiredDashboardGateRequirement,
        'sourceProofRequirement.requiredDashboardGateRequirement'
      ),
      requiredDashboardGateAdrs: requireStringArray(
        sourceProofRequirement.requiredDashboardGateAdrs,
        'sourceProofRequirement.requiredDashboardGateAdrs'
      )
    }
  };
}

function loadSuccessorShadowDashboardDatasetProfile(
  profilePath = defaultSuccessorShadowDashboardDatasetProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorShadowDashboardDatasetProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorShadowDashboardDatasetProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    hostPlatform: profile.dashboardBoundary.hostPlatform,
    consumerMode: profile.dashboardBoundary.consumerMode,
    reviewMode: profile.dashboardBoundary.reviewMode,
    artifactRootSelectionMode: profile.dashboardBoundary.artifactRootSelectionMode,
    requiredAuthoritativeSurfaceCount:
      profile.authorityPresentation.requiredAuthoritativeSurfaces.length,
    requiredAuthorityFloorClassification:
      profile.authorityPresentation.requiredAuthorityFloorClassification
  };
}

module.exports = {
  defaultSuccessorShadowDashboardDatasetProfilePath,
  loadSuccessorShadowDashboardDatasetProfile,
  summarizeSuccessorShadowDashboardDatasetProfile
};
