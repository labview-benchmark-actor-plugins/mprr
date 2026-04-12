import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorFeedbackAgentFeedbackReaderProofProfilePath,
  loadSuccessorFeedbackAgentFeedbackReaderProofProfile,
  summarizeSuccessorFeedbackAgentFeedbackReaderProofProfile
} = require('../../scripts/loadSuccessorFeedbackAgentFeedbackReaderProofProfile.js');

describe('loadSuccessorFeedbackAgentFeedbackReaderProofProfile helper', () => {
  it('loads the governed successor agent-feedback reader proof profile', () => {
    const profile = loadSuccessorFeedbackAgentFeedbackReaderProofProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorFeedbackAgentFeedbackReaderProofProfilePath
    );
    expect(profile.profileId).toBe('successor-feedback-agent-feedback-reader-proof-v1');
    expect(profile.proofLookup).toEqual({
      requiredPublicationState: 'published-readable',
      primaryLookupKey: 'packetTimestamp',
      proofPacketTimestamp: '2026-04-12T21:40:00.000Z',
      expectedSegmentId: 'successor-segment-0001',
      frameOrdinal: 120,
      segmentOffset: 4096
    });
    expect(profile.feedbackBudget).toEqual({
      maxFeedbackLagSeconds: 10,
      measuredFeedbackLagSeconds: 9,
      characterizationBasis: 'governed-machine-capability'
    });
    expect(profile.packetDerivedImage).toEqual({
      payloadSource: 'long-packet-payload',
      byteEquivalenceRequired: true,
      outputFileName: 'packet-derived-image.png',
      digestAlgorithm: 'sha256'
    });
    expect(profile.screenshotFallback).toEqual({
      retainedPerSealedSegment: true,
      crossCheckScope: 'same-sealed-segment',
      outputFileName: 'screenshot-fallback.png'
    });
  });

  it('summarizes the agent-feedback proof boundary', () => {
    const summary = summarizeSuccessorFeedbackAgentFeedbackReaderProofProfile(
      loadSuccessorFeedbackAgentFeedbackReaderProofProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-feedback-agent-feedback-reader-proof-v1',
      profilePath: defaultSuccessorFeedbackAgentFeedbackReaderProofProfilePath,
      primaryLookupKey: 'packetTimestamp',
      requiredPublicationState: 'published-readable',
      maxFeedbackLagSeconds: 10,
      measuredFeedbackLagSeconds: 9,
      payloadSource: 'long-packet-payload',
      byteEquivalenceRequired: true,
      screenshotCrossCheckScope: 'same-sealed-segment'
    });
  });
});
