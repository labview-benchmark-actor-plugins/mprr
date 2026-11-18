#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { expandPortableRootPlaceholder } = require('./expandPortableRootPlaceholder.js');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-fixture-shadow.agent-feedback-reader.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor fixture shadow agent feedback reader profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor fixture shadow agent feedback reader profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function normalizeSuccessorFixtureShadowAgentFeedbackReaderProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor fixture shadow agent feedback reader profile root must be one JSON object.'
    );
  }

  if (
    payload.schemaVersion
    !== 'mprr-successor-fixture-shadow-agent-feedback-reader-profile-v1'
  ) {
    throw new Error(
      `Successor fixture shadow agent feedback reader profile requires schemaVersion mprr-successor-fixture-shadow-agent-feedback-reader-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const outputContract = payload.outputContract ?? {};
  const proofLookup = payload.proofLookup ?? {};
  const packetDerivedImage = payload.packetDerivedImage ?? {};
  const feedbackClassification = payload.feedbackClassification ?? {};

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
      ),
      reconstructedImageFileName: requireNonEmptyString(
        outputContract.reconstructedImageFileName,
        'outputContract.reconstructedImageFileName'
      ),
      crossCheckProofFileName: requireNonEmptyString(
        outputContract.crossCheckProofFileName,
        'outputContract.crossCheckProofFileName'
      )
    },
    proofLookup: {
      requiredPublicationState: requireNonEmptyString(
        proofLookup.requiredPublicationState,
        'proofLookup.requiredPublicationState'
      ),
      primaryLookupKey: requireNonEmptyString(
        proofLookup.primaryLookupKey,
        'proofLookup.primaryLookupKey'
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
      digestAlgorithm: requireNonEmptyString(
        packetDerivedImage.digestAlgorithm,
        'packetDerivedImage.digestAlgorithm'
      )
    },
    feedbackClassification: {
      classification: requireNonEmptyString(
        feedbackClassification.classification,
        'feedbackClassification.classification'
      ),
      advisorySurface: requireNonEmptyString(
        feedbackClassification.advisorySurface,
        'feedbackClassification.advisorySurface'
      ),
      authoritativeCaptureTruth: requireBoolean(
        feedbackClassification.authoritativeCaptureTruth,
        'feedbackClassification.authoritativeCaptureTruth'
      ),
      preserveAuthorityFloor: requireBoolean(
        feedbackClassification.preserveAuthorityFloor,
        'feedbackClassification.preserveAuthorityFloor'
      ),
      sameSegmentCrossCheckRequired: requireBoolean(
        feedbackClassification.sameSegmentCrossCheckRequired,
        'feedbackClassification.sameSegmentCrossCheckRequired'
      )
    }
  };
}

function loadSuccessorFixtureShadowAgentFeedbackReaderProfile(
  profilePath = defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorFixtureShadowAgentFeedbackReaderProfile(
    parsed,
    resolvedProfilePath
  );
}

function summarizeSuccessorFixtureShadowAgentFeedbackReaderProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    primaryLookupKey: profile.proofLookup.primaryLookupKey,
    requiredPublicationState: profile.proofLookup.requiredPublicationState,
    feedbackClassification: profile.feedbackClassification.classification,
    byteEquivalenceRequired: profile.packetDerivedImage.byteEquivalenceRequired
  };
}

module.exports = {
  defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath,
  normalizeSuccessorFixtureShadowAgentFeedbackReaderProfile,
  loadSuccessorFixtureShadowAgentFeedbackReaderProfile,
  summarizeSuccessorFixtureShadowAgentFeedbackReaderProfile
};
