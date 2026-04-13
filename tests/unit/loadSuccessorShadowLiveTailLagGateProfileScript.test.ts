import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorShadowLiveTailLagGateProfilePath,
  loadSuccessorShadowLiveTailLagGateProfile,
  summarizeSuccessorShadowLiveTailLagGateProfile
} = require('../../scripts/loadSuccessorShadowLiveTailLagGateProfile.js');

describe('loadSuccessorShadowLiveTailLagGateProfile helper', () => {
  it('loads the live-tail lag-gate profile', () => {
    const profile = loadSuccessorShadowLiveTailLagGateProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorShadowLiveTailLagGateProfilePath
    );
    expect(profile.profileId).toBe('successor-shadow-live-tail-lag-gate-v1');
    expect(profile.dashboardBoundary).toEqual({
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'live-tail-advisory',
      reviewMode: 'advisory-live-dashboard',
      mutatesRetainedAttemptArtifactsInPlace: false,
      artifactRootSelectionMode: 'single-root-path'
    });
    expect(profile.refreshBoundary).toEqual({
      healthyMaxRefreshLagSeconds: 5,
      maxRefreshLagSeconds: 10,
      characterizationBasis: 'reader-evidence-receipt-to-live-tail-shell-receipt',
      healthyMode: 'healthy',
      degradedMode: 'degraded',
      fallbackMode: 'sealed-only-fallback',
      requireLatestIntegratedSegment: true,
      requireScreenshotFallback: true,
      requireSynchronizedReviewState: true,
      requireAuthorityFloorExplicit: true,
      requiredAuthorityFloorClassification: 'governed-capture-floor-only',
      requireShadowPromotionDisabled: true
    });
  });

  it('summarizes the live-tail lag-gate profile', () => {
    const summary = summarizeSuccessorShadowLiveTailLagGateProfile(
      loadSuccessorShadowLiveTailLagGateProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-shadow-live-tail-lag-gate-v1',
      profilePath: defaultSuccessorShadowLiveTailLagGateProfilePath,
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'live-tail-advisory',
      reviewMode: 'advisory-live-dashboard',
      healthyMaxRefreshLagSeconds: 5,
      maxRefreshLagSeconds: 10,
      requiredAdrsCount: 1
    });
  });
});
