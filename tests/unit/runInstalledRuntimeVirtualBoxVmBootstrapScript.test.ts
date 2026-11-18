import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  GovernedProfiles,
  parseArgs,
  resolveEffectiveOptions,
  resolveIsoSurface,
  resolveSharedFolderWindowsPath,
  runBootstrap
} = require('../../scripts/runInstalledRuntimeVirtualBoxVmBootstrap.js');

describe('runInstalledRuntimeVirtualBoxVmBootstrap script', () => {
  it('prefers D over C for the governed basefolder and resolves the canonical ISO surface', async () => {
    const options = resolveEffectiveOptions(parseArgs([]), {
      existsSyncImpl: (candidatePath: string) =>
        candidatePath === '/mnt/d/VirtualBox VMs' ||
        candidatePath === '/mnt/c/VirtualBox VMs' ||
        candidatePath === '/mnt/d/ubuntu-24.04.4-desktop-amd64.iso'
    });

    expect(GovernedProfiles['ubuntu-24.04-lts-desktop-amd64'].basefolderCandidates).toEqual([
      'D:\\VirtualBox VMs',
      'C:\\VirtualBox VMs'
    ]);
    expect(options.basefolder).toBe('D:\\VirtualBox VMs');
    expect(options.sharedFolderWindowsPath).toBe('D:\\vm\\shared');

    const isoSurface = await resolveIsoSurface(options, {
      existsSyncImpl: (candidatePath: string) => candidatePath === '/mnt/d/ubuntu-24.04.4-desktop-amd64.iso',
      hashFileImpl: async () => '3a4c9877b483ab46d7c3fbe165a0db275e1ae3cfe56a5657e5a47c2f99a99d1e'
    });

    expect(isoSurface.exists).toBe(true);
    expect(isoSurface.resolvedPath).toBe('/mnt/d/ubuntu-24.04.4-desktop-amd64.iso');
    expect(isoSurface.actualSha256).toBe(
      '3a4c9877b483ab46d7c3fbe165a0db275e1ae3cfe56a5657e5a47c2f99a99d1e'
    );
  });

  it('puts the basefolder and the shared folder on C: for a C:-only host', () => {
    const options = resolveEffectiveOptions(parseArgs([]), {
      existsSyncImpl: (candidatePath: string) => candidatePath === '/mnt/c/VirtualBox VMs'
    });

    expect(options.basefolder).toBe('C:\\VirtualBox VMs');
    expect(options.sharedFolderWindowsPath).toBe('C:\\vm\\shared');
  });

  it('derives the shared folder drive from an explicit basefolder', () => {
    const options = resolveEffectiveOptions(parseArgs(['--basefolder', 'F:\\VMs']), {
      existsSyncImpl: () => false
    });

    expect(options.basefolder).toBe('F:\\VMs');
    expect(options.sharedFolderWindowsPath).toBe('F:\\vm\\shared');
  });

  it('derives the shared folder from the first existing basefolder candidate when none is chosen', () => {
    const profile = GovernedProfiles['ubuntu-24.04-lts-desktop-amd64'];

    expect(
      resolveSharedFolderWindowsPath(profile, null, {
        existsSyncImpl: (candidatePath: string) =>
          candidatePath === '/mnt/d/VirtualBox VMs' || candidatePath === '/mnt/c/VirtualBox VMs'
      })
    ).toBe('D:\\vm\\shared');
    expect(
      resolveSharedFolderWindowsPath(profile, null, {
        existsSyncImpl: (candidatePath: string) => candidatePath === '/mnt/c/VirtualBox VMs'
      })
    ).toBe('C:\\vm\\shared');
  });

  it('creates a governed VM shell, attaches the pinned ISO, and requests Guest Additions by default for unattended dry-run', async () => {
    const commandLog: Array<string[]> = [];
    const options = parseArgs(['--vm-name', 'attempt-vm', '--unattended-dry-run', '--user-password', 'secret']);

    const receipt = await runBootstrap(options, {
      existsSyncImpl: (candidatePath: string) =>
        candidatePath === '/mnt/d/VirtualBox VMs' ||
        candidatePath === '/mnt/d/ubuntu-24.04.4-desktop-amd64.iso' ||
        candidatePath === '/mnt/d/vm/shared',
      mkdirSyncImpl: () => {},
      hashFileImpl: async () => '3a4c9877b483ab46d7c3fbe165a0db275e1ae3cfe56a5657e5a47c2f99a99d1e',
      spawnSyncImpl: (command: string, args: string[]) => {
        if (args.length === 1 && args[0] === '-v') {
          return { status: 0, stdout: '7.1.0', stderr: '' };
        }
        commandLog.push(args);
        if (args[0] === 'showvminfo' && commandLog.filter((entry) => entry[0] === 'showvminfo').length === 1) {
          return { status: 1, stdout: '', stderr: 'Could not find a registered machine named attempt-vm' };
        }
        if (args[0] === 'showvminfo') {
          return {
            status: 0,
            stdout: [
              'name="attempt-vm"',
              'memory="12288"',
              'cpus="6"',
              'graphicscontroller="vmsvga"',
              '"SATA-1-0"="D:\\ubuntu-24.04.4-desktop-amd64.iso"'
            ].join('\n'),
            stderr: ''
          };
        }
        return { status: 0, stdout: '', stderr: '' };
      }
    });

    expect(receipt.options.vmName).toBe('attempt-vm');
    expect(receipt.result.basefolder).toBe('D:\\VirtualBox VMs');
    expect(receipt.result.vmPaths.diskPath).toBe(
      'D:\\VirtualBox VMs\\attempt-vm\\disk.vdi'
    );
    expect(receipt.result.actions).toContain('Created VM attempt-vm in D:\\VirtualBox VMs.');
    expect(receipt.result.actions).toContain('Attached governed shared folder D:\\vm\\shared.');
    expect(commandLog).toContainEqual([
      'sharedfolder',
      'add',
      'attempt-vm',
      '--name',
      'shared',
      '--hostpath',
      'D:\\vm\\shared',
      '--automount'
    ]);
    expect(commandLog.some((entry) => entry[0] === 'createvm')).toBe(true);
    expect(
      commandLog.some(
        (entry) =>
          entry[0] === 'storageattach' &&
          entry.includes('--medium') &&
          entry.includes('D:\\ubuntu-24.04.4-desktop-amd64.iso')
      )
    ).toBe(true);
    const unattendedArgs = commandLog.find(
      (entry) => entry[0] === 'unattended' && entry[1] === 'install'
    );
    expect(unattendedArgs).toBeDefined();
    expect(unattendedArgs).toContain('--dry-run');
    expect(unattendedArgs).toContain('--install-additions');
    expect(unattendedArgs).not.toContain('--no-install-additions');
    expect(unattendedArgs).toContain('--user-password=secret');
  });

  it('uses the explicit no-additions opt-out for unattended install with a password file', async () => {
    const commandLog: Array<string[]> = [];
    const options = parseArgs([
      '--vm-name',
      'attempt-vm',
      '--unattended-install',
      '--user-password-file',
      '/mnt/c/secret.txt',
      '--no-install-additions'
    ]);

    await runBootstrap(options, {
      existsSyncImpl: (candidatePath: string) =>
        candidatePath === '/mnt/d/VirtualBox VMs' ||
        candidatePath === '/mnt/d/ubuntu-24.04.4-desktop-amd64.iso',
      mkdirSyncImpl: () => {},
      hashFileImpl: async () => '3a4c9877b483ab46d7c3fbe165a0db275e1ae3cfe56a5657e5a47c2f99a99d1e',
      spawnSyncImpl: (command: string, args: string[]) => {
        if (command === 'wslpath') {
          return { status: 0, stdout: 'C:\\secret.txt\n', stderr: '' };
        }
        if (args.length === 1 && args[0] === '-v') {
          return { status: 0, stdout: '7.1.0', stderr: '' };
        }
        commandLog.push(args);
        if (args[0] === 'showvminfo') {
          return { status: 0, stdout: 'name="attempt-vm"', stderr: '' };
        }
        return { status: 0, stdout: '', stderr: '' };
      }
    });

    const unattendedArgs = commandLog.find(
      (entry) => entry[0] === 'unattended' && entry[1] === 'install'
    );
    expect(unattendedArgs).toBeDefined();
    expect(unattendedArgs).toContain('--no-install-additions');
    expect(unattendedArgs).not.toContain('--install-additions');
    expect(unattendedArgs).toContain('--user-password-file=C:\\secret.txt');
  });

  it('rejects unattended modes without an explicit password input', () => {
    expect(() => parseArgs(['--unattended-install'])).toThrow(
      'Unattended dry-run/install requires --user-password or --user-password-file.'
    );
  });

  describe('when the governed shared folder already exists', () => {
    function reconcile(existingMapping: string | null) {
      return runBootstrap(parseArgs(['--vm-name', 'attempt-vm']), {
        existsSyncImpl: (candidatePath: string) =>
          candidatePath === '/mnt/d/VirtualBox VMs' ||
          candidatePath === '/mnt/d/ubuntu-24.04.4-desktop-amd64.iso' ||
          candidatePath === '/mnt/d/vm/shared',
        mkdirSyncImpl: () => {},
        hashFileImpl: async () => '3a4c9877b483ab46d7c3fbe165a0db275e1ae3cfe56a5657e5a47c2f99a99d1e',
        spawnSyncImpl: (_command: string, args: string[]) => {
          if (args.length === 1 && args[0] === '-v') {
            return { status: 0, stdout: '7.1.0', stderr: '' };
          }
          if (args[0] === 'sharedfolder') {
            return {
              status: 1,
              stdout: '',
              stderr: "VBoxManage: error: Shared folder named 'shared' already exists"
            };
          }
          if (args[0] === 'showvminfo') {
            const mapping =
              existingMapping === null
                ? []
                : ['SharedFolderNameMachineMapping1="shared"', `SharedFolderPathMachineMapping1="${existingMapping}"`];
            return { status: 0, stdout: ['name="attempt-vm"', ...mapping].join('\n'), stderr: '' };
          }
          return { status: 0, stdout: '', stderr: '' };
        }
      });
    }

    it('reconciles when the existing mapping is the derived shared folder', async () => {
      const receipt = await reconcile('D:\\\\vm\\\\shared\\\\');

      expect(receipt.result.actions).toContain('Reconciled governed shared folder D:\\vm\\shared.');
    });

    it('fails closed when the existing mapping points elsewhere or cannot be read', async () => {
      await expect(reconcile('C:\\\\elsewhere\\\\shared')).rejects.toThrow(
        'Governed shared folder shared on attempt-vm maps to C:\\elsewhere\\shared, not D:\\vm\\shared.'
      );
      await expect(reconcile(null)).rejects.toThrow(
        'Governed shared folder shared on attempt-vm maps to no readable host path, not D:\\vm\\shared.'
      );
    });
  });
});
