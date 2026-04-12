import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildGuestPreparationDockerReadinessScript,
  runVirtualBoxVmGuestPreparationProcedureLane
} = require('../../scripts/runVirtualBoxVmGuestPreparationProcedureLane.js');

function buildGuestPreparationProfile() {
  return {
    profilePath: '/tmp/vihs-vm-guest-preparation-procedure-profile.json',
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

function buildDockerReadinessUnavailableStdout() {
  return [
    '__MPRR_DOCKER_READINESS__=yes',
    '__MPRR_DOCKER_DAEMON_ACTIVE__=yes',
    '__MPRR_DOCKER_DAEMON_STATUS__=active',
    '__MPRR_EFFECTIVE_GUEST_USER_DOCKER__=yes',
    '__MPRR_EFFECTIVE_GUEST_USER_DOCKER_SERVER_VERSION__=27.0.0',
    '__MPRR_EFFECTIVE_GUEST_USER_DOCKER_OUTPUT__=27.0.0',
    '__MPRR_VSCODE_DOCKER_CONTEXT__=no',
    '__MPRR_VSCODE_DOCKER_CONTEXT_OUTPUT__=docker: permission denied while trying to connect to the Docker daemon socket',
    '__MPRR_DOCKER_PROVIDER_CLASSIFICATION__=docker-provider-unavailable',
    '__MPRR_VSCODE_CONTEXT_REFRESH_MODE__=sudo-user-group'
  ].join('\n');
}

describe('runVirtualBoxVmGuestPreparationDockerReadiness script', () => {
  it('builds one probe that validates daemon reachability and same-context VS Code Docker access', () => {
    const script = buildGuestPreparationDockerReadinessScript(
      '/home/vihs/.mprr-vm-guest-preparation/vihs-password.txt',
      'snap-classic'
    );

    expect(script).toContain('docker info --format "{{.ServerVersion}}"');
    expect(script).toContain('code --version >/dev/null 2>&1 && docker info --format "{{.ServerVersion}}"');
    expect(script).toContain('__MPRR_DOCKER_PROVIDER_CLASSIFICATION__');
    expect(script).toContain('__MPRR_VSCODE_DOCKER_CONTEXT__');
  });

  it('retains one authoritative Docker readiness receipt before guest-ready becomes authoritative', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-docker-ready-'));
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
          return {
            status: 0,
            stdout: '__MPRR_GUEST_BASE_BOOTSTRAPPED__=yes\n',
            stderr: ''
          };
        }
        if (script.includes('__MPRR_GUEST_PREPARED__=yes')) {
          return {
            status: 0,
            stdout: buildInstallSuccessStdout(),
            stderr: ''
          };
        }
        if (script.includes('__MPRR_DOCKER_READINESS__=yes')) {
          return {
            status: 0,
            stdout: buildDockerReadinessSuccessStdout(),
            stderr: ''
          };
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
            stdout: [
              '__MPRR_BASE_READY__=no',
              '__MPRR_VBOXADD__=no',
              '__MPRR_CODE__=no',
              '__MPRR_EXTENSION_DIR__='
            ].join('\n'),
            stderr: ''
          };
        }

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
        now: new Date('2026-04-12T19:00:00.000Z'),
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
          capturedAt: '2026-04-12T19:05:00.000Z'
        }),
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.dockerReadinessReceipt.status).toBe('passed');
    expect(receipt.dockerReadinessReceipt.dockerProviderClassification).toBe('docker-provider-ready');
    expect(fs.existsSync(receipt.files.dockerReadinessReceiptPath)).toBe(true);
    const retained = JSON.parse(fs.readFileSync(receipt.files.dockerReadinessReceiptPath, 'utf8'));
    expect(retained.status).toBe('passed');
    expect(retained.checks.vscodeExecutionContextDocker.status).toBe('passed');
    expect(runVBoxManageImpl).toHaveBeenCalledWith(
      'VBoxManage.exe',
      expect.arrayContaining([
        'guestcontrol',
        'vi-history-suite-ubuntu-24.04.4',
        'run',
        '--',
        'bash',
        '-lc',
        expect.stringContaining('__MPRR_DOCKER_READINESS__=yes')
      ]),
      expect.anything()
    );
  });

  it('fails closed when the governed VS Code Docker context still classifies docker-provider-unavailable', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-docker-fail-'));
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
      if (args[0] === 'guestcontrol' && (args[2] === 'mkdir' || args[2] === 'copyto')) {
        return { status: 0, stdout: '', stderr: '' };
      }
      if (args[0] === 'controlvm' || args[0] === 'unregistervm') {
        return { status: 0, stdout: '', stderr: '' };
      }
      if (args[0] === 'guestcontrol' && args[2] === 'run') {
        const script = String(args[args.length - 1] ?? '');
        if (script.includes('__MPRR_GUEST_BASE_BOOTSTRAPPED__=yes')) {
          return {
            status: 0,
            stdout: '__MPRR_GUEST_BASE_BOOTSTRAPPED__=yes\n',
            stderr: ''
          };
        }
        if (script.includes('__MPRR_GUEST_PREPARED__=yes')) {
          return {
            status: 0,
            stdout: buildInstallSuccessStdout(),
            stderr: ''
          };
        }
        if (script.includes('__MPRR_DOCKER_READINESS__=yes')) {
          return {
            status: 0,
            stdout: buildDockerReadinessUnavailableStdout(),
            stderr: ''
          };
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
            stdout: [
              '__MPRR_BASE_READY__=no',
              '__MPRR_VBOXADD__=no',
              '__MPRR_CODE__=no',
              '__MPRR_EXTENSION_DIR__='
            ].join('\n'),
            stderr: ''
          };
        }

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

      return { status: 0, stdout: '', stderr: '' };
    });

    const guestReadyProbeImpl = vi.fn(() => ({
      authorityStatus: 'authoritative'
    }));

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
        runVirtualBoxVmGuestReadyProbeImpl: guestReadyProbeImpl,
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.dockerReadinessReceipt.status).toBe('failed');
    expect(receipt.dockerReadinessReceipt.failedChecks).toEqual(
      expect.arrayContaining(['vscode-docker-context', 'docker-provider-classification'])
    );
    expect(receipt.nonAuthoritativeReasons).toEqual(
      expect.arrayContaining([
        'guest-docker-readiness-gate-failed: vscode-docker-context, docker-provider-classification'
      ])
    );
    expect(receipt.cleanup.destroyResult.status).toBe('destroyed');
    expect(guestReadyProbeImpl).not.toHaveBeenCalled();
  });
});
