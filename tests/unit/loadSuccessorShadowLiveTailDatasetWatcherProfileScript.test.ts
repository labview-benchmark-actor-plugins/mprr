import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorShadowLiveTailDatasetWatcherProfilePath,
  loadSuccessorShadowLiveTailDatasetWatcherProfile,
  summarizeSuccessorShadowLiveTailDatasetWatcherProfile
} = require('../../scripts/loadSuccessorShadowLiveTailDatasetWatcherProfile.js');

describe('loadSuccessorShadowLiveTailDatasetWatcherProfile helper', () => {
  it('loads the live-tail dataset watcher profile', () => {
    const profile = loadSuccessorShadowLiveTailDatasetWatcherProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorShadowLiveTailDatasetWatcherProfilePath
    );
    expect(profile.profileId).toBe('successor-shadow-live-tail-dataset-watcher-v1');
    expect(profile.watcherBoundary).toEqual({
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'live-tail-advisory',
      reviewMode: 'advisory-live-dashboard',
      mutatesRetainedAttemptArtifactsInPlace: false,
      artifactRootSelectionMode: 'single-root-path'
    });
    expect(profile.watcherContract).toEqual({
      requiredPublicationState: 'published-readable',
      requireWriterPublicationReceipt: true,
      requireReaderEvidenceReceipt: true,
      requireIgnorePartialOrUnpublished: true,
      requireAuthorityFloorExplicit: true,
      requiredAuthorityFloorClassification: 'governed-capture-floor-only',
      requireShadowPromotionDisabled: true
    });
  });

  it('summarizes the live-tail watcher boundary', () => {
    const summary = summarizeSuccessorShadowLiveTailDatasetWatcherProfile(
      loadSuccessorShadowLiveTailDatasetWatcherProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-shadow-live-tail-dataset-watcher-v1',
      profilePath: defaultSuccessorShadowLiveTailDatasetWatcherProfilePath,
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'live-tail-advisory',
      reviewMode: 'advisory-live-dashboard',
      requiredPublicationState: 'published-readable',
      requiredAdrsCount: 1
    });
  });
});
