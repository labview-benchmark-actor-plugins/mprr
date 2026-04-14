import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require('../../scripts/runVirtualBoxVmGuestPreparationSnapshotDriver.js') as {
  driverReceiptFileName: string;
  runVirtualBoxVmGuestPreparationSnapshotDriver: (
    argv?: string[] | Record<string, unknown>,
    deps?: Record<string, unknown>
  ) => Record<string, unknown>;
};

describe('runVirtualBoxVmGuestPreparationSnapshotDriver script', () => {
  it('restores the current snapshot, starts the VM, and hands off to the preparation lane', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-snapshot-driver-'));
    const outputDirectory = path.join(tempRoot, 'guest-preparation-attempt');
    const runVBoxManageImpl = vi.fn((command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return {
          command,
          args,
          status: 0,
          stdout: [
            'name="vi-history-suite-ubuntu-24.04.4"',
            'VMState="running"',
            'CurrentSnapshotName="Snapshot 1"',
            'CurrentSnapshotUUID="665da333-105b-4bea-ae83-cee1bde052f4"'
          ].join('\n'),
          stderr: ''
        };
      }
      return {
        command,
        args,
        status: 0,
        stdout: '',
        stderr: ''
      };
    });
    const runPreparationImpl = vi.fn(() => ({
      authorityStatus: 'authoritative',
      preparationStatus: 'prepared',
      files: {
        receiptPath: path.join(outputDirectory, 'virtualbox-vm-guest-preparation-receipt.json')
      },
      nonAuthoritativeReasons: []
    }));

    const receipt = script.runVirtualBoxVmGuestPreparationSnapshotDriver(
      ['--procedure-profile', '/tmp/vihs-vm-guest-preparation-procedure-profile.json', '--json'],
      {
        now: new Date('2026-04-13T10:15:00.000Z'),
        resolvePreparationOptionsImpl: () => ({
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory,
          files: {
            receiptPath: path.join(outputDirectory, 'virtualbox-vm-guest-preparation-receipt.json')
          }
        }),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        runVBoxManageImpl,
        runPreparationImpl
      }
    ) as {
      authorityStatus: string;
      files: {
        receiptPath: string;
      };
      snapshotBaseline: {
        source: string;
        snapshotName: string;
      };
      actions: {
        poweroff: { args: string[] };
        restore: { args: string[] };
        startVm: { args: string[] };
      };
    };

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.snapshotBaseline).toEqual({
      source: 'restorecurrent',
      snapshotName: 'Snapshot 1'
    });
    expect(receipt.actions.poweroff.args).toEqual([
      'controlvm',
      'vi-history-suite-ubuntu-24.04.4',
      'poweroff'
    ]);
    expect(receipt.actions.restore.args).toEqual([
      'snapshot',
      'vi-history-suite-ubuntu-24.04.4',
      'restorecurrent'
    ]);
    expect(receipt.actions.startVm.args).toEqual([
      'startvm',
      'vi-history-suite-ubuntu-24.04.4',
      '--type',
      'gui'
    ]);
    expect(runPreparationImpl).toHaveBeenCalledWith(
      expect.objectContaining({
        snapshotCurrent: true,
        snapshotName: 'Snapshot 1'
      }),
      expect.anything()
    );
    expect(fs.existsSync(path.join(outputDirectory, script.driverReceiptFileName))).toBe(true);
  });

  it('uses an explicit snapshot name and propagates a non-authoritative preparation receipt', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-snapshot-driver-named-'));
    const outputDirectory = path.join(tempRoot, 'guest-preparation-attempt');
    const runVBoxManageImpl = vi.fn((command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return {
          command,
          args,
          status: 0,
          stdout: [
            'name="vi-history-suite-ubuntu-24.04.4"',
            'VMState="poweroff"',
            'CurrentSnapshotName="Snapshot 1"',
            'CurrentSnapshotUUID="665da333-105b-4bea-ae83-cee1bde052f4"'
          ].join('\n'),
          stderr: ''
        };
      }
      return {
        command,
        args,
        status: 0,
        stdout: '',
        stderr: ''
      };
    });

    const receipt = script.runVirtualBoxVmGuestPreparationSnapshotDriver(
      [
        '--procedure-profile',
        '/tmp/vihs-vm-guest-preparation-procedure-profile.json',
        '--snapshot-name',
        'Prepared Desktop',
        '--json'
      ],
      {
        now: new Date('2026-04-13T10:20:00.000Z'),
        resolvePreparationOptionsImpl: () => ({
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory,
          files: {
            receiptPath: path.join(outputDirectory, 'virtualbox-vm-guest-preparation-receipt.json')
          }
        }),
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        runVBoxManageImpl,
        runPreparationImpl: () => ({
          authorityStatus: 'non-authoritative',
          preparationStatus: 'poisoned',
          files: {
            receiptPath: path.join(outputDirectory, 'virtualbox-vm-guest-preparation-receipt.json')
          },
          nonAuthoritativeReasons: ['guestcontrol-not-ready-before-timeout']
        })
      }
    ) as {
      authorityStatus: string;
      snapshotBaseline: {
        source: string;
        snapshotName: string;
      };
      actions: {
        poweroff: { status: string } | null;
        restore: { args: string[] };
      };
      nonAuthoritativeReasons: string[];
    };

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.snapshotBaseline).toEqual({
      source: 'restore',
      snapshotName: 'Prepared Desktop'
    });
    expect(receipt.actions.poweroff).toBeNull();
    expect(receipt.actions.restore.args).toEqual([
      'snapshot',
      'vi-history-suite-ubuntu-24.04.4',
      'restore',
      'Prepared Desktop'
    ]);
    expect(receipt.nonAuthoritativeReasons).toEqual(['guestcontrol-not-ready-before-timeout']);
  });
});
