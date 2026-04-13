import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorShadowDashboardDatasetProfilePath,
  loadSuccessorShadowDashboardDatasetProfile,
  summarizeSuccessorShadowDashboardDatasetProfile
} = require('../../scripts/loadSuccessorShadowDashboardDatasetProfile.js');

describe('loadSuccessorShadowDashboardDatasetProfile helper', () => {
  it('loads the sealed-only Windows dashboard dataset profile', () => {
    const profile = loadSuccessorShadowDashboardDatasetProfile();

    expect(profile.profilePath).toBe(defaultSuccessorShadowDashboardDatasetProfilePath);
    expect(profile.profileId).toBe('successor-shadow-dashboard-dataset-v1');
    expect(profile.dashboardBoundary).toEqual({
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'sealed-only',
      reviewMode: 'read-only-local-dashboard',
      mutatesRetainedAttemptArtifactsInPlace: false,
      artifactRootSelectionMode: 'single-root-path'
    });
    expect(profile.datasetContract).toEqual({
      readyReceiptFileName: 'virtualbox-vm-guest-ready-from-zero-receipt.json',
      shadowDirectoryName: 'successor-shadow',
      shadowReceiptFileName: 'successor-fixture-shadow-segment-emission-receipt.json',
      authorityFloorReceiptFileName: 'successor-fixture-shadow-authority-floor-gate-receipt.json',
      runtimeManifestFileName: 'successor-fixture-shadow-runtime-manifest.json',
      requiresSealedArtifactsOnly: true,
      requiresSameAttemptRoot: true
    });
    expect(profile.authorityPresentation).toEqual({
      requiredAuthorityFloorClassification: 'governed-capture-floor-only',
      requiredAuthoritativeSurfaces: [
        'current-governed-capture',
        'raw-replay-family',
        'stop-path-authority'
      ],
      requiredShadowClassification: 'advisory-only',
      requireShadowPromotionDisabled: true
    });
  });

  it('summarizes the dashboard dataset contract boundary', () => {
    const summary = summarizeSuccessorShadowDashboardDatasetProfile(
      loadSuccessorShadowDashboardDatasetProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-shadow-dashboard-dataset-v1',
      profilePath: defaultSuccessorShadowDashboardDatasetProfilePath,
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'sealed-only',
      reviewMode: 'read-only-local-dashboard',
      artifactRootSelectionMode: 'single-root-path',
      requiredAuthoritativeSurfaceCount: 3,
      requiredAuthorityFloorClassification: 'governed-capture-floor-only'
    });
  });
});
