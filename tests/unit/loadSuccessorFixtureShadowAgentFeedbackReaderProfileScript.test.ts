import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loaderPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'loadSuccessorFixtureShadowAgentFeedbackReaderProfile.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const loader = require(loaderPath) as {
  defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath: string;
  loadSuccessorFixtureShadowAgentFeedbackReaderProfile: (
    profilePath: string
  ) => Record<string, unknown>;
  summarizeSuccessorFixtureShadowAgentFeedbackReaderProfile: (
    profile: Record<string, unknown>
  ) => Record<string, unknown>;
};

describe('successor fixture shadow agent feedback reader profile', () => {
  beforeEach(() => {
    vi.stubEnv('MPRR_SELF_TEST_SURFACE_ROOT', '');
    vi.stubEnv('MPRR_VHS_ROOT', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('loads the explicit opt-in advisory shadow reader profile', () => {
    const profile = loader.loadSuccessorFixtureShadowAgentFeedbackReaderProfile(
      loader.defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath
    );
    const summary = loader.summarizeSuccessorFixtureShadowAgentFeedbackReaderProfile(profile);

    expect(summary).toMatchObject({
      profileId: 'successor-fixture-shadow-agent-feedback-reader-v1',
      primaryLookupKey: 'packetTimestamp',
      requiredPublicationState: 'published-readable',
      feedbackClassification: 'advisory-agent-feedback',
      byteEquivalenceRequired: true
    });
    expect(profile.outputContract).toMatchObject({
      outputRoot: path.join(
        os.tmpdir(),
        'mprr-self-test-surface',
        'successor-fixture-shadow-agent-feedback-reader'
      ),
      receiptFileName: 'successor-fixture-shadow-agent-feedback-reader-receipt.json',
      reconstructedImageFileName: 'successor-shadow-packet-derived-image.png',
      crossCheckProofFileName: 'successor-shadow-packet-derived-image-cross-check.proof.json'
    });
  });
});
