import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  classifyZeroLineagePoisonedReceipt
} = require('../../scripts/zeroLineagePoisonedReceiptClassifier.js');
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

function writeStalledKickoffState(tempRoot: string, attemptId: string) {
  const statePath = path.join(tempRoot, 'vm-live-progress-state.json');
  const nowIso = '2026-04-11T16:05:00.000Z';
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
    'kickoff',
    {
      label: 'Kickoff',
      status: 'running',
      detail: 'Fresh attempt directory created and kickoff runtime is starting.',
      progressPercent: 5
    },
    nowIso
  );
  upsertStage(
    state,
    'bootstrap-shell',
    {
      label: 'VM shell bootstrap',
      status: 'running',
      detail: 'Creating the fresh VM shell through governed VirtualBox bootstrap.',
      progressPercent: 0
    },
    nowIso
  );
  writeJson(statePath, state);
  return statePath;
}

describe('zero-lineage stalled kickoff proof', () => {
  it('retains watchdog, liveness, recovery-action, and poisoned-receipt facts on one stalled kickoff fixture', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-stalled-kickoff-proof-'));
    const attemptId = 'vihs-vm-guest-kickoff-stalled-proof';
    const statePath = writeStalledKickoffState(tempRoot, attemptId);
    const watchdogPaths = buildZeroLineageStartupWatchdogPaths(tempRoot);
    let nowMs = Date.parse('2026-04-11T16:05:00.000Z');
    const killImpl = vi.fn();

    const watchdogReceipt = await runZeroLineageStartupWatchdog(
      {
        attemptId,
        statePath,
        receiptPath: watchdogPaths.receiptPath,
        stopFilePath: watchdogPaths.stopFilePath,
        supervisedProcessId: 6262,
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

    const cleanup = {
      seedServerTermination: {
        attempted: true,
        status: 'terminated',
        reason: 'terminated-after-watchdog-poison'
      },
      reviewCaptureStop: {
        authorityStatus: 'non-authoritative',
        finalStatus: 'sealed',
        outputDirectory: path.join(tempRoot, 'full-attempt')
      },
      operatorEventRecorderStop: {
        authorityStatus: 'non-authoritative',
        status: 'non-authoritative'
      },
      destroyVmLineage: {
        attempted: true,
        status: 'destroyed',
        reason: 'unregistervm-delete-succeeded'
      }
    };

    const poisonedReceiptClassification = classifyZeroLineagePoisonedReceipt(
      {
        lane: 'kickoff',
        progressStatePath: statePath,
        startupWatchdogReceipt: watchdogReceipt,
        cleanup
      },
      {
        nowImpl: () => new Date('2026-04-11T16:05:03.000Z')
      }
    );

    const updatedState = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    const bootstrapStage = updatedState.stages.find((entry: { id: string }) => entry.id === 'bootstrap-shell');

    expect(watchdogReceipt.classification.outcome).toBe('bootstrap-shell-deadline-exceeded');
    expect(killImpl).toHaveBeenCalledWith(6262, 'SIGTERM');
    expect(updatedState.overallStatus).toBe('poisoned');
    expect(updatedState.operatorAction.status).toBe('restart');
    expect(updatedState.operatorAction.message).toContain('VM shell bootstrap');
    expect(updatedState.operatorAction.message).toContain('1000 ms');
    expect(bootstrapStage).toMatchObject({
      status: 'failed',
      failureClass: 'bootstrap-shell-deadline-exceeded',
      deadlineAt: watchdogReceipt.deadlineAt,
      stalledAfterMilliseconds: expect.any(Number),
      startedAt: expect.any(String),
      lastAdvancedAt: expect.any(String)
    });
    expect(poisonedReceiptClassification.lastCompletedStage.stageId).toBe('progress-surface');
    expect(poisonedReceiptClassification.firstMissingOrFailedStage.stageId).toBe('bootstrap-shell');
    expect(poisonedReceiptClassification.evidenceBoundary.kind).toBe('watchdog-supervision');
    expect(poisonedReceiptClassification.cleanupOutcome.status).toBe('completed');
    expect(poisonedReceiptClassification.cleanupOutcome.components).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          componentId: 'destroyVmLineage',
          status: 'destroyed'
        }),
        expect.objectContaining({
          componentId: 'reviewCaptureStop',
          status: 'sealed'
        })
      ])
    );
  });
});
