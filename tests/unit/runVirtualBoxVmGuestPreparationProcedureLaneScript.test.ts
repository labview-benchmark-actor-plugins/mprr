import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildGuestBasePreparationBootstrapScript,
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
    expect(options.waitTimeoutMs).toBe(7200000);
    expect(options.pollIntervalMs).toBe(15000);
    expect(options.installTimeoutMs).toBe(1800000);
    expect(options.kickoffReceiptPath).toBe('/tmp/virtualbox-vm-guest-kickoff-receipt.json');
    expect(options.kickoffReceipt.attemptId).toBe('vihs-vm-guest-kickoff-smoke');
    expect(options.marketplaceItemName).toBe('svelderrainruiz.vi-history-suite');
    expect(options.marketplaceUrl).toBe(
      'https://marketplace.visualstudio.com/items?itemName=svelderrainruiz.vi-history-suite'
    );
  });

  it('resolves the governed snapshot baseline entry mode without requiring kickoff evidence', () => {
    const parsed = parseArgs([
      '--procedure-profile',
      '/tmp/vihs-vm-guest-preparation-procedure-profile.json',
      '--snapshot-current',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-11T05:41:00.000Z'),
      loadProcedureProfileImpl: () => buildGuestPreparationProfile()
    });

    expect(options.entryMode).toBe('snapshot');
    expect(options.kickoffReceiptPath).toBeNull();
    expect(options.kickoffReceipt).toBeNull();
    expect(options.snapshotBaseline).toEqual({
      source: 'restorecurrent',
      snapshotName: null
    });
    expect(options.outputDirectory).toBe(
      '/tmp/vm-review-capture/guest-preparation-attempts/vi-history-suite-ubuntu-24.04.4-20260411-054100z'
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

  it('builds the guest base bootstrap script around the governed VBox installer and base-ready markers', () => {
    const script = buildGuestBasePreparationBootstrapScript(
      '/home/vihs/.mprr-vm-guest-preparation/vihs-password.txt'
    );

    expect(script).toContain('/opt/vihs-autoinstall/VBoxLinuxAdditions.run');
    expect(script).toContain('/usr/local/sbin/vihs-install-vboxadd.sh');
    expect(script).toContain('/usr/local/sbin/vihs-prepare-base.sh');
    expect(script).toContain('apt-get install -y build-essential dkms');
    expect(script).toContain('apt-get remove -y virtualbox-guest-utils virtualbox-guest-x11 virtualbox-guest-dkms');
    expect(script).toContain('printf "yes\\n" | "$installer" --nox11');
    expect(script).toContain('__MPRR_GUEST_BASE_BOOTSTRAPPED__=yes');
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

      if (args[0] === 'guestcontrol' && args[2] === 'mkdir') {
        return {
          status: 0,
          stdout: '',
          stderr: ''
        };
      }

      if (args[0] === 'guestcontrol' && args[2] === 'copyto') {
        return {
          status: 0,
          stdout: '',
          stderr: ''
        };
      }

      if (args[0] === 'guestcontrol' && args[2] === 'run') {
        const script = args[args.length - 1] ?? '';
        if (String(script).includes('__MPRR_GUEST_BASE_BOOTSTRAPPED__=yes')) {
          return {
            status: 0,
            stdout: '__MPRR_GUEST_BASE_BOOTSTRAPPED__=yes\n',
            stderr: ''
          };
        }

        if (String(script).includes('__MPRR_GUEST_PREPARED__=yes')) {
          return {
            status: 0,
            stdout: [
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
            ].join('\n'),
            stderr: ''
          };
        }
        if (String(script).includes('__MPRR_DOCKER_READINESS__=yes')) {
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

        if (guestProbeCount === 3) {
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
    expect(receipt.dependencyContract.contractStatus).toBe('passed');
    expect(receipt.privilegedHelperReceipt.status).toBe('passed');
    expect(receipt.dockerReadinessReceipt.status).toBe('passed');
    expect(receipt.packageSource.installSource).toBe('marketplace');
    expect(receipt.packageSource.marketplaceItemName).toBe('svelderrainruiz.vi-history-suite');
    expect(receipt.kickoff.attemptId).toBe('vihs-vm-guest-kickoff-smoke');
    expect(receipt.guestReadyReceipt.authorityStatus).toBe('authoritative');
    expect(receipt.pollAttempts).toHaveLength(3);
    expect(receipt.baseBootstrapResult.status).toBe(0);
    expect(fs.existsSync(path.join(receipt.outputDirectory, 'guest-preparation-bootstrap.stdout.log'))).toBe(
      true
    );
    expect(fs.existsSync(path.join(receipt.outputDirectory, 'guest-preparation-dependency-contract.json'))).toBe(
      true
    );
    expect(
      fs.existsSync(path.join(receipt.outputDirectory, 'guest-preparation-privileged-helper-receipt.json'))
    ).toBe(true);
    expect(runVBoxManageImpl).toHaveBeenCalledWith(
      'VBoxManage.exe',
      expect.arrayContaining([
        'guestcontrol',
        'vi-history-suite-ubuntu-24.04.4',
        'copyto',
        expect.stringContaining('vihs-password.txt'),
        '/home/vihs/.mprr-vm-guest-preparation/vihs-password.txt'
      ]),
      expect.anything()
    );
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

  it('preserves the VM lineage when snapshot-mode guest control never becomes ready before timeout', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-preparation-snapshot-'));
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
        snapshotCurrent: true,
        waitTimeoutMs: 1,
        pollIntervalMs: 1
      },
      {
        now: new Date('2026-04-11T05:56:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestPreparationProfile(),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        translateAnyPathToWindowsImpl: (value: string) => value.replace(/\//g, '\\'),
        runVBoxManageImpl,
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.preparationStatus).toBe('poisoned');
    expect(receipt.snapshotBaseline).toEqual({
      source: 'restorecurrent',
      snapshotName: null
    });
    expect(receipt.cleanup.destroyOnNonAuthoritative).toBe(false);
    expect(receipt.cleanup.destroyResult).toMatchObject({
      status: 'skipped',
      reason: 'snapshot-baseline-preserved'
    });
    expect(runVBoxManageImpl).not.toHaveBeenCalledWith(
      'VBoxManage.exe',
      expect.arrayContaining(['unregistervm', 'vi-history-suite-ubuntu-24.04.4', '--delete']),
      expect.anything()
    );
  });

  it('detaches the ISO and relaunches from disk when installer restart powers the VM off during the wait window', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-preparation-restart-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');

    let showVmInfoCount = 0;
    let guestProbeCount = 0;
    const runVBoxManageImpl = vi.fn((_command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        showVmInfoCount += 1;
        if (showVmInfoCount <= 2 || showVmInfoCount >= 4) {
          return {
            status: 0,
            stdout: 'name="vi-history-suite-ubuntu-24.04.4"\nVMState="running"\n',
            stderr: ''
          };
        }
        return {
          status: 0,
          stdout: 'name="vi-history-suite-ubuntu-24.04.4"\nVMState="poweroff"\n',
          stderr: ''
        };
      }
      if (args[0] === 'storageattach') {
        return { status: 0, stdout: '', stderr: '' };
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
        if (guestProbeCount === 1) {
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
        now: new Date('2026-04-11T05:57:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestPreparationProfile(),
        loadKickoffReceiptImpl: () => buildKickoffReceipt(),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        resolveVirtualBoxVmCommandImpl: () => 'VirtualBoxVM.exe',
        launchVmFrontendImpl: () => ({
          status: 0,
          pid: 7777,
          detached: true
        }),
        moveWindowToPrimaryImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox'
        }),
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
          capturedAt: '2026-04-11T06:00:00.000Z'
        }),
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.restartRecoveryActions).toHaveLength(1);
    expect(receipt.restartRecoveryActions[0].action).toBe(
      'detach-iso-and-relaunch-after-installer-restart'
    );
    expect(runVBoxManageImpl).toHaveBeenCalledWith(
      'VBoxManage.exe',
      expect.arrayContaining(['storageattach', 'vi-history-suite-ubuntu-24.04.4', '--medium', 'none']),
      expect.anything()
    );
  });

  it('fails closed and destroys the lineage when the shared operator-control session requests stop during preparation', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-preparation-stop-'));
    const guestPasswordFile = path.join(tempRoot, 'vihs-password.txt');
    const operatorControlRoot = path.join(tempRoot, 'operator-control');
    const statePath = path.join(operatorControlRoot, 'vm-operator-control-state.json');
    const stopRequestPath = path.join(operatorControlRoot, 'requests', 'stop-request.json');
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.mkdirSync(path.dirname(stopRequestPath), { recursive: true });
    fs.writeFileSync(guestPasswordFile, 'secret\n', 'utf8');
    fs.writeFileSync(
      statePath,
      `${JSON.stringify(
        {
          schemaVersion: 'vm-operator-control-state-v1',
          controlSessionState: 'capture-live',
          authoritativeOutcome: 'pending',
          finalStopDisposition: null
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    fs.writeFileSync(
      stopRequestPath,
      `${JSON.stringify(
        {
          schemaVersion: 'vm-operator-control-request-v1',
          requestType: 'stop',
          requestedAtUtc: '2026-04-11T05:58:00.000Z',
          sourceControlId: 'off-target-stop-control'
        },
        null,
        2
      )}\n`,
      'utf8'
    );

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
        now: new Date('2026-04-11T05:58:00.000Z'),
        loadProcedureProfileImpl: () => buildGuestPreparationProfile(),
        loadKickoffReceiptImpl: () =>
          buildKickoffReceipt({
            operatorControl: {
              statePath,
              stopRequestPath,
              abortRequestPath: path.join(operatorControlRoot, 'requests', 'abort-request.json')
            }
          }),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        translateAnyPathToWindowsImpl: (value: string) => value.replace(/\//g, '\\'),
        runVBoxManageImpl,
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.nonAuthoritativeReasons).toEqual(
      expect.arrayContaining(['operator-control-stop-requested-during-preparation'])
    );
    expect(receipt.cleanup.destroyResult.status).toBe('destroyed');
    expect(JSON.parse(fs.readFileSync(statePath, 'utf8'))).toMatchObject({
      controlSessionState: 'stop-requested',
      finalStopDisposition: null,
      authoritativeOutcome: 'pending'
    });
    expect(fs.existsSync(stopRequestPath)).toBe(false);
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
