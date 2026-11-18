import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorRuntimeSelfTestWriterProfilePath,
  loadSuccessorRuntimeSelfTestWriterProfile,
  summarizeSuccessorRuntimeSelfTestWriterProfile
} = require('../../scripts/loadSuccessorRuntimeSelfTestWriterProfile.js');

describe('loadSuccessorRuntimeSelfTestWriterProfile helper', () => {
  beforeEach(() => {
    vi.stubEnv('MPRR_SELF_TEST_SURFACE_ROOT', '');
    vi.stubEnv('MPRR_VHS_ROOT', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('loads the governed successor runtime self-test writer profile', () => {
    const profile = loadSuccessorRuntimeSelfTestWriterProfile();

    expect(profile.profilePath).toBe(defaultSuccessorRuntimeSelfTestWriterProfilePath);
    expect(profile.profileId).toBe('successor-runtime-self-test-writer-v1');
    expect(profile.runtimeBoundary).toEqual({
      runtimeScope: 'governed-self-test-only',
      activationMode: 'explicit-opt-in-only',
      defaultRuntimeMode: 'governed-v1',
      successorRuntimeMode: 'successor-experimental',
      governedTransportSchemaId: '1.0',
      successorExperimentalSchemaId: 'successor-feedback-experimental-v1',
      mutatesGovernedTransportSchemaInPlace: false
    });
    expect(profile.outputContract).toEqual({
      outputRoot: path.join(os.tmpdir(), 'mprr-self-test-surface', 'successor-runtime-self-test'),
      attemptIdPrefix: 'mprr-successor-runtime-self-test',
      runtimeManifestFileName: 'successor-runtime-manifest.json',
      retentionManifestFileName: 'successor-runtime-retention-manifest.json',
      handshakeManifestFileName: 'successor-runtime-handshake-manifest.json',
      receiptFileName: 'successor-runtime-self-test-receipt.json',
      retainedProfileFileName: 'successor-runtime-self-test-writer-profile.json',
      segmentsDirectoryName: 'segments',
      segmentDirectoryPrefix: 'segment-',
      evictionReceiptsDirectoryName: 'eviction-receipts',
      writerPublicationReceiptsDirectoryName: 'writer-publication-receipts',
      readerEvidenceReceiptsDirectoryName: 'reader-evidence-receipts'
    });
    expect(profile.segmentFoundation).toEqual({
      publicationMode: 'sealed-only',
      targetSegmentDurationSeconds: 10,
      maxFeedbackLagSeconds: 10,
      sharedSegmentIdentityField: 'segmentId',
      shortArtifactFileName: 'successor-short.tdms',
      longArtifactFileName: 'successor-long.tdms',
      segmentScreenshotFallbackFileName: 'successor-segment-screenshot-fallback.png',
      segmentManifestFileName: 'successor-segment-manifest.json',
      initialSegmentCount: 3,
      packetFamilyEmissionStatus: 'foundation-only'
    });
    expect(profile.continuousMeasurementRetention).toEqual({
      segmentationMode: 'time-based',
      evictionMode: 'storage-budget-based',
      storageBudgetScope: 'successor-artifact-root',
      evictionPolicy: 'delete-oldest-sealed-segment-first',
      storageBudgetBytes: 13200,
      minimumRetainedSegmentCount: 2,
      requiresEvictionReceipt: true
    });
    expect(profile.sealedPublicationHandshakeRuntime).toEqual({
      publishedReadableState: 'published-readable',
      writerReceiptType: 'published-readable-receipt',
      readerEvidenceType: 'read-position',
      readerConsumerId: 'successor-self-test-reader-v1',
      requiresPerSegmentReadEvidence: true
    });
  });

  it('summarizes the governed successor runtime writer boundary', () => {
    const summary = summarizeSuccessorRuntimeSelfTestWriterProfile(
      loadSuccessorRuntimeSelfTestWriterProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-runtime-self-test-writer-v1',
      profilePath: defaultSuccessorRuntimeSelfTestWriterProfilePath,
      runtimeScope: 'governed-self-test-only',
      activationMode: 'explicit-opt-in-only',
      successorRuntimeMode: 'successor-experimental',
      governedTransportSchemaId: '1.0',
      successorExperimentalSchemaId: 'successor-feedback-experimental-v1',
      outputRoot: path.join(os.tmpdir(), 'mprr-self-test-surface', 'successor-runtime-self-test'),
      attemptIdPrefix: 'mprr-successor-runtime-self-test',
      publicationMode: 'sealed-only',
      targetSegmentDurationSeconds: 10,
      initialSegmentCount: 3,
      storageBudgetBytes: 13200,
      minimumRetainedSegmentCount: 2,
      publishedReadableState: 'published-readable',
      readerEvidenceType: 'read-position'
    });
  });

  it('expands the outputRoot placeholder to the MPRR_SELF_TEST_SURFACE_ROOT override', () => {
    vi.stubEnv('MPRR_SELF_TEST_SURFACE_ROOT', '/srv/mprr-surface');

    expect(loadSuccessorRuntimeSelfTestWriterProfile().outputContract.outputRoot).toBe(
      path.join('/srv/mprr-surface', 'successor-runtime-self-test')
    );
  });

  it('fails closed when outputRoot names an unsupported placeholder', () => {
    const raw = fs.readFileSync(defaultSuccessorRuntimeSelfTestWriterProfilePath, 'utf8');
    const payload = JSON.parse(raw);
    payload.outputContract.outputRoot = '${HOME}/successor-runtime-self-test';

    expect(() =>
      loadSuccessorRuntimeSelfTestWriterProfile('/virtual/profile.json', {
        fs: { readFileSync: () => JSON.stringify(payload) }
      })
    ).toThrow('outputContract.outputRoot uses an unsupported root placeholder');
  });
});
