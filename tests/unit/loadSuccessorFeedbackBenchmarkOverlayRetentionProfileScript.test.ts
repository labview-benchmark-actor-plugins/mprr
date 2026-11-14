import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorFeedbackBenchmarkOverlayRetentionProfilePath,
  loadSuccessorFeedbackBenchmarkOverlayRetentionProfile,
  summarizeSuccessorFeedbackBenchmarkOverlayRetentionProfile
} = require('../../scripts/loadSuccessorFeedbackBenchmarkOverlayRetentionProfile.js');

describe('loadSuccessorFeedbackBenchmarkOverlayRetentionProfile helper', () => {
  it('loads the governed successor benchmark overlay retention profile', () => {
    const profile = loadSuccessorFeedbackBenchmarkOverlayRetentionProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorFeedbackBenchmarkOverlayRetentionProfilePath
    );
    expect(profile.profileId).toBe('successor-feedback-benchmark-overlay-retention-v1');
    expect(profile.benchmarkOverlay).toEqual({
      sampleCadenceHz: 1,
      authoritySources: [
        'windows-host-cpu',
        'windows-host-ram',
        'active-capture-volume-active-time',
        'active-capture-volume-transfer-rate',
        'active-capture-volume-available-storage'
      ],
      freshnessSemantics: {
        measuredState: 'fresh',
        propagatedState: 'carried-forward',
        requiresExplicitStateTag: true
      }
    });
    expect(profile.retentionPolicy).toEqual({
      segmentationMode: 'time-based',
      segmentDurationSeconds: 10,
      evictionMode: 'storage-budget-based',
      storageBudgetScope: 'successor-artifact-root',
      evictionPolicy: 'delete-oldest-sealed-segment-first',
      requiresRetentionReceipt: true
    });
  });

  it('summarizes the benchmark overlay and retention boundary', () => {
    const summary = summarizeSuccessorFeedbackBenchmarkOverlayRetentionProfile(
      loadSuccessorFeedbackBenchmarkOverlayRetentionProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-feedback-benchmark-overlay-retention-v1',
      profilePath: defaultSuccessorFeedbackBenchmarkOverlayRetentionProfilePath,
      sampleCadenceHz: 1,
      authoritySourceCount: 5,
      measuredState: 'fresh',
      propagatedState: 'carried-forward',
      segmentDurationSeconds: 10,
      evictionMode: 'storage-budget-based',
      storageBudgetScope: 'successor-artifact-root'
    });
  });
});
