import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  runVmwareVmGuestReadyFromZeroLane
} = require('../../scripts/runVmwareVmGuestReadyFromZeroLane.js');

function makeProfile(overrides: Record<string, unknown> = {}) {
  return {
    procedureKind: 'vmware-vm-guest-ready-from-zero',
    attemptIdPrefix: 'vihs-vmware-vm-guest-ready-from-zero',
    defaults: { guestPasswordFile: '/run/secrets/vihs-guest-cred' },
    operatorWorkflow: { operatorControl: { requireStartGateBeforeKickoff: true } },
    ...overrides
  };
}

// A deps bundle that records the lifecycle order across all injected engines + the core.
function makeDeps(events: string[], overrides: Record<string, unknown> = {}) {
  return {
    loadProcedureProfileImpl: () => makeProfile(),
    requestOperatorStartImpl: async () => {
      events.push('operatorStartGate');
    },
    startReviewCaptureImpl: async () => {
      events.push('startReviewCapture');
      return { sessionId: 'rc-1' };
    },
    startEventRecorderImpl: async () => {
      events.push('startEventRecorder');
      return { sessionId: 'er-1' };
    },
    runVmGuestReadyFromZeroThinCoreImpl: async () => {
      events.push('core');
      return { ready: true, providerId: 'vmware' };
    },
    stopEventRecorderImpl: async () => {
      events.push('stopEventRecorder');
    },
    stopReviewCaptureImpl: async () => {
      events.push('stopReviewCapture');
    },
    cleanupHostSurfaceImpl: async () => {
      events.push('cleanupHostSurface');
    },
    ...overrides
  };
}

describe('runVmwareVmGuestReadyFromZeroLane', () => {
  it('composes the VBox-faithful order: gate -> review-capture -> core -> stop-seal + cleanup', async () => {
    const events: string[] = [];
    const receipt = await runVmwareVmGuestReadyFromZeroLane(
      { procedureProfilePath: 'x', createInput: { unattendedMode: 'install' } },
      makeDeps(events)
    );

    expect(events).toEqual([
      'operatorStartGate',
      'startReviewCapture',
      'startEventRecorder',
      'core',
      'stopEventRecorder',
      'stopReviewCapture',
      'cleanupHostSurface'
    ]);
    expect(receipt.ready).toBe(true);
    expect(receipt.procedureKind).toBe('vmware-vm-guest-ready-from-zero');
    expect(receipt.lifecycle.map((s: { stage: string }) => s.stage)).toEqual([
      'operatorStartGate',
      'startReviewCapture',
      'startEventRecorder',
      'stopSeal'
    ]);
  });

  it('does not double-gate: the core is called with no start-gate hook', async () => {
    const events: string[] = [];
    let coreDepsSeen: Record<string, unknown> | null = null;
    await runVmwareVmGuestReadyFromZeroLane(
      { procedureProfilePath: 'x' },
      makeDeps(events, {
        runVmGuestReadyFromZeroThinCoreImpl: async (_opts: unknown, coreDeps: Record<string, unknown>) => {
          coreDepsSeen = coreDeps;
          events.push('core');
          return { ready: true };
        }
      })
    );
    expect(coreDepsSeen).not.toBeNull();
    expect((coreDepsSeen as unknown as Record<string, unknown>).requestOperatorStartImpl).toBeUndefined();
  });

  it('defaults credentialsFile from the profile guestPasswordFile', async () => {
    const events: string[] = [];
    let coreOptsSeen: Record<string, unknown> | null = null;
    await runVmwareVmGuestReadyFromZeroLane(
      { procedureProfilePath: 'x' },
      makeDeps(events, {
        runVmGuestReadyFromZeroThinCoreImpl: async (opts: Record<string, unknown>) => {
          coreOptsSeen = opts;
          return { ready: true };
        }
      })
    );
    expect((coreOptsSeen as unknown as Record<string, unknown>).credentialsFile).toBe(
      '/run/secrets/vihs-guest-cred'
    );
  });

  it('runs the fail-safe stop-seal even when the core throws (abnormal exit)', async () => {
    const events: string[] = [];
    await expect(
      runVmwareVmGuestReadyFromZeroLane(
        { procedureProfilePath: 'x' },
        makeDeps(events, {
          runVmGuestReadyFromZeroThinCoreImpl: async () => {
            events.push('core');
            const error = new Error('guest never reachable');
            (error as unknown as { receipt: unknown }).receipt = { phase: 'waitForGuestReady' };
            throw error;
          }
        })
      )
    ).rejects.toMatchObject({ receipt: { ready: false, procedureKind: 'vmware-vm-guest-ready-from-zero' } });

    // stop-seal still ran after the core failure.
    expect(events).toEqual([
      'operatorStartGate',
      'startReviewCapture',
      'startEventRecorder',
      'core',
      'stopEventRecorder',
      'stopReviewCapture',
      'cleanupHostSurface'
    ]);
  });

  it('host-surface cleanup still runs when stopReviewCapture throws (independent seal steps)', async () => {
    const events: string[] = [];
    const receipt = await runVmwareVmGuestReadyFromZeroLane(
      { procedureProfilePath: 'x' },
      makeDeps(events, {
        stopReviewCaptureImpl: async () => {
          events.push('stopReviewCapture-throw');
          throw new Error('recorder pipe broke');
        }
      })
    );
    expect(events).toContain('cleanupHostSurface');
    const stopSeal = receipt.lifecycle.find((s: { stage: string }) => s.stage === 'stopSeal');
    expect(stopSeal.seal).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ step: 'stopReviewCapture', ok: false }),
        expect.objectContaining({ step: 'cleanupHostSurface', ok: true })
      ])
    );
  });

  it('skips the optional event recorder when not injected', async () => {
    const events: string[] = [];
    const deps = makeDeps(events);
    delete (deps as Record<string, unknown>).startEventRecorderImpl;
    delete (deps as Record<string, unknown>).stopEventRecorderImpl;
    await runVmwareVmGuestReadyFromZeroLane({ procedureProfilePath: 'x' }, deps);
    expect(events).not.toContain('startEventRecorder');
    expect(events).not.toContain('stopEventRecorder');
    expect(events).toContain('cleanupHostSurface');
  });

  it('fails closed before the start gate when the profile guestPasswordFile could not be derived', async () => {
    const events: string[] = [];
    await expect(
      runVmwareVmGuestReadyFromZeroLane(
        { procedureProfilePath: 'x' },
        makeDeps(events, {
          // The loader leaves an underivable ${MPRR_GUEST_PASSWORD_FILE} default as null.
          loadProcedureProfileImpl: () => makeProfile({ defaults: { guestPasswordFile: null } })
        })
      )
    ).rejects.toThrow(/No guest password file: pass --guest-password-file or set MPRR_GUEST_PASSWORD_FILE/);
    expect(events).toEqual([]);
  });

  it('fails closed on a non-vmware procedureKind', async () => {
    const events: string[] = [];
    await expect(
      runVmwareVmGuestReadyFromZeroLane(
        { procedureProfilePath: 'x' },
        makeDeps(events, {
          loadProcedureProfileImpl: () => makeProfile({ procedureKind: 'virtualbox-vm-guest-ready-from-zero' })
        })
      )
    ).rejects.toThrow(/expects a vmware- procedureKind/);
  });

  it('fails closed when a required review-capture engine is missing', async () => {
    const events: string[] = [];
    const deps = makeDeps(events);
    delete (deps as Record<string, unknown>).startReviewCaptureImpl;
    await expect(runVmwareVmGuestReadyFromZeroLane({ procedureProfilePath: 'x' }, deps)).rejects.toThrow(
      /startReviewCaptureImpl/
    );
  });

  it('fails closed when the profile requires a start gate but no requestOperatorStartImpl is injected', async () => {
    const events: string[] = [];
    const deps = makeDeps(events);
    delete (deps as Record<string, unknown>).requestOperatorStartImpl;
    await expect(runVmwareVmGuestReadyFromZeroLane({ procedureProfilePath: 'x' }, deps)).rejects.toThrow(
      /start gate/
    );
  });
});
