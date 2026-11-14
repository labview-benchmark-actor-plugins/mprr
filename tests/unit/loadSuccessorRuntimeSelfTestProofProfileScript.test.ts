import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'loadSuccessorRuntimeSelfTestProofProfile.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  loadSuccessorRuntimeSelfTestProofProfile: () => Record<string, unknown>;
  summarizeSuccessorRuntimeSelfTestProofProfile: (
    profile: Record<string, unknown>
  ) => Record<string, unknown>;
};

describe('loadSuccessorRuntimeSelfTestProofProfile script', () => {
  it('loads the governed successor runtime self-test proof profile', () => {
    const profile = script.loadSuccessorRuntimeSelfTestProofProfile();
    expect(profile).toMatchObject({
      profileId: 'successor-runtime-self-test-proof-v1',
      feedbackBudget: {
        maxFeedbackLagSeconds: 10,
        characterizationBasis: 'published-readable-receipt-to-packet-derived-image-proof'
      },
      contractExpectations: {
        requiredPublicationState: 'published-readable',
        requiredWriterReceiptType: 'published-readable-receipt',
        requiredReaderEvidenceType: 'read-position',
        requiredImageReconstructionMode: 'byte-equivalent',
        requiredPacketFamilyEmissionStatus: 'packet-families-emitted',
        requiredSharedSegmentIdentityField: 'segmentId',
        requiredRuntimeMode: 'successor-experimental',
        requiredActivationMode: 'explicit-opt-in-only',
        requiredGovernedTransportSchemaId: '1.0',
        requiredSuccessorExperimentalSchemaId: 'successor-feedback-experimental-v1',
        requiredPhaseModel: '4-phase',
        requiredTargetSegmentDurationSeconds: 10,
        minimumRetainedSegmentCount: 2,
        requireSameSegmentCrossCheck: true,
        requireByteEquivalent: true
      }
    });

    expect(script.summarizeSuccessorRuntimeSelfTestProofProfile(profile)).toMatchObject({
      profileId: 'successor-runtime-self-test-proof-v1',
      maxFeedbackLagSeconds: 10,
      requiredPublicationState: 'published-readable',
      requiredImageReconstructionMode: 'byte-equivalent',
      requiredPhaseModel: '4-phase'
    });
  });
});
