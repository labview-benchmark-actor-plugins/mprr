import { describe, expect, it } from 'vitest';

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require('../../scripts/vmOperatorControlState.js') as {
  buildInitialVmOperatorControlState: (options?: Record<string, unknown>) => Record<string, unknown>;
  buildVmOperatorControlPaths: (attemptOutputDirectory: string) => Record<string, string>;
  consumeOperatorControlRequest: (
    requestPath: string,
    deps?: Record<string, unknown>
  ) => Record<string, unknown> | null;
  setVmOperatorControlSessionState: (
    state: Record<string, unknown>,
    nextState: string,
    options?: Record<string, unknown>,
    capturedAt?: string
  ) => Record<string, unknown>;
  updateVmOperatorControlState: (
    statePath: string,
    updater: (state: Record<string, unknown>) => Record<string, unknown>,
    options?: Record<string, unknown>,
    deps?: Record<string, unknown>
  ) => Record<string, unknown>;
  writeOperatorControlRequest: (
    requestPath: string,
    requestType: string,
    sourceControlId: string,
    detail?: string | null,
    deps?: Record<string, unknown>
  ) => Record<string, unknown>;
};

describe('vmOperatorControlState helper', () => {
  it('builds deterministic attempt-scoped operator-control paths', () => {
    const result = script.buildVmOperatorControlPaths('/tmp/vihs-attempt');

    expect(result).toMatchObject({
      outputDirectory: '/tmp/vihs-attempt',
      controlDirectory: '/tmp/vihs-attempt/operator-control',
      surfaceDirectory: '/tmp/vihs-attempt/operator-control/surface',
      requestDirectory: '/tmp/vihs-attempt/operator-control/requests',
      statePath: '/tmp/vihs-attempt/operator-control/vm-operator-control-state.json',
      actionJournalPath: '/tmp/vihs-attempt/operator-control/vm-operator-control-action-journal.jsonl',
      surfaceSessionReceiptPath:
        '/tmp/vihs-attempt/operator-control/surface/vm-operator-control-surface-session.json',
      surfaceReadyReceiptPath:
        '/tmp/vihs-attempt/operator-control/surface/vm-operator-control-surface-ready.json',
      surfaceHeartbeatPath:
        '/tmp/vihs-attempt/operator-control/surface/vm-operator-control-surface-heartbeat.json',
      surfaceCrashReceiptPath:
        '/tmp/vihs-attempt/operator-control/surface/vm-operator-control-surface-crash.json',
      startRequestPath: '/tmp/vihs-attempt/operator-control/requests/start-request.json',
      stopRequestPath: '/tmp/vihs-attempt/operator-control/requests/stop-request.json',
      abortRequestPath: '/tmp/vihs-attempt/operator-control/requests/abort-request.json'
    });
  });

  it('creates and updates one retained operator-control state file', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-operator-control-'));
    const statePath = path.join(tempRoot, 'operator-control', 'vm-operator-control-state.json');

    const result = script.updateVmOperatorControlState(
      statePath,
      (state) => {
        script.setVmOperatorControlSessionState(
          state,
          'countdown-running',
          {
            actor: 'operator',
            detail: 'Start accepted.',
            summary: 'Countdown running.',
            operatorInstruction: 'Wait for kickoff.',
            countdownRemainingSeconds: 5,
            countdownEndsAtUtc: '2026-04-11T08:00:05.000Z'
          },
          '2026-04-11T08:00:00.000Z'
        );
        return state;
      },
      {
        initialState: {
          attemptId: 'vihs-vm-operator-control-smoke',
          outputDirectory: tempRoot
        }
      }
    );

    expect(result.controlSessionState).toBe('countdown-running');
    expect(result.overallStatus).toBe('countdown-running');
    expect(result.countdownRemainingSeconds).toBe(5);
    expect(result.stateTimeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          state: 'armed'
        }),
        expect.objectContaining({
          state: 'countdown-running',
          actor: 'operator'
        })
      ])
    );
    expect(JSON.parse(fs.readFileSync(statePath, 'utf8'))).toMatchObject({
      controlSessionState: 'countdown-running',
      summary: 'Countdown running.',
      surfaceStatus: 'launching',
      operatorPromptEligible: false,
      files: {
        actionJournalPath: expect.stringContaining('/operator-control/vm-operator-control-action-journal.jsonl'),
        surfaceReadyReceiptPath: expect.stringContaining(
          '/operator-control/surface/vm-operator-control-surface-ready.json'
        ),
        surfaceHeartbeatPath: expect.stringContaining(
          '/operator-control/surface/vm-operator-control-surface-heartbeat.json'
        ),
        surfaceCrashReceiptPath: expect.stringContaining(
          '/operator-control/surface/vm-operator-control-surface-crash.json'
        )
      }
    });
  });

  it('retains one request file and consumes it once', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-operator-request-'));
    const requestPath = path.join(tempRoot, 'operator-control', 'requests', 'stop-request.json');

    const written = script.writeOperatorControlRequest(
      requestPath,
      'stop',
      'off-target-stop-control',
      'Operator requested stop.'
    );
    const consumed = script.consumeOperatorControlRequest(requestPath);

    expect(written).toMatchObject({
      requestType: 'stop',
      sourceControlId: 'off-target-stop-control'
    });
    expect(consumed).toMatchObject({
      requestType: 'stop',
      sourceControlId: 'off-target-stop-control',
      requestPath,
      actionJournalPath: path.join(
        tempRoot,
        'operator-control',
        'vm-operator-control-action-journal.jsonl'
      )
    });
    expect(fs.existsSync(requestPath)).toBe(false);
    expect(
      String(
        fs.readFileSync(
          path.join(tempRoot, 'operator-control', 'vm-operator-control-action-journal.jsonl'),
          'utf8'
        )
      )
    ).toContain('"requestType":"stop"');
    expect(script.consumeOperatorControlRequest(requestPath)).toBeNull();
  });
});
