import { afterEach, describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const hostInterop = require('../../scripts/vmwareHostInterop.js');

interface SpawnResult {
  status: number;
  stdout: string;
  stderr: string;
}

describe('vmwareHostInterop script', () => {
  afterEach(() => {
    delete process.env.VIHS_VMWARE_COMMAND;
  });

  it('exposes the mirrored VMware host-interop surface', () => {
    expect(Object.keys(hostInterop).sort()).toEqual(
      [
        'capturePrimaryMonitorScreenshot',
        'cleanupStaleVmwareHelpWindows',
        'enforceVmWindowToPrimaryFullscreen',
        'launchVmFrontend',
        'moveCursorToVmClientCenter',
        'moveWindowToPrimary',
        'parseJsonResult',
        'readHostWindowInfo',
        'resolvePowerShellCommand',
        'resolveVmwareVmCommand',
        'sendHostKeys',
        'spawnPowerShellScript'
      ].sort()
    );
  });

  it('honors the VIHS_VMWARE_COMMAND override for the VM frontend command', () => {
    process.env.VIHS_VMWARE_COMMAND = 'X:/vmware.exe';
    expect(hostInterop.resolveVmwareVmCommand()).toBe('X:/vmware.exe');
  });

  it('resolves the governed VMware Workstation frontend path when present', () => {
    const resolved = hostInterop.resolveVmwareVmCommand({
      existsSyncImpl: (candidatePath: string) =>
        candidatePath === '/mnt/c/Program Files (x86)/VMware/VMware Workstation/vmware.exe'
    });
    expect(resolved).toBe('/mnt/c/Program Files (x86)/VMware/VMware Workstation/vmware.exe');
  });

  it('fails closed when PowerShell is unavailable for host-side window detection', () => {
    expect(() =>
      hostInterop.readHostWindowInfo('attempt-vm', {
        spawnSyncImpl: (): SpawnResult => ({ status: 1, stdout: '', stderr: 'not found' })
      })
    ).toThrow(/PowerShell is unavailable/);
  });

  it('routes host window info through an injected implementation', () => {
    const result = hostInterop.readHostWindowInfo('attempt-vm', {
      readHostWindowInfoImpl: (title: string) => ({ Found: true, TitleLike: title })
    });
    expect(result).toEqual({ Found: true, TitleLike: 'attempt-vm' });
  });

  it('launches the VM frontend detached via an injected spawn', () => {
    let unrefCalled = false;
    const receipt = hostInterop.launchVmFrontend('vmware.exe', ['-X', 'vm.vmx'], 'start-vmware', {
      spawnImpl: () => ({ pid: 4242, unref: () => { unrefCalled = true; } })
    });
    expect(receipt.pid).toBe(4242);
    expect(receipt.detached).toBe(true);
    expect(unrefCalled).toBe(true);
  });
});
