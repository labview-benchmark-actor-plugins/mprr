#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorShadowLiveTailWindowsShellProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-shadow.live-tail-windows-shell.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor shadow live-tail Windows shell profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor shadow live-tail Windows shell profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor shadow live-tail Windows shell profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorShadowLiveTailWindowsShellProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor shadow live-tail Windows shell profile root must be one JSON object.'
    );
  }

  if (payload.schemaVersion !== 'mprr-successor-shadow-live-tail-windows-shell-profile-v1') {
    throw new Error(
      'Successor shadow live-tail Windows shell profile requires schemaVersion mprr-successor-shadow-live-tail-windows-shell-profile-v1,'
      + ` got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const dashboardBoundary = payload.dashboardBoundary ?? {};
  const shellPresentation = payload.shellPresentation ?? {};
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
      preserveOperatorSelectableTimepoint: requireBoolean(
        shellPresentation.preserveOperatorSelectableTimepoint,
        'shellPresentation.preserveOperatorSelectableTimepoint'
      ),
      graphMetricField: requireNonEmptyString(
        shellPresentation.graphMetricField,
        'shellPresentation.graphMetricField'
      ),
      graphSelectionMode: requireNonEmptyString(
        shellPresentation.graphSelectionMode,
        'shellPresentation.graphSelectionMode'
      ),
      timestampNavigationMode: requireNonEmptyString(
        shellPresentation.timestampNavigationMode,
        'shellPresentation.timestampNavigationMode'
      ),
      showScreenshotFallbackPreview: requireBoolean(
        shellPresentation.showScreenshotFallbackPreview,
        'shellPresentation.showScreenshotFallbackPreview'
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
      shellContractFileName: requireNonEmptyString(
        outputContract.shellContractFileName,
        'outputContract.shellContractFileName'
      ),
      shellStateFileName: requireNonEmptyString(
        outputContract.shellStateFileName,
        'outputContract.shellStateFileName'
      ),
      shellHtmlFileName: requireNonEmptyString(
        outputContract.shellHtmlFileName,
        'outputContract.shellHtmlFileName'
      ),
      resolverDirectoryName: requireNonEmptyString(
        outputContract.resolverDirectoryName,
        'outputContract.resolverDirectoryName'
      )
    },
    sourceRequirements: {
      requiredResolverRequirement: requireNonEmptyString(
        sourceRequirements.requiredResolverRequirement,
        'sourceRequirements.requiredResolverRequirement'
      ),
      requiredAdrs: requireStringArray(
        sourceRequirements.requiredAdrs,
        'sourceRequirements.requiredAdrs'
      )
    }
  };
}

function loadSuccessorShadowLiveTailWindowsShellProfile(
  profilePath = defaultSuccessorShadowLiveTailWindowsShellProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorShadowLiveTailWindowsShellProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorShadowLiveTailWindowsShellProfile(profile) {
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
  defaultSuccessorShadowLiveTailWindowsShellProfilePath,
  loadSuccessorShadowLiveTailWindowsShellProfile,
  summarizeSuccessorShadowLiveTailWindowsShellProfile
};
