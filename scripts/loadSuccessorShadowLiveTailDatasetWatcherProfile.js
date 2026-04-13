#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorShadowLiveTailDatasetWatcherProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-shadow.live-tail-dataset-watcher.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor shadow live-tail dataset watcher profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor shadow live-tail dataset watcher profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor shadow live-tail dataset watcher profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorShadowLiveTailDatasetWatcherProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor shadow live-tail dataset watcher profile root must be one JSON object.'
    );
  }

  if (
    payload.schemaVersion
    !== 'mprr-successor-shadow-live-tail-dataset-watcher-profile-v1'
  ) {
    throw new Error(
      'Successor shadow live-tail dataset watcher profile requires schemaVersion mprr-successor-shadow-live-tail-dataset-watcher-profile-v1,'
      + ` got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const watcherBoundary = payload.watcherBoundary ?? {};
  const watcherContract = payload.watcherContract ?? {};
  const outputContract = payload.outputContract ?? {};
  const sourceRequirements = payload.sourceRequirements ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    watcherBoundary: {
      hostPlatform: requireNonEmptyString(
        watcherBoundary.hostPlatform,
        'watcherBoundary.hostPlatform'
      ),
      consumerMode: requireNonEmptyString(
        watcherBoundary.consumerMode,
        'watcherBoundary.consumerMode'
      ),
      reviewMode: requireNonEmptyString(
        watcherBoundary.reviewMode,
        'watcherBoundary.reviewMode'
      ),
      mutatesRetainedAttemptArtifactsInPlace: requireBoolean(
        watcherBoundary.mutatesRetainedAttemptArtifactsInPlace,
        'watcherBoundary.mutatesRetainedAttemptArtifactsInPlace'
      ),
      artifactRootSelectionMode: requireNonEmptyString(
        watcherBoundary.artifactRootSelectionMode,
        'watcherBoundary.artifactRootSelectionMode'
      )
    },
    watcherContract: {
      requiredPublicationState: requireNonEmptyString(
        watcherContract.requiredPublicationState,
        'watcherContract.requiredPublicationState'
      ),
      requireWriterPublicationReceipt: requireBoolean(
        watcherContract.requireWriterPublicationReceipt,
        'watcherContract.requireWriterPublicationReceipt'
      ),
      requireReaderEvidenceReceipt: requireBoolean(
        watcherContract.requireReaderEvidenceReceipt,
        'watcherContract.requireReaderEvidenceReceipt'
      ),
      requireIgnorePartialOrUnpublished: requireBoolean(
        watcherContract.requireIgnorePartialOrUnpublished,
        'watcherContract.requireIgnorePartialOrUnpublished'
      ),
      requireAuthorityFloorExplicit: requireBoolean(
        watcherContract.requireAuthorityFloorExplicit,
        'watcherContract.requireAuthorityFloorExplicit'
      ),
      requiredAuthorityFloorClassification: requireNonEmptyString(
        watcherContract.requiredAuthorityFloorClassification,
        'watcherContract.requiredAuthorityFloorClassification'
      ),
      requireShadowPromotionDisabled: requireBoolean(
        watcherContract.requireShadowPromotionDisabled,
        'watcherContract.requireShadowPromotionDisabled'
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
      watcherContractFileName: requireNonEmptyString(
        outputContract.watcherContractFileName,
        'outputContract.watcherContractFileName'
      ),
      datasetContractDirectoryName: requireNonEmptyString(
        outputContract.datasetContractDirectoryName,
        'outputContract.datasetContractDirectoryName'
      )
    },
    sourceRequirements: {
      requiredDatasetRequirement: requireNonEmptyString(
        sourceRequirements.requiredDatasetRequirement,
        'sourceRequirements.requiredDatasetRequirement'
      ),
      requiredPriorDashboardProofRequirement: requireNonEmptyString(
        sourceRequirements.requiredPriorDashboardProofRequirement,
        'sourceRequirements.requiredPriorDashboardProofRequirement'
      ),
      requiredAdrs: requireStringArray(
        sourceRequirements.requiredAdrs,
        'sourceRequirements.requiredAdrs'
      )
    }
  };
}

function loadSuccessorShadowLiveTailDatasetWatcherProfile(
  profilePath = defaultSuccessorShadowLiveTailDatasetWatcherProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorShadowLiveTailDatasetWatcherProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorShadowLiveTailDatasetWatcherProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    hostPlatform: profile.watcherBoundary.hostPlatform,
    consumerMode: profile.watcherBoundary.consumerMode,
    reviewMode: profile.watcherBoundary.reviewMode,
    requiredPublicationState: profile.watcherContract.requiredPublicationState,
    requiredAdrsCount: profile.sourceRequirements.requiredAdrs.length
  };
}

module.exports = {
  defaultSuccessorShadowLiveTailDatasetWatcherProfilePath,
  normalizeSuccessorShadowLiveTailDatasetWatcherProfile,
  loadSuccessorShadowLiveTailDatasetWatcherProfile,
  summarizeSuccessorShadowLiveTailDatasetWatcherProfile
};
