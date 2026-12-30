import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultGuestPasswordFilePath,
  parseArgs,
  parseGuestProbeStdout,
  resolveDefaultGuestPasswordFile,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestReadyProbe,
  vmInfoFileName,
  guestProbeStdoutFileName,
  guestProbeStderrFileName,
  receiptFileName
} = require('../../scripts/runVirtualBoxVmGuestReadyProbe.js');

function buildGuestCaptureProfile(
  profilePath = '/tmp/vihs-vm-guest-capture-procedure-profile.json'
) {
  return {
    profilePath,
    procedureId: 'vi-history-suite.virtualbox-vm-guest-review-capture',
    procedureLabel: 'VIHS VirtualBox VM guest capture',
    procedureKind: 'virtualbox-vm-guest-review-capture',
    description: 'vm guest capture lane',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
    fixture: {
      fixtureId: 'vi-history-suite',
      fixtureRepoSlug: 'svelderrainruiz/vi-history-suite'
    },
    fixtureArtifactRoots: {
      vmReviewCaptureRoot: '/tmp/vm-review-capture',
      vmAttemptReviewCaptureRoot: '/tmp/vm-review-capture/attempts',
      vmGuestReadyReceiptRoot: '/tmp/vm-review-capture/guest-ready-receipts'
    },
    attemptIdPrefix: 'vihs-vm-guest-capture',
    supportedPhases: ['start', 'stop'],
    defaults: {
      targetFps: 12,
      stopReason: 'attempt-sealed',
      stopWaitMs: 300000,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4'
    },
    guestPrerequisites: {
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      readinessReceiptSchema: 'virtualbox-vm-guest-ready-receipt-v1'
    },
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    }
  };
}

describe('runVirtualBoxVmGuestReadyProbe script', () => {
  it('parses the explicit guest-ready probe arguments and resolves the governed defaults', () => {
    const parsed = parseArgs([
      '--procedure-profile',
      '/tmp/vihs-vm-guest-capture-procedure-profile.json',
      '--destroy-on-non-authoritative',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-11T05:10:00.000Z'),
      loadProcedureProfileImpl: () => buildGuestCaptureProfile()
    });

    expect(options.vmName).toBe('vi-history-suite-ubuntu-24.04.4');
    expect(options.vmProfileId).toBe('ubuntu-24.04-lts-desktop-amd64');
    expect(options.guestUser).toBe('vihs');
    expect(options.destroyOnNonAuthoritative).toBe(true);
    expect(options.outputDirectory).toBe(
      '/tmp/vm-review-capture/guest-ready-receipts/vi-history-suite-ubuntu-24.04.4-20260411-051000z'
    );
    expect(options.files.receiptPath).toBe(
      '/tmp/vm-review-capture/guest-ready-receipts/vi-history-suite-ubuntu-24.04.4-20260411-051000z/virtualbox-vm-guest-ready-receipt.json'
    );
  });

  it('parses the guest probe stdout markers and installed extension facts', () => {
    const summary = parseGuestProbeStdout(
      [
        '__MPRR_BASE_READY__=yes',
        '__MPRR_VBOXADD__=yes',
        '__MPRR_CODE__=yes',
        '__MPRR_EXTENSION_DIR__=/home/vihs/.vscode/extensions/svelderrainruiz.vi-history-suite-1.3.0',
        '__MPRR_EXTENSIONS_BEGIN__',
        'svelderrainruiz.vi-history-suite@1.3.0',
        '__MPRR_EXTENSIONS_END__'
      ].join('\n'),
      'svelderrainruiz.vi-history-suite'
    );

    expect(summary.baseReady).toBe(true);
    expect(summary.guestAdditionsInstalled).toBe(true);
    expect(summary.codeCommandAvailable).toBe(true);
    expect(summary.extensionInstalled).toBe(true);
    expect(summary.extensionVersion).toBe('1.3.0');
  });

  it('retains one authoritative guest-ready receipt when the governed VM is running and the extension is installed', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-ready-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');
    const receipt = runVirtualBoxVmGuestReadyProbe(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-capture-procedure-profile.json',
        outputRoot: tempRoot,
        guestPasswordFile
      },
      {
        now: new Date('2026-04-11T05:15:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestCaptureProfile(),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        translateAnyPathToWindowsImpl: () => 'C:\\Users\\sveld\\.codex\\.sandbox-secrets\\vihs-linux-vm-rebuild-password.txt',
        runVBoxManageImpl: (_command: string, args: string[]) => {
          if (args[0] === 'showvminfo') {
            return {
              status: 0,
              stdout: [
                'name="vi-history-suite-ubuntu-24.04.4"',
                'VMState="running"',
                'ostype="Ubuntu (64-bit)"',
                'memory=12288',
                'cpus=6',
                'SharedFolderNameMachineMapping1="shared"',
                'SharedFolderPathMachineMapping1="D:\\\\vm\\\\shared"'
              ].join('\n'),
              stderr: ''
            };
          }

          return {
            status: 0,
            stdout: [
              '__MPRR_BASE_READY__=yes',
              '__MPRR_VBOXADD__=yes',
              '__MPRR_CODE__=yes',
              '__MPRR_EXTENSION_DIR__=/home/vihs/.vscode/extensions/svelderrainruiz.vi-history-suite-1.3.0',
              '__MPRR_EXTENSIONS_BEGIN__',
              'svelderrainruiz.vi-history-suite@1.3.0',
              '__MPRR_EXTENSIONS_END__'
            ].join('\n'),
            stderr: ''
          };
        }
      }
    );

    expect(receipt).toMatchObject({
      schemaVersion: 'virtualbox-vm-guest-ready-receipt-v1',
      authorityStatus: 'authoritative',
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      checks: {
        governedVmName: { status: 'passed' },
        vmLookup: { status: 'passed', vmState: 'running' },
        vmRunning: { status: 'passed' },
        guestControl: { status: 'passed' },
        baseReadyMarker: { status: 'passed' },
        guestAdditionsMarker: { status: 'passed' },
        codeCommand: { status: 'passed' },
        installedExtension: { status: 'passed', installedExtensionVersion: '1.3.0' }
      },
      nonAuthoritativeReasons: []
    });

    expect(fs.existsSync(path.join(receipt.outputDirectory, receiptFileName))).toBe(true);
    expect(fs.existsSync(path.join(receipt.outputDirectory, vmInfoFileName))).toBe(true);
    expect(fs.existsSync(path.join(receipt.outputDirectory, guestProbeStdoutFileName))).toBe(true);
    expect(fs.existsSync(path.join(receipt.outputDirectory, guestProbeStderrFileName))).toBe(true);
  });

  it('retains one non-authoritative receipt when the probed VM drifts from the governed VM name', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-ready-drift-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');
    const receipt = runVirtualBoxVmGuestReadyProbe(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-capture-procedure-profile.json',
        outputRoot: tempRoot,
        vmName: 'vi-history-suite-ubuntu-24.04.4-attempt-20260410t195311z-f42778',
        guestPasswordFile
      },
      {
        now: new Date('2026-04-11T05:20:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestCaptureProfile(),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        translateAnyPathToWindowsImpl: () => 'C:\\Users\\sveld\\.codex\\.sandbox-secrets\\vihs-linux-vm-rebuild-password.txt',
        runVBoxManageImpl: (_command: string, args: string[]) => {
          if (args[0] === 'showvminfo') {
            return {
              status: 0,
              stdout: [
                'name="vi-history-suite-ubuntu-24.04.4-attempt-20260410t195311z-f42778"',
                'VMState="running"',
                'ostype="Ubuntu (64-bit)"'
              ].join('\n'),
              stderr: ''
            };
          }

          return {
            status: 0,
            stdout: [
              '__MPRR_BASE_READY__=yes',
              '__MPRR_VBOXADD__=yes',
              '__MPRR_CODE__=yes',
              '__MPRR_EXTENSION_DIR__=/home/vihs/.vscode/extensions/svelderrainruiz.vi-history-suite-1.3.0',
              '__MPRR_EXTENSIONS_BEGIN__',
              'svelderrainruiz.vi-history-suite@1.3.0',
              '__MPRR_EXTENSIONS_END__'
            ].join('\n'),
            stderr: ''
          };
        }
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.nonAuthoritativeReasons).toContain(
      'governed-vm-name-drift: expected vi-history-suite-ubuntu-24.04.4, got vi-history-suite-ubuntu-24.04.4-attempt-20260410t195311z-f42778'
    );
    expect(receipt.checks.governedVmName.status).toBe('failed');
  });

  it('destroys the probed VM lineage when a non-authoritative receipt is retained and explicit cleanup is requested', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-ready-destroy-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');
    const commandLog: Array<string[]> = [];

    const receipt = runVirtualBoxVmGuestReadyProbe(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-capture-procedure-profile.json',
        outputRoot: tempRoot,
        guestPasswordFile,
        destroyOnNonAuthoritative: true
      },
      {
        now: new Date('2026-04-11T05:25:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestCaptureProfile(),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        translateAnyPathToWindowsImpl: () => 'C:\\Users\\sveld\\.codex\\.sandbox-secrets\\vihs-linux-vm-rebuild-password.txt',
        runVBoxManageImpl: (_command: string, args: string[]) => {
          commandLog.push(args);
          if (args[0] === 'showvminfo') {
            return {
              status: 0,
              stdout: [
                'name="vi-history-suite-ubuntu-24.04.4"',
                'VMState="running"',
                'ostype="Ubuntu (64-bit)"'
              ].join('\n'),
              stderr: ''
            };
          }
          if (args[0] === 'guestcontrol') {
            return {
              status: 1,
              stdout: '',
              stderr: 'Waiting for guest process failed: The guest execution service is not ready (yet)'
            };
          }
          return {
            status: 0,
            stdout: '',
            stderr: ''
          };
        }
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.cleanup).toMatchObject({
      destroyOnNonAuthoritative: true,
      destroyResult: {
        attempted: true,
        status: 'destroyed',
        reason: 'unregistervm-delete-succeeded'
      }
    });
    expect(commandLog).toContainEqual(['controlvm', 'vi-history-suite-ubuntu-24.04.4', 'poweroff']);
    expect(commandLog).toContainEqual([
      'unregistervm',
      'vi-history-suite-ubuntu-24.04.4',
      '--delete'
    ]);
  });

  it('defaults the guest password file to the override, then the home file, then the Windows user profile file', () => {
    const windowsProfileFile =
      '/mnt/c/Users/runner/.codex/.sandbox-secrets/vihs-linux-vm-rebuild-password.txt';
    const resolveWindowsUserProfileImpl = () => ({
      profilePath: '/mnt/c/Users/runner',
      failure: null
    });

    expect(
      resolveDefaultGuestPasswordFile({
        env: { MPRR_GUEST_PASSWORD_FILE: '/srv/secrets/guest-password.txt' },
        existsSyncImpl: () => true,
        resolveWindowsUserProfileImpl
      })
    ).toBe('/srv/secrets/guest-password.txt');
    expect(
      resolveDefaultGuestPasswordFile({
        env: {},
        existsSyncImpl: () => true,
        resolveWindowsUserProfileImpl
      })
    ).toBe(defaultGuestPasswordFilePath);
    expect(
      resolveDefaultGuestPasswordFile({
        env: {},
        existsSyncImpl: (candidate: string) => candidate === windowsProfileFile,
        resolveWindowsUserProfileImpl
      })
    ).toBe(windowsProfileFile);
    expect(
      resolveDefaultGuestPasswordFile({
        env: {},
        existsSyncImpl: () => false,
        resolveWindowsUserProfileImpl: () => ({ profilePath: null, failure: 'no Windows host' })
      })
    ).toBe(defaultGuestPasswordFilePath);
  });
});
