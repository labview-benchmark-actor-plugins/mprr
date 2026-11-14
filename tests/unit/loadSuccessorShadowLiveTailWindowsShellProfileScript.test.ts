import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorShadowLiveTailWindowsShellProfilePath,
  loadSuccessorShadowLiveTailWindowsShellProfile,
  summarizeSuccessorShadowLiveTailWindowsShellProfile
} = require('../../scripts/loadSuccessorShadowLiveTailWindowsShellProfile.js');

describe('loadSuccessorShadowLiveTailWindowsShellProfile helper', () => {
  it('loads the live-tail Windows shell profile', () => {
    const profile = loadSuccessorShadowLiveTailWindowsShellProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorShadowLiveTailWindowsShellProfilePath
    );
    expect(profile.profileId).toBe('successor-shadow-live-tail-windows-shell-v1');
    expect(profile.dashboardBoundary).toEqual({
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'live-tail-advisory',
      reviewMode: 'advisory-live-dashboard',
      mutatesRetainedAttemptArtifactsInPlace: false,
      artifactRootSelectionMode: 'single-root-path'
    });
    expect(profile.shellPresentation).toEqual({
      shellMode: 'local-static-html-live-tail-shell',
      shellTitle: 'MPRR Successor Shadow Live-Tail Review',
      surfaceAuthorityFloorExplicitly: true,
      keepGovernedCaptureFloorExplicit: true,
      preserveOperatorSelectableTimepoint: true,
      graphMetricField: 'cpuUsagePercent',
      graphSelectionMode: 'click-selects-timepoint',
      timestampNavigationMode: 'buttons-select-same-timepoint',
      showScreenshotFallbackPreview: true
    });
  });

  it('summarizes the live-tail Windows shell profile', () => {
    const summary = summarizeSuccessorShadowLiveTailWindowsShellProfile(
      loadSuccessorShadowLiveTailWindowsShellProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-shadow-live-tail-windows-shell-v1',
      profilePath: defaultSuccessorShadowLiveTailWindowsShellProfilePath,
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'live-tail-advisory',
      reviewMode: 'advisory-live-dashboard',
      shellMode: 'local-static-html-live-tail-shell',
      shellTitle: 'MPRR Successor Shadow Live-Tail Review',
      requiredAdrsCount: 1
    });
  });
});
