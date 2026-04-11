import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureDualPacketOperatorControlContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedSessionContractSchema: string;
  expectedLifecycleContractSchema: string;
};

describe('runReviewCaptureDualPacketOperatorControlContract script', () => {
  it('retains the governed operator control session and lifecycle contract', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-dual-packet-control-'));
    const outputDirectory = path.join(tempRoot, 'contract');

    const result = spawnSync(
      'node',
      [scriptPath, '--output-dir', outputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      authoritativeOutcome: 'authoritative',
      outputDirectory,
      implementedRequirements: [
        'MPRR-REQ-091',
        'MPRR-REQ-097',
        'MPRR-REQ-098',
        'MPRR-REQ-099'
      ],
      operatorControlSummary: {
        targetMonitorControlId: 'target-monitor-start-control',
        offTargetStopControlId: 'off-target-stop-control',
        emergencyAbortHotkey: 'Ctrl+Shift+F12',
        countdownSeconds: 5
      }
    });

    const sessionContract = JSON.parse(
      fs.readFileSync(payload.sessionContractPath, 'utf8').replace(/^\uFEFF/, '')
    );
    const lifecycleContract = JSON.parse(
      fs.readFileSync(payload.lifecycleContractPath, 'utf8').replace(/^\uFEFF/, '')
    );

    expect(sessionContract).toMatchObject({
      schemaVersion: script.expectedSessionContractSchema,
      runtimeFileName: 'operator-control-session.json',
      targetMonitorRole: 'target-monitor',
      targetMonitorControlId: 'target-monitor-start-control',
      offTargetStopControlId: 'off-target-stop-control',
      emergencyAbortHotkey: 'Ctrl+Shift+F12',
      countdownSeconds: 5
    });
    expect(sessionContract.controlSurfaceSeparationRule).toContain(
      'operator-control surface shall remain separate from live progress surface'
    );

    expect(lifecycleContract).toMatchObject({
      schemaVersion: script.expectedLifecycleContractSchema,
      runtimeFileName: 'operator-control-lifecycle.contract.json'
    });
    expect(lifecycleContract.requiredFields).toEqual(
      expect.arrayContaining([
        'controlSessionId',
        'controlSessionState',
        'stateTimeline',
        'countdownStartedAtUtc',
        'countdownCompletedAtUtc',
        'startAcceptedAtUtc',
        'triggerIssuedAtUtc',
        'captureLiveAtUtc',
        'stopRequestedAtUtc',
        'abortRequestedAtUtc',
        'stopAcknowledgedAtUtc',
        'finalStopDisposition',
        'emergencyAbortAvailable',
        'authoritativeOutcome'
      ])
    );
    expect(lifecycleContract.governedLifecycleStates).toEqual(
      expect.arrayContaining([
        'armed',
        'countdown-running',
        'countdown-completed',
        'start-accepted',
        'trigger-issued',
        'capture-live',
        'stop-requested',
        'abort-requested',
        'stop-acknowledged',
        'sealed',
        'aborted'
      ])
    );
    expect(lifecycleContract.finalStopDispositions).toEqual(
      expect.arrayContaining(['sealed', 'aborted', 'cancelled-before-start', 'failed-closed'])
    );
  });
});
