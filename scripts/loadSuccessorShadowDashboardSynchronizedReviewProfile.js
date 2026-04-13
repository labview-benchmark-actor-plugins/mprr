#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorShadowDashboardSynchronizedReviewProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-shadow.dashboard-synchronized-review.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor shadow dashboard synchronized review profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor shadow dashboard synchronized review profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor shadow dashboard synchronized review profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorShadowDashboardSynchronizedReviewProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor shadow dashboard synchronized review profile root must be one JSON object.'
    );
  }

  if (
    payload.schemaVersion
    !== 'mprr-successor-shadow-dashboard-synchronized-review-profile-v1'
  ) {
    throw new Error(
      'Successor shadow dashboard synchronized review profile requires schemaVersion mprr-successor-shadow-dashboard-synchronized-review-profile-v1,'
      + ` got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const dashboardBoundary = payload.dashboardBoundary ?? {};
  const synchronizedSurface = payload.synchronizedSurface ?? {};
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
    synchronizedSurface: {
      surfaceMode: requireNonEmptyString(
        synchronizedSurface.surfaceMode,
        'synchronizedSurface.surfaceMode'
      ),
      graphMetricField: requireNonEmptyString(
        synchronizedSurface.graphMetricField,
        'synchronizedSurface.graphMetricField'
      ),
      graphSelectionMode: requireNonEmptyString(
        synchronizedSurface.graphSelectionMode,
        'synchronizedSurface.graphSelectionMode'
      ),
      timestampNavigationMode: requireNonEmptyString(
        synchronizedSurface.timestampNavigationMode,
        'synchronizedSurface.timestampNavigationMode'
      ),
      requireSameSegmentContext: requireBoolean(
        synchronizedSurface.requireSameSegmentContext,
        'synchronizedSurface.requireSameSegmentContext'
      ),
      showScreenshotFallbackPreview: requireBoolean(
        synchronizedSurface.showScreenshotFallbackPreview,
        'synchronizedSurface.showScreenshotFallbackPreview'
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
      surfaceContractFileName: requireNonEmptyString(
        outputContract.surfaceContractFileName,
        'outputContract.surfaceContractFileName'
      ),
      surfaceStateFileName: requireNonEmptyString(
        outputContract.surfaceStateFileName,
        'outputContract.surfaceStateFileName'
      ),
      surfaceHtmlFileName: requireNonEmptyString(
        outputContract.surfaceHtmlFileName,
        'outputContract.surfaceHtmlFileName'
      ),
      windowsShellDirectoryName: requireNonEmptyString(
        outputContract.windowsShellDirectoryName,
        'outputContract.windowsShellDirectoryName'
      ),
      packetDerivedImagesDirectoryName: requireNonEmptyString(
        outputContract.packetDerivedImagesDirectoryName,
        'outputContract.packetDerivedImagesDirectoryName'
      )
    },
    sourceRequirements: {
      requiredShellRequirement: requireNonEmptyString(
        sourceRequirements.requiredShellRequirement,
        'sourceRequirements.requiredShellRequirement'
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

function loadSuccessorShadowDashboardSynchronizedReviewProfile(
  profilePath = defaultSuccessorShadowDashboardSynchronizedReviewProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorShadowDashboardSynchronizedReviewProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorShadowDashboardSynchronizedReviewProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    hostPlatform: profile.dashboardBoundary.hostPlatform,
    consumerMode: profile.dashboardBoundary.consumerMode,
    surfaceMode: profile.synchronizedSurface.surfaceMode,
    graphMetricField: profile.synchronizedSurface.graphMetricField,
    requiredAdrsCount: profile.sourceRequirements.requiredAdrs.length
  };
}

module.exports = {
  defaultSuccessorShadowDashboardSynchronizedReviewProfilePath,
  loadSuccessorShadowDashboardSynchronizedReviewProfile,
  summarizeSuccessorShadowDashboardSynchronizedReviewProfile
};
