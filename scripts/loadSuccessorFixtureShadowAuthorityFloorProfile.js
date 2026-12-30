#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { expandPortableRootPlaceholder } = require('./expandPortableRootPlaceholder.js');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorFixtureShadowAuthorityFloorProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-fixture-shadow.authority-floor.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor fixture shadow authority-floor profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor fixture shadow authority-floor profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor fixture shadow authority-floor profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorFixtureShadowAuthorityFloorProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor fixture shadow authority-floor profile root must be one JSON object.'
    );
  }

  if (payload.schemaVersion !== 'mprr-successor-fixture-shadow-authority-floor-profile-v1') {
    throw new Error(
      `Successor fixture shadow authority-floor profile requires schemaVersion mprr-successor-fixture-shadow-authority-floor-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const outputContract = payload.outputContract ?? {};
  const authorityFloor = payload.authorityFloor ?? {};
  const shadowOutcomeRetention = payload.shadowOutcomeRetention ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    outputContract: {
      outputRoot: requireNonEmptyString(
        expandPortableRootPlaceholder(outputContract.outputRoot, 'outputContract.outputRoot'),
        'outputContract.outputRoot'
      ),
      attemptIdPrefix: requireNonEmptyString(
        outputContract.attemptIdPrefix,
        'outputContract.attemptIdPrefix'
      ),
      receiptFileName: requireNonEmptyString(
        outputContract.receiptFileName,
        'outputContract.receiptFileName'
      ),
      retainedProfileFileName: requireNonEmptyString(
        outputContract.retainedProfileFileName,
        'outputContract.retainedProfileFileName'
      )
    },
    authorityFloor: {
      authoritativeAttemptClassification: requireNonEmptyString(
        authorityFloor.authoritativeAttemptClassification,
        'authorityFloor.authoritativeAttemptClassification'
      ),
      requiredAuthoritativeSurfaces: requireStringArray(
        authorityFloor.requiredAuthoritativeSurfaces,
        'authorityFloor.requiredAuthoritativeSurfaces'
      ),
      shadowPromotionAllowed: requireBoolean(
        authorityFloor.shadowPromotionAllowed,
        'authorityFloor.shadowPromotionAllowed'
      )
    },
    shadowOutcomeRetention: {
      disabledStatus: requireNonEmptyString(
        shadowOutcomeRetention.disabledStatus,
        'shadowOutcomeRetention.disabledStatus'
      ),
      emissionNonAuthoritativeStatus: requireNonEmptyString(
        shadowOutcomeRetention.emissionNonAuthoritativeStatus,
        'shadowOutcomeRetention.emissionNonAuthoritativeStatus'
      ),
      feedbackMissingStatus: requireNonEmptyString(
        shadowOutcomeRetention.feedbackMissingStatus,
        'shadowOutcomeRetention.feedbackMissingStatus'
      ),
      feedbackNonAuthoritativeStatus: requireNonEmptyString(
        shadowOutcomeRetention.feedbackNonAuthoritativeStatus,
        'shadowOutcomeRetention.feedbackNonAuthoritativeStatus'
      ),
      advisoryAvailableStatus: requireNonEmptyString(
        shadowOutcomeRetention.advisoryAvailableStatus,
        'shadowOutcomeRetention.advisoryAvailableStatus'
      )
    }
  };
}

function loadSuccessorFixtureShadowAuthorityFloorProfile(
  profilePath = defaultSuccessorFixtureShadowAuthorityFloorProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorFixtureShadowAuthorityFloorProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorFixtureShadowAuthorityFloorProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    authoritativeAttemptClassification: profile.authorityFloor.authoritativeAttemptClassification,
    requiredAuthoritativeSurfaceCount: profile.authorityFloor.requiredAuthoritativeSurfaces.length,
    shadowPromotionAllowed: profile.authorityFloor.shadowPromotionAllowed,
    disabledStatus: profile.shadowOutcomeRetention.disabledStatus
  };
}

module.exports = {
  defaultSuccessorFixtureShadowAuthorityFloorProfilePath,
  normalizeSuccessorFixtureShadowAuthorityFloorProfile,
  loadSuccessorFixtureShadowAuthorityFloorProfile,
  summarizeSuccessorFixtureShadowAuthorityFloorProfile
};
