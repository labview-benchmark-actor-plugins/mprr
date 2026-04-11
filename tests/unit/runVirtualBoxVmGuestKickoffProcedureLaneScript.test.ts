import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseArgs,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestKickoffProcedureLane
} = require('../../scripts/runVirtualBoxVmGuestKickoffProcedureLane.js');

function buildKickoffProfile(
  profilePath = '/tmp/vihs-vm-guest-kickoff-procedure-profile.json'
) {
  return {
    profilePath,
    procedureId: 'vi-history-suite.virtualbox-vm-guest-kickoff',
    procedureLabel: 'VIHS VirtualBox VM guest kickoff',
    procedureKind: 'virtualbox-vm-guest-kickoff',
    description: 'zero-lineage vm kickoff lane',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
    fixture: {
      fixtureId: 'vi-history-suite',
      fixtureRepoSlug: 'svelderrainruiz/vi-history-suite'
    },
    fixtureArtifactRoots: {
      vmReviewCaptureRoot: '/tmp/vm-review-capture',
      vmAttemptReviewCaptureRoot: '/tmp/vm-review-capture/attempts',
      vmGuestKickoffAttemptRoot: '/tmp/vm-review-capture/guest-kickoff-attempts',
      vmAutoinstallSeedRoot: '/tmp/vm-autoinstall-seeds'
    },
    attemptIdPrefix: 'vihs-vm-guest-kickoff',
    defaults: {
      targetFps: 12,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      seedPort: 3080,
      guestHost: '10.0.2.2',
      guestPasswordFile: '/tmp/vihs-password.txt'
    },
    guestKickoff: {
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      reviewCaptureSurfaceId: 'windows-host-primary-monitor-virtualbox-full-attempt'
    },
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    }
  };
}

function buildWindowInfo() {
  return {
    Found: true,
    Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
    SelectionMode: 'title-match',
    ScreenPrimary: true,
    ScreenX: 0,
    ScreenY: 0,
    ScreenWidth: 1280,
    ScreenHeight: 800,
    WindowLeft: 0,
    WindowTop: 0,
    WindowRight: 1280,
    WindowBottom: 800,
    ClientLeftOnScreen: 0,
    ClientTopOnScreen: 0,
    ClientWidth: 1280,
    ClientHeight: 800
  };
}

function buildCaptureSurface() {
  return {
    ScreenPrimary: true,
    ScreenX: 0,
    ScreenY: 0,
    ScreenWidth: 1280,
    ScreenHeight: 800,
    WindowLeft: 0,
    WindowTop: 0,
    WindowRight: 1280,
    WindowBottom: 800,
    ClientLeftOnScreen: 0,
    ClientTopOnScreen: 0,
    ClientWidth: 1280,
    ClientHeight: 800
  };
}

describe('runVirtualBoxVmGuestKickoffProcedureLane script', () => {
  it('derives the governed kickoff defaults from the procedure profile', () => {
    const parsed = parseArgs([
      '--procedure-profile',
      '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-11T05:00:00.000Z'),
      loadProcedureProfileImpl: () => buildKickoffProfile()
    });

    expect(options.attemptId).toBe('vihs-vm-guest-kickoff-20260411-050000z');
    expect(options.outputRoot).toBe('/tmp/vm-review-capture/guest-kickoff-attempts');
    expect(options.attemptOutputDirectory).toBe(
      '/tmp/vm-review-capture/guest-kickoff-attempts/vihs-vm-guest-kickoff-20260411-050000z'
    );
    expect(options.targetFps).toBe(12);
    expect(options.seedRoot).toBe('/tmp/vm-autoinstall-seeds');
    expect(options.seedPort).toBe(3080);
  });

  it('retains one authoritative launched receipt when the kickoff proof boundaries succeed', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-kickoff-success-'));
    const spawnSyncImpl = vi.fn((command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return { status: 1, stdout: '', stderr: 'VBOX_E_OBJECT_NOT_FOUND' };
      }
      return { status: 0, stdout: '', stderr: '' };
    });

    const receipt = await runVirtualBoxVmGuestKickoffProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
        attemptId: 'vihs-vm-guest-kickoff-smoke',
        outputRoot: tempRoot
      },
      {
        now: new Date('2026-04-11T05:10:00.000Z'),
        loadProcedureProfileImpl: () => buildKickoffProfile(),
        runBootstrapImpl: async () => ({
          result: {
            basefolder: 'D:\\VirtualBox VMs',
            vmPaths: {
              vmDirectory: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4',
              diskPath: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4\\disk.vdi'
            },
            isoSurface: {
              expectedWindowsPath: 'D:\\ubuntu-24.04.4-desktop-amd64.iso'
            },
            finalVmInfo: {
              VMState: 'poweroff'
            }
          }
        }),
        generateAutoinstallSeedImpl: () => ({
          receipt: {
            files: {
              receiptPath: path.join(tempRoot, 'seed', 'seed-receipt.json')
            },
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-smoke-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-smoke-seed/'
          }
        }),
        startDetachedAutoinstallSeedServerImpl: async () => ({
          pid: 2222,
          serverReceiptPath: path.join(tempRoot, 'kickoff', 'seed-server-receipt.json'),
          localVerificationPath: path.join(tempRoot, 'kickoff', 'delivery-verification.json'),
          serverReceipt: {
            port: 3080,
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-smoke-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-smoke-seed/'
          },
          verificationReceipt: {
            probes: {
              healthz: {
                statusCode: 200
              }
            }
          }
        }),
        startVmAttemptReviewCaptureImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
          outputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-smoke', 'full-attempt'),
          expectedVideoPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-smoke', 'full-attempt', 'review-capture.mp4'),
          targetFps: 12
        }),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        resolveVirtualBoxVmCommandImpl: () => 'VirtualBoxVM.exe',
        launchVmFrontendImpl: () => ({
          status: 0,
          pid: 3333,
          detached: true
        }),
        readHostWindowInfoImpl: (() => {
          let count = 0;
          return () => {
            count += 1;
            if (count === 1) {
              return { Found: false, TitleLike: 'vi-history-suite-ubuntu-24.04.4' };
            }
            return buildWindowInfo();
          };
        })(),
        capturePrimaryMonitorScreenshotImpl: () => buildCaptureSurface(),
        readWindowsImageOcrImpl: (imagePath: string) => {
          const fileName = path.basename(imagePath);
          if (fileName === 'host-primary-monitor-proof.png') {
            return {
              text: 'GNU GRUB Try or Install Ubuntu',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-console-ready.png') {
            return {
              text:
                'GNU GRUB version 2.12 Minimal BASH-like line editing is supported. For the first word, TAB lists possible command completions.',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-linux-command-rendered.png') {
            return {
              text:
                'grub > I inux / casper,vvml i nuz auto install ds=nocloud—net:s=http://1@.@.2.2:3@8@.vvi -kickoff-smoke-seed/ quiet splash',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-post-route-outcome.png') {
            return {
              text: 'Loading Linux ...',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          return {
            text: '',
            width: 1280,
            height: 800,
            lines: []
          };
        },
        spawnSyncImpl,
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.kickoffStatus).toBe('launched');
    expect(receipt.autoinstallSeed.serverPid).toBe(2222);
    expect(receipt.reviewCapture.sessionReceiptPath).toContain('review-capture-session.json');
    expect(receipt.proofBoundaries['grub-post-route-outcome-classified'].outcome).toBe('success');
    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
  });

  it('retains one non-authoritative poisoned receipt and destroys the VM lineage when kickoff fails after capture started', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-kickoff-fail-'));
    const stopVmAttemptReviewCaptureImpl = vi.fn(() => ({
      authorityStatus: 'non-authoritative',
      finalStatus: 'sealed'
    }));
    const killImpl = vi.fn();
    const spawnSyncImpl = vi.fn((command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return {
          status: 0,
          stdout: 'VMState="poweroff"\nname="vi-history-suite-ubuntu-24.04.4"\n',
          stderr: ''
        };
      }
      if (args[0] === 'unregistervm') {
        return { status: 0, stdout: '', stderr: '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    });

    const receipt = await runVirtualBoxVmGuestKickoffProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
        attemptId: 'vihs-vm-guest-kickoff-fail',
        outputRoot: tempRoot
      },
      {
        now: new Date('2026-04-11T05:15:00.000Z'),
        loadProcedureProfileImpl: () => buildKickoffProfile(),
        runBootstrapImpl: async () => ({
          result: {
            basefolder: 'D:\\VirtualBox VMs',
            vmPaths: {
              vmDirectory: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4',
              diskPath: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4\\disk.vdi'
            },
            isoSurface: {
              expectedWindowsPath: 'D:\\ubuntu-24.04.4-desktop-amd64.iso'
            },
            finalVmInfo: {
              VMState: 'poweroff'
            }
          }
        }),
        generateAutoinstallSeedImpl: () => ({
          receipt: {
            files: {
              receiptPath: path.join(tempRoot, 'seed', 'seed-receipt.json')
            },
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-fail-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-fail-seed/'
          }
        }),
        startDetachedAutoinstallSeedServerImpl: async () => ({
          pid: 4444,
          serverReceiptPath: path.join(tempRoot, 'kickoff', 'seed-server-receipt.json'),
          localVerificationPath: path.join(tempRoot, 'kickoff', 'delivery-verification.json'),
          serverReceipt: {
            port: 3080,
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-fail-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-fail-seed/'
          },
          verificationReceipt: {
            probes: {
              healthz: {
                statusCode: 200
              }
            }
          }
        }),
        startVmAttemptReviewCaptureImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
          outputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-fail', 'full-attempt'),
          expectedVideoPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-fail', 'full-attempt', 'review-capture.mp4'),
          targetFps: 12
        }),
        stopVmAttemptReviewCaptureImpl,
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        resolveVirtualBoxVmCommandImpl: () => 'VirtualBoxVM.exe',
        readHostWindowInfoImpl: () => ({
          Found: false,
          TitleLike: 'vi-history-suite-ubuntu-24.04.4',
          SelectionMode: 'not-found'
        }),
        launchVmFrontendImpl: () => {
          throw new Error('frontend launch failed');
        },
        spawnSyncImpl,
        killImpl,
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.kickoffStatus).toBe('poisoned');
    expect(receipt.nonAuthoritativeReasons[0]).toContain('frontend launch failed');
    expect(stopVmAttemptReviewCaptureImpl).toHaveBeenCalledTimes(1);
    expect(killImpl).toHaveBeenCalledWith(4444, 'SIGTERM');
    expect(receipt.cleanup.destroyVmLineage.status).toBe('destroyed');
    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
  });
});
