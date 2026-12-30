import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  GovernedProfiles,
  readVmxSharedFolderHostPath,
  parseArgs,
  resolveEffectiveOptions,
  resolveIsoSurface,
  resolveVmwareGuestSshTarget,
  runBootstrap
} = require('../../scripts/runInstalledRuntimeVmwareVmBootstrap.js');

const PINNED_ISO_SHA = '3a4c9877b483ab46d7c3fbe165a0db275e1ae3cfe56a5657e5a47c2f99a99d1e';

interface SpawnResult {
  status: number;
  stdout: string;
  stderr: string;
}

describe('runInstalledRuntimeVmwareVmBootstrap script', () => {
  it('prefers D over C for the governed basefolder and resolves the canonical ISO surface', async () => {
    const options = resolveEffectiveOptions(parseArgs([]), {
      existsSyncImpl: (candidatePath: string) =>
        candidatePath === '/mnt/d/VMware VMs' ||
        candidatePath === '/mnt/c/VMware VMs' ||
        candidatePath === '/mnt/c/ubuntu-24.04.4-desktop-amd64.iso'
    });

    expect(GovernedProfiles['ubuntu-24.04-lts-desktop-amd64'].basefolderCandidates).toEqual([
      'D:\\VMware VMs',
      'C:\\VMware VMs'
    ]);
    expect(options.basefolder).toBe('D:\\VMware VMs');
    expect(options.sharedFolderWindowsPath).toBe('D:\\vm\\shared');

    const isoSurface = await resolveIsoSurface(options, {
      existsSyncImpl: (candidatePath: string) => candidatePath === '/mnt/c/ubuntu-24.04.4-desktop-amd64.iso',
      hashFileImpl: async () => PINNED_ISO_SHA
    });

    expect(isoSurface.exists).toBe(true);
    expect(isoSurface.resolvedPath).toBe('/mnt/c/ubuntu-24.04.4-desktop-amd64.iso');
    expect(isoSurface.actualSha256).toBe(PINNED_ISO_SHA);
  });

  it('puts the basefolder and the shared folder on C: for a C:-only host', () => {
    const options = resolveEffectiveOptions(parseArgs([]), {
      existsSyncImpl: (candidatePath: string) => candidatePath === '/mnt/c/VMware VMs'
    });

    expect(options.basefolder).toBe('C:\\VMware VMs');
    expect(options.sharedFolderWindowsPath).toBe('C:\\vm\\shared');
  });

  it('writes a governed .vmx, creates the VMDK, and builds a cidata seed ISO for unattended dry-run (without starting the VM)', async () => {
    const commandLog: Array<{ command: string; args: string[] }> = [];
    const writes: Record<string, string> = {};
    const options = parseArgs(['--vm-name', 'attempt-vm', '--unattended-dry-run', '--user-password', 'secret']);

    const receipt = await runBootstrap(options, {
      saltImpl: () => 'testsalt',
      existsSyncImpl: (candidatePath: string) =>
        candidatePath === '/mnt/d/VMware VMs' ||
        candidatePath === '/mnt/c/ubuntu-24.04.4-desktop-amd64.iso' ||
        candidatePath === '/mnt/d/vm/shared',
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
    expect(receipt.result.actions).toContain('Attached governed shared folder D:\\vm\\shared.');
    expect(
      commandLog.some(
        (entry) => entry.args.includes('addSharedFolder') && entry.args.includes('D:\\vm\\shared')
      )
    ).toBe(true);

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
    expect(vmx).toContain('sata0:0.fileName = "C:\\ubuntu-24.04.4-desktop-amd64.iso"');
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

    // NOPASSWD sudo baked for the automation user so the shared runGuestProvision (sudo -n) works out
    // of the box on a real guest (LINUX real-boot cross-plane finding).
    expect(userData).toContain("echo 'actor ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/90-actor-nopasswd");
    expect(userData).toContain('visudo -cf /etc/sudoers.d/90-actor-nopasswd');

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
        candidatePath === '/mnt/d/VMware VMs' || candidatePath === '/mnt/c/ubuntu-24.04.4-desktop-amd64.iso',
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
          candidatePath === '/mnt/d/VMware VMs' || candidatePath === '/mnt/c/ubuntu-24.04.4-desktop-amd64.iso',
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

describe('resolveVmwareGuestSshTarget', () => {
  it('resolves the {host,port,user} SSH target from vmrun getGuestIPAddress with -wait by default', () => {
    const calls: Array<{ command: string; args: string[] }> = [];
    const target = resolveVmwareGuestSshTarget(
      '/mnt/d/VMware VMs/vihs/vihs.vmx',
      {},
      {
        resolveVmrunCommandImpl: () => 'vmrun',
        spawnSyncImpl: (command: string, args: string[]) => {
          calls.push({ command, args });
          return { status: 0, stdout: '192.168.174.128\n', stderr: '' };
        }
      }
    );

    expect(target).toEqual({
      host: '192.168.174.128',
      port: 22,
      user: 'actor',
      vmxPath: '/mnt/d/VMware VMs/vihs/vihs.vmx'
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].command).toBe('vmrun');
    expect(calls[0].args).toEqual([
      '-T',
      'ws',
      'getGuestIPAddress',
      '/mnt/d/VMware VMs/vihs/vihs.vmx',
      '-wait'
    ]);
  });

  it('honors user/port overrides and omits -wait when waitForIp is false', () => {
    const calls: Array<{ command: string; args: string[] }> = [];
    const target = resolveVmwareGuestSshTarget(
      '/tmp/x.vmx',
      { user: 'reviewer', port: 2200, waitForIp: false },
      {
        resolveVmrunCommandImpl: () => 'vmrun',
        spawnSyncImpl: (command: string, args: string[]) => {
          calls.push({ command, args });
          return { status: 0, stdout: '10.20.30.40', stderr: '' };
        }
      }
    );

    expect(target).toEqual({ host: '10.20.30.40', port: 2200, user: 'reviewer', vmxPath: '/tmp/x.vmx' });
    expect(calls[0].args).not.toContain('-wait');
  });

  it('fails closed when vmrun is unavailable', () => {
    expect(() =>
      resolveVmwareGuestSshTarget('/tmp/x.vmx', {}, { resolveVmrunCommandImpl: () => null })
    ).toThrow(/vmrun is unavailable/);
  });

  it('fails closed when vmrun getGuestIPAddress exits non-zero (surfacing stderr)', () => {
    expect(() =>
      resolveVmwareGuestSshTarget(
        '/tmp/x.vmx',
        {},
        {
          resolveVmrunCommandImpl: () => 'vmrun',
          spawnSyncImpl: () => ({
            status: 1,
            stdout: '',
            stderr: 'Error: The VMware Tools are not running'
          })
        }
      )
    ).toThrow(/getGuestIPAddress failed.*VMware Tools are not running/);
  });

  it('fails closed when getGuestIPAddress returns no usable IPv4', () => {
    for (const bogus of ['0.0.0.0', '', 'Error: timed out', '999.1.1.1']) {
      expect(() =>
        resolveVmwareGuestSshTarget(
          '/tmp/x.vmx',
          {},
          {
            resolveVmrunCommandImpl: () => 'vmrun',
            spawnSyncImpl: () => ({ status: 0, stdout: bogus, stderr: '' })
          }
        )
      ).toThrow(/no usable IPv4/);
    }
  });

  it('fails closed on an empty vmx path', () => {
    expect(() => resolveVmwareGuestSshTarget('   ', {}, {})).toThrow(/non-empty vmx path/);
  });

  describe('when the governed shared folder already exists', () => {
    async function reconcile(existingVmx: string) {
      return runBootstrap(parseArgs(['--vm-name', 'attempt-vm']), {
        existsSyncImpl: (candidatePath: string) =>
          candidatePath === '/mnt/d/VMware VMs' ||
          candidatePath === '/mnt/c/ubuntu-24.04.4-desktop-amd64.iso' ||
          candidatePath === '/mnt/d/vm/shared',
        mkdirSyncImpl: () => {},
        writeFileSyncImpl: () => {},
        readFileSyncImpl: () => existingVmx,
        hashFileImpl: async () => PINNED_ISO_SHA,
        spawnSyncImpl: (_command: string, args: string[]): SpawnResult => {
          if (args.includes('addSharedFolder')) {
            return { status: 1, stdout: 'Error: A shared folder with this name already exists', stderr: '' };
          }
          return { status: 0, stdout: '', stderr: '' };
        }
      });
    }

    it('reads the existing host path from the .vmx shared-folder entry', () => {
      expect(
        readVmxSharedFolderHostPath(
          [
            'sharedFolder0.guestName = "other"',
            'sharedFolder0.hostPath = "C:\\other"',
            'sharedFolder1.hostPath = "D:\\vm\\shared"',
            'sharedFolder1.guestName = "shared"'
          ].join('\n'),
          'shared'
        )
      ).toBe('D:\\vm\\shared');
      expect(readVmxSharedFolderHostPath('displayName = "attempt-vm"', 'shared')).toBeNull();
    });

    it('reconciles when the existing mapping is the derived shared folder', async () => {
      const receipt = await reconcile(
        'sharedFolder0.guestName = "shared"\nsharedFolder0.hostPath = "d:\\vm\\shared"'
      );

      expect(receipt.result.actions).toContain('Reconciled governed shared folder D:\\vm\\shared.');
    });

    it('fails closed when the existing mapping points elsewhere or cannot be read', async () => {
      await expect(
        reconcile('sharedFolder0.guestName = "shared"\nsharedFolder0.hostPath = "C:\\elsewhere"')
      ).rejects.toThrow('maps to C:\\elsewhere, not D:\\vm\\shared.');
      await expect(reconcile('displayName = "attempt-vm"')).rejects.toThrow(
        'maps to no readable host path, not D:\\vm\\shared.'
      );
    });
  });
});
