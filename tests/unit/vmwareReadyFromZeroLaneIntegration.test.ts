import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultViHistorySuiteVmwareVmGuestReadyFromZeroProcedureProfilePath
} = require('../../scripts/loadProcedureProfile.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  runVmwareVmGuestReadyFromZeroLane
} = require('../../scripts/runVmwareVmGuestReadyFromZeroLane.js');

// Integration: drive the REAL shipped vmware-vm-guest-ready-from-zero.procedure-profile.json through the
// REAL lane + REAL thin core, faking ONLY the provider adapter (no vmrun/bootstrap), the SSH layer, and
// the review-capture engines. The other unit tests inject a fake profile; this one proves the actual
// profile file drives the real orchestration end-to-end (procedureKind, operator start-gate, and the
// guestPasswordFile -> contract.credentialsFile default all flow correctly).
describe('vmware ready-from-zero lane integration (real profile -> real lane -> real core)', () => {
  const guestPasswordFile = '/run/mprr-test/vihs-linux-vm-rebuild-password.txt';

  beforeEach(() => {
    vi.stubEnv('MPRR_GUEST_PASSWORD_FILE', guestPasswordFile);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('loads the shipped vmware profile and runs the full lane spine', async () => {
    const events: string[] = [];
    const fakeAdapter = {
      createVm: async () => ({
        providerId: 'vmware',
        vmName: 'vi-history-suite-ubuntu-24.04.4-vmware',
        vmxPath: 'D:\\VMware VMs\\vihs\\vihs.vmx'
      }),
      resolveGuestSshTarget: () => ({ host: '192.168.174.128', port: 22, user: 'vihs' }),
      destroyVm: async () => ({ destroyed: true })
    };

    const receipt = await runVmwareVmGuestReadyFromZeroLane(
      { procedureProfilePath: defaultViHistorySuiteVmwareVmGuestReadyFromZeroProcedureProfilePath },
      {
        // real loadProcedureProfile (default) + real runVmGuestReadyFromZeroThinCore (default)
        requestOperatorStartImpl: async () => {
          events.push('operatorStartGate');
        },
        startReviewCaptureImpl: async () => {
          events.push('startReviewCapture');
          return { sessionId: 'rc' };
        },
        stopReviewCaptureImpl: async () => {
          events.push('stopReviewCapture');
        },
        cleanupHostSurfaceImpl: async () => {
          events.push('cleanupHostSurface');
        },
        // Passed through to the real core so no real vmrun/bootstrap runs.
        resolveAdapterImpl: () => fakeAdapter,
        waitForGuestReadyImpl: () => ({ ready: true, attempts: 1, banner: 'LBA_GUEST_READY' }),
        runGuestProvisionImpl: () => ({ ok: true, phase: 'run', status: 0 })
      }
    );

    expect(receipt.ready).toBe(true);
    expect(receipt.procedureKind).toBe('vmware-vm-guest-ready-from-zero');
    expect(receipt.coreReceipt.providerId).toBe('vmware');
    // The real profile's ${MPRR_GUEST_PASSWORD_FILE} default flows into the shared contract's credentialsFile.
    expect(receipt.coreReceipt.contract.credentialsFile).toBe(guestPasswordFile);
    expect(receipt.coreReceipt.contract.guestUser).toBe('vihs');
    expect(receipt.coreReceipt.contract.sshHost).toBe('192.168.174.128');
    // The real profile requires an operator start gate; the lane must run it first, then the bracket.
    expect(events).toEqual([
      'operatorStartGate',
      'startReviewCapture',
      'stopReviewCapture',
      'cleanupHostSurface'
    ]);
  });

  it('on an unreachable guest: real core destroys the poisoned lineage AND the real lane stop-seals', async () => {
    const events: string[] = [];
    let destroyCalled = false;
    const fakeAdapter = {
      createVm: async () => ({
        providerId: 'vmware',
        vmName: 'vi-history-suite-ubuntu-24.04.4-vmware',
        vmxPath: 'D:\\VMware VMs\\vihs\\vihs.vmx'
      }),
      resolveGuestSshTarget: () => ({ host: '192.168.174.128', port: 22, user: 'vihs' }),
      destroyVm: async () => {
        destroyCalled = true;
        return { destroyed: true };
      }
    };

    await expect(
      runVmwareVmGuestReadyFromZeroLane(
        { procedureProfilePath: defaultViHistorySuiteVmwareVmGuestReadyFromZeroProcedureProfilePath },
        {
          requestOperatorStartImpl: async () => {
            events.push('operatorStartGate');
          },
          startReviewCaptureImpl: async () => {
            events.push('startReviewCapture');
            return { sessionId: 'rc' };
          },
          stopReviewCaptureImpl: async () => {
            events.push('stopReviewCapture');
          },
          cleanupHostSurfaceImpl: async () => {
            events.push('cleanupHostSurface');
          },
          resolveAdapterImpl: () => fakeAdapter,
          // Guest never answers SSH -> the real core fails at waitForGuestReady + destroys the lineage.
          waitForGuestReadyImpl: () => ({ ready: false, attempts: 80 }),
          runGuestProvisionImpl: () => ({ ok: true })
        }
      )
    ).rejects.toMatchObject({
      receipt: {
        ready: false,
        procedureKind: 'vmware-vm-guest-ready-from-zero',
        coreReceipt: { phase: 'waitForGuestReady', destroyed: true }
      }
    });

    // The real core destroyed the poisoned lineage via the adapter...
    expect(destroyCalled).toBe(true);
    // ...and the real lane still ran its fail-safe stop-seal + host cleanup afterwards.
    expect(events).toEqual([
      'operatorStartGate',
      'startReviewCapture',
      'stopReviewCapture',
      'cleanupHostSurface'
    ]);
  });
});
