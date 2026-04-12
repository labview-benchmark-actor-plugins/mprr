#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorFeedbackSchemaProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-feedback.experimental.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Successor schema profile requires ${label} to be one non-empty string.`);
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(`Successor schema profile requires ${label} to be one boolean value.`);
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`Successor schema profile requires ${label} to be one non-empty string array.`);
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorFeedbackSchemaProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Successor schema profile root must be one JSON object.');
  }

  if (payload.schemaVersion !== 'mprr-successor-feedback-schema-profile-v1') {
    throw new Error(
      `Successor schema profile requires schemaVersion mprr-successor-feedback-schema-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const transportSchemaBoundary = payload.transportSchemaBoundary ?? {};
  const activationPolicy = payload.activationPolicy ?? {};
  const activationInputs = activationPolicy.activationInputs ?? {};
  const authoritySurface = payload.authoritySurface ?? {};
  const migrationBoundary = payload.migrationBoundary ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    transportSchemaBoundary: {
      currentFrozenTransportSchemaId: requireNonEmptyString(
        transportSchemaBoundary.currentFrozenTransportSchemaId,
        'transportSchemaBoundary.currentFrozenTransportSchemaId'
      ),
      defaultActiveSchemaId: requireNonEmptyString(
        transportSchemaBoundary.defaultActiveSchemaId,
        'transportSchemaBoundary.defaultActiveSchemaId'
      ),
      successorExperimentalSchemaId: requireNonEmptyString(
        transportSchemaBoundary.successorExperimentalSchemaId,
        'transportSchemaBoundary.successorExperimentalSchemaId'
      ),
      currentPacketFamilyStatus: requireNonEmptyString(
        transportSchemaBoundary.currentPacketFamilyStatus,
        'transportSchemaBoundary.currentPacketFamilyStatus'
      ),
      allowInPlaceCurrentSchemaMutation: requireBoolean(
        transportSchemaBoundary.allowInPlaceCurrentSchemaMutation,
        'transportSchemaBoundary.allowInPlaceCurrentSchemaMutation'
      ),
      defaultDualWriteEnabled: requireBoolean(
        transportSchemaBoundary.defaultDualWriteEnabled,
        'transportSchemaBoundary.defaultDualWriteEnabled'
      )
    },
    activationPolicy: {
      activationMode: requireNonEmptyString(
        activationPolicy.activationMode,
        'activationPolicy.activationMode'
      ),
      defaultRuntimeMode: requireNonEmptyString(
        activationPolicy.defaultRuntimeMode,
        'activationPolicy.defaultRuntimeMode'
      ),
      successorRuntimeMode: requireNonEmptyString(
        activationPolicy.successorRuntimeMode,
        'activationPolicy.successorRuntimeMode'
      ),
      requiresExplicitProfileSelection: requireBoolean(
        activationPolicy.requiresExplicitProfileSelection,
        'activationPolicy.requiresExplicitProfileSelection'
      ),
      activationInputs: {
        profileFlag: requireNonEmptyString(
          activationInputs.profileFlag,
          'activationPolicy.activationInputs.profileFlag'
        ),
        profileEnvVar: requireNonEmptyString(
          activationInputs.profileEnvVar,
          'activationPolicy.activationInputs.profileEnvVar'
        )
      }
    },
    authoritySurface: {
      authoritativeCore: requireStringArray(
        authoritySurface.authoritativeCore,
        'authoritySurface.authoritativeCore'
      ),
      diagnosticOverlays: requireStringArray(
        authoritySurface.diagnosticOverlays,
        'authoritySurface.diagnosticOverlays'
      )
    },
    migrationBoundary: {
      productionDefaultMode: requireNonEmptyString(
        migrationBoundary.productionDefaultMode,
        'migrationBoundary.productionDefaultMode'
      ),
      successorModeAvailability: requireNonEmptyString(
        migrationBoundary.successorModeAvailability,
        'migrationBoundary.successorModeAvailability'
      ),
      defaultReplayAuthorityRemainsCurrentSchema: requireBoolean(
        migrationBoundary.defaultReplayAuthorityRemainsCurrentSchema,
        'migrationBoundary.defaultReplayAuthorityRemainsCurrentSchema'
      ),
      supportsDefaultDualWrite: requireBoolean(
        migrationBoundary.supportsDefaultDualWrite,
        'migrationBoundary.supportsDefaultDualWrite'
      ),
      requiresDedicatedSuccessorArtifacts: requireBoolean(
        migrationBoundary.requiresDedicatedSuccessorArtifacts,
        'migrationBoundary.requiresDedicatedSuccessorArtifacts'
      )
    }
  };
}

function loadSuccessorFeedbackSchemaProfile(
  profilePath = defaultSuccessorFeedbackSchemaProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorFeedbackSchemaProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorFeedbackSchemaProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    defaultRuntimeMode: profile.activationPolicy.defaultRuntimeMode,
    successorRuntimeMode: profile.activationPolicy.successorRuntimeMode,
    activationMode: profile.activationPolicy.activationMode,
    requiresExplicitProfileSelection: profile.activationPolicy.requiresExplicitProfileSelection,
    currentFrozenTransportSchemaId: profile.transportSchemaBoundary.currentFrozenTransportSchemaId,
    successorExperimentalSchemaId: profile.transportSchemaBoundary.successorExperimentalSchemaId,
    authoritativeCoreCount: profile.authoritySurface.authoritativeCore.length,
    diagnosticOverlayCount: profile.authoritySurface.diagnosticOverlays.length
  };
}

module.exports = {
  defaultSuccessorFeedbackSchemaProfilePath,
  normalizeSuccessorFeedbackSchemaProfile,
  loadSuccessorFeedbackSchemaProfile,
  summarizeSuccessorFeedbackSchemaProfile
};
