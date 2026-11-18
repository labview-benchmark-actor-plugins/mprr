#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { expandPortableRootPlaceholder } = require('./expandPortableRootPlaceholder.js');

const repoRoot = path.resolve(__dirname, '..');
const defaultSuccessorRuntimeSelfTestWriterProfilePath = path.join(
  repoRoot,
  'profiles',
  'review-capture',
  'successor-runtime.self-test-writer.profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `Successor runtime self-test writer profile requires ${label} to be one non-empty string.`
    );
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Successor runtime self-test writer profile requires ${label} to be one boolean value.`
    );
  }

  return value;
}

function requireInteger(value, label) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(
      `Successor runtime self-test writer profile requires ${label} to be one integer >= 1.`
    );
  }

  return value;
}

function normalizeSuccessorRuntimeSelfTestWriterProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Successor runtime self-test writer profile root must be one JSON object.'
    );
  }

  if (payload.schemaVersion !== 'mprr-successor-runtime-self-test-writer-profile-v1') {
    throw new Error(
      `Successor runtime self-test writer profile requires schemaVersion mprr-successor-runtime-self-test-writer-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const runtimeBoundary = payload.runtimeBoundary ?? {};
  const outputContract = payload.outputContract ?? {};
  const segmentFoundation = payload.segmentFoundation ?? {};
  const continuousMeasurementRetention = payload.continuousMeasurementRetention ?? {};
  const sealedPublicationHandshakeRuntime = payload.sealedPublicationHandshakeRuntime ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    profileId: requireNonEmptyString(payload.profileId, 'profileId'),
    profileDescription: requireNonEmptyString(
      payload.profileDescription,
      'profileDescription'
    ),
    runtimeBoundary: {
      runtimeScope: requireNonEmptyString(
        runtimeBoundary.runtimeScope,
        'runtimeBoundary.runtimeScope'
      ),
      activationMode: requireNonEmptyString(
        runtimeBoundary.activationMode,
        'runtimeBoundary.activationMode'
      ),
      defaultRuntimeMode: requireNonEmptyString(
        runtimeBoundary.defaultRuntimeMode,
        'runtimeBoundary.defaultRuntimeMode'
      ),
      successorRuntimeMode: requireNonEmptyString(
        runtimeBoundary.successorRuntimeMode,
        'runtimeBoundary.successorRuntimeMode'
      ),
      governedTransportSchemaId: requireNonEmptyString(
        runtimeBoundary.governedTransportSchemaId,
        'runtimeBoundary.governedTransportSchemaId'
      ),
      successorExperimentalSchemaId: requireNonEmptyString(
        runtimeBoundary.successorExperimentalSchemaId,
        'runtimeBoundary.successorExperimentalSchemaId'
      ),
      mutatesGovernedTransportSchemaInPlace: requireBoolean(
        runtimeBoundary.mutatesGovernedTransportSchemaInPlace,
        'runtimeBoundary.mutatesGovernedTransportSchemaInPlace'
      )
    },
    outputContract: {
      outputRoot: requireNonEmptyString(
        expandPortableRootPlaceholder(outputContract.outputRoot, 'outputContract.outputRoot'),
        'outputContract.outputRoot'
      ),
      attemptIdPrefix: requireNonEmptyString(
        outputContract.attemptIdPrefix,
        'outputContract.attemptIdPrefix'
      ),
      runtimeManifestFileName: requireNonEmptyString(
        outputContract.runtimeManifestFileName,
        'outputContract.runtimeManifestFileName'
      ),
      retentionManifestFileName: requireNonEmptyString(
        outputContract.retentionManifestFileName,
        'outputContract.retentionManifestFileName'
      ),
      handshakeManifestFileName: requireNonEmptyString(
        outputContract.handshakeManifestFileName,
        'outputContract.handshakeManifestFileName'
      ),
      receiptFileName: requireNonEmptyString(
        outputContract.receiptFileName,
        'outputContract.receiptFileName'
      ),
      retainedProfileFileName: requireNonEmptyString(
        outputContract.retainedProfileFileName,
        'outputContract.retainedProfileFileName'
      ),
      segmentsDirectoryName: requireNonEmptyString(
        outputContract.segmentsDirectoryName,
        'outputContract.segmentsDirectoryName'
      ),
      segmentDirectoryPrefix: requireNonEmptyString(
        outputContract.segmentDirectoryPrefix,
        'outputContract.segmentDirectoryPrefix'
      ),
      evictionReceiptsDirectoryName: requireNonEmptyString(
        outputContract.evictionReceiptsDirectoryName,
        'outputContract.evictionReceiptsDirectoryName'
      ),
      writerPublicationReceiptsDirectoryName: requireNonEmptyString(
        outputContract.writerPublicationReceiptsDirectoryName,
        'outputContract.writerPublicationReceiptsDirectoryName'
      ),
      readerEvidenceReceiptsDirectoryName: requireNonEmptyString(
        outputContract.readerEvidenceReceiptsDirectoryName,
        'outputContract.readerEvidenceReceiptsDirectoryName'
      )
    },
    segmentFoundation: {
      publicationMode: requireNonEmptyString(
        segmentFoundation.publicationMode,
        'segmentFoundation.publicationMode'
      ),
      targetSegmentDurationSeconds: requireInteger(
        segmentFoundation.targetSegmentDurationSeconds,
        'segmentFoundation.targetSegmentDurationSeconds'
      ),
      maxFeedbackLagSeconds: requireInteger(
        segmentFoundation.maxFeedbackLagSeconds,
        'segmentFoundation.maxFeedbackLagSeconds'
      ),
      sharedSegmentIdentityField: requireNonEmptyString(
        segmentFoundation.sharedSegmentIdentityField,
        'segmentFoundation.sharedSegmentIdentityField'
      ),
      shortArtifactFileName: requireNonEmptyString(
        segmentFoundation.shortArtifactFileName,
        'segmentFoundation.shortArtifactFileName'
      ),
      longArtifactFileName: requireNonEmptyString(
        segmentFoundation.longArtifactFileName,
        'segmentFoundation.longArtifactFileName'
      ),
      segmentScreenshotFallbackFileName: requireNonEmptyString(
        segmentFoundation.segmentScreenshotFallbackFileName,
        'segmentFoundation.segmentScreenshotFallbackFileName'
      ),
      segmentManifestFileName: requireNonEmptyString(
        segmentFoundation.segmentManifestFileName,
        'segmentFoundation.segmentManifestFileName'
      ),
      initialSegmentCount: requireInteger(
        segmentFoundation.initialSegmentCount,
        'segmentFoundation.initialSegmentCount'
      ),
      packetFamilyEmissionStatus: requireNonEmptyString(
        segmentFoundation.packetFamilyEmissionStatus,
        'segmentFoundation.packetFamilyEmissionStatus'
      )
    },
    continuousMeasurementRetention: {
      segmentationMode: requireNonEmptyString(
        continuousMeasurementRetention.segmentationMode,
        'continuousMeasurementRetention.segmentationMode'
      ),
      evictionMode: requireNonEmptyString(
        continuousMeasurementRetention.evictionMode,
        'continuousMeasurementRetention.evictionMode'
      ),
      storageBudgetScope: requireNonEmptyString(
        continuousMeasurementRetention.storageBudgetScope,
        'continuousMeasurementRetention.storageBudgetScope'
      ),
      evictionPolicy: requireNonEmptyString(
        continuousMeasurementRetention.evictionPolicy,
        'continuousMeasurementRetention.evictionPolicy'
      ),
      storageBudgetBytes: requireInteger(
        continuousMeasurementRetention.storageBudgetBytes,
        'continuousMeasurementRetention.storageBudgetBytes'
      ),
      minimumRetainedSegmentCount: requireInteger(
        continuousMeasurementRetention.minimumRetainedSegmentCount,
        'continuousMeasurementRetention.minimumRetainedSegmentCount'
      ),
      requiresEvictionReceipt: requireBoolean(
        continuousMeasurementRetention.requiresEvictionReceipt,
        'continuousMeasurementRetention.requiresEvictionReceipt'
      )
    },
    sealedPublicationHandshakeRuntime: {
      publishedReadableState: requireNonEmptyString(
        sealedPublicationHandshakeRuntime.publishedReadableState,
        'sealedPublicationHandshakeRuntime.publishedReadableState'
      ),
      writerReceiptType: requireNonEmptyString(
        sealedPublicationHandshakeRuntime.writerReceiptType,
        'sealedPublicationHandshakeRuntime.writerReceiptType'
      ),
      readerEvidenceType: requireNonEmptyString(
        sealedPublicationHandshakeRuntime.readerEvidenceType,
        'sealedPublicationHandshakeRuntime.readerEvidenceType'
      ),
      readerConsumerId: requireNonEmptyString(
        sealedPublicationHandshakeRuntime.readerConsumerId,
        'sealedPublicationHandshakeRuntime.readerConsumerId'
      ),
      requiresPerSegmentReadEvidence: requireBoolean(
        sealedPublicationHandshakeRuntime.requiresPerSegmentReadEvidence,
        'sealedPublicationHandshakeRuntime.requiresPerSegmentReadEvidence'
      )
    }
  };
}

function loadSuccessorRuntimeSelfTestWriterProfile(
  profilePath = defaultSuccessorRuntimeSelfTestWriterProfilePath,
  deps = {}
) {
  const fileSystem = deps.fs ?? fs;
  const resolvedProfilePath = path.resolve(profilePath);
  const raw = fileSystem.readFileSync(resolvedProfilePath, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return normalizeSuccessorRuntimeSelfTestWriterProfile(parsed, resolvedProfilePath);
}

function summarizeSuccessorRuntimeSelfTestWriterProfile(profile) {
  return {
    profileId: profile.profileId,
    profilePath: profile.profilePath,
    runtimeScope: profile.runtimeBoundary.runtimeScope,
    activationMode: profile.runtimeBoundary.activationMode,
    successorRuntimeMode: profile.runtimeBoundary.successorRuntimeMode,
    governedTransportSchemaId: profile.runtimeBoundary.governedTransportSchemaId,
    successorExperimentalSchemaId: profile.runtimeBoundary.successorExperimentalSchemaId,
    outputRoot: profile.outputContract.outputRoot,
    attemptIdPrefix: profile.outputContract.attemptIdPrefix,
    publicationMode: profile.segmentFoundation.publicationMode,
    targetSegmentDurationSeconds: profile.segmentFoundation.targetSegmentDurationSeconds,
    initialSegmentCount: profile.segmentFoundation.initialSegmentCount,
    storageBudgetBytes: profile.continuousMeasurementRetention.storageBudgetBytes,
    minimumRetainedSegmentCount:
      profile.continuousMeasurementRetention.minimumRetainedSegmentCount,
    publishedReadableState:
      profile.sealedPublicationHandshakeRuntime.publishedReadableState,
    readerEvidenceType: profile.sealedPublicationHandshakeRuntime.readerEvidenceType
  };
}

module.exports = {
  defaultSuccessorRuntimeSelfTestWriterProfilePath,
  normalizeSuccessorRuntimeSelfTestWriterProfile,
  loadSuccessorRuntimeSelfTestWriterProfile,
  summarizeSuccessorRuntimeSelfTestWriterProfile
};
