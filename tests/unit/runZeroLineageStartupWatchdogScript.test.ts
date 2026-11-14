import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildZeroLineageStartupWatchdogPaths,
  runZeroLineageStartupWatchdog
} = require('../../scripts/runZeroLineageStartupWatchdog.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildInitialVmLiveProgressState,
  upsertStage,
  writeJson
} = require('../../scripts/vmLiveProgressState.js');

function writeInitialState(tempRoot: string, attemptId: string, bootstrapStatus: string) {
  const statePath = path.join(tempRoot, 'vm-live-progress-state.json');
  const nowIso = '2026-04-11T15:10:00.000Z';
  const state = buildInitialVmLiveProgressState({
    attemptId,
    laneId: 'virtualbox-vm-guest-kickoff',
    procedureLabel: 'VIHS VirtualBox VM guest kickoff',
    outputDirectory: tempRoot,
    statePath,
    now: new Date(nowIso)
  });
  state.summary = 'Starting zero-lineage VirtualBox VM kickoff.';
  upsertStage(
    state,
    'progress-surface',
    {
      label: 'Live progress surface',
      status: 'completed',
      detail: 'Launched operator-visible progress surface.',
      progressPercent: 100
    },
    nowIso
  );
  upsertStage(
    state,
    'bootstrap-shell',
    {
      label: 'VM shell bootstrap',
      status: bootstrapStatus,
      detail:
        bootstrapStatus === 'completed'
          ? 'Fresh VM shell created from the zero-lineage bootstrap path.'
          : 'Creating the fresh VM shell through governed VirtualBox bootstrap.',
      progressPercent: bootstrapStatus === 'completed' ? 100 : 0
    },
    nowIso
  );
  writeJson(statePath, state);
  return statePath;
}

describe('runZeroLineageStartupWatchdog script', () => {
  it('poisons the attempt when bootstrap-shell does not complete before the deadline', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-startup-watchdog-poison-'));
    const attemptId = 'vihs-vm-guest-kickoff-watchdog-poison';
    const statePath = writeInitialState(tempRoot, attemptId, 'running');
    const watchdogPaths = buildZeroLineageStartupWatchdogPaths(tempRoot);
    let nowMs = Date.parse('2026-04-11T15:10:00.000Z');
    const killImpl = vi.fn();

    const receipt = await runZeroLineageStartupWatchdog(
      {
        attemptId,
        statePath,
        receiptPath: watchdogPaths.receiptPath,
        stopFilePath: watchdogPaths.stopFilePath,
        supervisedProcessId: 4242,
        bootstrapShellDeadlineMs: 1000,
        pollIntervalMs: 1
      },
      {
        nowImpl: () => new Date(nowMs),
        sleepImpl: async () => {
          nowMs += 2000;
        },
        processRunningImpl: () => true,
        killImpl
      }
    );

    expect(receipt.supervisionStatus).toBe('poisoned');
    expect(receipt.classification.outcome).toBe('bootstrap-shell-deadline-exceeded');
    expect(killImpl).toHaveBeenCalledWith(4242, 'SIGTERM');

    const updatedState = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    expect(updatedState.overallStatus).toBe('poisoned');
    expect(updatedState.operatorAction.status).toBe('restart');
    expect(updatedState.operatorAction.message).toContain('VM shell bootstrap');
    expect(updatedState.operatorAction.message).toContain('1000 ms');
    expect(updatedState.operatorAction.message).toContain('Restart the attempt.');
    expect(
      updatedState.stages.find((entry: { id: string }) => entry.id === 'bootstrap-shell')
    ).toMatchObject({
      status: 'failed',
      deadlineAt: receipt.deadlineAt,
      failureClass: 'bootstrap-shell-deadline-exceeded',
      stalledAfterMilliseconds: expect.any(Number),
      startedAt: expect.any(String),
      lastAdvancedAt: expect.any(String)
    });
  });

  it('completes supervision when bootstrap-shell is already retained', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-startup-watchdog-complete-'));
    const attemptId = 'vihs-vm-guest-kickoff-watchdog-complete';
    const statePath = writeInitialState(tempRoot, attemptId, 'completed');
    const watchdogPaths = buildZeroLineageStartupWatchdogPaths(tempRoot);
    const killImpl = vi.fn();

    const receipt = await runZeroLineageStartupWatchdog(
      {
        attemptId,
        statePath,
        receiptPath: watchdogPaths.receiptPath,
        stopFilePath: watchdogPaths.stopFilePath,
        supervisedProcessId: 4343,
        bootstrapShellDeadlineMs: 1000,
        pollIntervalMs: 1
      },
      {
        nowImpl: () => new Date('2026-04-11T15:10:00.000Z'),
        sleepImpl: async () => {},
        processRunningImpl: () => true,
        killImpl
      }
    );

    expect(receipt.supervisionStatus).toBe('completed');
    expect(receipt.classification.outcome).toBe('completed');
    expect(killImpl).not.toHaveBeenCalled();
  });

  it('returns one startup session receipt with startedAt and deadlineAt facts', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-startup-watchdog-session-'));
    const attemptId = 'vihs-vm-guest-kickoff-watchdog-session';
    const statePath = path.join(tempRoot, 'vm-live-progress-state.json');
    const watchdogPaths = buildZeroLineageStartupWatchdogPaths(tempRoot);
    const spawnImpl = vi.fn(() => ({
      pid: 5151,
      unref: vi.fn()
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { startZeroLineageStartupWatchdog } = require('../../scripts/runZeroLineageStartupWatchdog.js');
    const session = startZeroLineageStartupWatchdog(
      {
        attemptId,
        statePath,
        receiptPath: watchdogPaths.receiptPath,
        stopFilePath: watchdogPaths.stopFilePath,
        supervisedProcessId: 4242,
        bootstrapShellDeadlineMs: 60000,
        pollIntervalMs: 250
      },
      {
        nowImpl: () => new Date('2026-04-11T15:10:00.000Z'),
        spawnImpl
      }
    );

    expect(session).toMatchObject({
      processId: 5151,
      startedAt: '2026-04-11T15:10:00.000Z',
      deadlineAt: '2026-04-11T15:11:00.000Z',
      bootstrapShellDeadlineMs: 60000,
      pollIntervalMs: 250
    });
  });
});
