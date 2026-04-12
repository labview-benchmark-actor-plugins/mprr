#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorFeedbackAgentFeedbackReaderProofProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-feedback.agent-feedback-reader-proof.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor agent-feedback proof profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor agent-feedback proof profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requirePositiveInteger(value, label) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(
      `Successor agent-feedback proof profile requires ${label} to be one integer >= 1.`
    );
  }

  return value;
}

function normalizeSuccessorFeedbackAgentFeedbackReaderProofProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Successor agent-feedback proof profile root must be one JSON object.');
  }

  if (
    payload.schemaVersion !==
    'mprr-successor-feedback-agent-feedback-reader-proof-profile-v1'
  ) {
    throw new Error(
      `Successor agent-feedback proof profile requires schemaVersion mprr-successor-feedback-agent-feedback-reader-proof-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const proofLookup = payload.proofLookup ?? {};
  const feedbackBudget = payload.feedbackBudget ?? {};
  const packetDerivedImage = payload.packetDerivedImage ?? {};
  const screenshotFallback = payload.screenshotFallback ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(payload.profileDescription, 'profileDescription'),
    proofLookup: {
      requiredPublicationState: requireNonEmptyString(
        proofLookup.requiredPublicationState,
        'proofLookup.requiredPublicationState'
      ),
      primaryLookupKey: requireNonEmptyString(
        proofLookup.primaryLookupKey,
        'proofLookup.primaryLookupKey'
      ),
      proofPacketTimestamp: requireNonEmptyString(
        proofLookup.proofPacketTimestamp,
        'proofLookup.proofPacketTimestamp'
      ),
      expectedSegmentId: requireNonEmptyString(
        proofLookup.expectedSegmentId,
        'proofLookup.expectedSegmentId'
      ),
      frameOrdinal: requirePositiveInteger(proofLookup.frameOrdinal, 'proofLookup.frameOrdinal'),
      segmentOffset: requirePositiveInteger(
        proofLookup.segmentOffset,
        'proofLookup.segmentOffset'
      )
    },
    feedbackBudget: {
      maxFeedbackLagSeconds: requirePositiveInteger(
        feedbackBudget.maxFeedbackLagSeconds,
        'feedbackBudget.maxFeedbackLagSeconds'
      ),
      measuredFeedbackLagSeconds: requirePositiveInteger(
        feedbackBudget.measuredFeedbackLagSeconds,
        'feedbackBudget.measuredFeedbackLagSeconds'
      ),
      characterizationBasis: requireNonEmptyString(
        feedbackBudget.characterizationBasis,
        'feedbackBudget.characterizationBasis'
      )
    },
    packetDerivedImage: {
      payloadSource: requireNonEmptyString(
        packetDerivedImage.payloadSource,
        'packetDerivedImage.payloadSource'
      ),
      byteEquivalenceRequired: requireBoolean(
        packetDerivedImage.byteEquivalenceRequired,
        'packetDerivedImage.byteEquivalenceRequired'
      ),
      outputFileName: requireNonEmptyString(
        packetDerivedImage.outputFileName,
        'packetDerivedImage.outputFileName'
      ),
      digestAlgorithm: requireNonEmptyString(
        packetDerivedImage.digestAlgorithm,
        'packetDerivedImage.digestAlgorithm'
      )
    },
    screenshotFallback: {
      retainedPerSealedSegment: requireBoolean(
        screenshotFallback.retainedPerSealedSegment,
        'screenshotFallback.retainedPerSealedSegment'
      ),
      crossCheckScope: requireNonEmptyString(
        screenshotFallback.crossCheckScope,
        'screenshotFallback.crossCheckScope'
      ),
      outputFileName: requireNonEmptyString(
        screenshotFallback.outputFileName,
        'screenshotFallback.outputFileName'
      )
    }
  };
}

function loadSuccessorFeedbackAgentFeedbackReaderProofProfile(
  profilePath = defaultSuccessorFeedbackAgentFeedbackReaderProofProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorFeedbackAgentFeedbackReaderProofProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorFeedbackAgentFeedbackReaderProofProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    primaryLookupKey: profile.proofLookup.primaryLookupKey,
    requiredPublicationState: profile.proofLookup.requiredPublicationState,
    maxFeedbackLagSeconds: profile.feedbackBudget.maxFeedbackLagSeconds,
    measuredFeedbackLagSeconds: profile.feedbackBudget.measuredFeedbackLagSeconds,
    payloadSource: profile.packetDerivedImage.payloadSource,
    byteEquivalenceRequired: profile.packetDerivedImage.byteEquivalenceRequired,
    screenshotCrossCheckScope: profile.screenshotFallback.crossCheckScope
  };
}

module.exports = {
  defaultSuccessorFeedbackAgentFeedbackReaderProofProfilePath,
  normalizeSuccessorFeedbackAgentFeedbackReaderProofProfile,
  loadSuccessorFeedbackAgentFeedbackReaderProofProfile,
  summarizeSuccessorFeedbackAgentFeedbackReaderProofProfile
};
