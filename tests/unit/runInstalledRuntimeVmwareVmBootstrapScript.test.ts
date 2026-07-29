import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseArgs,
  resolveEffectiveOptions,
  resolveIsoSurface,
  runBootstrap
} = require('../../scripts/runInstalledRuntimeVmwareVmBootstrap.js');

const PINNED_ISO_SHA = '3a4c9877b483ab46d7c3fbe165a0db275e1ae3cfe56a5657e5a47c2f99a99d1e';

interface SpawnResult {
  status: number;
  stdout: string;
  stderr: string;
}

describe('runInstalledRuntimeVmwareVmBootstrap script', () => {
  it('prefers D over E for the governed basefolder and resolves the canonical ISO surface', async () => {
    const options = resolveEffectiveOptions(parseArgs([]), {
      existsSyncImpl: (candidatePath: string) =>
        candidatePath === '/mnt/d/VMware VMs' || candidatePath === '/mnt/d/ubuntu-24.04.4-desktop-amd64.iso'
    });

    expect(options.basefolder).toBe('D:\\VMware VMs');

    const isoSurface = await resolveIsoSurface(options, {
      existsSyncImpl: (candidatePath: string) => candidatePath === '/mnt/d/ubuntu-24.04.4-desktop-amd64.iso',
      hashFileImpl: async () => PINNED_ISO_SHA
    });

    expect(isoSurface.exists).toBe(true);
    expect(isoSurface.resolvedPath).toBe('/mnt/d/ubuntu-24.04.4-desktop-amd64.iso');
    expect(isoSurface.actualSha256).toBe(PINNED_ISO_SHA);
  });

  it('writes a governed .vmx, creates the VMDK, and builds a cidata seed ISO for unattended dry-run (without starting the VM)', async () => {
    const commandLog: Array<{ command: string; args: string[] }> = [];
    const writes: Record<string, string> = {};
    const options = parseArgs(['--vm-name', 'attempt-vm', '--unattended-dry-run', '--user-password', 'secret']);

    const receipt = await runBootstrap(options, {
      saltImpl: () => 'testsalt',
      existsSyncImpl: (candidatePath: string) =>
        candidatePath === '/mnt/d/VMware VMs' ||
        candidatePath === '/mnt/d/ubuntu-24.04.4-desktop-amd64.iso' ||
        candidatePath === '/mnt/e/vm/shared',
      mkdirSyncImpl: () => {},
      writeFileSyncImpl: (target: string, content: string) => {
        writes[target] = content;
      },
      hashFileImpl: async () => PINNED_ISO_SHA,
      spawnSyncImpl: (command: string, args: string[]): SpawnResult => {
        if (command === 'openssl') {
          commandLog.push({ command, args });
          return { status: 0, stdout: '$6$testsalt$hashedvalue0123456789', stderr: '' };
        }
        if (command === 'xorriso') {
          commandLog.push({ command, args });
          return { status: 0, stdout: 'xorriso 1.5.4', stderr: '' };
        }
        if (command === 'genisoimage') {
          return { status: 1, stdout: '', stderr: 'not found' };
        }
        // vmrun resolution probe: -T ws list
        if (args[0] === '-T' && args.includes('list')) {
          return { status: 0, stdout: '', stderr: '' };
        }
        commandLog.push({ command, args });
        return { status: 0, stdout: '', stderr: '' };
      }
    });

    expect(receipt.options.vmName).toBe('attempt-vm');
    expect(receipt.result.basefolder).toBe('D:\\VMware VMs');
    expect(receipt.result.vmPaths.diskPath).toBe('D:\\VMware VMs\\attempt-vm\\disk.vmdk');
    expect(receipt.result.vmPaths.vmxPath).toBe('D:\\VMware VMs\\attempt-vm\\attempt-vm.vmx');
    expect(receipt.result.actions).toContain('Created governed VMDK at D:\\VMware VMs\\attempt-vm\\disk.vmdk.');

    // VMDK created via vmware-vdiskmanager -c growable lsilogic.
    expect(
      commandLog.some((entry) => entry.args[0] === '-c' && entry.args.includes('lsilogic') && entry.args.includes('81920MB'))
    ).toBe(true);

    // Governed .vmx written with the mapped settings + attached ISO + cidata seed on the second cdrom.
    const vmx = writes['/mnt/d/VMware VMs/attempt-vm/attempt-vm.vmx'];
    expect(vmx).toBeDefined();
    expect(vmx).toContain('guestOS = "ubuntu-64"');
    expect(vmx).toContain('memsize = "12288"');
    expect(vmx).toContain('ethernet0.connectionType = "nat"');
    expect(vmx).toContain('sata0:0.fileName = "D:\\ubuntu-24.04.4-desktop-amd64.iso"');
    expect(vmx).toContain('sata0:1.fileName = "D:\\VMware VMs\\attempt-vm\\seed-cidata.iso"');

    // Cidata seed built with xorriso and open-vm-tools baked into the autoinstall user-data.
    expect(receipt.result.unattendedResult.isoBuilder).toBe('xorriso');
    expect(commandLog.some((entry) => entry.command === 'openssl')).toBe(true);
    expect(
      commandLog.some((entry) => entry.command === 'xorriso' && entry.args.includes('cidata'))
    ).toBe(true);
    const userData = writes[Object.keys(writes).find((k) => k.endsWith('user-data')) as string];
    expect(userData).toContain('open-vm-tools');
    expect(userData).toContain('$6$testsalt$hashedvalue0123456789');

    // Dry-run must NOT boot the VM.
    expect(commandLog.some((entry) => entry.args.includes('start'))).toBe(false);
    expect(receipt.result.finalVmInfo.guestOS).toBe('ubuntu-64');
  });

  it('starts the VM headless for unattended install with a password file', async () => {
    const commandLog: Array<{ command: string; args: string[] }> = [];
    const options = parseArgs([
      '--vm-name',
      'attempt-vm',
      '--unattended-install',
      '--user-password-file',
      '/mnt/c/secret.txt',
      '--no-install-additions'
    ]);

    const receipt = await runBootstrap(options, {
      saltImpl: () => 'testsalt',
      existsSyncImpl: (candidatePath: string) =>
        candidatePath === '/mnt/d/VMware VMs' || candidatePath === '/mnt/d/ubuntu-24.04.4-desktop-amd64.iso',
      mkdirSyncImpl: () => {},
      writeFileSyncImpl: () => {},
      readFileSyncImpl: () => 'filepassword\n',
      hashFileImpl: async () => PINNED_ISO_SHA,
      spawnSyncImpl: (command: string, args: string[]): SpawnResult => {
        if (command === 'openssl') {
          return { status: 0, stdout: '$6$testsalt$filehash0123456789', stderr: '' };
        }
        if (command === 'xorriso') {
          return { status: 0, stdout: 'xorriso 1.5.4', stderr: '' };
        }
        if (args[0] === '-T' && args.includes('list')) {
          return { status: 0, stdout: '', stderr: '' };
        }
        commandLog.push({ command, args });
        return { status: 0, stdout: '', stderr: '' };
      }
    });

    expect(receipt.result.unattendedMode).toBe('install');
    // open-vm-tools opted out, so the autoinstall user-data omits the packages list.
    expect(receipt.result.unattendedResult).toBeDefined();
    // VM booted headless via vmrun start ... nogui.
    expect(
      commandLog.some((entry) => entry.args.includes('start') && entry.args.includes('nogui'))
    ).toBe(true);
  });

  it('rejects unattended modes without an explicit password input', () => {
    expect(() => parseArgs(['--unattended-install'])).toThrow(
      'Unattended dry-run/install requires --user-password or --user-password-file.'
    );
  });

  it('fails closed when vmrun is unavailable', async () => {
    await expect(
      runBootstrap(parseArgs([]), {
        existsSyncImpl: () => true,
        hashFileImpl: async () => PINNED_ISO_SHA,
        spawnSyncImpl: (): SpawnResult => ({ status: 1, stdout: '', stderr: 'not found' })
      })
    ).rejects.toThrow('vmrun is unavailable.');
  });

  it('fails closed on a governed ISO SHA-256 mismatch', async () => {
    await expect(
      runBootstrap(parseArgs([]), {
        existsSyncImpl: (candidatePath: string) =>
          candidatePath === '/mnt/d/VMware VMs' || candidatePath === '/mnt/d/ubuntu-24.04.4-desktop-amd64.iso',
        hashFileImpl: async () => 'deadbeef',
        spawnSyncImpl: (command: string, args: string[]): SpawnResult => {
          if (args[0] === '-T' && args.includes('list')) {
            return { status: 0, stdout: '', stderr: '' };
          }
          return { status: 0, stdout: '', stderr: '' };
        }
      })
    ).rejects.toThrow(/Governed ISO SHA-256 mismatch/);
  });
});
