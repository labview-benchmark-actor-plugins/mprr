#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorShadowDashboardWindowsShellProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-shadow.dashboard-windows-shell.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor shadow dashboard Windows shell profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor shadow dashboard Windows shell profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor shadow dashboard Windows shell profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorShadowDashboardWindowsShellProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor shadow dashboard Windows shell profile root must be one JSON object.'
    );
  }

  if (payload.schemaVersion !== 'mprr-successor-shadow-dashboard-windows-shell-profile-v1') {
    throw new Error(
      'Successor shadow dashboard Windows shell profile requires schemaVersion mprr-successor-shadow-dashboard-windows-shell-profile-v1,'
      + ` got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const dashboardBoundary = payload.dashboardBoundary ?? {};
  const shellPresentation = payload.shellPresentation ?? {};
  const shellArtifacts = payload.shellArtifacts ?? {};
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
    shellPresentation: {
      shellMode: requireNonEmptyString(
        shellPresentation.shellMode,
        'shellPresentation.shellMode'
      ),
      shellTitle: requireNonEmptyString(
        shellPresentation.shellTitle,
        'shellPresentation.shellTitle'
      ),
      surfaceAuthorityFloorExplicitly: requireBoolean(
        shellPresentation.surfaceAuthorityFloorExplicitly,
        'shellPresentation.surfaceAuthorityFloorExplicitly'
      ),
      keepGovernedCaptureFloorExplicit: requireBoolean(
        shellPresentation.keepGovernedCaptureFloorExplicit,
        'shellPresentation.keepGovernedCaptureFloorExplicit'
      ),
      showReadOnlyWorkstationBoundary: requireBoolean(
        shellPresentation.showReadOnlyWorkstationBoundary,
        'shellPresentation.showReadOnlyWorkstationBoundary'
      )
    },
    shellArtifacts: {
      receiptFileName: requireNonEmptyString(
        shellArtifacts.receiptFileName,
        'shellArtifacts.receiptFileName'
      ),
      retainedProfileFileName: requireNonEmptyString(
        shellArtifacts.retainedProfileFileName,
        'shellArtifacts.retainedProfileFileName'
      ),
      shellContractFileName: requireNonEmptyString(
        shellArtifacts.shellContractFileName,
        'shellArtifacts.shellContractFileName'
      ),
      shellStateFileName: requireNonEmptyString(
        shellArtifacts.shellStateFileName,
        'shellArtifacts.shellStateFileName'
      ),
      shellHtmlFileName: requireNonEmptyString(
        shellArtifacts.shellHtmlFileName,
        'shellArtifacts.shellHtmlFileName'
      ),
      datasetContractDirectoryName: requireNonEmptyString(
        shellArtifacts.datasetContractDirectoryName,
        'shellArtifacts.datasetContractDirectoryName'
      ),
      timepointResolverDirectoryName: requireNonEmptyString(
        shellArtifacts.timepointResolverDirectoryName,
        'shellArtifacts.timepointResolverDirectoryName'
      )
    },
    sourceRequirements: {
      requiredDatasetRequirement: requireNonEmptyString(
        sourceRequirements.requiredDatasetRequirement,
        'sourceRequirements.requiredDatasetRequirement'
      ),
      requiredTimepointRequirement: requireNonEmptyString(
        sourceRequirements.requiredTimepointRequirement,
        'sourceRequirements.requiredTimepointRequirement'
      ),
      requiredAdrs: requireStringArray(
        sourceRequirements.requiredAdrs,
        'sourceRequirements.requiredAdrs'
      )
    }
  };
}

function loadSuccessorShadowDashboardWindowsShellProfile(
  profilePath = defaultSuccessorShadowDashboardWindowsShellProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorShadowDashboardWindowsShellProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorShadowDashboardWindowsShellProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    hostPlatform: profile.dashboardBoundary.hostPlatform,
    consumerMode: profile.dashboardBoundary.consumerMode,
    reviewMode: profile.dashboardBoundary.reviewMode,
    shellMode: profile.shellPresentation.shellMode,
    shellTitle: profile.shellPresentation.shellTitle,
    requiredAdrsCount: profile.sourceRequirements.requiredAdrs.length
  };
}

module.exports = {
  defaultSuccessorShadowDashboardWindowsShellProfilePath,
  loadSuccessorShadowDashboardWindowsShellProfile,
  summarizeSuccessorShadowDashboardWindowsShellProfile
};
