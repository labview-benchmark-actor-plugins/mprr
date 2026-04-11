import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultViHistorySuiteFixtureProfilePath,
  loadFixtureProfile,
  summarizeFixtureProfile
} = require('../../scripts/loadFixtureProfile.js');

describe('loadFixtureProfile helper', () => {
  it('loads the governed vi-history-suite fixture profile', () => {
    const profile = loadFixtureProfile();

    expect(profile.profilePath).toBe(defaultViHistorySuiteFixtureProfilePath);
    expect(profile.fixtureId).toBe('vi-history-suite');
    expect(profile.fixtureRepoSlug).toBe('svelderrainruiz/vi-history-suite');
    expect(profile.artifactRoots.linuxArtifactRoot).toBe('/mnt/e/VI History Suite');
    expect(profile.artifactRoots.vmReviewCaptureRoot).toBe('/mnt/e/VI History Suite/vm-review-capture');
    expect(profile.artifactRoots.vmGuestKickoffAttemptRoot).toBe(
      '/mnt/e/VI History Suite/vm-review-capture/guest-kickoff-attempts'
    );
    expect(profile.artifactRoots.vmGuestPreparationAttemptRoot).toBe(
      '/mnt/e/VI History Suite/vm-review-capture/guest-preparation-attempts'
    );
    expect(profile.artifactRoots.vmGuestReadyReceiptRoot).toBe(
      '/mnt/e/VI History Suite/vm-review-capture/guest-ready-receipts'
    );
    expect(profile.governedPackageSources.viHistorySuiteMarketplaceItemName).toBe(
      'svelderrainruiz.vi-history-suite'
    );
    expect(profile.governedPackageSources.viHistorySuiteMarketplaceUrl).toBe(
      'https://marketplace.visualstudio.com/items?itemName=svelderrainruiz.vi-history-suite'
    );
    expect(profile.replay.syntheticProofRoot).toBe('/mnt/e/VI History Suite/vm-review-capture/replay-proofs');
    expect(profile.replay.hostGovernedControllerRoot).toBe(
      '/mnt/e/VI History Suite/vm-review-capture/host-governed-replay-controller'
    );
    expect(profile.replay.windowsHostReplayAttemptRoot).toBe(
      '/mnt/e/VI History Suite/vm-review-capture/windows-host-primary-monitor-replay-attempts'
    );
    expect(profile.monitorPolicy).toEqual({
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true,
      allowExplicitNonPrimaryOverride: true
    });
    expect(profile.lowerLayerSelfTestGate).toEqual({
      gateType: 'dual-packet-proof-set',
      requiredForFixtureProcedures: true,
      liveCaptureRoot: '/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-live-capture',
      operatorControlRoot: '/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-operator-control',
      timingAuthorityRoot: '/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-timing-authority',
      triggerHandshakeRoot: '/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-trigger-handshake',
      bufferingEvidenceRoot: '/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-optimization-telemetry',
      consolidationRoot: '/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-post-seal-consolidation',
      windowsZeroCopyProofRoot: '/mnt/e/MPRR/review-capture-self-test-surface/windows-zero-copy-short-ring',
      windowsZeroCopyPressureRoot:
        '/mnt/e/MPRR/review-capture-self-test-surface/windows-zero-copy-pressure-profiles',
      stressEvidenceRoot: '/mnt/e/MPRR/review-capture-self-test-surface/stress-profiles',
      fixtureGateReceiptRoot: '/mnt/e/VI History Suite/vm-review-capture/self-test-gate',
      maxAgeHours: 24
    });
  });

  it('summarizes the retained fixture lineage used in replay receipts', () => {
    const summary = summarizeFixtureProfile(loadFixtureProfile());

    expect(summary).toEqual({
      fixtureId: 'vi-history-suite',
      fixtureRepoSlug: 'svelderrainruiz/vi-history-suite',
      fixtureProfilePath: defaultViHistorySuiteFixtureProfilePath,
      linuxArtifactRoot: '/mnt/e/VI History Suite',
      windowsArtifactRoot: 'E:\\VI History Suite',
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true,
      allowExplicitNonPrimaryOverride: true,
      lowerLayerSelfTestGateRequired: true
    });
  });
});
