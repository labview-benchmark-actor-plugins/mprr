import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

const loaderPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'loadSuccessorFixtureShadowAdoptionProofProfile.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const loader = require(loaderPath) as {
  defaultSuccessorFixtureShadowAdoptionProofProfilePath: string;
  loadSuccessorFixtureShadowAdoptionProofProfile: (
    profilePath: string
  ) => Record<string, unknown>;
  summarizeSuccessorFixtureShadowAdoptionProofProfile: (
    profile: Record<string, unknown>
  ) => Record<string, unknown>;
};

describe('successor fixture shadow adoption proof profile', () => {
  it('loads the downstream real-attempt proof profile', () => {
    const profile = loader.loadSuccessorFixtureShadowAdoptionProofProfile(
      loader.defaultSuccessorFixtureShadowAdoptionProofProfilePath
    );
    const summary = loader.summarizeSuccessorFixtureShadowAdoptionProofProfile(profile);

    expect(summary).toMatchObject({
      profileId: 'successor-fixture-shadow-adoption-proof-v1',
      maxFeedbackLagSeconds: 10,
      requiredPublicationState: 'published-readable',
      requiredAdvisoryClassification: 'advisory-agent-feedback',
      requiredAuthorityFloorClassification: 'governed-capture-floor-only'
    });
  });
});
