#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorShadowLiveTailTimepointStreamResolverProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-shadow.live-tail-timepoint-stream-resolver.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor shadow live-tail timepoint stream resolver profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor shadow live-tail timepoint stream resolver profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor shadow live-tail timepoint stream resolver profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorShadowLiveTailTimepointStreamResolverProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor shadow live-tail timepoint stream resolver profile root must be one JSON object.'
    );
  }

  if (
    payload.schemaVersion
    !== 'mprr-successor-shadow-live-tail-timepoint-stream-resolver-profile-v1'
  ) {
    throw new Error(
      'Successor shadow live-tail timepoint stream resolver profile requires schemaVersion mprr-successor-shadow-live-tail-timepoint-stream-resolver-profile-v1,'
      + ` got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const resolverBoundary = payload.resolverBoundary ?? {};
  const streamContract = payload.streamContract ?? {};
  const outputContract = payload.outputContract ?? {};
  const sourceRequirements = payload.sourceRequirements ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    resolverBoundary: {
      hostPlatform: requireNonEmptyString(
        resolverBoundary.hostPlatform,
        'resolverBoundary.hostPlatform'
      ),
      consumerMode: requireNonEmptyString(
        resolverBoundary.consumerMode,
        'resolverBoundary.consumerMode'
      ),
      reviewMode: requireNonEmptyString(
        resolverBoundary.reviewMode,
        'resolverBoundary.reviewMode'
      ),
      attemptScope: requireNonEmptyString(
        resolverBoundary.attemptScope,
        'resolverBoundary.attemptScope'
      ),
      unrelatedAttemptRescanPolicy: requireNonEmptyString(
        resolverBoundary.unrelatedAttemptRescanPolicy,
        'resolverBoundary.unrelatedAttemptRescanPolicy'
      ),
      mutatesRetainedAttemptArtifactsInPlace: requireBoolean(
        resolverBoundary.mutatesRetainedAttemptArtifactsInPlace,
        'resolverBoundary.mutatesRetainedAttemptArtifactsInPlace'
      )
    },
    streamContract: {
      requiredPublicationState: requireNonEmptyString(
        streamContract.requiredPublicationState,
        'streamContract.requiredPublicationState'
      ),
      longPacketKind: requireNonEmptyString(
        streamContract.longPacketKind,
        'streamContract.longPacketKind'
      ),
      frameStartPacketKind: requireNonEmptyString(
        streamContract.frameStartPacketKind,
        'streamContract.frameStartPacketKind'
      ),
      frameStartMetricField: requireNonEmptyString(
        streamContract.frameStartMetricField,
        'streamContract.frameStartMetricField'
      ),
      requireSameSegmentContext: requireBoolean(
        streamContract.requireSameSegmentContext,
        'streamContract.requireSameSegmentContext'
      ),
      requirePacketDerivedImages: requireBoolean(
        streamContract.requirePacketDerivedImages,
        'streamContract.requirePacketDerivedImages'
      ),
      requireScreenshotFallback: requireBoolean(
        streamContract.requireScreenshotFallback,
        'streamContract.requireScreenshotFallback'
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
      streamContractFileName: requireNonEmptyString(
        outputContract.streamContractFileName,
        'outputContract.streamContractFileName'
      ),
      streamStateFileName: requireNonEmptyString(
        outputContract.streamStateFileName,
        'outputContract.streamStateFileName'
      ),
      packetDerivedImagesDirectoryName: requireNonEmptyString(
        outputContract.packetDerivedImagesDirectoryName,
        'outputContract.packetDerivedImagesDirectoryName'
      ),
      watcherDirectoryName: requireNonEmptyString(
        outputContract.watcherDirectoryName,
        'outputContract.watcherDirectoryName'
      )
    },
    sourceRequirements: {
      requiredWatcherRequirement: requireNonEmptyString(
        sourceRequirements.requiredWatcherRequirement,
        'sourceRequirements.requiredWatcherRequirement'
      ),
      requiredAdrs: requireStringArray(
        sourceRequirements.requiredAdrs,
        'sourceRequirements.requiredAdrs'
      )
    }
  };
}

function loadSuccessorShadowLiveTailTimepointStreamResolverProfile(
  profilePath = defaultSuccessorShadowLiveTailTimepointStreamResolverProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorShadowLiveTailTimepointStreamResolverProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorShadowLiveTailTimepointStreamResolverProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    hostPlatform: profile.resolverBoundary.hostPlatform,
    consumerMode: profile.resolverBoundary.consumerMode,
    reviewMode: profile.resolverBoundary.reviewMode,
    attemptScope: profile.resolverBoundary.attemptScope,
    requiredAdrsCount: profile.sourceRequirements.requiredAdrs.length
  };
}

module.exports = {
  defaultSuccessorShadowLiveTailTimepointStreamResolverProfilePath,
  normalizeSuccessorShadowLiveTailTimepointStreamResolverProfile,
  loadSuccessorShadowLiveTailTimepointStreamResolverProfile,
  summarizeSuccessorShadowLiveTailTimepointStreamResolverProfile
};
