import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultViHistorySuiteWindowsHostReplayProcedureProfilePath,
  defaultViHistorySuiteWindowsHostReviewCaptureProcedureProfilePath,
  defaultViHistorySuiteVirtualBoxVmGuestKickoffProcedureProfilePath,
  defaultViHistorySuiteVirtualBoxVmGuestPreparationProcedureProfilePath,
  defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
  defaultViHistorySuiteVmwareVmGuestReadyFromZeroProcedureProfilePath,
  defaultViHistorySuiteVirtualBoxVmGuestReviewCaptureProcedureProfilePath,
  loadProcedureProfile,
  summarizeProcedureProfile
} = require('../../scripts/loadProcedureProfile.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  resolveGuestPasswordFile
} = require('../../scripts/resolvePortableGuestPasswordFile.js');

const repoRoot = path.resolve(__dirname, '..', '..');
const guestPasswordFile = '/run/mprr-test/vihs-linux-vm-rebuild-password.txt';

function repoProcedureProfilePath(fileName: string) {
  return path.join(repoRoot, 'procedures', 'vi-history-suite', fileName);
}

describe('loadProcedureProfile helper', () => {
  beforeEach(() => {
    vi.stubEnv('MPRR_GUEST_PASSWORD_FILE', guestPasswordFile);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('loads the governed vi-history-suite Windows-host replay procedure profile', () => {
    const profile = loadProcedureProfile();

    expect(profile.profilePath).toBe(defaultViHistorySuiteWindowsHostReplayProcedureProfilePath);
    expect(profile.procedureId).toBe('vi-history-suite.windows-host-primary-monitor-replay');
    expect(profile.procedureKind).toBe('windows-host-primary-monitor-replay-attempt');
    expect(profile.fixtureId).toBe('vi-history-suite');
    expect(profile.fixtureProfilePath).toContain('fixtures/vi-history-suite.fixture-profile.json');
    expect(profile.attemptIdPrefix).toBe('vihs-host-replay');
    expect(profile.requiresLowerLayerSelfTestGate).toBe(true);
    expect(profile.acceptedReplaySources).toEqual([
      'fixture-manifest',
      'segment',
      'synthetic-proof-receipt'
    ]);
    expect(profile.defaults).toEqual({
      mode: 'dry-run',
      countdownSeconds: 5,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4'
    });
    expect(profile.operatorWorkflow).toEqual({
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true,
      operatorControl: null
    });
  });

  it('summarizes the retained replay procedure-lane lineage used in procedure receipts', () => {
    const summary = summarizeProcedureProfile(loadProcedureProfile());

    expect(summary).toEqual({
      procedureId: 'vi-history-suite.windows-host-primary-monitor-replay',
      procedureLabel: 'VI History Suite Windows host primary-monitor replay lane',
      procedureKind: 'windows-host-primary-monitor-replay-attempt',
      procedureProfilePath: defaultViHistorySuiteWindowsHostReplayProcedureProfilePath,
      fixtureId: 'vi-history-suite',
      fixtureProfilePath: expect.stringContaining('fixtures/vi-history-suite.fixture-profile.json'),
      attemptIdPrefix: 'vihs-host-replay',
      requiresLowerLayerSelfTestGate: true,
      requiresOperatorStartGate: false,
      operatorStartCountdownSeconds: null,
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    });
  });

  it('loads the governed vi-history-suite Windows-host capture procedure profile', () => {
    const profile = loadProcedureProfile(
      defaultViHistorySuiteWindowsHostReviewCaptureProcedureProfilePath
    );

    expect(profile.profilePath).toBe(
      defaultViHistorySuiteWindowsHostReviewCaptureProcedureProfilePath
    );
    expect(profile.procedureId).toBe('vi-history-suite.windows-host-review-capture');
    expect(profile.procedureKind).toBe('windows-host-review-capture');
    expect(profile.fixtureId).toBe('vi-history-suite');
    expect(profile.fixtureProfilePath).toContain('fixtures/vi-history-suite.fixture-profile.json');
    expect(profile.attemptIdPrefix).toBe('vihs-windows-host-capture');
    expect(profile.requiresLowerLayerSelfTestGate).toBe(true);
    expect(profile.supportedPhases).toEqual(['start', 'stop']);
    expect(profile.defaults).toEqual({
      targetFps: 12,
      stopReason: 'attempt-sealed',
      stopWaitMs: 300000
    });
    expect(profile.operatorWorkflow).toEqual({
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true,
      operatorControl: null
    });
  });

  it('loads the explicit vi-history-suite VirtualBox VM guest capture procedure profile', () => {
    const profile = loadProcedureProfile(
      defaultViHistorySuiteVirtualBoxVmGuestReviewCaptureProcedureProfilePath
    );

    expect(profile.profilePath).toBe(
      defaultViHistorySuiteVirtualBoxVmGuestReviewCaptureProcedureProfilePath
    );
    expect(profile.procedureId).toBe('vi-history-suite.virtualbox-vm-guest-review-capture');
    expect(profile.procedureKind).toBe('virtualbox-vm-guest-review-capture');
    expect(profile.fixtureId).toBe('vi-history-suite');
    expect(profile.attemptIdPrefix).toBe('vihs-vm-guest-capture');
    expect(profile.requiresLowerLayerSelfTestGate).toBe(true);
    expect(profile.supportedPhases).toEqual(['start', 'stop']);
    expect(profile.defaults).toEqual({
      targetFps: 12,
      stopReason: 'attempt-sealed',
      stopWaitMs: 300000,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4'
    });
    expect(profile.guestPrerequisites).toEqual({
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      readinessReceiptSchema: 'virtualbox-vm-guest-ready-receipt-v1'
    });
  });

  it('loads the explicit vi-history-suite VirtualBox VM guest kickoff procedure profile', () => {
    const profile = loadProcedureProfile(
      defaultViHistorySuiteVirtualBoxVmGuestKickoffProcedureProfilePath
    );

    expect(profile.profilePath).toBe(
      defaultViHistorySuiteVirtualBoxVmGuestKickoffProcedureProfilePath
    );
    expect(profile.procedureId).toBe('vi-history-suite.virtualbox-vm-guest-kickoff');
    expect(profile.procedureKind).toBe('virtualbox-vm-guest-kickoff');
    expect(profile.fixtureId).toBe('vi-history-suite');
    expect(profile.attemptIdPrefix).toBe('vihs-vm-guest-kickoff');
    expect(profile.requiresLowerLayerSelfTestGate).toBe(true);
    expect(profile.defaults).toEqual({
      targetFps: 12,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      seedPort: 3080,
      guestHost: '10.0.2.2',
      guestPasswordFile
    });
    expect(profile.guestKickoff).toEqual({
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      reviewCaptureSurfaceId: 'windows-host-primary-monitor-virtualbox-full-attempt'
    });
  });

  it('loads the explicit vi-history-suite VirtualBox VM guest preparation procedure profile', () => {
    const profile = loadProcedureProfile(
      defaultViHistorySuiteVirtualBoxVmGuestPreparationProcedureProfilePath
    );

    expect(profile.profilePath).toBe(
      defaultViHistorySuiteVirtualBoxVmGuestPreparationProcedureProfilePath
    );
    expect(profile.procedureId).toBe('vi-history-suite.virtualbox-vm-guest-preparation');
    expect(profile.procedureKind).toBe('virtualbox-vm-guest-preparation');
    expect(profile.fixtureId).toBe('vi-history-suite');
    expect(profile.attemptIdPrefix).toBe('vihs-vm-guest-preparation');
    expect(profile.requiresLowerLayerSelfTestGate).toBe(false);
    expect(profile.defaults).toEqual({
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      waitTimeoutMs: 7200000,
      pollIntervalMs: 15000,
      installTimeoutMs: 1800000
    });
    expect(profile.guestPreparation).toEqual({
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      readinessReceiptSchema: 'virtualbox-vm-guest-ready-receipt-v1',
      extensionMarketplaceItemName: 'svelderrainruiz.vi-history-suite',
      extensionMarketplaceUrl:
        'https://marketplace.visualstudio.com/items?itemName=svelderrainruiz.vi-history-suite',
      readyProcedureProfilePath: repoProcedureProfilePath(
        'virtualbox-vm-guest-review-capture.procedure-profile.json'
      ),
      codeInstallChannel: 'snap-classic',
      enforceRepoTargetAndRightClickProof: true,
      governedRepoUrl: 'https://github.com/ni/labview-icon-editor.git',
      governedRepoLocalPath: '/home/vihs/labview-icon-editor',
      governedViTargetPath: 'resource/plugins/lv_icon.vi',
      governedExplorerCommandLabel: 'VI History'
    });
  });

  it('loads the explicit vi-history-suite VirtualBox VM guest ready-from-zero procedure profile', () => {
    const profile = loadProcedureProfile(
      defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath
    );

    expect(profile.profilePath).toBe(
      defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath
    );
    expect(profile.procedureId).toBe('vi-history-suite.virtualbox-vm-guest-ready-from-zero');
    expect(profile.procedureKind).toBe('virtualbox-vm-guest-ready-from-zero');
    expect(profile.fixtureId).toBe('vi-history-suite');
    expect(profile.attemptIdPrefix).toBe('vihs-vm-guest-ready-from-zero');
    expect(profile.requiresLowerLayerSelfTestGate).toBe(false);
    expect(profile.defaults).toEqual({
      targetFps: 12,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      seedPort: 3080,
      guestHost: '10.0.2.2',
      guestPasswordFile,
      waitTimeoutMs: 7200000,
      pollIntervalMs: 15000,
      installTimeoutMs: 1800000
    });
    expect(profile.zeroLineageReady).toEqual({
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      kickoffProcedureProfilePath: repoProcedureProfilePath(
        'virtualbox-vm-guest-kickoff.procedure-profile.json'
      ),
      preparationProcedureProfilePath: repoProcedureProfilePath(
        'virtualbox-vm-guest-preparation.procedure-profile.json'
      )
    });
    expect(profile.operatorWorkflow).toEqual({
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true,
      operatorControl: {
        requireStartGateBeforeKickoff: true,
        countdownSeconds: 5,
        startAcceptanceTimeoutMs: 7200000,
        surfaceReadyTimeoutMs: 15000,
        heartbeatStaleAfterMs: 5000,
        targetMonitorControlId: 'target-monitor-start-control',
        offTargetStopControlId: 'off-target-stop-control',
        emergencyAbortHotkey: 'Ctrl+Shift+F12'
      }
    });
  });

  it('loads the explicit vi-history-suite VMware VM guest ready-from-zero procedure profile through the shared ready-from-zero normalizer', () => {
    const profile = loadProcedureProfile(
      defaultViHistorySuiteVmwareVmGuestReadyFromZeroProcedureProfilePath
    );

    expect(profile.profilePath).toBe(
      defaultViHistorySuiteVmwareVmGuestReadyFromZeroProcedureProfilePath
    );
    expect(profile.procedureId).toBe('vi-history-suite.vmware-vm-guest-ready-from-zero');
    expect(profile.procedureKind).toBe('vmware-vm-guest-ready-from-zero');
    expect(profile.fixtureId).toBe('vi-history-suite');
    expect(profile.attemptIdPrefix).toBe('vihs-vmware-vm-guest-ready-from-zero');
    expect(profile.requiresLowerLayerSelfTestGate).toBe(false);
    expect(profile.defaults).toEqual({
      targetFps: 12,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4-vmware',
      seedPort: 3080,
      guestHost: 'vmrun-getguestipaddress',
      guestPasswordFile,
      waitTimeoutMs: 7200000,
      pollIntervalMs: 15000,
      installTimeoutMs: 1800000
    });
    expect(profile.zeroLineageReady.guestPlatformId).toBe('vmware-ubuntu-24.04.4-desktop');
    expect(profile.zeroLineageReady.installedExtensionId).toBe('svelderrainruiz.vi-history-suite');
    // kickoff/preparation paths resolve to absolute against the local repo root; assert portably.
    expect(profile.zeroLineageReady.kickoffProcedureProfilePath.replace(/\\/g, '/')).toContain(
      'procedures/vi-history-suite/vmware-vm-guest-kickoff.procedure-profile.json'
    );
    expect(
      profile.zeroLineageReady.preparationProcedureProfilePath.replace(/\\/g, '/')
    ).toContain('procedures/vi-history-suite/vmware-vm-guest-preparation.procedure-profile.json');
    expect(profile.operatorWorkflow.operatorControl?.requireStartGateBeforeKickoff).toBe(true);
  });

  it('expands the guest password file default through the portable resolver when MPRR_GUEST_PASSWORD_FILE is unset', () => {
    vi.stubEnv('MPRR_GUEST_PASSWORD_FILE', '');

    // The Windows user's profile file under WSL, else null so the lanes fail closed.
    const expected = resolveGuestPasswordFile();
    for (const profilePath of [
      defaultViHistorySuiteVirtualBoxVmGuestKickoffProcedureProfilePath,
      defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
      defaultViHistorySuiteVmwareVmGuestReadyFromZeroProcedureProfilePath
    ]) {
      expect(loadProcedureProfile(profilePath).defaults.guestPasswordFile).toBe(expected);
    }
  });
});
