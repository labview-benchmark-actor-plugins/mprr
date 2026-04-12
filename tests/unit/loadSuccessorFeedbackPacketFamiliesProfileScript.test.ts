import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorFeedbackPacketFamiliesProfilePath,
  loadSuccessorFeedbackPacketFamiliesProfile,
  summarizeSuccessorFeedbackPacketFamiliesProfile
} = require('../../scripts/loadSuccessorFeedbackPacketFamiliesProfile.js');

describe('loadSuccessorFeedbackPacketFamiliesProfile helper', () => {
  it('loads the governed successor packet-families profile', () => {
    const profile = loadSuccessorFeedbackPacketFamiliesProfile();

    expect(profile.profilePath).toBe(defaultSuccessorFeedbackPacketFamiliesProfilePath);
    expect(profile.profileId).toBe('successor-feedback-packet-families-v1');
    expect(profile.shortPacketFamily).toEqual({
      frameStart: {
        packetKind: 'frame-start',
        payloadCapability: 'general',
        firstAuthoritativePayloadUse: 'benchmark-data'
      },
      frameEnd: {
        packetKind: 'frame-end',
        headerSummaryRole: 'compact-user-event-summary',
        payloadRole: 'authoritative-detailed-user-event-records',
        requiredHeaderSummaryFacts: ['eventCountByKind', 'eventDigest'],
        requiredPayloadEventFacts: ['eventKind', 'eventTimestamp', 'eventData']
      }
    });
    expect(profile.longPacketFamily).toEqual({
      packetKind: 'frame-payload',
      authoritativeImageSource: true,
      headerPayloadSizeField: 'payloadByteCount',
      requiredHeaderFields: ['packetTimestamp', 'frameId', 'payloadDescriptorId', 'payloadByteCount'],
      imageReconstructionMode: 'byte-equivalent'
    });
    expect(profile.synchronizationPatternFamily).toEqual({
      storageMode: 'in-band',
      shortStreamPlacement: 'between-frame-pairs',
      longStreamPlacement: 'after-every-long-packet',
      responsibilities: ['parsing-recovery', 'inter-packet-timing-measurement'],
      publicationAuthority: false
    });
  });

  it('summarizes the successor packet-family boundary', () => {
    const summary = summarizeSuccessorFeedbackPacketFamiliesProfile(
      loadSuccessorFeedbackPacketFamiliesProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-feedback-packet-families-v1',
      profilePath: defaultSuccessorFeedbackPacketFamiliesProfilePath,
      frameStartPayloadCapability: 'general',
      frameEndHeaderSummaryRole: 'compact-user-event-summary',
      longPacketHeaderPayloadSizeField: 'payloadByteCount',
      imageReconstructionMode: 'byte-equivalent',
      shortSyncPlacement: 'between-frame-pairs',
      longSyncPlacement: 'after-every-long-packet',
      syncResponsibilityCount: 2
    });
  });
});
