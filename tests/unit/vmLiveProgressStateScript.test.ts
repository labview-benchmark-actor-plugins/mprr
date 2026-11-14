import { describe, expect, it } from 'vitest';

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require('../../scripts/vmLiveProgressState.js') as {
  buildInitialVmLiveProgressState: (options?: Record<string, unknown>) => Record<string, unknown>;
  buildVmLiveProgressPaths: (attemptOutputDirectory: string) => {
    outputDirectory: string;
    statePath: string;
    surfaceDirectory: string;
    surfaceSessionReceiptPath: string;
  };
  pushLiveProgressEvent: (
    state: Record<string, unknown>,
    message: string,
    level?: string,
    capturedAt?: string
  ) => unknown[];
  setCurrentPhase: (state: Record<string, unknown>, patch?: Record<string, unknown>) => Record<string, unknown>;
  setOperatorAction: (
    state: Record<string, unknown>,
    status: string,
    message: string
  ) => Record<string, unknown>;
  updateVmLiveProgressState: (
    statePath: string,
    updater: (state: Record<string, unknown>) => Record<string, unknown>,
    options?: Record<string, unknown>
  ) => Record<string, unknown>;
  upsertStage: (
    state: Record<string, unknown>,
    stageId: string,
    patch?: Record<string, unknown>,
    capturedAt?: string
  ) => Record<string, unknown>;
};

describe('vmLiveProgressState helper', () => {
  it('builds deterministic attempt-scoped progress paths', () => {
    const result = script.buildVmLiveProgressPaths('/tmp/vihs-attempt');

    expect(result.outputDirectory).toBe('/tmp/vihs-attempt');
    expect(result.statePath).toBe('/tmp/vihs-attempt/vm-live-progress-state.json');
    expect(result.surfaceSessionReceiptPath).toBe(
      '/tmp/vihs-attempt/live-progress-surface/vm-live-progress-surface-session.json'
    );
  });

  it('creates and updates one retained progress state file with bounded events', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-progress-'));
    const statePath = path.join(tempRoot, 'vm-live-progress-state.json');

    const result = script.updateVmLiveProgressState(
      statePath,
      (state) => {
        state.summary = 'Kickoff completed.';
        state.overallStatus = 'running';
        script.setCurrentPhase(state, {
          id: 'kickoff-complete',
          label: 'Kickoff complete',
          status: 'completed',
          detail: 'Operator install window is active.',
          progressPercent: 100
        });
        script.setOperatorAction(
          state,
          'attention',
          'Continue the Ubuntu install on the laptop screen.'
        );
        script.upsertStage(state, 'kickoff', {
          label: 'Kickoff',
          status: 'completed',
          detail: 'Kickoff completed.',
          progressPercent: 100
        });
        for (let index = 0; index < 25; index += 1) {
          script.pushLiveProgressEvent(
            state,
            `event-${index}`,
            'info',
            `2026-04-11T05:${String(index).padStart(2, '0')}:00.000Z`
          );
        }
        return state;
      },
      {
        initialState: {
          attemptId: 'vihs-live-progress-smoke',
          laneId: 'virtualbox-vm-guest-kickoff',
          procedureLabel: 'VIHS VirtualBox VM guest kickoff',
          outputDirectory: tempRoot
        }
      }
    );

    expect(result.summary).toBe('Kickoff completed.');
    expect(result.currentPhase).toMatchObject({
      id: 'kickoff-complete',
      status: 'completed',
      progressPercent: 100
    });
    expect(result.operatorAction).toMatchObject({
      status: 'attention'
    });
    expect(result.stages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'kickoff',
          status: 'completed',
          progressPercent: 100,
          startedAt: expect.any(String),
          lastAdvancedAt: expect.any(String),
          deadlineAt: null,
          stalledAfterMilliseconds: null,
          failureClass: null
        })
      ])
    );
    expect(Array.isArray(result.events)).toBe(true);
    expect(result.events).toHaveLength(20);
    expect(result.events[0]).toMatchObject({ message: 'event-5' });
    expect(JSON.parse(fs.readFileSync(statePath, 'utf8'))).toMatchObject({
      summary: 'Kickoff completed.',
      overallStatus: 'running'
    });
  });

  it('retains explicit per-stage liveness facts when they are provided', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-progress-liveness-'));
    const statePath = path.join(tempRoot, 'vm-live-progress-state.json');

    const result = script.updateVmLiveProgressState(
      statePath,
      (state) => {
        script.upsertStage(
          state,
          'bootstrap-shell',
          {
            label: 'VM shell bootstrap',
            status: 'failed',
            detail: 'Bootstrap-shell deadline expired.',
            deadlineAt: '2026-04-11T05:10:00.000Z',
            stalledAfterMilliseconds: 3000,
            failureClass: 'bootstrap-shell-deadline-exceeded'
          },
          '2026-04-11T05:10:03.000Z'
        );
        return state;
      },
      {
        initialState: {
          attemptId: 'vihs-live-progress-liveness',
          laneId: 'virtualbox-vm-guest-kickoff',
          procedureLabel: 'VIHS VirtualBox VM guest kickoff',
          outputDirectory: tempRoot
        }
      }
    );

    expect(result.stages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'bootstrap-shell',
          status: 'failed',
          startedAt: '2026-04-11T05:10:03.000Z',
          lastAdvancedAt: '2026-04-11T05:10:03.000Z',
          deadlineAt: '2026-04-11T05:10:00.000Z',
          stalledAfterMilliseconds: 3000,
          failureClass: 'bootstrap-shell-deadline-exceeded'
        })
      ])
    );
  });

  it('upgrades legacy-shaped stages to the liveness contract on write', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-progress-legacy-'));
    const statePath = path.join(tempRoot, 'vm-live-progress-state.json');

    const result = script.updateVmLiveProgressState(
      statePath,
      (state) => {
        state.stages = [
          {
            id: 'cleanup',
            label: 'Cleanup',
            status: 'running',
            detail: 'Legacy cleanup stage without liveness fields.',
            progressPercent: 80,
            updatedAt: '2026-04-11T05:12:00.000Z'
          }
        ];
        return state;
      },
      {
        initialState: {
          attemptId: 'vihs-live-progress-legacy',
          laneId: 'virtualbox-vm-guest-ready-from-zero',
          procedureLabel: 'VirtualBox VM guest ready from zero',
          outputDirectory: tempRoot
        }
      }
    );

    expect(result.stages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'cleanup',
          startedAt: '2026-04-11T05:12:00.000Z',
          lastAdvancedAt: '2026-04-11T05:12:00.000Z',
          deadlineAt: null,
          stalledAfterMilliseconds: null,
          failureClass: null
        })
      ])
    );
  });

  it('changes passive wait into one restart instruction when a managed stage fails against its lateness budget', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-progress-recovery-'));
    const statePath = path.join(tempRoot, 'vm-live-progress-state.json');

    const result = script.updateVmLiveProgressState(
      statePath,
      (state) => {
        script.upsertStage(
          state,
          'bootstrap-shell',
          {
            label: 'VM shell bootstrap',
            status: 'failed',
            detail: 'Bootstrap-shell deadline expired.',
            deadlineAt: '2026-04-11T05:10:00.000Z',
            stalledAfterMilliseconds: 3000,
            failureClass: 'bootstrap-shell-deadline-exceeded'
          },
          '2026-04-11T05:10:03.000Z'
        );
        return state;
      },
      {
        initialState: {
          attemptId: 'vihs-live-progress-recovery',
          laneId: 'virtualbox-vm-guest-kickoff',
          procedureLabel: 'VIHS VirtualBox VM guest kickoff',
          outputDirectory: tempRoot
        }
      }
    );

    expect(result.operatorAction).toMatchObject({
      status: 'restart'
    });
    expect(result.operatorAction.message).toContain('VM shell bootstrap');
    expect(result.operatorAction.message).toContain('3000 ms');
    expect(result.operatorAction.message).toContain('Restart the attempt.');
  });

  it('does not override an explicit non-wait operator action with a derived recovery action', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-progress-attention-'));
    const statePath = path.join(tempRoot, 'vm-live-progress-state.json');

    const result = script.updateVmLiveProgressState(
      statePath,
      (state) => {
        script.setOperatorAction(
          state,
          'attention',
          'Continue the Ubuntu install in the VM until the installed desktop is available.'
        );
        script.upsertStage(
          state,
          'bootstrap-shell',
          {
            label: 'VM shell bootstrap',
            status: 'failed',
            detail: 'Bootstrap-shell deadline expired.',
            deadlineAt: '2026-04-11T05:10:00.000Z',
            stalledAfterMilliseconds: 3000,
            failureClass: 'bootstrap-shell-deadline-exceeded'
          },
          '2026-04-11T05:10:03.000Z'
        );
        return state;
      },
      {
        initialState: {
          attemptId: 'vihs-live-progress-attention',
          laneId: 'virtualbox-vm-guest-preparation',
          procedureLabel: 'VIHS VirtualBox VM guest preparation',
          outputDirectory: tempRoot
        }
      }
    );

    expect(result.operatorAction).toMatchObject({
      status: 'attention'
    });
    expect(result.operatorAction.message).toContain('Continue the Ubuntu install');
  });
});
