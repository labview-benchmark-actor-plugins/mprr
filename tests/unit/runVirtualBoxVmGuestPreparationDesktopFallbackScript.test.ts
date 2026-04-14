import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  runVirtualBoxVmGuestPreparationDesktopFallbackActuator
} = require('../../scripts/runVirtualBoxVmGuestPreparationDesktopFallbackActuator.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  runVirtualBoxVmGuestPreparationProcedureLane
} = require('../../scripts/runVirtualBoxVmGuestPreparationProcedureLane.js');

function buildGuestPreparationProfile(
  profilePath = '/tmp/vihs-vm-guest-preparation-procedure-profile.json'
) {
  return {
    profilePath,
    procedureId: 'vi-history-suite.virtualbox-vm-guest-preparation',
    procedureLabel: 'VIHS VirtualBox VM guest preparation',
    procedureKind: 'virtualbox-vm-guest-preparation',
    description: 'vm guest preparation lane',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
    fixture: {
      fixtureId: 'vi-history-suite',
      fixtureRepoSlug: 'svelderrainruiz/vi-history-suite'
    },
    fixtureArtifactRoots: {
      vmGuestPreparationAttemptRoot: '/tmp/vm-review-capture/guest-preparation-attempts'
    },
    attemptIdPrefix: 'vihs-vm-guest-preparation',
    defaults: {
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      waitTimeoutMs: 7200000,
      pollIntervalMs: 15000,
      installTimeoutMs: 1800000
    },
    guestPreparation: {
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      readinessReceiptSchema: 'virtualbox-vm-guest-ready-receipt-v1',
      extensionMarketplaceItemName: 'svelderrainruiz.vi-history-suite',
      extensionMarketplaceUrl:
        'https://marketplace.visualstudio.com/items?itemName=svelderrainruiz.vi-history-suite',
      readyProcedureProfilePath:
        '/tmp/virtualbox-vm-guest-review-capture.procedure-profile.json',
      codeInstallChannel: 'snap-classic'
    },
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    }
  };
}

function buildKickoffReceipt(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 'virtualbox-vm-guest-kickoff-procedure-lane-v1',
    authorityStatus: 'authoritative',
    kickoffStatus: 'launched',
    attemptId: 'vihs-vm-guest-kickoff-smoke',
    vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
    vmName: 'vi-history-suite-ubuntu-24.04.4',
    files: {
      receiptPath: '/tmp/virtualbox-vm-guest-kickoff-receipt.json'
    },
    ...overrides
  };
}

function buildDockerReadinessSuccessStdout() {
  return [
    '__MPRR_DOCKER_READINESS__=yes',
    '__MPRR_DOCKER_DAEMON_ACTIVE__=yes',
    '__MPRR_DOCKER_DAEMON_STATUS__=active',
    '__MPRR_EFFECTIVE_GUEST_USER_DOCKER__=yes',
    '__MPRR_EFFECTIVE_GUEST_USER_DOCKER_SERVER_VERSION__=27.0.0',
    '__MPRR_EFFECTIVE_GUEST_USER_DOCKER_OUTPUT__=27.0.0',
    '__MPRR_VSCODE_DOCKER_CONTEXT__=yes',
    '__MPRR_VSCODE_DOCKER_CONTEXT_OUTPUT__=27.0.0',
    '__MPRR_DOCKER_PROVIDER_CLASSIFICATION__=docker-provider-ready',
    '__MPRR_VSCODE_CONTEXT_REFRESH_MODE__=sudo-user-group'
  ].join('\n');
}

describe('runVirtualBoxVmGuestPreparationDesktopFallbackActuator script', () => {
  it('retains one governed desktop fallback proof package and dispatches the terminal shortcut', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-fallback-'));

    const receipt = runVirtualBoxVmGuestPreparationDesktopFallbackActuator(
      {
        vmName: 'vi-history-suite-ubuntu-24.04.4',
        outputDirectory: tempRoot
      },
      {
        moveWindowToPrimaryImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 7777
        }),
        capturePrimaryMonitorScreenshotImpl: (_vmName: string, outputPath: string) => ({
          OutputPath: outputPath,
          CaptureSurface: 'primary-monitor',
          ScreenPrimary: true
        }),
        readWindowsImageOcrImpl: () => ({
          text: 'Activities Terminal Files Ubuntu',
          width: 1920,
          height: 1080,
          lines: []
        }),
        sendHostKeysImpl: (_vmName: string, keys: string) => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Keys: keys
        })
      }
    );

    expect(receipt.status).toBe('completed');
    expect(receipt.actorPath).toBe('desktop-replay');
    expect(receipt.shortcutKeys).toBe('^%t');
    expect(receipt.preSurfaceClassification).toMatchObject({
      outcome: 'success',
      stage: 'desktop-surface'
    });
    expect(receipt.actions.map((entry: { stepId: string }) => entry.stepId)).toEqual([
      'normalize-window-to-primary',
      'capture-pre-fallback-screenshot',
      'open-terminal-shortcut',
      'capture-post-fallback-screenshot'
    ]);
    expect(receipt.actions[2]).toMatchObject({
      actionKind: 'keyboard-shortcut',
      status: 'completed',
      result: {
        Keys: '^%t'
      }
    });
    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
    expect(fs.existsSync(receipt.files.actionLedgerPath)).toBe(true);
  });

  it('blocks the governed desktop fallback when the host-visible VM surface is still boot text', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-fallback-blocked-'));
    const sendHostKeysImpl = vi.fn();

    const receipt = runVirtualBoxVmGuestPreparationDesktopFallbackActuator(
      {
        vmName: 'vi-history-suite-ubuntu-24.04.4',
        outputDirectory: tempRoot
      },
      {
        moveWindowToPrimaryImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 7778
        }),
        capturePrimaryMonitorScreenshotImpl: (_vmName: string, outputPath: string) => ({
          OutputPath: outputPath,
          CaptureSurface: 'primary-monitor',
          ScreenPrimary: true
        }),
        readWindowsImageOcrImpl: () => ({
          text: 'Begin: Loading essential drivers Direct-Access attached SCSI disk',
          width: 1920,
          height: 1080,
          lines: []
        }),
        sendHostKeysImpl
      }
    );

    expect(receipt.status).toBe('blocked');
    expect(receipt.failureReason).toBe('desktop-surface-not-ready');
    expect(receipt.preSurfaceClassification).toMatchObject({
      outcome: 'blocked',
      stage: 'boot-console'
    });
    expect(sendHostKeysImpl).not.toHaveBeenCalled();
  });

  it('blocks the governed desktop fallback when boot-console text is contaminated by host-shell leakage', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-fallback-host-shell-'));
    const sendHostKeysImpl = vi.fn();
    const moveWindowToPrimaryImpl = vi.fn(() => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Id: 7779
    }));
    const enforceVmWindowToPrimaryFullscreenImpl = vi.fn(() => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Id: 7779,
      WindowLeft: 0,
      WindowTop: 0,
      WindowRight: 1920,
      WindowBottom: 1200
    }));
    const moveCursorToVmClientCenterImpl = vi.fn(() => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Id: 7779,
      CursorX: 960,
      CursorY: 540
    }));

    const receipt = runVirtualBoxVmGuestPreparationDesktopFallbackActuator(
      {
        vmName: 'vi-history-suite-ubuntu-24.04.4',
        outputDirectory: tempRoot
      },
      {
        moveWindowToPrimaryImpl,
        enforceVmWindowToPrimaryFullscreenImpl,
        moveCursorToVmClientCenterImpl,
        capturePrimaryMonitorScreenshotImpl: (_vmName: string, outputPath: string) => ({
          OutputPath: outputPath,
          CaptureSurface: 'primary-monitor',
          ScreenPrimary: true
        }),
        readWindowsImageOcrImpl: () => ({
          text:
            'Mount unit for snapd revision 25335. Mounted snaps. Local File Systems. Rebuild Journal Catalog. Network Time Synchronization. Q Search. Display failure.',
          width: 1920,
          height: 1080,
          lines: []
        }),
        sendHostKeysImpl
      }
    );

    expect(receipt.status).toBe('blocked');
    expect(receipt.failureReason).toBe('desktop-surface-not-ready');
    expect(receipt.preSurfaceClassification).toMatchObject({
      outcome: 'blocked',
      stage: 'host-shell-leakage',
      bootConsoleVisible: true,
      windowsTaskbarVisible: true,
      displayFailureVisible: true
    });
    expect(receipt.remediationSurfaceClassification).toMatchObject({
      stage: 'host-shell-leakage'
    });
    expect(sendHostKeysImpl).not.toHaveBeenCalled();
    expect(enforceVmWindowToPrimaryFullscreenImpl).not.toHaveBeenCalled();
    expect(moveWindowToPrimaryImpl).toHaveBeenCalledTimes(2);
    expect(moveCursorToVmClientCenterImpl).toHaveBeenCalledWith(
      'vi-history-suite-ubuntu-24.04.4',
      expect.anything()
    );
  });

  it('blocks the governed desktop fallback when the VM is still on Ubuntu installer onboarding', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-fallback-installer-'));
    const sendHostKeysImpl = vi.fn();

    const receipt = runVirtualBoxVmGuestPreparationDesktopFallbackActuator(
      {
        vmName: 'vi-history-suite-ubuntu-24.04.4',
        outputDirectory: tempRoot
      },
      {
        moveWindowToPrimaryImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 7780
        }),
        capturePrimaryMonitorScreenshotImpl: (_vmName: string, outputPath: string) => ({
          OutputPath: outputPath,
          CaptureSurface: 'primary-monitor',
          ScreenPrimary: true
        }),
        readWindowsImageOcrImpl: () => ({
          text:
            'Ubuntu welcome to Ubuntu Choose your language: English Espanol Next',
          width: 1920,
          height: 1080,
          lines: []
        }),
        sendHostKeysImpl
      }
    );

    expect(receipt.status).toBe('blocked');
    expect(receipt.failureReason).toBe('desktop-surface-not-ready');
    expect(receipt.preSurfaceClassification).toMatchObject({
      outcome: 'blocked',
      stage: 'installer-onboarding',
      installerOnboardingVisible: true
    });
    expect(sendHostKeysImpl).not.toHaveBeenCalled();
  });

  it('blocks without fullscreen remediation when the VM itself shows one display-failure overlay', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-fallback-vm-display-failure-'));
    const sendHostKeysImpl = vi.fn();

    const receipt = runVirtualBoxVmGuestPreparationDesktopFallbackActuator(
      {
        vmName: 'vi-history-suite-ubuntu-24.04.4',
        outputDirectory: tempRoot,
        allowDisplayParameterRemediation: true
      },
      {
        moveWindowToPrimaryImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 7780
        }),
        capturePrimaryMonitorScreenshotImpl: (_vmName: string, outputPath: string) => ({
          OutputPath: outputPath,
          CaptureSurface: 'primary-monitor',
          ScreenPrimary: true
        }),
        readWindowsImageOcrImpl: (_imagePath: string, options?: { cropRelativeJson?: { top?: number } }) => {
          if (options?.cropRelativeJson?.top === 0.88) {
            return {
              text: '',
              width: 1920,
              height: 144,
              lines: []
            };
          }
          if (options?.cropRelativeJson?.left === 0.82) {
            return {
              text: 'Display failure ...',
              width: 346,
              height: 300,
              lines: []
            };
          }
          return {
            text:
              'Ubuntu welcome to Ubuntu Choose your language: English Espanol Display failure Next',
            width: 1920,
            height: 1080,
            lines: []
          };
        },
        sendHostKeysImpl
      }
    );

    expect(receipt.status).toBe('blocked');
    expect(receipt.failureReason).toBe('desktop-surface-not-ready');
    expect(receipt.preSurfaceClassification).toMatchObject({
      outcome: 'blocked',
      stage: 'vm-display-failure-overlay',
      installerOnboardingVisible: true,
      displayFailureVisible: true,
      windowsTaskbarVisible: false,
      hostShellVisible: false,
      vmDisplayFailureVisible: true
    });
    expect(receipt.remediationSurfaceClassification).toBeNull();
    expect(sendHostKeysImpl).not.toHaveBeenCalled();
  });

  it('detects host-shell leakage from cropped OCR even when the full screenshot OCR misses the taskbar', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-fallback-cropped-host-shell-'));
    const sendHostKeysImpl = vi.fn((_vmName: string, keys: string) => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Keys: keys
    }));

    const receipt = runVirtualBoxVmGuestPreparationDesktopFallbackActuator(
      {
        vmName: 'vi-history-suite-ubuntu-24.04.4',
        outputDirectory: tempRoot,
        allowDisplayParameterRemediation: true
      },
      {
        moveWindowToPrimaryImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 77805
        }),
        enforceVmWindowToPrimaryFullscreenImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 77805,
          WindowLeft: 0,
          WindowTop: 0,
          WindowRight: 1920,
          WindowBottom: 1200
        }),
        moveCursorToVmClientCenterImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 77805,
          CursorX: 960,
          CursorY: 540
        }),
        capturePrimaryMonitorScreenshotImpl: (_vmName: string, outputPath: string) => ({
          OutputPath: outputPath,
          CaptureSurface: 'primary-monitor',
          ScreenPrimary: true
        }),
        readWindowsImageOcrImpl: (_imagePath: string, options?: { cropRelativeJson?: { top?: number; left?: number } }) => {
          if (options?.cropRelativeJson?.top === 0.88) {
            return {
              text: '11:53 PM 4/12/2026',
              width: 1920,
              height: 144,
              lines: []
            };
          }
          if (options?.cropRelativeJson?.left === 0.82) {
            return {
              text: 'Display failure ...',
              width: 346,
              height: 300,
              lines: []
            };
          }
          return {
            text:
              'Mount unit for snapd revision 25335. Mounted snaps. Local File Systems. Network Time Synchronization.',
            width: 1920,
            height: 1080,
            lines: []
          };
        },
        sendHostKeysImpl
      }
    );

    expect(receipt.status).toBe('blocked');
    expect(receipt.preSurfaceClassification).toMatchObject({
      stage: 'host-shell-leakage',
      displayFailureVisible: true,
      windowsTaskbarVisible: true,
      hostShellVisible: true
    });
    expect(receipt.remediationSurfaceClassification).toMatchObject({
      stage: 'host-shell-leakage'
    });
    expect(sendHostKeysImpl).toHaveBeenCalledTimes(3);
  });

  it('retries with one window-coverage remediation pass when host-shell leakage contaminates the first screenshot', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-fallback-remediate-'));
    const sendHostKeysImpl = vi.fn((_vmName: string, keys: string) => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Keys: keys
    }));
    const moveCursorToVmClientCenterImpl = vi.fn(() => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Id: 7781,
      CursorX: 960,
      CursorY: 540
    }));
    const enforceVmWindowToPrimaryFullscreenImpl = vi.fn(() => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Id: 7781,
      WindowLeft: 0,
      WindowTop: 0,
      WindowRight: 1920,
      WindowBottom: 1200
    }));
    let ocrCount = 0;

    const receipt = runVirtualBoxVmGuestPreparationDesktopFallbackActuator(
      {
        vmName: 'vi-history-suite-ubuntu-24.04.4',
        outputDirectory: tempRoot,
        allowDisplayParameterRemediation: true
      },
      {
        moveWindowToPrimaryImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 7781
        }),
        enforceVmWindowToPrimaryFullscreenImpl,
        moveCursorToVmClientCenterImpl,
        capturePrimaryMonitorScreenshotImpl: (_vmName: string, outputPath: string) => ({
          OutputPath: outputPath,
          CaptureSurface: 'primary-monitor',
          ScreenPrimary: true
        }),
        readWindowsImageOcrImpl: () => {
          ocrCount += 1;
          if (ocrCount === 1) {
            return {
              text: 'Ubuntu Q Search welcome to Ubuntu Display failure . Next',
              width: 1920,
              height: 1080,
              lines: []
            };
          }
          if (ocrCount === 2) {
            return {
              text: 'Activities Terminal Files Ubuntu',
              width: 1920,
              height: 1080,
              lines: []
            };
          }
          return {
            text: 'Terminal Files Ubuntu',
            width: 1920,
            height: 1080,
            lines: []
          };
        },
        sendHostKeysImpl
      }
    );

    expect(receipt.status).toBe('completed');
    expect(receipt.preSurfaceClassification).toMatchObject({
      stage: 'host-shell-leakage',
      hostShellVisible: true
    });
    expect(receipt.remediationSurfaceClassification).toMatchObject({
      outcome: 'success',
      stage: 'desktop-surface'
    });
    expect(receipt.actions.map((entry: { stepId: string }) => entry.stepId)).toEqual([
      'normalize-window-to-primary',
      'capture-pre-fallback-screenshot',
      'remediate-host-shell-window-coverage',
      'capture-remediation-screenshot',
      'open-terminal-shortcut',
      'capture-post-fallback-screenshot'
    ]);
    expect(sendHostKeysImpl).toHaveBeenNthCalledWith(
      1,
      'vi-history-suite-ubuntu-24.04.4',
      '%v',
      expect.anything()
    );
    expect(sendHostKeysImpl).toHaveBeenNthCalledWith(
      2,
      'vi-history-suite-ubuntu-24.04.4',
      'f',
      expect.anything()
    );
    expect(sendHostKeysImpl).toHaveBeenNthCalledWith(
      3,
      'vi-history-suite-ubuntu-24.04.4',
      '{ESC}',
      expect.anything()
    );
    expect(sendHostKeysImpl).toHaveBeenNthCalledWith(
      4,
      'vi-history-suite-ubuntu-24.04.4',
      '^%t',
      expect.anything()
    );
    expect(enforceVmWindowToPrimaryFullscreenImpl).toHaveBeenCalledWith(
      'vi-history-suite-ubuntu-24.04.4',
      expect.anything()
    );
    expect(moveCursorToVmClientCenterImpl).toHaveBeenCalledWith(
      'vi-history-suite-ubuntu-24.04.4',
      expect.anything()
    );
  });

  it('stays blocked after one window-coverage remediation pass when the visible VM surface is still installer onboarding', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-fallback-remediate-blocked-'));
    const sendHostKeysImpl = vi.fn((_vmName: string, keys: string) => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Keys: keys
    }));
    const moveCursorToVmClientCenterImpl = vi.fn(() => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Id: 7782,
      CursorX: 960,
      CursorY: 540
    }));
    const enforceVmWindowToPrimaryFullscreenImpl = vi.fn(() => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Id: 7782,
      WindowLeft: 0,
      WindowTop: 0,
      WindowRight: 1920,
      WindowBottom: 1200
    }));
    let ocrCount = 0;

    const receipt = runVirtualBoxVmGuestPreparationDesktopFallbackActuator(
      {
        vmName: 'vi-history-suite-ubuntu-24.04.4',
        outputDirectory: tempRoot,
        allowDisplayParameterRemediation: true
      },
      {
        moveWindowToPrimaryImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 7782
        }),
        enforceVmWindowToPrimaryFullscreenImpl,
        moveCursorToVmClientCenterImpl,
        capturePrimaryMonitorScreenshotImpl: (_vmName: string, outputPath: string) => ({
          OutputPath: outputPath,
          CaptureSurface: 'primary-monitor',
          ScreenPrimary: true
        }),
        readWindowsImageOcrImpl: () => {
          ocrCount += 1;
          if (ocrCount === 1) {
            return {
              text: 'Ubuntu Q Search welcome to Ubuntu Display failure . Next',
              width: 1920,
              height: 1080,
              lines: []
            };
          }
          return {
            text: 'Ubuntu welcome to Ubuntu Choose your language: English Espanol Next',
            width: 1920,
            height: 1080,
            lines: []
          };
        },
        sendHostKeysImpl
      }
    );

    expect(receipt.status).toBe('blocked');
    expect(receipt.failureReason).toBe('desktop-surface-not-ready');
    expect(receipt.preSurfaceClassification).toMatchObject({
      stage: 'host-shell-leakage',
      hostShellVisible: true
    });
    expect(receipt.remediationSurfaceClassification).toMatchObject({
      outcome: 'blocked',
      stage: 'installer-onboarding',
      installerOnboardingVisible: true,
      hostShellVisible: false
    });
    expect(sendHostKeysImpl).toHaveBeenNthCalledWith(
      1,
      'vi-history-suite-ubuntu-24.04.4',
      '%v',
      expect.anything()
    );
    expect(sendHostKeysImpl).toHaveBeenNthCalledWith(
      2,
      'vi-history-suite-ubuntu-24.04.4',
      'f',
      expect.anything()
    );
    expect(sendHostKeysImpl).toHaveBeenNthCalledWith(
      3,
      'vi-history-suite-ubuntu-24.04.4',
      '{ESC}',
      expect.anything()
    );
    expect(sendHostKeysImpl).toHaveBeenCalledTimes(3);
    expect(enforceVmWindowToPrimaryFullscreenImpl).toHaveBeenCalledWith(
      'vi-history-suite-ubuntu-24.04.4',
      expect.anything()
    );
    expect(moveCursorToVmClientCenterImpl).toHaveBeenCalledWith(
      'vi-history-suite-ubuntu-24.04.4',
      expect.anything()
    );
  });

  it('stays blocked on installer onboarding after one non-display host-window coverage remediation clears taskbar leakage', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-fallback-coverage-only-'));
    const sendHostKeysImpl = vi.fn();
    const moveWindowToPrimaryImpl = vi.fn(() => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Id: 77825
    }));
    const moveCursorToVmClientCenterImpl = vi.fn(() => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Id: 77825,
      CursorX: 960,
      CursorY: 540
    }));
    const enforceVmWindowToPrimaryFullscreenImpl = vi.fn(() => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Id: 77825,
      WindowLeft: 0,
      WindowTop: 0,
      WindowRight: 1920,
      WindowBottom: 1200
    }));
    let ocrCount = 0;

    const receipt = runVirtualBoxVmGuestPreparationDesktopFallbackActuator(
      {
        vmName: 'vi-history-suite-ubuntu-24.04.4',
        outputDirectory: tempRoot
      },
      {
        moveWindowToPrimaryImpl,
        enforceVmWindowToPrimaryFullscreenImpl,
        moveCursorToVmClientCenterImpl,
        capturePrimaryMonitorScreenshotImpl: (_vmName: string, outputPath: string) => ({
          OutputPath: outputPath,
          CaptureSurface: 'primary-monitor',
          ScreenPrimary: true
        }),
        readWindowsImageOcrImpl: () => {
          ocrCount += 1;
          if (ocrCount === 1) {
            return {
              text: 'Welcome to Ubuntu Choose your language: English Espanol Q Search 1:20 AM 4/13/2026',
              width: 1920,
              height: 1080,
              lines: []
            };
          }
          return {
            text: 'Welcome to Ubuntu Choose your language: English Espanol Next',
            width: 1920,
            height: 1080,
            lines: []
          };
        },
        sendHostKeysImpl
      }
    );

    expect(receipt.status).toBe('blocked');
    expect(receipt.failureReason).toBe('desktop-surface-not-ready');
    expect(receipt.preSurfaceClassification).toMatchObject({
      stage: 'host-shell-leakage',
      installerOnboardingVisible: true,
      hostShellVisible: true
    });
    expect(receipt.remediationSurfaceClassification).toMatchObject({
      stage: 'installer-onboarding',
      installerOnboardingVisible: true,
      hostShellVisible: false
    });
    expect(sendHostKeysImpl).not.toHaveBeenCalled();
    expect(enforceVmWindowToPrimaryFullscreenImpl).not.toHaveBeenCalled();
    expect(moveWindowToPrimaryImpl).toHaveBeenCalledTimes(2);
    expect(moveCursorToVmClientCenterImpl).toHaveBeenCalledWith(
      'vi-history-suite-ubuntu-24.04.4',
      expect.anything()
    );
  });

  it('lets the preparation lane continue through the governed desktop fallback path before guest-ready becomes authoritative', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-lane-fallback-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');

    let guestProbeCount = 0;
    const sendHostKeysImpl = vi.fn((_vmName: string, keys: string) => ({
      Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
      Keys: keys
    }));
    const runVBoxManageImpl = vi.fn((_command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return {
          status: 0,
          stdout: 'name="vi-history-suite-ubuntu-24.04.4"\nVMState="running"\n',
          stderr: ''
        };
      }
      if (args[0] === 'guestcontrol' && args[2] === 'run') {
        const script = String(args[args.length - 1] ?? '');
        if (script.includes('__MPRR_DOCKER_READINESS__=yes')) {
          return {
            status: 0,
            stdout: buildDockerReadinessSuccessStdout(),
            stderr: ''
          };
        }
        guestProbeCount += 1;
        if (guestProbeCount <= 2) {
          return {
            status: 1,
            stdout: '',
            stderr: 'The guest execution service is not ready (yet)'
          };
        }
        return {
          status: 0,
          stdout: [
            '__MPRR_BASE_READY__=yes',
            '__MPRR_VBOXADD__=yes',
            '__MPRR_CODE__=yes',
            '__MPRR_EXTENSION_DIR__=/home/vihs/.vscode/extensions/svelderrainruiz.vi-history-suite'
          ].join('\n'),
          stderr: ''
        };
      }
      return {
        status: 0,
        stdout: '',
        stderr: ''
      };
    });

    const receipt = runVirtualBoxVmGuestPreparationProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-preparation-procedure-profile.json',
        outputRoot: tempRoot,
        guestPasswordFile,
        kickoffReceiptPath: '/tmp/virtualbox-vm-guest-kickoff-receipt.json'
      },
      {
        now: new Date('2026-04-12T19:00:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestPreparationProfile(),
        loadKickoffReceiptImpl: () => buildKickoffReceipt(),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        translateAnyPathToWindowsImpl: (value: string) => value.replace(/\//g, '\\'),
        runVBoxManageImpl,
        moveWindowToPrimaryImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 8888
        }),
        capturePrimaryMonitorScreenshotImpl: (_vmName: string, outputPath: string) => ({
          OutputPath: outputPath,
          CaptureSurface: 'primary-monitor',
          ScreenPrimary: true
        }),
        readWindowsImageOcrImpl: () => ({
          text: 'Activities Terminal Files Ubuntu',
          width: 1920,
          height: 1080,
          lines: []
        }),
        sendHostKeysImpl,
        runVirtualBoxVmGuestReadyProbeImpl: () => ({
          files: {
            receiptPath: path.join(tempRoot, 'guest-ready', 'virtualbox-vm-guest-ready-receipt.json')
          },
          authorityStatus: 'authoritative',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
          installedExtensionId: 'svelderrainruiz.vi-history-suite',
          capturedAt: '2026-04-12T19:04:00.000Z'
        }),
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.desktopFallbackReceipt).toMatchObject({
      status: 'completed',
      actorPath: 'desktop-replay',
      shortcutKeys: '^%t'
    });
    expect(receipt.preparationActions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          actorPath: 'desktop-replay',
          stepId: 'desktop-fallback-open-terminal',
          status: 'completed'
        })
      ])
    );
    expect(receipt.pollAttempts[0]).toMatchObject({
      actorPath: 'guest-control',
      guestControlStatus: 'failed'
    });
    expect(sendHostKeysImpl).toHaveBeenCalledWith(
      'vi-history-suite-ubuntu-24.04.4',
      '^%t',
      expect.anything()
    );
    expect(fs.existsSync(receipt.files.desktopFallbackReceiptPath)).toBe(true);
  });

  it('retries the governed desktop fallback after an early non-desktop surface observation', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-prep-fallback-retry-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');

    let guestProbeCount = 0;
    const desktopFallbackImpl = vi
      .fn()
      .mockImplementationOnce(() => ({
        status: 'blocked',
        actorPath: 'desktop-replay',
        startedAt: '2026-04-12T19:01:00.000Z',
        completedAt: '2026-04-12T19:01:01.000Z',
        triggerCondition: 'running-vm-after-2-guest-control-failures',
        shortcutKeys: '^%t',
        failureReason: 'desktop-surface-not-ready'
      }))
      .mockImplementationOnce(() => ({
        status: 'completed',
        actorPath: 'desktop-replay',
        startedAt: '2026-04-12T19:01:30.000Z',
        completedAt: '2026-04-12T19:01:31.000Z',
        triggerCondition: 'running-vm-after-4-guest-control-failures',
        shortcutKeys: '^%t',
        failureReason: null
      }));

    const runVBoxManageImpl = vi.fn((_command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return {
          status: 0,
          stdout: 'name="vi-history-suite-ubuntu-24.04.4"\nVMState="running"\n',
          stderr: ''
        };
      }
      if (args[0] === 'guestcontrol' && args[2] === 'run') {
        const script = String(args[args.length - 1] ?? '');
        if (script.includes('__MPRR_DOCKER_READINESS__=yes')) {
          return {
            status: 0,
            stdout: buildDockerReadinessSuccessStdout(),
            stderr: ''
          };
        }
        guestProbeCount += 1;
        if (guestProbeCount <= 4) {
          return {
            status: 1,
            stdout: '',
            stderr: 'The guest execution service is not ready (yet)'
          };
        }
        return {
          status: 0,
          stdout: [
            '__MPRR_BASE_READY__=yes',
            '__MPRR_VBOXADD__=yes',
            '__MPRR_CODE__=yes',
            '__MPRR_EXTENSION_DIR__=/home/vihs/.vscode/extensions/svelderrainruiz.vi-history-suite'
          ].join('\n'),
          stderr: ''
        };
      }
      return {
        status: 0,
        stdout: '',
        stderr: ''
      };
    });

    const receipt = runVirtualBoxVmGuestPreparationProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-preparation-procedure-profile.json',
        outputRoot: tempRoot,
        guestPasswordFile,
        kickoffReceiptPath: '/tmp/virtualbox-vm-guest-kickoff-receipt.json'
      },
      {
        now: new Date('2026-04-12T19:00:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestPreparationProfile(),
        loadKickoffReceiptImpl: () => buildKickoffReceipt(),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        translateAnyPathToWindowsImpl: (value: string) => value.replace(/\//g, '\\'),
        runVBoxManageImpl,
        runVirtualBoxVmGuestPreparationDesktopFallbackActuatorImpl: desktopFallbackImpl,
        runVirtualBoxVmGuestReadyProbeImpl: () => ({
          files: {
            receiptPath: path.join(tempRoot, 'guest-ready', 'virtualbox-vm-guest-ready-receipt.json')
          },
          authorityStatus: 'authoritative',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
          installedExtensionId: 'svelderrainruiz.vi-history-suite',
          capturedAt: '2026-04-12T19:04:00.000Z'
        }),
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(desktopFallbackImpl).toHaveBeenCalledTimes(2);
    expect(receipt.preparationActions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          stepId: 'desktop-fallback-open-terminal',
          actorPath: 'desktop-replay',
          status: 'blocked',
          failureReason: 'desktop-surface-not-ready'
        }),
        expect.objectContaining({
          stepId: 'desktop-fallback-open-terminal',
          actorPath: 'desktop-replay',
          status: 'completed'
        })
      ])
    );
  });
});
