import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  resolveProviderId,
  buildGuestContract,
  runVmGuestReadyFromZeroThinCore
} = require('../../scripts/runVmGuestReadyFromZeroThinCore.js');

interface FakeVm {
  providerId: string;
  vmName: string;
  vmxPath: string;
}

function makeFakeAdapter(overrides: Record<string, unknown> = {}) {
  const events: string[] = [];
  const vm: FakeVm = {
    providerId: 'vmware',
    vmName: 'vi-history-suite-ubuntu-24.04.4-vmware',
    vmxPath: '/mnt/d/VMware VMs/vihs/vihs.vmx'
  };
  const adapter = {
    createVm: async () => {
      events.push('createVm');
      return vm;
    },
    resolveGuestSshTarget: () => {
      events.push('resolveGuestSshTarget');
      return { host: '192.168.174.128', port: 22, user: 'vihs', vmxPath: vm.vmxPath };
    },
    destroyVm: async () => {
      events.push('destroyVm');
      return { destroyed: true };
    },
    ...overrides
  };
  return { adapter, events, vm };
}

const BASE_OPTIONS = {
  procedureKind: 'vmware-vm-guest-ready-from-zero',
  credentialsFile: '/run/secrets/vihs-guest-cred',
  createInput: { unattendedMode: 'install' }
};

describe('resolveProviderId', () => {
  it('selects vmware / virtualbox off the procedureKind prefix', () => {
    expect(resolveProviderId('vmware-vm-guest-ready-from-zero')).toBe('vmware');
    expect(resolveProviderId('virtualbox-vm-guest-ready-from-zero')).toBe('virtualbox');
  });

  it('fails closed on an unknown procedureKind', () => {
    expect(() => resolveProviderId('qemu-vm-guest-ready-from-zero')).toThrow(/Unsupported procedureKind/);
    expect(() => resolveProviderId('')).toThrow(/non-empty string/);
  });
});

describe('buildGuestContract', () => {
  it('maps {host,port,user} to {sshHost,sshPort,guestUser} plus vmName + credentialsFile', () => {
    const contract = buildGuestContract(
      { vmName: 'box' },
      { host: '10.1.2.3', port: 2222, user: 'actor' },
      '/tmp/cred'
    );
    expect(contract).toEqual({
      vmName: 'box',
      sshHost: '10.1.2.3',
      sshPort: 2222,
      guestUser: 'actor',
      credentialsFile: '/tmp/cred'
    });
  });
});

describe('runVmGuestReadyFromZeroThinCore', () => {
  it('runs the happy path: create -> resolve -> wait -> provision, retaining the ready lineage', async () => {
    const { adapter, events } = makeFakeAdapter();
    const contractsSeen: unknown[] = [];
    const receipt = await runVmGuestReadyFromZeroThinCore(
      {
        ...BASE_OPTIONS,
        provisionScripts: [{ localScript: 'install-open-vm-tools.sh' }]
      },
      {
        resolveAdapterImpl: () => adapter,
        waitForGuestReadyImpl: (contract: unknown) => {
          contractsSeen.push(contract);
          return { ready: true, attempts: 3, banner: 'LBA_GUEST_READY host Ubuntu 24.04.4' };
        },
        runGuestProvisionImpl: () => ({ ok: true, phase: 'run', status: 0, stdout: '', stderr: '' })
      }
    );

    expect(receipt.ready).toBe(true);
    expect(receipt.retained).toBe(true);
    expect(receipt.providerId).toBe('vmware');
    expect(receipt.contract).toEqual({
      vmName: 'vi-history-suite-ubuntu-24.04.4-vmware',
      sshHost: '192.168.174.128',
      sshPort: 22,
      guestUser: 'vihs',
      credentialsFile: '/run/secrets/vihs-guest-cred'
    });
    expect(receipt.provisionResults).toEqual([
      { localScript: 'install-open-vm-tools.sh', ok: true, phase: 'run', status: 0 }
    ]);
    expect(events).toEqual(['createVm', 'resolveGuestSshTarget']);
    // The contract handed to the SSH layer is the mapped one (no secret content, path only).
    expect(contractsSeen[0]).toMatchObject({ guestUser: 'vihs', credentialsFile: '/run/secrets/vihs-guest-cred' });
  });

  it('awaits the operator start-gate before creating the VM', async () => {
    const { adapter, events } = makeFakeAdapter();
    const order: string[] = [];
    await runVmGuestReadyFromZeroThinCore(BASE_OPTIONS, {
      resolveAdapterImpl: () => adapter,
      requestOperatorStartImpl: async () => {
        order.push('operator-start');
      },
      waitForGuestReadyImpl: () => {
        order.push('wait');
        return { ready: true, attempts: 1 };
      },
      runGuestProvisionImpl: () => ({ ok: true })
    });
    // createVm is the first adapter event; operator-start must precede it.
    expect(order[0]).toBe('operator-start');
    expect(events[0]).toBe('createVm');
  });

  it('destroys the poisoned lineage when the guest never becomes SSH-reachable', async () => {
    const { adapter, events } = makeFakeAdapter();
    await expect(
      runVmGuestReadyFromZeroThinCore(BASE_OPTIONS, {
        resolveAdapterImpl: () => adapter,
        waitForGuestReadyImpl: () => ({ ready: false, attempts: 80 }),
        runGuestProvisionImpl: () => ({ ok: true })
      })
    ).rejects.toMatchObject({
      receipt: { ready: false, phase: 'waitForGuestReady', destroyed: true, retained: false }
    });
    expect(events).toContain('destroyVm');
  });

  it('retains the VM on failure when retainOnFailure is set', async () => {
    const { adapter, events } = makeFakeAdapter();
    await expect(
      runVmGuestReadyFromZeroThinCore(
        { ...BASE_OPTIONS, retainOnFailure: true },
        {
          resolveAdapterImpl: () => adapter,
          waitForGuestReadyImpl: () => ({ ready: false, attempts: 5 }),
          runGuestProvisionImpl: () => ({ ok: true })
        }
      )
    ).rejects.toMatchObject({ receipt: { retained: true, destroyed: false } });
    expect(events).not.toContain('destroyVm');
  });

  it('destroys and fails at runGuestProvision when a provision script fails', async () => {
    const { adapter, events } = makeFakeAdapter();
    await expect(
      runVmGuestReadyFromZeroThinCore(
        { ...BASE_OPTIONS, provisionScripts: [{ localScript: 'install-labview.sh' }] },
        {
          resolveAdapterImpl: () => adapter,
          waitForGuestReadyImpl: () => ({ ready: true, attempts: 2 }),
          runGuestProvisionImpl: () => ({ ok: false, phase: 'run', status: 1 })
        }
      )
    ).rejects.toMatchObject({ receipt: { phase: 'runGuestProvision', destroyed: true } });
    expect(events).toContain('destroyVm');
  });

  it('destroys and fails at resolveGuestSshTarget when the target cannot be resolved', async () => {
    const { adapter, events } = makeFakeAdapter({
      resolveGuestSshTarget: () => {
        throw new Error('vmrun getGuestIPAddress returned no usable IPv4');
      }
    });
    await expect(
      runVmGuestReadyFromZeroThinCore(BASE_OPTIONS, {
        resolveAdapterImpl: () => adapter,
        waitForGuestReadyImpl: () => ({ ready: true, attempts: 1 }),
        runGuestProvisionImpl: () => ({ ok: true })
      })
    ).rejects.toMatchObject({ receipt: { phase: 'resolveGuestSshTarget', destroyed: true } });
    expect(events).toContain('destroyVm');
  });

  it('fails closed when the shared SSH-layer deps are missing', async () => {
    const { adapter } = makeFakeAdapter();
    await expect(
      runVmGuestReadyFromZeroThinCore(BASE_OPTIONS, { resolveAdapterImpl: () => adapter })
    ).rejects.toThrow(/requires waitForGuestReadyImpl \+ runGuestProvisionImpl/);
  });

  it('fails closed on a missing credentialsFile', async () => {
    const { adapter } = makeFakeAdapter();
    await expect(
      runVmGuestReadyFromZeroThinCore(
        { procedureKind: 'vmware-vm-guest-ready-from-zero' },
        {
          resolveAdapterImpl: () => adapter,
          waitForGuestReadyImpl: () => ({ ready: true }),
          runGuestProvisionImpl: () => ({ ok: true })
        }
      )
    ).rejects.toThrow(/credentialsFile/);
  });

  it('fails closed when the resolved adapter is missing a required method', async () => {
    await expect(
      runVmGuestReadyFromZeroThinCore(BASE_OPTIONS, {
        resolveAdapterImpl: () => ({ createVm: async () => ({}) }),
        waitForGuestReadyImpl: () => ({ ready: true }),
        runGuestProvisionImpl: () => ({ ok: true })
      })
    ).rejects.toThrow(/must expose createVm\/resolveGuestSshTarget\/destroyVm/);
  });
});
