import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loaderPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'loadSuccessorRuntimeSelfTestWriterProfile.js'
);
const profilePath = path.resolve(
  __dirname,
  '..',
  '..',
  'profiles',
  'review-capture',
  'successor-fixture-shadow.segment-emission.profile.json'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const loader = require(loaderPath) as {
  loadSuccessorRuntimeSelfTestWriterProfile: (profilePath: string) => Record<string, unknown>;
  summarizeSuccessorRuntimeSelfTestWriterProfile: (profile: Record<string, unknown>) => Record<string, unknown>;
};

describe('successor fixture shadow segment emission profile', () => {
  beforeEach(() => {
    vi.stubEnv('MPRR_SELF_TEST_SURFACE_ROOT', '');
    vi.stubEnv('MPRR_VHS_ROOT', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('loads the explicit opt-in shadow segment emission runtime profile', () => {
    const profile = loader.loadSuccessorRuntimeSelfTestWriterProfile(profilePath);
    const summary = loader.summarizeSuccessorRuntimeSelfTestWriterProfile(profile);

    expect(summary).toMatchObject({
      profileId: 'successor-fixture-shadow-segment-emission-v1',
      runtimeScope: 'fixture-shadow-advisory',
      successorRuntimeMode: 'successor-experimental',
      publicationMode: 'sealed-only',
      initialSegmentCount: 1,
      storageBudgetBytes: 104857600
    });
    expect(profile.outputContract).toMatchObject({
      outputRoot: path.join(os.tmpdir(), 'vi-history-suite', 'vm-review-capture', 'guest-kickoff-attempts'),
      runtimeManifestFileName: 'successor-fixture-shadow-runtime-manifest.json',
      receiptFileName: 'successor-fixture-shadow-runtime-receipt.json',
      segmentsDirectoryName: 'segments',
      writerPublicationReceiptsDirectoryName: 'writer-publication-receipts',
      readerEvidenceReceiptsDirectoryName: 'reader-evidence-receipts'
    });
  });
});
