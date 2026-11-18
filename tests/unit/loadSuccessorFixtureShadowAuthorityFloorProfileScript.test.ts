import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loaderPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'loadSuccessorFixtureShadowAuthorityFloorProfile.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const loader = require(loaderPath) as {
  defaultSuccessorFixtureShadowAuthorityFloorProfilePath: string;
  loadSuccessorFixtureShadowAuthorityFloorProfile: (
    profilePath: string
  ) => Record<string, unknown>;
  summarizeSuccessorFixtureShadowAuthorityFloorProfile: (
    profile: Record<string, unknown>
  ) => Record<string, unknown>;
};

describe('successor fixture shadow authority floor profile', () => {
  beforeEach(() => {
    vi.stubEnv('MPRR_SELF_TEST_SURFACE_ROOT', '');
    vi.stubEnv('MPRR_VHS_ROOT', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('loads the authority-floor classification profile', () => {
    const profile = loader.loadSuccessorFixtureShadowAuthorityFloorProfile(
      loader.defaultSuccessorFixtureShadowAuthorityFloorProfilePath
    );
    const summary = loader.summarizeSuccessorFixtureShadowAuthorityFloorProfile(profile);

    expect(summary).toMatchObject({
      profileId: 'successor-fixture-shadow-authority-floor-v1',
      authoritativeAttemptClassification: 'governed-capture-floor-only',
      requiredAuthoritativeSurfaceCount: 3,
      shadowPromotionAllowed: false,
      disabledStatus: 'shadow-disabled'
    });
    expect(profile.outputContract).toMatchObject({
      outputRoot: path.join(
        os.tmpdir(),
        'mprr-self-test-surface',
        'successor-fixture-shadow-authority-floor-gate'
      )
    });
    expect(profile.shadowOutcomeRetention).toMatchObject({
      emissionNonAuthoritativeStatus: 'shadow-emission-non-authoritative',
      feedbackMissingStatus: 'shadow-feedback-missing',
      feedbackNonAuthoritativeStatus: 'shadow-feedback-non-authoritative',
      advisoryAvailableStatus: 'shadow-feedback-advisory-available'
    });
  });
});
