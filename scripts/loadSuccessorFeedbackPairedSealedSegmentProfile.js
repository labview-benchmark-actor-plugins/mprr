#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorFeedbackPairedSealedSegmentProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-feedback.paired-sealed-segment.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor paired sealed segment profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor paired sealed segment profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requirePositiveInteger(value, label) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(
      `Successor paired sealed segment profile requires ${label} to be one integer >= 1.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor paired sealed segment profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorFeedbackPairedSealedSegmentProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Successor paired sealed segment profile root must be one JSON object.');
  }

  if (payload.schemaVersion !== 'mprr-successor-feedback-paired-sealed-segment-profile-v1') {
    throw new Error(
      `Successor paired sealed segment profile requires schemaVersion mprr-successor-feedback-paired-sealed-segment-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const publicationBoundary = payload.publicationBoundary ?? {};
  const artifactContract = payload.artifactContract ?? {};
  const lookupContract = payload.lookupContract ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    publicationBoundary: {
      publicationMode: requireNonEmptyString(
        publicationBoundary.publicationMode,
        'publicationBoundary.publicationMode'
      ),
      sharedSegmentIdentityField: requireNonEmptyString(
        publicationBoundary.sharedSegmentIdentityField,
        'publicationBoundary.sharedSegmentIdentityField'
      ),
      targetSegmentDurationSeconds: requirePositiveInteger(
        publicationBoundary.targetSegmentDurationSeconds,
        'publicationBoundary.targetSegmentDurationSeconds'
      ),
      maxFeedbackLagSeconds: requirePositiveInteger(
        publicationBoundary.maxFeedbackLagSeconds,
        'publicationBoundary.maxFeedbackLagSeconds'
      ),
      publishesShortAndLongAsOneUnit: requireBoolean(
        publicationBoundary.publishesShortAndLongAsOneUnit,
        'publicationBoundary.publishesShortAndLongAsOneUnit'
      )
    },
    artifactContract: {
      shortArtifactFileName: requireNonEmptyString(
        artifactContract.shortArtifactFileName,
        'artifactContract.shortArtifactFileName'
      ),
      longArtifactFileName: requireNonEmptyString(
        artifactContract.longArtifactFileName,
        'artifactContract.longArtifactFileName'
      ),
      manifestFileName: requireNonEmptyString(
        artifactContract.manifestFileName,
        'artifactContract.manifestFileName'
      ),
      publicationReceiptFileName: requireNonEmptyString(
        artifactContract.publicationReceiptFileName,
        'artifactContract.publicationReceiptFileName'
      )
    },
    lookupContract: {
      primaryExternalLookupKey: requireNonEmptyString(
        lookupContract.primaryExternalLookupKey,
        'lookupContract.primaryExternalLookupKey'
      ),
      secondaryLookupKeys: requireStringArray(
        lookupContract.secondaryLookupKeys,
        'lookupContract.secondaryLookupKeys'
      ),
      requiredIdentityFields: requireStringArray(
        lookupContract.requiredIdentityFields,
        'lookupContract.requiredIdentityFields'
      )
    }
  };
}

function loadSuccessorFeedbackPairedSealedSegmentProfile(
  profilePath = defaultSuccessorFeedbackPairedSealedSegmentProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorFeedbackPairedSealedSegmentProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorFeedbackPairedSealedSegmentProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    publicationMode: profile.publicationBoundary.publicationMode,
    targetSegmentDurationSeconds: profile.publicationBoundary.targetSegmentDurationSeconds,
    maxFeedbackLagSeconds: profile.publicationBoundary.maxFeedbackLagSeconds,
    sharedSegmentIdentityField: profile.publicationBoundary.sharedSegmentIdentityField,
    primaryExternalLookupKey: profile.lookupContract.primaryExternalLookupKey,
    secondaryLookupKeyCount: profile.lookupContract.secondaryLookupKeys.length
  };
}

module.exports = {
  defaultSuccessorFeedbackPairedSealedSegmentProfilePath,
  normalizeSuccessorFeedbackPairedSealedSegmentProfile,
  loadSuccessorFeedbackPairedSealedSegmentProfile,
  summarizeSuccessorFeedbackPairedSealedSegmentProfile
};
