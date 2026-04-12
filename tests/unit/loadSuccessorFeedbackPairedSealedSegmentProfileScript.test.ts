import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorFeedbackPairedSealedSegmentProfilePath,
  loadSuccessorFeedbackPairedSealedSegmentProfile,
  summarizeSuccessorFeedbackPairedSealedSegmentProfile
} = require('../../scripts/loadSuccessorFeedbackPairedSealedSegmentProfile.js');

describe('loadSuccessorFeedbackPairedSealedSegmentProfile helper', () => {
  it('loads the governed paired sealed segment profile', () => {
    const profile = loadSuccessorFeedbackPairedSealedSegmentProfile();

    expect(profile.profilePath).toBe(defaultSuccessorFeedbackPairedSealedSegmentProfilePath);
    expect(profile.profileId).toBe('successor-feedback-paired-sealed-segment-v1');
    expect(profile.publicationBoundary).toEqual({
      publicationMode: 'sealed-only',
      sharedSegmentIdentityField: 'segmentId',
      targetSegmentDurationSeconds: 10,
      maxFeedbackLagSeconds: 10,
      publishesShortAndLongAsOneUnit: true
    });
    expect(profile.artifactContract).toEqual({
      shortArtifactFileName: 'successor-short.tdms',
      longArtifactFileName: 'successor-long.tdms',
      manifestFileName: 'successor-paired-sealed-segment-manifest.json',
      publicationReceiptFileName: 'successor-paired-sealed-segment-publication-receipt.json'
    });
    expect(profile.lookupContract).toEqual({
      primaryExternalLookupKey: 'packetTimestamp',
      secondaryLookupKeys: ['frameOrdinal', 'segmentOffset'],
      requiredIdentityFields: [
        'segmentId',
        'shortArtifactRelativePath',
        'longArtifactRelativePath',
        'firstPacketTimestamp',
        'lastPacketTimestamp',
        'firstFrameOrdinal',
        'lastFrameOrdinal'
      ]
    });
  });

  it('summarizes the paired sealed publication boundary', () => {
    const summary = summarizeSuccessorFeedbackPairedSealedSegmentProfile(
      loadSuccessorFeedbackPairedSealedSegmentProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-feedback-paired-sealed-segment-v1',
      profilePath: defaultSuccessorFeedbackPairedSealedSegmentProfilePath,
      publicationMode: 'sealed-only',
      targetSegmentDurationSeconds: 10,
      maxFeedbackLagSeconds: 10,
      sharedSegmentIdentityField: 'segmentId',
      primaryExternalLookupKey: 'packetTimestamp',
      secondaryLookupKeyCount: 2
    });
  });
});
