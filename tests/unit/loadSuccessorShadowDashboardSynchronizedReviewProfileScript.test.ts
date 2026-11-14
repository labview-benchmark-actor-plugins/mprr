import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorShadowDashboardSynchronizedReviewProfilePath,
  loadSuccessorShadowDashboardSynchronizedReviewProfile,
  summarizeSuccessorShadowDashboardSynchronizedReviewProfile
} = require('../../scripts/loadSuccessorShadowDashboardSynchronizedReviewProfile.js');

describe('loadSuccessorShadowDashboardSynchronizedReviewProfile helper', () => {
  it('loads the sealed-only synchronized review profile', () => {
    const profile = loadSuccessorShadowDashboardSynchronizedReviewProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorShadowDashboardSynchronizedReviewProfilePath
    );
    expect(profile.profileId).toBe('successor-shadow-dashboard-synchronized-review-v1');
    expect(profile.dashboardBoundary).toEqual({
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'sealed-only',
      reviewMode: 'read-only-local-dashboard',
      mutatesRetainedAttemptArtifactsInPlace: false,
      artifactRootSelectionMode: 'single-root-path'
    });
    expect(profile.synchronizedSurface).toEqual({
      surfaceMode: 'local-static-html-synchronized-review',
      graphMetricField: 'cpuUsagePercent',
      graphSelectionMode: 'click-selects-timepoint',
      timestampNavigationMode: 'vertical-slider-scrubs-timepoint',
      requireSameSegmentContext: true,
      showScreenshotFallbackPreview: true
    });
  });

  it('summarizes the synchronized review boundary', () => {
    const summary = summarizeSuccessorShadowDashboardSynchronizedReviewProfile(
      loadSuccessorShadowDashboardSynchronizedReviewProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-shadow-dashboard-synchronized-review-v1',
      profilePath: defaultSuccessorShadowDashboardSynchronizedReviewProfilePath,
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'sealed-only',
      surfaceMode: 'local-static-html-synchronized-review',
      graphMetricField: 'cpuUsagePercent',
      requiredAdrsCount: 1
    });
  });
});
