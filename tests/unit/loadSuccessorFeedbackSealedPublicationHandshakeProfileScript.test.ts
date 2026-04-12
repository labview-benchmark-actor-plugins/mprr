import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorFeedbackSealedPublicationHandshakeProfilePath,
  loadSuccessorFeedbackSealedPublicationHandshakeProfile,
  summarizeSuccessorFeedbackSealedPublicationHandshakeProfile
} = require('../../scripts/loadSuccessorFeedbackSealedPublicationHandshakeProfile.js');

describe('loadSuccessorFeedbackSealedPublicationHandshakeProfile helper', () => {
  it('loads the governed successor sealed publication handshake profile', () => {
    const profile = loadSuccessorFeedbackSealedPublicationHandshakeProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorFeedbackSealedPublicationHandshakeProfilePath
    );
    expect(profile.profileId).toBe(
      'successor-feedback-sealed-publication-handshake-v1'
    );
    expect(profile.synchronizationPattern).toEqual({
      storageMode: 'in-band',
      shortStreamPlacement: 'between-frame-pairs',
      longStreamPlacement: 'after-every-long-packet',
      responsibilities: ['parsing-recovery', 'inter-packet-timing-measurement'],
      excludedAuthority: ['sealed-publication-authority']
    });
    expect(profile.sealedPublicationHandshake).toEqual({
      phaseModel: '4-phase',
      coordinatorScope: 'sealed-paired-segment-boundary',
      phases: [
        {
          phaseNumber: 1,
          phaseId: 'writer-seals-paired-segment',
          actor: 'writer',
          requiredOutcome: 'sealed-paired-segment-assembled'
        },
        {
          phaseNumber: 2,
          phaseId: 'writer-publishes-readable-paired-segment',
          actor: 'writer',
          requiredOutcome: 'published-readable-segment'
        },
        {
          phaseNumber: 3,
          phaseId: 'reader-consumes-published-readable-paired-segment',
          actor: 'reader',
          requiredOutcome: 'consumes-published-readable-only'
        },
        {
          phaseNumber: 4,
          phaseId: 'reader-retains-read-evidence',
          actor: 'reader',
          requiredOutcome: 'acknowledgement-or-read-position-retained'
        }
      ],
      publicationInvariants: [
        'sealed-before-publish',
        'shared-segment-identity',
        'reader-rejects-unpublished-segments',
        'read-evidence-retained-per-segment'
      ]
    });
  });

  it('summarizes the synchronization-pattern and handshake boundary', () => {
    const summary = summarizeSuccessorFeedbackSealedPublicationHandshakeProfile(
      loadSuccessorFeedbackSealedPublicationHandshakeProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-feedback-sealed-publication-handshake-v1',
      profilePath: defaultSuccessorFeedbackSealedPublicationHandshakeProfilePath,
      storageMode: 'in-band',
      shortStreamPlacement: 'between-frame-pairs',
      longStreamPlacement: 'after-every-long-packet',
      responsibilityCount: 2,
      phaseModel: '4-phase',
      phaseCount: 4,
      firstPhaseId: 'writer-seals-paired-segment',
      lastPhaseId: 'reader-retains-read-evidence'
    });
  });
});
