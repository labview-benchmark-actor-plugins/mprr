import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultViHistorySuiteFixtureProfilePath,
  loadFixtureProfile,
  requireWindowsArtifactRoot,
  summarizeFixtureProfile
} = require('../../scripts/loadFixtureProfile.js');

describe('loadFixtureProfile helper', () => {
  beforeEach(() => {
    vi.stubEnv('MPRR_VHS_ROOT', '/mnt/d/VI History Suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');
    vi.stubEnv('MPRR_SELF_TEST_SURFACE_ROOT', '/srv/mprr/review-capture-self-test-surface');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('loads the governed vi-history-suite fixture profile', () => {
    const profile = loadFixtureProfile();

    expect(profile.profilePath).toBe(defaultViHistorySuiteFixtureProfilePath);
    expect(profile.fixtureId).toBe('vi-history-suite');
    expect(profile.fixtureRepoSlug).toBe('svelderrainruiz/vi-history-suite');
    expect(profile.artifactRoots.linuxArtifactRoot).toBe('/mnt/d/VI History Suite');
    expect(profile.artifactRoots.vmReviewCaptureRoot).toBe('/mnt/d/VI History Suite/vm-review-capture');
    expect(profile.artifactRoots.vmGuestKickoffAttemptRoot).toBe(
      '/mnt/d/VI History Suite/vm-review-capture/guest-kickoff-attempts'
    );
    expect(profile.artifactRoots.vmGuestPreparationAttemptRoot).toBe(
      '/mnt/d/VI History Suite/vm-review-capture/guest-preparation-attempts'
    );
    expect(profile.artifactRoots.vmGuestReadyReceiptRoot).toBe(
      '/mnt/d/VI History Suite/vm-review-capture/guest-ready-receipts'
    );
    expect(profile.governedPackageSources.viHistorySuiteMarketplaceItemName).toBe(
      'svelderrainruiz.vi-history-suite'
    );
    expect(profile.governedPackageSources.viHistorySuiteMarketplaceUrl).toBe(
      'https://marketplace.visualstudio.com/items?itemName=svelderrainruiz.vi-history-suite'
    );
    expect(profile.replay.syntheticProofRoot).toBe('/mnt/d/VI History Suite/vm-review-capture/replay-proofs');
    expect(profile.replay.hostGovernedControllerRoot).toBe(
      '/mnt/d/VI History Suite/vm-review-capture/host-governed-replay-controller'
    );
    expect(profile.replay.windowsHostReplayAttemptRoot).toBe(
      '/mnt/d/VI History Suite/vm-review-capture/windows-host-primary-monitor-replay-attempts'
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
      liveCaptureRoot: '/srv/mprr/review-capture-self-test-surface/dual-packet-live-capture',
      operatorControlRoot: '/srv/mprr/review-capture-self-test-surface/dual-packet-operator-control',
      timingAuthorityRoot: '/srv/mprr/review-capture-self-test-surface/dual-packet-timing-authority',
      triggerHandshakeRoot: '/srv/mprr/review-capture-self-test-surface/dual-packet-trigger-handshake',
      bufferingEvidenceRoot: '/srv/mprr/review-capture-self-test-surface/dual-packet-optimization-telemetry',
      consolidationRoot: '/srv/mprr/review-capture-self-test-surface/dual-packet-post-seal-consolidation',
      windowsZeroCopyProofRoot: '/srv/mprr/review-capture-self-test-surface/windows-zero-copy-short-ring',
      windowsZeroCopyPressureRoot:
        '/srv/mprr/review-capture-self-test-surface/windows-zero-copy-pressure-profiles',
      stressEvidenceRoot: '/srv/mprr/review-capture-self-test-surface/stress-profiles',
      fixtureGateReceiptRoot: '/mnt/d/VI History Suite/vm-review-capture/self-test-gate',
      maxAgeHours: 24
    });
  });

  it('summarizes the retained fixture lineage used in replay receipts', () => {
    const summary = summarizeFixtureProfile(loadFixtureProfile());

    expect(summary).toEqual({
      fixtureId: 'vi-history-suite',
      fixtureRepoSlug: 'svelderrainruiz/vi-history-suite',
      fixtureProfilePath: defaultViHistorySuiteFixtureProfilePath,
      linuxArtifactRoot: '/mnt/d/VI History Suite',
      windowsArtifactRoot: 'D:\\VI History Suite',
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true,
      allowExplicitNonPrimaryOverride: true,
      lowerLayerSelfTestGateRequired: true
    });
  });
  it('expands the root placeholders to temp-based defaults with no drive letter', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '');
    vi.stubEnv('MPRR_SELF_TEST_SURFACE_ROOT', '');
    const profile = loadFixtureProfile();

    expect(profile.artifactRoots.linuxArtifactRoot).toBe(path.join(os.tmpdir(), 'vi-history-suite'));
    expect(profile.artifactRoots.vmAutoinstallSeedRoot).toBe(
      path.join(os.tmpdir(), 'vi-history-suite', 'vm-autoinstall-seeds')
    );
    expect(profile.lowerLayerSelfTestGate.stressEvidenceRoot).toBe(
      path.join(os.tmpdir(), 'mprr-self-test-surface', 'stress-profiles')
    );
    expect(profile.lowerLayerSelfTestGate.fixtureGateReceiptRoot).toBe(
      path.join(os.tmpdir(), 'vi-history-suite', 'vm-review-capture', 'self-test-gate')
    );
    expect(profile.artifactRoots.windowsArtifactRoot).toBeNull();
    expect(summarizeFixtureProfile(profile).windowsArtifactRoot).toBeNull();
    expect(() => requireWindowsArtifactRoot(profile)).toThrow(
      'Fixture profile requires artifactRoots.windowsArtifactRoot to be one non-empty string. Set MPRR_VHS_ROOT to a /mnt/<drive>/... path; mprr derives the Windows form from it.'
    );
  });

  it('takes the Windows-side artifact root from MPRR_VHS_WINDOWS_ROOT', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', 'F:\\VHS');
    const profile = loadFixtureProfile();

    expect(profile.artifactRoots.windowsArtifactRoot).toBe('F:\\VHS');
    expect(requireWindowsArtifactRoot(profile)).toBe('F:\\VHS');
    expect(profile.artifactRoots.linuxArtifactRoot).toBe('/mnt/f/VHS');
    expect(profile.artifactRoots.vmReviewCaptureRoot).toBe('/mnt/f/VHS/vm-review-capture');
  });

  it('fails closed on an unsupported root placeholder or an empty Windows-side root', () => {
    const payload = JSON.parse(fs.readFileSync(defaultViHistorySuiteFixtureProfilePath, 'utf8'));
    const load = (mutate: (candidate: typeof payload) => void) => {
      const candidate = structuredClone(payload);
      mutate(candidate);
      return () =>
        loadFixtureProfile('/virtual/fixture-profile.json', {
          readFileSyncImpl: () => JSON.stringify(candidate)
        });
    };

    expect(
      load((candidate) => {
        candidate.artifactRoots.vmReviewCaptureRoot = '${HOME}/vm-review-capture';
      })
    ).toThrow('artifactRoots.vmReviewCaptureRoot uses an unsupported root placeholder');
    expect(
      load((candidate) => {
        candidate.artifactRoots.windowsArtifactRoot = '';
      })
    ).toThrow('Fixture profile requires artifactRoots.windowsArtifactRoot to be one non-empty string.');
  });
});
