#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorFeedbackPacketFamiliesProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-feedback.packet-families.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor packet families profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor packet families profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor packet families profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorFeedbackPacketFamiliesProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Successor packet families profile root must be one JSON object.');
  }

  if (payload.schemaVersion !== 'mprr-successor-feedback-packet-families-profile-v1') {
    throw new Error(
      `Successor packet families profile requires schemaVersion mprr-successor-feedback-packet-families-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const shortPacketFamily = payload.shortPacketFamily ?? {};
  const frameStart = shortPacketFamily.frameStart ?? {};
  const frameEnd = shortPacketFamily.frameEnd ?? {};
  const longPacketFamily = payload.longPacketFamily ?? {};
  const synchronizationPatternFamily = payload.synchronizationPatternFamily ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    shortPacketFamily: {
      frameStart: {
        packetKind: requireNonEmptyString(frameStart.packetKind, 'shortPacketFamily.frameStart.packetKind'),
        payloadCapability: requireNonEmptyString(
          frameStart.payloadCapability,
          'shortPacketFamily.frameStart.payloadCapability'
        ),
        firstAuthoritativePayloadUse: requireNonEmptyString(
          frameStart.firstAuthoritativePayloadUse,
          'shortPacketFamily.frameStart.firstAuthoritativePayloadUse'
        )
      },
      frameEnd: {
        packetKind: requireNonEmptyString(frameEnd.packetKind, 'shortPacketFamily.frameEnd.packetKind'),
        headerSummaryRole: requireNonEmptyString(
          frameEnd.headerSummaryRole,
          'shortPacketFamily.frameEnd.headerSummaryRole'
        ),
        payloadRole: requireNonEmptyString(
          frameEnd.payloadRole,
          'shortPacketFamily.frameEnd.payloadRole'
        ),
        requiredHeaderSummaryFacts: requireStringArray(
          frameEnd.requiredHeaderSummaryFacts,
          'shortPacketFamily.frameEnd.requiredHeaderSummaryFacts'
        ),
        requiredPayloadEventFacts: requireStringArray(
          frameEnd.requiredPayloadEventFacts,
          'shortPacketFamily.frameEnd.requiredPayloadEventFacts'
        )
      }
    },
    longPacketFamily: {
      packetKind: requireNonEmptyString(longPacketFamily.packetKind, 'longPacketFamily.packetKind'),
      authoritativeImageSource: requireBoolean(
        longPacketFamily.authoritativeImageSource,
        'longPacketFamily.authoritativeImageSource'
      ),
      headerPayloadSizeField: requireNonEmptyString(
        longPacketFamily.headerPayloadSizeField,
        'longPacketFamily.headerPayloadSizeField'
      ),
      requiredHeaderFields: requireStringArray(
        longPacketFamily.requiredHeaderFields,
        'longPacketFamily.requiredHeaderFields'
      ),
      imageReconstructionMode: requireNonEmptyString(
        longPacketFamily.imageReconstructionMode,
        'longPacketFamily.imageReconstructionMode'
      )
    },
    synchronizationPatternFamily: {
      storageMode: requireNonEmptyString(
        synchronizationPatternFamily.storageMode,
        'synchronizationPatternFamily.storageMode'
      ),
      shortStreamPlacement: requireNonEmptyString(
        synchronizationPatternFamily.shortStreamPlacement,
        'synchronizationPatternFamily.shortStreamPlacement'
      ),
      longStreamPlacement: requireNonEmptyString(
        synchronizationPatternFamily.longStreamPlacement,
        'synchronizationPatternFamily.longStreamPlacement'
      ),
      responsibilities: requireStringArray(
        synchronizationPatternFamily.responsibilities,
        'synchronizationPatternFamily.responsibilities'
      ),
      publicationAuthority: requireBoolean(
        synchronizationPatternFamily.publicationAuthority,
        'synchronizationPatternFamily.publicationAuthority'
      )
    }
  };
}

function loadSuccessorFeedbackPacketFamiliesProfile(
  profilePath = defaultSuccessorFeedbackPacketFamiliesProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorFeedbackPacketFamiliesProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorFeedbackPacketFamiliesProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    frameStartPayloadCapability: profile.shortPacketFamily.frameStart.payloadCapability,
    frameEndHeaderSummaryRole: profile.shortPacketFamily.frameEnd.headerSummaryRole,
    longPacketHeaderPayloadSizeField: profile.longPacketFamily.headerPayloadSizeField,
    imageReconstructionMode: profile.longPacketFamily.imageReconstructionMode,
    shortSyncPlacement: profile.synchronizationPatternFamily.shortStreamPlacement,
    longSyncPlacement: profile.synchronizationPatternFamily.longStreamPlacement,
    syncResponsibilityCount: profile.synchronizationPatternFamily.responsibilities.length
  };
}

module.exports = {
  defaultSuccessorFeedbackPacketFamiliesProfilePath,
  normalizeSuccessorFeedbackPacketFamiliesProfile,
  loadSuccessorFeedbackPacketFamiliesProfile,
  summarizeSuccessorFeedbackPacketFamiliesProfile
};
