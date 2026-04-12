import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorFeedbackSchemaProfilePath,
  loadSuccessorFeedbackSchemaProfile,
  summarizeSuccessorFeedbackSchemaProfile
} = require('../../scripts/loadSuccessorFeedbackSchemaProfile.js');

describe('loadSuccessorFeedbackSchemaProfile helper', () => {
  it('loads the governed successor feedback schema profile', () => {
    const profile = loadSuccessorFeedbackSchemaProfile();

    expect(profile.profilePath).toBe(defaultSuccessorFeedbackSchemaProfilePath);
    expect(profile.profileId).toBe('successor-feedback-experimental-v1');
    expect(profile.transportSchemaBoundary).toEqual({
      currentFrozenTransportSchemaId: '1.0',
      defaultActiveSchemaId: '1.0',
      successorExperimentalSchemaId: 'successor-feedback-experimental-v1',
      currentPacketFamilyStatus: 'frozen',
      allowInPlaceCurrentSchemaMutation: false,
      defaultDualWriteEnabled: false
    });
    expect(profile.activationPolicy).toEqual({
      activationMode: 'explicit-opt-in-only',
      defaultRuntimeMode: 'governed-v1',
      successorRuntimeMode: 'successor-experimental',
      requiresExplicitProfileSelection: true,
      activationInputs: {
        profileFlag: '--successor-schema-profile',
        profileEnvVar: 'MPRR_SUCCESSOR_SCHEMA_PROFILE'
      }
    });
    expect(profile.authoritySurface.authoritativeCore).toEqual(
      expect.arrayContaining([
        'successor-short-packet-family',
        'successor-long-packet-family',
        'sealed-segment-writer-reader-handshake'
      ])
    );
    expect(profile.authoritySurface.diagnosticOverlays).toEqual(
      expect.arrayContaining(['benchmark-overlay', 'future-dashboard-consumer'])
    );
    expect(profile.migrationBoundary).toEqual({
      productionDefaultMode: 'governed-v1',
      successorModeAvailability: 'experimental-only',
      defaultReplayAuthorityRemainsCurrentSchema: true,
      supportsDefaultDualWrite: false,
      requiresDedicatedSuccessorArtifacts: true
    });
  });

  it('summarizes the activation and authority split', () => {
    const summary = summarizeSuccessorFeedbackSchemaProfile(
      loadSuccessorFeedbackSchemaProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-feedback-experimental-v1',
      profilePath: defaultSuccessorFeedbackSchemaProfilePath,
      defaultRuntimeMode: 'governed-v1',
      successorRuntimeMode: 'successor-experimental',
      activationMode: 'explicit-opt-in-only',
      requiresExplicitProfileSelection: true,
      currentFrozenTransportSchemaId: '1.0',
      successorExperimentalSchemaId: 'successor-feedback-experimental-v1',
      authoritativeCoreCount: 6,
      diagnosticOverlayCount: 3
    });
  });
});
