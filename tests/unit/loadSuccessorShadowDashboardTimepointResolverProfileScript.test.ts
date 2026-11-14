import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorShadowDashboardTimepointResolverProfilePath,
  loadSuccessorShadowDashboardTimepointResolverProfile,
  summarizeSuccessorShadowDashboardTimepointResolverProfile
} = require('../../scripts/loadSuccessorShadowDashboardTimepointResolverProfile.js');

describe('loadSuccessorShadowDashboardTimepointResolverProfile helper', () => {
  it('loads the sealed-only dashboard timepoint resolver profile', () => {
    const profile = loadSuccessorShadowDashboardTimepointResolverProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorShadowDashboardTimepointResolverProfilePath
    );
    expect(profile.profileId).toBe('successor-shadow-dashboard-timepoint-resolver-v1');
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
      requiredPublicationState: 'published-readable',
      primaryLookupKey: 'packetTimestamp',
      requiresSealedArtifactsOnly: true,
      requiresSameAttemptRoot: true
    });
    expect(profile.timepointResolution).toEqual({
      longPacketKind: 'frame-payload',
      shortFrameStartPacketKind: 'frame-start',
      benchmarkSelectionMode: 'nearest-preceding-frame-start',
      benchmarkFreshnessField: 'samplingStatus',
      screenshotProofPolicy: 'same-segment-proof',
      requiresByteEquivalentPacketDerivedImage: true
    });
  });

  it('summarizes the timepoint resolver boundary', () => {
    const summary = summarizeSuccessorShadowDashboardTimepointResolverProfile(
      loadSuccessorShadowDashboardTimepointResolverProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-shadow-dashboard-timepoint-resolver-v1',
      profilePath: defaultSuccessorShadowDashboardTimepointResolverProfilePath,
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'sealed-only',
      primaryLookupKey: 'packetTimestamp',
      requiredPublicationState: 'published-readable',
      benchmarkSelectionMode: 'nearest-preceding-frame-start',
      requiredAuthorityFloorClassification: 'governed-capture-floor-only'
    });
  });
});
