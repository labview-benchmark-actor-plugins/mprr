import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorShadowDashboardProofProfilePath,
  loadSuccessorShadowDashboardProofProfile,
  summarizeSuccessorShadowDashboardProofProfile
} = require('../../scripts/loadSuccessorShadowDashboardProofProfile.js');

describe('loadSuccessorShadowDashboardProofProfile helper', () => {
  it('loads the real-attempt successor shadow dashboard proof profile', () => {
    const profile = loadSuccessorShadowDashboardProofProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorShadowDashboardProofProfilePath
    );
    expect(profile.profileId).toBe('successor-shadow-dashboard-proof-v1');
    expect(profile.outputContract).toEqual({
      proofDirectoryName: 'successor-shadow-dashboard-proof',
      receiptFileName: 'real-vm-successor-shadow-dashboard-proof.json',
      retainedProfileFileName: 'successor-shadow-dashboard-proof-profile.json',
      characterizationFileName: 'successor-shadow-dashboard-proof-characterization.json',
      synchronizedReviewDirectoryName: 'synchronized-review-surface'
    });
    expect(profile.contractExpectations).toEqual({
      requiredAuthorityFloorClassification: 'governed-capture-floor-only',
      requiredArtifactRootKind: 'attempt-output-directory',
      requiredReviewMode: 'read-only-local-dashboard',
      requiredConsumerMode: 'sealed-only',
      requireShadowPromotionDisabled: true,
      requireReadOnlyBoundary: true,
      requireSynchronizedGraphAndImageEvidence: true
    });
  });

  it('summarizes the dashboard proof boundary', () => {
    const summary = summarizeSuccessorShadowDashboardProofProfile(
      loadSuccessorShadowDashboardProofProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-shadow-dashboard-proof-v1',
      profilePath: defaultSuccessorShadowDashboardProofProfilePath,
      proofDirectoryName: 'successor-shadow-dashboard-proof',
      requiredArtifactRootKind: 'attempt-output-directory',
      requiredReviewMode: 'read-only-local-dashboard',
      requiredConsumerMode: 'sealed-only',
      requiredAdrsCount: 1
    });
  });
});
