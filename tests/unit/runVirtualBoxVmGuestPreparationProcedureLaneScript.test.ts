import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildGuestPreparationScript,
  parseArgs,
  receiptFileName,
  resolveEffectiveOptions,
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
      waitTimeoutMs: 1800000,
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

describe('runVirtualBoxVmGuestPreparationProcedureLane script', () => {
  it('parses the explicit guest preparation arguments and resolves the governed defaults', () => {
    const parsed = parseArgs([
      '--procedure-profile',
      '/tmp/vihs-vm-guest-preparation-procedure-profile.json',
      '--kickoff-receipt-path',
      '/tmp/virtualbox-vm-guest-kickoff-receipt.json',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-11T05:40:00.000Z'),
      loadProcedureProfileImpl: () => buildGuestPreparationProfile(),
      loadKickoffReceiptImpl: () => buildKickoffReceipt()
    });

    expect(options.outputDirectory).toBe(
      '/tmp/vm-review-capture/guest-preparation-attempts/vi-history-suite-ubuntu-24.04.4-20260411-054000z'
    );
    expect(options.vmName).toBe('vi-history-suite-ubuntu-24.04.4');
    expect(options.waitTimeoutMs).toBe(1800000);
    expect(options.pollIntervalMs).toBe(15000);
    expect(options.installTimeoutMs).toBe(1800000);
    expect(options.kickoffReceiptPath).toBe('/tmp/virtualbox-vm-guest-kickoff-receipt.json');
    expect(options.kickoffReceipt.attemptId).toBe('vihs-vm-guest-kickoff-smoke');
    expect(options.marketplaceItemName).toBe('svelderrainruiz.vi-history-suite');
    expect(options.marketplaceUrl).toBe(
      'https://marketplace.visualstudio.com/items?itemName=svelderrainruiz.vi-history-suite'
    );
  });

  it('builds the guest preparation script around the governed Marketplace item and extension id', () => {
    const script = buildGuestPreparationScript(
      '/home/vihs/.mprr-vm-guest-preparation/vihs-password.txt',
      'svelderrainruiz.vi-history-suite',
      'svelderrainruiz.vi-history-suite',
      'snap-classic'
    );

    expect(script).toContain('snap install code --classic');
    expect(script).toContain('code --install-extension "$marketplace_item" --force');
    expect(script).toContain('grep -F "$extension_id"');
  });

  it('retains one authoritative preparation receipt when the guest becomes ready and the extension is provisioned', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-preparation-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');

    let guestProbeCount = 0;
    const runVBoxManageImpl = vi.fn((_command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return {
          status: 0,
          stdout: [
            'name="vi-history-suite-ubuntu-24.04.4"',
            'VMState="running"',
            'ostype="Ubuntu (64-bit)"',
            'memory=12288',
            'cpus=6'
          ].join('\n'),
          stderr: ''
        };
      }

      if (args[0] === 'guestcontrol' && args[2] === 'run') {
        guestProbeCount += 1;
        if (guestProbeCount === 1) {
          return {
            status: 1,
            stdout: '',
            stderr: 'The guest execution service is not ready (yet)'
          };
        }

        if (guestProbeCount === 2) {
          return {
            status: 0,
            stdout: [
              '__MPRR_BASE_READY__=yes',
              '__MPRR_VBOXADD__=yes',
              '__MPRR_CODE__=no',
              '__MPRR_EXTENSION_DIR__='
            ].join('\n'),
            stderr: ''
          };
        }

        return {
          status: 0,
          stdout: '__MPRR_GUEST_PREPARED__=yes\n',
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
        now: new Date('2026-04-11T05:45:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestPreparationProfile(),
        loadKickoffReceiptImpl: () => buildKickoffReceipt(),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        translateAnyPathToWindowsImpl: (value: string) => value.replace(/\//g, '\\'),
        runVBoxManageImpl,
        runVirtualBoxVmGuestReadyProbeImpl: () => ({
          files: {
            receiptPath: path.join(tempRoot, 'guest-ready', 'virtualbox-vm-guest-ready-receipt.json')
          },
          authorityStatus: 'authoritative',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
          installedExtensionId: 'svelderrainruiz.vi-history-suite',
          capturedAt: '2026-04-11T05:50:00.000Z'
        }),
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.preparationStatus).toBe('prepared');
    expect(receipt.packageSource.installSource).toBe('marketplace');
    expect(receipt.packageSource.marketplaceItemName).toBe('svelderrainruiz.vi-history-suite');
    expect(receipt.kickoff.attemptId).toBe('vihs-vm-guest-kickoff-smoke');
    expect(receipt.guestReadyReceipt.authorityStatus).toBe('authoritative');
    expect(receipt.pollAttempts).toHaveLength(2);
    expect(fs.existsSync(path.join(receipt.outputDirectory, receiptFileName))).toBe(true);
  });

  it('destroys the VM lineage when guest control never becomes ready before timeout', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-preparation-fail-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');

    const runVBoxManageImpl = vi.fn((_command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return {
          status: 0,
          stdout: 'name="vi-history-suite-ubuntu-24.04.4"\nVMState="running"\n',
          stderr: ''
        };
      }
      if (args[0] === 'guestcontrol' && args[2] === 'run') {
        return {
          status: 1,
          stdout: '',
          stderr: 'The guest execution service is not ready (yet)'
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
        kickoffReceiptPath: '/tmp/virtualbox-vm-guest-kickoff-receipt.json',
        waitTimeoutMs: 1,
        pollIntervalMs: 1
      },
      {
        now: new Date('2026-04-11T05:55:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestPreparationProfile(),
        loadKickoffReceiptImpl: () => buildKickoffReceipt(),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        translateAnyPathToWindowsImpl: (value: string) => value.replace(/\//g, '\\'),
        runVBoxManageImpl,
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.preparationStatus).toBe('poisoned');
    expect(receipt.cleanup.destroyResult.status).toBe('destroyed');
  });

  it('fails closed and destroys the running lineage when kickoff evidence is missing or drifted', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-preparation-kickoff-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');

    const runVBoxManageImpl = vi.fn((_command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return {
          status: 0,
          stdout: 'name="vi-history-suite-ubuntu-24.04.4"\nVMState="running"\n',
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
        now: new Date('2026-04-11T05:57:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestPreparationProfile(),
        loadKickoffReceiptImpl: () => buildKickoffReceipt({ authorityStatus: 'non-authoritative' }),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        translateAnyPathToWindowsImpl: (value: string) => value.replace(/\//g, '\\'),
        runVBoxManageImpl,
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.nonAuthoritativeReasons[0]).toContain('kickoff-receipt-not-authoritative');
    expect(receipt.cleanup.destroyResult.status).toBe('destroyed');
  });
});
