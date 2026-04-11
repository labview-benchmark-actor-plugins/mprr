#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { loadFixtureProfile, summarizeFixtureProfile } = require('./loadFixtureProfile.js');

const repoRoot = path.resolve(__dirname, '..');
const defaultViHistorySuiteWindowsHostReplayProcedureProfilePath = path.join(
  repoRoot,
  'procedures',
  'vi-history-suite',
  'windows-host-primary-monitor-replay.procedure-profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Procedure profile requires ${label} to be one non-empty string.`);
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(`Procedure profile requires ${label} to be one boolean value.`);
  }

  return value;
}

function requireInteger(value, label, minimum = 0) {
  if (!Number.isInteger(value) || value < minimum) {
    throw new Error(`Procedure profile requires ${label} to be one integer >= ${minimum}.`);
  }

  return value;
}

function resolveRepoRelativePath(candidate, profilePath) {
  const raw = requireNonEmptyString(candidate, 'fixtureProfilePath');
  if (path.isAbsolute(raw)) {
    return path.resolve(raw);
  }

  return path.resolve(repoRoot, raw);
}

function normalizeAcceptedReplaySources(values) {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Procedure profile requires acceptedReplaySources to list at least one replay source.');
  }

  const supportedSources = new Set(['fixture-manifest', 'segment', 'synthetic-proof-receipt']);
  const normalized = values.map((value) => requireNonEmptyString(value, 'acceptedReplaySources[]'));
  for (const value of normalized) {
    if (!supportedSources.has(value)) {
      throw new Error(`Unsupported procedure replay source: ${value}.`);
    }
  }

  return [...new Set(normalized)];
}

function normalizeProcedureProfile(payload, profilePath, deps = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Procedure profile root must be one JSON object.');
  }

  if (payload.schemaVersion !== 'mprr-procedure-profile-v1') {
    throw new Error(
      `Procedure profile requires schemaVersion mprr-procedure-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const fixtureProfilePath = resolveRepoRelativePath(payload.fixtureProfilePath, profilePath);
  const loadFixtureProfileImpl = deps.loadFixtureProfileImpl ?? loadFixtureProfile;
  const fixtureProfile = loadFixtureProfileImpl(fixtureProfilePath, deps);
  const fixtureId = requireNonEmptyString(payload.fixtureId, 'fixtureId');
  if (fixtureProfile.fixtureId !== fixtureId) {
    throw new Error(
      `Procedure profile fixture mismatch: procedure targets ${fixtureId}, but fixture profile targets ${fixtureProfile.fixtureId}.`
    );
  }

  const defaults = payload.defaults ?? {};
  const operatorWorkflow = payload.operatorWorkflow ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    procedureId: requireNonEmptyString(payload.procedureId, 'procedureId'),
    procedureLabel: requireNonEmptyString(payload.procedureLabel, 'procedureLabel'),
    procedureKind: requireNonEmptyString(payload.procedureKind, 'procedureKind'),
    description: requireNonEmptyString(payload.description, 'description'),
    fixtureId,
    fixtureProfilePath,
    fixture: summarizeFixtureProfile(fixtureProfile),
    attemptIdPrefix: requireNonEmptyString(payload.attemptIdPrefix, 'attemptIdPrefix'),
    acceptedReplaySources: normalizeAcceptedReplaySources(payload.acceptedReplaySources),
    defaults: {
      mode: requireNonEmptyString(defaults.mode, 'defaults.mode'),
      countdownSeconds: requireInteger(defaults.countdownSeconds, 'defaults.countdownSeconds', 3),
      vmProfileId: requireNonEmptyString(defaults.vmProfileId, 'defaults.vmProfileId'),
      vmName: requireNonEmptyString(defaults.vmName, 'defaults.vmName')
    },
    operatorWorkflow: {
      canonicalLiveTarget: requireNonEmptyString(
        operatorWorkflow.canonicalLiveTarget,
        'operatorWorkflow.canonicalLiveTarget'
      ),
      operatorObservationSurface: requireNonEmptyString(
        operatorWorkflow.operatorObservationSurface,
        'operatorWorkflow.operatorObservationSurface'
      ),
      requiresSecondaryMonitorForObservation: requireBoolean(
        operatorWorkflow.requiresSecondaryMonitorForObservation,
        'operatorWorkflow.requiresSecondaryMonitorForObservation'
      )
    }
  };
}

function loadProcedureProfile(
  profilePath = defaultViHistorySuiteWindowsHostReplayProcedureProfilePath,
  deps = {}
) {
  const resolvedProfilePath = path.resolve(
    profilePath ?? defaultViHistorySuiteWindowsHostReplayProcedureProfilePath
  );
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  let payload;
  try {
    payload = JSON.parse(String(readFileSyncImpl(resolvedProfilePath, 'utf8')));
  } catch (error) {
    throw new Error(
      `Procedure profile could not be loaded from ${resolvedProfilePath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return normalizeProcedureProfile(payload, resolvedProfilePath, deps);
}

function summarizeProcedureProfile(profile) {
  return {
    procedureId: profile.procedureId,
    procedureLabel: profile.procedureLabel,
    procedureKind: profile.procedureKind,
    procedureProfilePath: profile.profilePath,
    fixtureId: profile.fixtureId,
    fixtureProfilePath: profile.fixtureProfilePath,
    attemptIdPrefix: profile.attemptIdPrefix,
    canonicalLiveTarget: profile.operatorWorkflow.canonicalLiveTarget,
    operatorObservationSurface: profile.operatorWorkflow.operatorObservationSurface,
    requiresSecondaryMonitorForObservation:
      profile.operatorWorkflow.requiresSecondaryMonitorForObservation
  };
}

module.exports = {
  defaultViHistorySuiteWindowsHostReplayProcedureProfilePath,
  loadProcedureProfile,
  summarizeProcedureProfile
};
