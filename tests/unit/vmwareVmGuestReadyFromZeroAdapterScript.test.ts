import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  providerId,
  createVm,
  resolveGuestSshTarget,
  destroyVm
} = require('../../scripts/vmwareVmGuestReadyFromZeroAdapter.js');

describe('vmwareVmGuestReadyFromZeroAdapter', () => {
  it('exposes the vmware provider id and the three adapter methods', () => {
    expect(providerId).toBe('vmware');
    expect(typeof createVm).toBe('function');
    expect(typeof resolveGuestSshTarget).toBe('function');
    expect(typeof destroyVm).toBe('function');
  });

  it('createVm wraps runBootstrap and surfaces the vm handle', async () => {
    const vm = await createVm(
      { vmName: 'ignored-input' },
      {
        runBootstrapImpl: async () => ({
          options: { vmName: 'vi-history-suite-ubuntu-24.04.4-vmware' },
          result: {
            vmPaths: {
              basefolder: 'D:\\VMware VMs',
              vmDirectory: 'D:\\VMware VMs\\vihs',
              vmxPath: 'D:\\VMware VMs\\vihs\\vihs.vmx'
            }
          }
        })
      }
    );

    expect(vm).toMatchObject({
      providerId: 'vmware',
      vmName: 'vi-history-suite-ubuntu-24.04.4-vmware',
      vmxPath: 'D:\\VMware VMs\\vihs\\vihs.vmx',
      vmDirectory: 'D:\\VMware VMs\\vihs',
      basefolder: 'D:\\VMware VMs'
    });
  });

  it('createVm fails closed when the bootstrap surfaces no vmx path', async () => {
    await expect(
      createVm({}, { runBootstrapImpl: async () => ({ options: {}, result: { vmPaths: {} } }) })
    ).rejects.toThrow(/did not surface a vmx path/);
  });

  it('resolveGuestSshTarget delegates to resolveVmwareGuestSshTarget with the vm vmx path', () => {
    const calls: Array<{ vmxPath: string; options: unknown }> = [];
    const target = resolveGuestSshTarget(
      { vmxPath: '/mnt/d/VMware VMs/vihs/vihs.vmx' },
      {
        resolveVmwareGuestSshTargetImpl: (vmxPath: string, options: unknown) => {
          calls.push({ vmxPath, options });
          return { host: '192.168.174.128', port: 22, user: 'vihs', vmxPath };
        }
      }
    );

    expect(target).toEqual({
      host: '192.168.174.128',
      port: 22,
      user: 'vihs',
      vmxPath: '/mnt/d/VMware VMs/vihs/vihs.vmx'
    });
    expect(calls[0].vmxPath).toBe('/mnt/d/VMware VMs/vihs/vihs.vmx');
  });

  it('resolveGuestSshTarget fails closed on a vm without a vmx path', () => {
    expect(() => resolveGuestSshTarget({}, {})).toThrow(/non-empty vmxPath/);
  });

  it('destroyVm stops (hard) then deletes the VM and reports destroyed', () => {
    const calls: Array<{ command: string; args: string[] }> = [];
    const result = destroyVm(
      { vmxPath: '/mnt/d/VMware VMs/vihs/vihs.vmx' },
      {
        resolveVmrunCommandImpl: () => 'vmrun',
        spawnSyncImpl: (command: string, args: string[]) => {
          calls.push({ command, args });
          return { status: 0, stdout: '', stderr: '' };
        }
      }
    );

    expect(result).toMatchObject({ providerId: 'vmware', destroyed: true });
    expect(calls[0].args).toEqual(['-T', 'ws', 'stop', '/mnt/d/VMware VMs/vihs/vihs.vmx', 'hard']);
    expect(calls[1].args).toEqual(['-T', 'ws', 'deleteVM', '/mnt/d/VMware VMs/vihs/vihs.vmx']);
  });

  it('destroyVm tolerates a non-zero stop (already off) but still deletes', () => {
    const calls: Array<string[]> = [];
    const result = destroyVm(
      { vmxPath: '/tmp/x.vmx' },
      {
        resolveVmrunCommandImpl: () => 'vmrun',
        spawnSyncImpl: (_command: string, args: string[]) => {
          calls.push(args);
          if (args[2] === 'stop') {
            return { status: 255, stdout: '', stderr: 'Error: The virtual machine is not powered on' };
          }
          return { status: 0, stdout: '', stderr: '' };
        }
      }
    );

    expect(result.destroyed).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it('destroyVm fails closed when vmrun is unavailable', () => {
    expect(() => destroyVm({ vmxPath: '/tmp/x.vmx' }, { resolveVmrunCommandImpl: () => null })).toThrow(
      /vmrun is unavailable/
    );
  });

  it('destroyVm fails closed when deleteVM exits non-zero (surfacing stderr)', () => {
    expect(() =>
      destroyVm(
        { vmxPath: '/tmp/x.vmx' },
        {
          resolveVmrunCommandImpl: () => 'vmrun',
          spawnSyncImpl: (_command: string, args: string[]) =>
            args[2] === 'deleteVM'
              ? { status: 1, stdout: '', stderr: 'Error: VM is busy' }
              : { status: 0, stdout: '', stderr: '' }
        }
      )
    ).toThrow(/deleteVM failed.*VM is busy/);
  });
});
