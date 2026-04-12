import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'loadSuccessorFixtureShadowContractProfile.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  loadSuccessorFixtureShadowContractProfile: () => Record<string, unknown>;
  summarizeSuccessorFixtureShadowContractProfile: (profile: Record<string, unknown>) => Record<string, unknown>;
};

describe('loadSuccessorFixtureShadowContractProfile script', () => {
  it('loads the explicit opt-in real fixture successor shadow boundary', () => {
    const profile = script.loadSuccessorFixtureShadowContractProfile();
    const summary = script.summarizeSuccessorFixtureShadowContractProfile(profile);

    expect(summary).toMatchObject({
      profileId: 'successor-fixture-shadow-contract-v1',
      laneId: 'virtualbox-vm-guest-ready-from-zero',
      shadowActivationMode: 'explicit-opt-in-only',
      defaultShadowMode: 'disabled',
      enabledShadowMode: 'successor-shadow',
      authorityFloorCount: 3,
      shadowDirectoryName: 'successor-shadow'
    });
    expect(profile.fixtureLaneBoundary).toMatchObject({
      procedureKind: 'virtualbox-vm-guest-ready-from-zero',
      captureActivationPhase: 'capture-live',
      sameAttemptRootRequired: true,
      activationInputs: {
        profileFlag: '--successor-shadow-profile',
        profileEnvVar: 'MPRR_SUCCESSOR_SHADOW_PROFILE'
      }
    });
    expect(profile.schemaBoundary).toMatchObject({
      governedTransportSchemaId: '1.0',
      successorExperimentalSchemaId: 'successor-feedback-experimental-v1',
      mutatesGovernedTransportSchemaInPlace: false,
      replacesCurrentRawReplayAuthorityFloor: false
    });
  });
});
