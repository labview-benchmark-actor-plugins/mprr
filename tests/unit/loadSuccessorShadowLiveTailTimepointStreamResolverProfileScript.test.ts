import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorShadowLiveTailTimepointStreamResolverProfilePath,
  loadSuccessorShadowLiveTailTimepointStreamResolverProfile,
  summarizeSuccessorShadowLiveTailTimepointStreamResolverProfile
} = require('../../scripts/loadSuccessorShadowLiveTailTimepointStreamResolverProfile.js');

describe('loadSuccessorShadowLiveTailTimepointStreamResolverProfile helper', () => {
  it('loads the live-tail timepoint stream resolver profile', () => {
    const profile = loadSuccessorShadowLiveTailTimepointStreamResolverProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorShadowLiveTailTimepointStreamResolverProfilePath
    );
    expect(profile.profileId).toBe(
      'successor-shadow-live-tail-timepoint-stream-resolver-v1'
    );
    expect(profile.resolverBoundary).toEqual({
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'live-tail-advisory',
      reviewMode: 'advisory-live-dashboard',
      attemptScope: 'single-attempt-root-only',
      unrelatedAttemptRescanPolicy: 'forbidden',
      mutatesRetainedAttemptArtifactsInPlace: false
    });
    expect(profile.streamContract).toEqual({
      requiredPublicationState: 'published-readable',
      longPacketKind: 'frame-payload',
      frameStartPacketKind: 'frame-start',
      frameStartMetricField: 'cpuUsagePercent',
      requireSameSegmentContext: true,
      requirePacketDerivedImages: true,
      requireScreenshotFallback: true
    });
  });

  it('summarizes the live-tail timepoint stream boundary', () => {
    const summary = summarizeSuccessorShadowLiveTailTimepointStreamResolverProfile(
      loadSuccessorShadowLiveTailTimepointStreamResolverProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-shadow-live-tail-timepoint-stream-resolver-v1',
      profilePath: defaultSuccessorShadowLiveTailTimepointStreamResolverProfilePath,
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'live-tail-advisory',
      reviewMode: 'advisory-live-dashboard',
      attemptScope: 'single-attempt-root-only',
      requiredAdrsCount: 1
    });
  });
});
