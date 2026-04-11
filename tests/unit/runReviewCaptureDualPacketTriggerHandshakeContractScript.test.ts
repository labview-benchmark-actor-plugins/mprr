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
  'runReviewCaptureDualPacketTriggerHandshakeContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedReadinessContractSchema: string;
  expectedHandshakeContractSchema: string;
};

describe('runReviewCaptureDualPacketTriggerHandshakeContract script', () => {
  it('retains the governed trigger readiness and handshake contract', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-dual-packet-trigger-'));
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
      implementedRequirements: ['MPRR-REQ-087', 'MPRR-REQ-101'],
      triggerSummary: {
        triggerCoordinatorId: 'dual-packet-trigger-coordinator',
        timingAuthorityDependency: 'dual-packet-timing-authority',
        readyStateName: 'ready-for-trigger',
        maximumReadinessDriftMicroseconds: 2000,
        skewThresholdMicroseconds: 5000
      }
    });

    const readinessContract = JSON.parse(
      fs.readFileSync(payload.readinessContractPath, 'utf8').replace(/^\uFEFF/, '')
    );
    const handshakeContract = JSON.parse(
      fs.readFileSync(payload.handshakeContractPath, 'utf8').replace(/^\uFEFF/, '')
    );

    expect(readinessContract).toMatchObject({
      schemaVersion: script.expectedReadinessContractSchema,
      runtimeFileName: 'trigger-readiness.contract.json',
      triggerCoordinatorId: 'dual-packet-trigger-coordinator',
      timingAuthorityDependency: 'dual-packet-timing-authority',
      readyStateName: 'ready-for-trigger',
      maximumReadinessDriftMicroseconds: 2000
    });
    expect(readinessContract.requiredWriterReadiness).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          writerId: 'short-packet-writer',
          requiredState: 'ready-for-trigger',
          requiredAuthority: 'authoritative'
        }),
        expect.objectContaining({
          writerId: 'long-packet-writer',
          requiredState: 'ready-for-trigger',
          requiredAuthority: 'authoritative'
        })
      ])
    );
    expect(readinessContract.faultClasses).toEqual(
      expect.arrayContaining([
        'timing-authority-not-authoritative',
        'short-writer-not-ready',
        'long-writer-not-ready',
        'ready-state-drift-exceeded'
      ])
    );

    expect(handshakeContract).toMatchObject({
      schemaVersion: script.expectedHandshakeContractSchema,
      runtimeFileName: 'trigger-handshake-receipt.json',
      skewThresholdMicroseconds: 5000
    });
    expect(handshakeContract.requiredFields).toEqual(
      expect.arrayContaining([
        'triggerIssuedTick',
        'triggerIssuedAtUtc',
        'shortWriterReadyTick',
        'longWriterReadyTick',
        'shortWriterAcknowledgedTick',
        'longWriterAcknowledgedTick',
        'shortWriterStartObservedTick',
        'longWriterStartObservedTick',
        'measuredStartSkewMicroseconds',
        'skewClassification',
        'authoritativeOutcome',
        'faultClassification'
      ])
    );
    expect(handshakeContract.skewClasses).toEqual(
      expect.arrayContaining([
        'within-threshold',
        'ready-drift-exceeded',
        'acknowledgement-missing',
        'start-observation-missing',
        'start-skew-exceeded'
      ])
    );
    expect(handshakeContract.faultClasses).toEqual(
      expect.arrayContaining([
        'timing-authority-not-authoritative',
        'short-writer-not-ready',
        'long-writer-not-ready',
        'ready-state-drift-exceeded',
        'short-acknowledgement-missing',
        'long-acknowledgement-missing',
        'short-start-observation-missing',
        'long-start-observation-missing',
        'trigger-to-writer-start-skew-exceeded'
      ])
    );
  });
});
