import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require('../../scripts/requestVmAttemptOperatorControlAction.js') as {
  parseArgs: (argv: string[]) => Record<string, unknown>;
  requestVmAttemptOperatorControlAction: (
    options: Record<string, unknown>,
    deps?: Record<string, unknown>
  ) => Record<string, unknown>;
};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { buildVmOperatorControlPaths } = require('../../scripts/vmOperatorControlState.js') as {
  buildVmOperatorControlPaths: (outputDirectory: string) => Record<string, string>;
};

function writeState(
  statePath: string,
  overrides: Record<string, unknown> = {}
) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(
    statePath,
    `${JSON.stringify(
      {
        schemaVersion: 'vm-operator-control-state-v1',
        controlSessionState: 'armed',
        authoritativeOutcome: 'pending',
        operatorPromptEligible: true,
        surfaceStatus: 'ready',
        surfaceReadyAtUtc: '2026-04-13T05:00:00.000Z',
        surfaceLastSeenAliveAtUtc: '2026-04-13T05:00:00.000Z',
        windowTitle: 'MPRR Operator Control · attempt',
        ...overrides
      },
      null,
      2
    )}\n`,
    'utf8'
  );
}

describe('requestVmAttemptOperatorControlAction script', () => {
  it('parses one waited start request from the command line', () => {
    const parsed = script.parseArgs([
      '--request-type',
      'start',
      '--output-directory',
      '/tmp/attempt',
      '--wait-for-prompt-eligible',
      '--wait-timeout-ms',
      '45000',
      '--poll-interval-ms',
      '500',
      '--source-control-id',
      'codex-cli-start-control',
      '--detail',
      'agent automation',
      '--json'
    ]);

    expect(parsed).toMatchObject({
      requestType: 'start',
      outputDirectory: '/tmp/attempt',
      waitForPromptEligible: true,
      waitTimeoutMs: 45000,
      pollIntervalMs: 500,
      sourceControlId: 'codex-cli-start-control',
      detail: 'agent automation',
      json: true
    });
  });

  it('writes one start request when the operator-control surface is already prompt eligible', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-operator-request-start-'));
    const paths = buildVmOperatorControlPaths(tempRoot);
    writeState(paths.statePath, {
      surfaceStatus: 'running'
    });

    const receipt = script.requestVmAttemptOperatorControlAction({
      requestType: 'start',
      outputDirectory: tempRoot,
      sourceControlId: 'codex-cli-start-control',
      detail: 'agent accepted start gate'
    });

    expect(receipt).toMatchObject({
      schemaVersion: 'vm-operator-control-cli-request-receipt-v1',
      status: 'requested',
      requestType: 'start',
      sourceControlId: 'codex-cli-start-control',
      requestPath: paths.startRequestPath,
      observedState: {
        controlSessionState: 'armed',
        operatorPromptEligible: true,
        surfaceStatus: 'running'
      }
    });
    expect(JSON.parse(fs.readFileSync(paths.startRequestPath, 'utf8'))).toMatchObject({
      schemaVersion: 'vm-operator-control-request-v1',
      requestType: 'start',
      sourceControlId: 'codex-cli-start-control',
      detail: 'agent accepted start gate'
    });
  });

  it('waits until the operator-control surface becomes prompt eligible before writing one start request', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-operator-request-wait-'));
    const paths = buildVmOperatorControlPaths(tempRoot);
    writeState(paths.statePath, {
      operatorPromptEligible: false,
      surfaceStatus: 'launching',
      surfaceReadyAtUtc: null
    });

    let nowMs = Date.parse('2026-04-13T05:00:00.000Z');
    let sleepCount = 0;
    const receipt = script.requestVmAttemptOperatorControlAction(
      {
        requestType: 'start',
        outputDirectory: tempRoot,
        waitForPromptEligible: true,
        waitTimeoutMs: 5000,
        pollIntervalMs: 250
      },
      {
        nowMsImpl: () => nowMs,
        sleepImpl: (milliseconds: number) => {
          nowMs += milliseconds;
          sleepCount += 1;
          if (sleepCount === 1) {
            writeState(paths.statePath);
          }
        }
      }
    );

    expect(sleepCount).toBe(1);
    expect(receipt).toMatchObject({
      requestType: 'start',
      waitedForPromptEligible: true,
      observedState: {
        controlSessionState: 'armed',
        operatorPromptEligible: true,
        surfaceStatus: 'ready'
      }
    });
    expect(JSON.parse(fs.readFileSync(paths.startRequestPath, 'utf8'))).toMatchObject({
      requestType: 'start'
    });
  });

  it('fails closed when start is requested before the operator-control surface is prompt eligible', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-operator-request-not-ready-'));
    const paths = buildVmOperatorControlPaths(tempRoot);
    writeState(paths.statePath, {
      operatorPromptEligible: false,
      surfaceStatus: 'launching',
      surfaceReadyAtUtc: null
    });

    expect(() =>
      script.requestVmAttemptOperatorControlAction({
        requestType: 'start',
        outputDirectory: tempRoot
      })
    ).toThrow('operator-control-start-not-prompt-eligible');
    expect(fs.existsSync(paths.startRequestPath)).toBe(false);
  });

  it('writes one stop request without requiring prompt eligibility', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-operator-request-stop-'));
    const paths = buildVmOperatorControlPaths(tempRoot);
    writeState(paths.statePath, {
      controlSessionState: 'capture-live',
      operatorPromptEligible: false,
      authoritativeOutcome: 'authoritative'
    });

    const receipt = script.requestVmAttemptOperatorControlAction({
      requestType: 'stop',
      outputDirectory: tempRoot,
      sourceControlId: 'codex-cli-stop-control'
    });

    expect(receipt).toMatchObject({
      requestType: 'stop',
      requestPath: paths.stopRequestPath,
      sourceControlId: 'codex-cli-stop-control',
      observedState: {
        controlSessionState: 'capture-live',
        operatorPromptEligible: false
      }
    });
    expect(JSON.parse(fs.readFileSync(paths.stopRequestPath, 'utf8'))).toMatchObject({
      requestType: 'stop',
      sourceControlId: 'codex-cli-stop-control'
    });
  });
});
