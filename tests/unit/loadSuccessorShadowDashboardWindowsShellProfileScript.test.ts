import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultSuccessorShadowDashboardWindowsShellProfilePath,
  loadSuccessorShadowDashboardWindowsShellProfile,
  summarizeSuccessorShadowDashboardWindowsShellProfile
} = require('../../scripts/loadSuccessorShadowDashboardWindowsShellProfile.js');

describe('loadSuccessorShadowDashboardWindowsShellProfile helper', () => {
  it('loads the sealed-only dashboard Windows shell profile', () => {
    const profile = loadSuccessorShadowDashboardWindowsShellProfile();

    expect(profile.profilePath).toBe(
      defaultSuccessorShadowDashboardWindowsShellProfilePath
    );
    expect(profile.profileId).toBe('successor-shadow-dashboard-windows-shell-v1');
    expect(profile.dashboardBoundary).toEqual({
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'sealed-only',
      reviewMode: 'read-only-local-dashboard',
      mutatesRetainedAttemptArtifactsInPlace: false,
      artifactRootSelectionMode: 'single-root-path'
    });
    expect(profile.shellPresentation).toEqual({
      shellMode: 'local-static-html-shell',
      shellTitle: 'MPRR Successor Shadow Review',
      surfaceAuthorityFloorExplicitly: true,
      keepGovernedCaptureFloorExplicit: true,
      showReadOnlyWorkstationBoundary: true
    });
  });

  it('summarizes the dashboard Windows shell boundary', () => {
    const summary = summarizeSuccessorShadowDashboardWindowsShellProfile(
      loadSuccessorShadowDashboardWindowsShellProfile()
    );

    expect(summary).toEqual({
      profileId: 'successor-shadow-dashboard-windows-shell-v1',
      profilePath: defaultSuccessorShadowDashboardWindowsShellProfilePath,
      hostPlatform: 'windows-workstation-local',
      consumerMode: 'sealed-only',
      reviewMode: 'read-only-local-dashboard',
      shellMode: 'local-static-html-shell',
      shellTitle: 'MPRR Successor Shadow Review',
      requiredAdrsCount: 1
    });
  });
});
