import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildGuestPreparationRepoTargetAndRightClickProofScript,
  runVirtualBoxVmGuestPreparationProcedureLane
} = require('../../scripts/runVirtualBoxVmGuestPreparationProcedureLane.js');

function buildGuestPreparationProfile() {
  return {
    profilePath: '/tmp/vihs-vm-guest-preparation-procedure-profile.json',
    procedureId: 'vi-history-suite.virtualbox-vm-guest-preparation',
    procedureKind: 'virtualbox-vm-guest-preparation',
    fixture: {
      fixtureId: 'vi-history-suite'
    },
    fixtureArtifactRoots: {
      vmGuestPreparationAttemptRoot: '/tmp/vm-review-capture/guest-preparation-attempts'
    },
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
      codeInstallChannel: 'snap-classic',
      enforceRepoTargetAndRightClickProof: true,
      governedRepoUrl: 'https://github.com/ni/labview-icon-editor.git',
      governedRepoLocalPath: '/home/vihs/labview-icon-editor',
      governedViTargetPath: 'resource/plugins/lv_icon.vi',
      governedExplorerCommandLabel: 'VI History'
    },
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    }
  };
}

function buildKickoffReceipt() {
  return {
    schemaVersion: 'virtualbox-vm-guest-kickoff-procedure-lane-v1',
    authorityStatus: 'authoritative',
    kickoffStatus: 'launched',
    attemptId: 'vihs-vm-guest-kickoff-smoke',
    vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
    vmName: 'vi-history-suite-ubuntu-24.04.4',
    files: {
      receiptPath: '/tmp/virtualbox-vm-guest-kickoff-receipt.json'
    }
  };
}

function buildInstallSuccessStdout() {
  return [
    '__MPRR_PRIVILEGED_HELPER_ID__=vihs-guest-preparation-sudo-v1',
    '__MPRR_SECRET_SOURCE_GUEST_PATH__=/home/vihs/.mprr-vm-guest-preparation/vihs-password.txt',
    '__MPRR_VISIBLE_PASSWORD_ENTRY_INTENDED__=no',
    '__MPRR_GUEST_SHELL_HISTORY_CLEAR_ON_EXIT__=yes',
    '__MPRR_GIT__=yes',
    '__MPRR_GIT_VERSION__=git version 2.43.0',
    '__MPRR_CODE__=yes',
    '__MPRR_CODE_VERSION__=1.99.0',
    '__MPRR_EXTENSION__=yes',
    '__MPRR_EXTENSION_ID__=svelderrainruiz.vi-history-suite',
    '__MPRR_EXTENSION_ENTRY__=svelderrainruiz.vi-history-suite@0.0.1',
    '__MPRR_DOCKER_CLI__=yes',
    '__MPRR_DOCKER_CLI_VERSION__=Docker version 27.0.0',
    '__MPRR_DOCKER_DAEMON__=yes',
    '__MPRR_DOCKER_DAEMON_STATUS__=active',
    '__MPRR_DOCKER_GROUP__=yes',
    '__MPRR_DOCKER_GROUP_NAME__=docker',
    '__MPRR_DOCKER_GROUP_MEMBERS__=vihs',
    '__MPRR_VSCODE_CONTEXT_REFRESH__=yes',
    '__MPRR_VSCODE_CONTEXT_REFRESH_MODE__=sudo-user-group',
    '__MPRR_DEPENDENCY_CONTRACT__=yes',
    '__MPRR_GUEST_PREPARED__=yes'
  ].join('\n');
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

function buildRepoTargetAndRightClickSuccessStdout() {
  return [
    '__MPRR_GOVERNED_REPO_TARGET__=yes',
    '__MPRR_GOVERNED_REPO_URL__=https://github.com/ni/labview-icon-editor.git',
    '__MPRR_GOVERNED_REPO_PATH__=/home/vihs/labview-icon-editor',
    '__MPRR_GOVERNED_REPO_ACTION__=cloned',
    '__MPRR_GOVERNED_REPO_ORIGIN_URL__=https://github.com/ni/labview-icon-editor.git',
    '__MPRR_GOVERNED_REPO_HEAD__=0123456789abcdef0123456789abcdef01234567',
    '__MPRR_GOVERNED_VI_TARGET__=resource/plugins/lv_icon.vi',
    '__MPRR_GOVERNED_VI_TARGET_EXISTS__=yes',
    '__MPRR_VSCODE_GOVERNED_REPO_OPENED__=yes',
    '__MPRR_RIGHT_CLICK_PROOF_LABEL__=VI History',
    '__MPRR_RIGHT_CLICK_PROOF_TARGET__=resource/plugins/lv_icon.vi',
    '__MPRR_RIGHT_CLICK_PROOF_MODE__=vscode-explorer-command-surface',
    '__MPRR_RIGHT_CLICK_PROOF_CAPTURED__=yes'
  ].join('\n');
}

describe('runVirtualBoxVmGuestPreparationRepoTarget script', () => {
  it('builds one governed repo-target and right-click proof guest script', () => {
    const script = buildGuestPreparationRepoTargetAndRightClickProofScript(
      '/home/vihs/.mprr-vm-guest-preparation/vihs-password.txt',
      'https://github.com/ni/labview-icon-editor.git',
      '/home/vihs/labview-icon-editor',
      'resource/plugins/lv_icon.vi',
      'VI History',
      'snap-classic'
    );

    expect(script).toContain('git clone "$repo_url" "$repo_path"');
    expect(script).toContain('__MPRR_GOVERNED_REPO_TARGET__=yes');
    expect(script).toContain('__MPRR_RIGHT_CLICK_PROOF_CAPTURED__');
    expect(script).toContain('code --reuse-window "$repo_path"');
  });

  it('retains one authoritative governed repo-target receipt before guest-ready proof', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-repo-target-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');

    let guestProbeCount = 0;
    const runVBoxManageImpl = vi.fn((_command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return {
          status: 0,
          stdout: 'name="vi-history-suite-ubuntu-24.04.4"\nVMState="running"\n',
          stderr: ''
        };
      }
      if (args[0] === 'guestcontrol' && args[2] === 'mkdir') {
        return { status: 0, stdout: '', stderr: '' };
      }
      if (args[0] === 'guestcontrol' && args[2] === 'copyto') {
        return { status: 0, stdout: '', stderr: '' };
      }
      if (args[0] === 'guestcontrol' && args[2] === 'run') {
        const script = String(args[args.length - 1] ?? '');
        if (script.includes('__MPRR_GUEST_BASE_BOOTSTRAPPED__=yes')) {
          return { status: 0, stdout: '__MPRR_GUEST_BASE_BOOTSTRAPPED__=yes\n', stderr: '' };
        }
        if (script.includes('__MPRR_GUEST_PREPARED__=yes')) {
          return { status: 0, stdout: buildInstallSuccessStdout(), stderr: '' };
        }
        if (script.includes('__MPRR_DOCKER_READINESS__=yes')) {
          return { status: 0, stdout: buildDockerReadinessSuccessStdout(), stderr: '' };
        }
        if (script.includes('__MPRR_GOVERNED_REPO_TARGET__=yes')) {
          return { status: 0, stdout: buildRepoTargetAndRightClickSuccessStdout(), stderr: '' };
        }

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
            stdout: '__MPRR_BASE_READY__=no\n__MPRR_VBOXADD__=no\n__MPRR_CODE__=no\n__MPRR_EXTENSION_DIR__=\n',
            stderr: ''
          };
        }
        return {
          status: 0,
          stdout:
            '__MPRR_BASE_READY__=yes\n__MPRR_VBOXADD__=yes\n__MPRR_CODE__=no\n__MPRR_EXTENSION_DIR__=\n',
          stderr: ''
        };
      }
      return { status: 0, stdout: '', stderr: '' };
    });

    const receipt = runVirtualBoxVmGuestPreparationProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-preparation-procedure-profile.json',
        outputRoot: tempRoot,
        guestPasswordFile,
        kickoffReceiptPath: '/tmp/virtualbox-vm-guest-kickoff-receipt.json'
      },
      {
        now: new Date('2026-04-14T11:30:00.000Z'),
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
          capturedAt: '2026-04-14T11:35:00.000Z'
        }),
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.repoTargetReceipt.status).toBe('passed');
    expect(receipt.repoTargetReceipt.checks.governedViTargetExists.status).toBe('passed');
    expect(fs.existsSync(receipt.files.repoTargetReceiptPath)).toBe(true);
    expect(runVBoxManageImpl).toHaveBeenCalledWith(
      'VBoxManage.exe',
      expect.arrayContaining([
        'guestcontrol',
        'vi-history-suite-ubuntu-24.04.4',
        'run',
        '--',
        'bash',
        '-lc',
        expect.stringContaining('__MPRR_GOVERNED_REPO_TARGET__=yes')
      ]),
      expect.anything()
    );
  });
});
