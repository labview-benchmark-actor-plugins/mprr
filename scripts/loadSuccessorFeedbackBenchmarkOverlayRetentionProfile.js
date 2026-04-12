#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorFeedbackBenchmarkOverlayRetentionProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-feedback.benchmark-overlay-retention.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor benchmark overlay profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor benchmark overlay profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requirePositiveInteger(value, label) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(
      `Successor benchmark overlay profile requires ${label} to be one integer >= 1.`
    );
  }

  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(
      `Successor benchmark overlay profile requires ${label} to be one non-empty string array.`
    );
  }

  return value.map((entry, index) => requireNonEmptyString(entry, `${label}[${index}]`));
}

function normalizeSuccessorFeedbackBenchmarkOverlayRetentionProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Successor benchmark overlay profile root must be one JSON object.');
  }

  if (
    payload.schemaVersion !==
    'mprr-successor-feedback-benchmark-overlay-retention-profile-v1'
  ) {
    throw new Error(
      `Successor benchmark overlay profile requires schemaVersion mprr-successor-feedback-benchmark-overlay-retention-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const benchmarkOverlay = payload.benchmarkOverlay ?? {};
  const freshnessSemantics = benchmarkOverlay.freshnessSemantics ?? {};
  const retentionPolicy = payload.retentionPolicy ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    benchmarkOverlay: {
      sampleCadenceHz: requirePositiveInteger(
        benchmarkOverlay.sampleCadenceHz,
        'benchmarkOverlay.sampleCadenceHz'
      ),
      authoritySources: requireStringArray(
        benchmarkOverlay.authoritySources,
        'benchmarkOverlay.authoritySources'
      ),
      freshnessSemantics: {
        measuredState: requireNonEmptyString(
          freshnessSemantics.measuredState,
          'benchmarkOverlay.freshnessSemantics.measuredState'
        ),
        propagatedState: requireNonEmptyString(
          freshnessSemantics.propagatedState,
          'benchmarkOverlay.freshnessSemantics.propagatedState'
        ),
        requiresExplicitStateTag: requireBoolean(
          freshnessSemantics.requiresExplicitStateTag,
          'benchmarkOverlay.freshnessSemantics.requiresExplicitStateTag'
        )
      }
    },
    retentionPolicy: {
      segmentationMode: requireNonEmptyString(
        retentionPolicy.segmentationMode,
        'retentionPolicy.segmentationMode'
      ),
      segmentDurationSeconds: requirePositiveInteger(
        retentionPolicy.segmentDurationSeconds,
        'retentionPolicy.segmentDurationSeconds'
      ),
      evictionMode: requireNonEmptyString(
        retentionPolicy.evictionMode,
        'retentionPolicy.evictionMode'
      ),
      storageBudgetScope: requireNonEmptyString(
        retentionPolicy.storageBudgetScope,
        'retentionPolicy.storageBudgetScope'
      ),
      evictionPolicy: requireNonEmptyString(
        retentionPolicy.evictionPolicy,
        'retentionPolicy.evictionPolicy'
      ),
      requiresRetentionReceipt: requireBoolean(
        retentionPolicy.requiresRetentionReceipt,
        'retentionPolicy.requiresRetentionReceipt'
      )
    }
  };
}

function loadSuccessorFeedbackBenchmarkOverlayRetentionProfile(
  profilePath = defaultSuccessorFeedbackBenchmarkOverlayRetentionProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorFeedbackBenchmarkOverlayRetentionProfile(
    parsed,
    resolvedProfilePath
  );
}

function summarizeSuccessorFeedbackBenchmarkOverlayRetentionProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    sampleCadenceHz: profile.benchmarkOverlay.sampleCadenceHz,
    authoritySourceCount: profile.benchmarkOverlay.authoritySources.length,
    measuredState: profile.benchmarkOverlay.freshnessSemantics.measuredState,
    propagatedState: profile.benchmarkOverlay.freshnessSemantics.propagatedState,
    segmentDurationSeconds: profile.retentionPolicy.segmentDurationSeconds,
    evictionMode: profile.retentionPolicy.evictionMode,
    storageBudgetScope: profile.retentionPolicy.storageBudgetScope
  };
}

module.exports = {
  defaultSuccessorFeedbackBenchmarkOverlayRetentionProfilePath,
  normalizeSuccessorFeedbackBenchmarkOverlayRetentionProfile,
  loadSuccessorFeedbackBenchmarkOverlayRetentionProfile,
  summarizeSuccessorFeedbackBenchmarkOverlayRetentionProfile
};
