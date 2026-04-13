import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorShadowLiveTailDashboardProofProfilePath,
  loadSuccessorShadowLiveTailDashboardProofProfile,
  summarizeSuccessorShadowLiveTailDashboardProofProfile
} = require('../../scripts/loadSuccessorShadowLiveTailDashboardProofProfile.js');

describe('loadSuccessorShadowLiveTailDashboardProofProfile helper', () => {
  it('loads the real-attempt live-tail dashboard proof profile', () => {
    const profile = loadSuccessorShadowLiveTailDashboardProofProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorShadowLiveTailDashboardProofProfilePath
    );
    expect(profile.profileId).toBe('successor-shadow-live-tail-dashboard-proof-v1');
    expect(profile.outputContract).toEqual({
      proofDirectoryName: 'successor-shadow-live-tail-dashboard-proof',
      receiptFileName: 'real-vm-successor-shadow-live-tail-dashboard-proof.json',
      retainedProfileFileName: 'successor-shadow-live-tail-dashboard-proof-profile.json',
      characterizationFileName: 'successor-shadow-live-tail-dashboard-proof-characterization.json',
      lagGateDirectoryName: 'live-tail-lag-gate'
    });
    expect(profile.contractExpectations).toEqual({
      allowedArtifactRootKinds: [
        'attempt-output-directory',
        'full-attempt-root',
        'successor-shadow-directory'
      ],
      allowedLiveTailModeClassifications: ['healthy', 'degraded'],
      requiredAuthorityFloorClassification: 'governed-capture-floor-only',
      requiredReviewMode: 'advisory-live-dashboard',
      requiredConsumerMode: 'live-tail-advisory',
      requireShadowPromotionDisabled: true,
      requireSynchronizedGraphAndImageEvidence: true,
      requirePublishedReadableEvidence: true,
      requireFailClosedFalse: true
    });
  });

  it('summarizes the live-tail dashboard proof boundary', () => {
    const summary = summarizeSuccessorShadowLiveTailDashboardProofProfile(
      loadSuccessorShadowLiveTailDashboardProofProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-shadow-live-tail-dashboard-proof-v1',
      profilePath: defaultSuccessorShadowLiveTailDashboardProofProfilePath,
      proofDirectoryName: 'successor-shadow-live-tail-dashboard-proof',
      allowedArtifactRootKinds: [
        'attempt-output-directory',
        'full-attempt-root',
        'successor-shadow-directory'
      ],
      allowedLiveTailModeClassifications: ['healthy', 'degraded'],
      requiredReviewMode: 'advisory-live-dashboard',
      requiredConsumerMode: 'live-tail-advisory',
      requiredAdrsCount: 1
    });
  });
});
