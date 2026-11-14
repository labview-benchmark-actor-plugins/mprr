#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorFeedbackSealedPublicationHandshakeProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-feedback.sealed-publication-handshake.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor sealed publication handshake profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requirePositiveInteger(value, label) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(
      `Successor sealed publication handshake profile requires ${label} to be one integer >= 1.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor sealed publication handshake profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function requirePhaseArray(value, label) {
  if (!Array.isArray(value) || value.length !== 4) {
    throw new Error(
      `Successor sealed publication handshake profile requires ${label} to be one four-entry phase array.`
    );
  }

  return value.map((phase, index) => {
    if (!phase || typeof phase !== 'object' || Array.isArray(phase)) {
      throw new Error(
        `Successor sealed publication handshake profile requires ${label}[${index}] to be one JSON object.`
      );
    }

    return {
      phaseNumber: requirePositiveInteger(phase.phaseNumber, `${label}[${index}].phaseNumber`),
      phaseId: requireNonEmptyString(phase.phaseId, `${label}[${index}].phaseId`),
      actor: requireNonEmptyString(phase.actor, `${label}[${index}].actor`),
      requiredOutcome: requireNonEmptyString(
        phase.requiredOutcome,
        `${label}[${index}].requiredOutcome`
      )
    };
  });
}

function normalizeSuccessorFeedbackSealedPublicationHandshakeProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor sealed publication handshake profile root must be one JSON object.'
    );
  }

  if (
    payload.schemaVersion !==
    'mprr-successor-feedback-sealed-publication-handshake-profile-v1'
  ) {
    throw new Error(
      `Successor sealed publication handshake profile requires schemaVersion mprr-successor-feedback-sealed-publication-handshake-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const synchronizationPattern = payload.synchronizationPattern ?? {};
  const sealedPublicationHandshake = payload.sealedPublicationHandshake ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    synchronizationPattern: {
      storageMode: requireNonEmptyString(
        synchronizationPattern.storageMode,
        'synchronizationPattern.storageMode'
      ),
      shortStreamPlacement: requireNonEmptyString(
        synchronizationPattern.shortStreamPlacement,
        'synchronizationPattern.shortStreamPlacement'
      ),
      longStreamPlacement: requireNonEmptyString(
        synchronizationPattern.longStreamPlacement,
        'synchronizationPattern.longStreamPlacement'
      ),
      responsibilities: requireStringArray(
        synchronizationPattern.responsibilities,
        'synchronizationPattern.responsibilities'
      ),
      excludedAuthority: requireStringArray(
        synchronizationPattern.excludedAuthority,
        'synchronizationPattern.excludedAuthority'
      )
    },
    sealedPublicationHandshake: {
      phaseModel: requireNonEmptyString(
        sealedPublicationHandshake.phaseModel,
        'sealedPublicationHandshake.phaseModel'
      ),
      coordinatorScope: requireNonEmptyString(
        sealedPublicationHandshake.coordinatorScope,
        'sealedPublicationHandshake.coordinatorScope'
      ),
      phases: requirePhaseArray(
        sealedPublicationHandshake.phases,
        'sealedPublicationHandshake.phases'
      ),
      publicationInvariants: requireStringArray(
        sealedPublicationHandshake.publicationInvariants,
        'sealedPublicationHandshake.publicationInvariants'
      )
    }
  };
}

function loadSuccessorFeedbackSealedPublicationHandshakeProfile(
  profilePath = defaultSuccessorFeedbackSealedPublicationHandshakeProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorFeedbackSealedPublicationHandshakeProfile(
    parsed,
    resolvedProfilePath
  );
}

function summarizeSuccessorFeedbackSealedPublicationHandshakeProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    storageMode: profile.synchronizationPattern.storageMode,
    shortStreamPlacement: profile.synchronizationPattern.shortStreamPlacement,
    longStreamPlacement: profile.synchronizationPattern.longStreamPlacement,
    responsibilityCount: profile.synchronizationPattern.responsibilities.length,
    phaseModel: profile.sealedPublicationHandshake.phaseModel,
    phaseCount: profile.sealedPublicationHandshake.phases.length,
    firstPhaseId: profile.sealedPublicationHandshake.phases[0].phaseId,
    lastPhaseId:
      profile.sealedPublicationHandshake.phases[
        profile.sealedPublicationHandshake.phases.length - 1
      ].phaseId
  };
}

module.exports = {
  defaultSuccessorFeedbackSealedPublicationHandshakeProfilePath,
  normalizeSuccessorFeedbackSealedPublicationHandshakeProfile,
  loadSuccessorFeedbackSealedPublicationHandshakeProfile,
  summarizeSuccessorFeedbackSealedPublicationHandshakeProfile
};
