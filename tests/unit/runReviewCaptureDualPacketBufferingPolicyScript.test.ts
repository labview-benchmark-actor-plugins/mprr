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
  'runReviewCaptureDualPacketBufferingPolicy.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedPolicyContractSchema: string;
  expectedTelemetryContractSchema: string;
};

describe('runReviewCaptureDualPacketBufferingPolicy script', () => {
  it('retains the governed bounded-RAM policy and per-stream telemetry contract', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-dual-packet-buffering-'));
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
      implementedRequirements: ['MPRR-REQ-094', 'MPRR-REQ-095'],
      optimizationTelemetryCommand: 'npm run review:capture:self-test:dual-packet-optimization',
      governedBudgets: {
        shortPacket: {
          byteBudgetBytes: 16777216,
          packetBudget: 32768
        },
        longPacket: {
          byteBudgetBytes: 268435456,
          packetBudget: 512
        }
      },
      governedPriorityRule:
        'preserve short-packet continuity before long-packet payload completeness',
      runtimeTelemetryArtifacts: [
        'short-packet-buffering-telemetry.json',
        'long-packet-buffering-telemetry.json'
      ]
    });

    const policyContract = JSON.parse(
      fs.readFileSync(payload.policyContractPath, 'utf8').replace(/^\uFEFF/, '')
    );
    const shortTelemetryContract = JSON.parse(
      fs.readFileSync(payload.shortTelemetryContractPath, 'utf8').replace(/^\uFEFF/, '')
    );
    const longTelemetryContract = JSON.parse(
      fs.readFileSync(payload.longTelemetryContractPath, 'utf8').replace(/^\uFEFF/, '')
    );

    expect(policyContract).toMatchObject({
      schemaVersion: script.expectedPolicyContractSchema,
      runtimeFileName: 'dual-packet-buffering-policy.json',
      packetSchemaId: '2.0'
    });
    expect(policyContract.streams).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          streamId: 'short-packet',
          byteBudgetBytes: 16777216,
          packetBudget: 32768,
          preservationPriority: 'preserve-before-long-packet'
        }),
        expect.objectContaining({
          streamId: 'long-packet',
          byteBudgetBytes: 268435456,
          packetBudget: 512,
          preservationPriority: 'degrade-before-short-packet'
        })
      ])
    );
    expect(policyContract.governedDegradationOrder).toEqual(
      expect.arrayContaining([
        'classify long-packet spill lag before short-packet overflow',
        'classify long-packet overflow and payload incompleteness before degrading short-packet continuity',
        'downgrade authority when short-packet continuity can no longer be preserved inside short-packet budgets'
      ])
    );

    for (const telemetryContract of [shortTelemetryContract, longTelemetryContract]) {
      expect(telemetryContract.schemaVersion).toBe(script.expectedTelemetryContractSchema);
      expect(telemetryContract.requiredFields).toEqual(
        expect.arrayContaining([
          'pendingBytes',
          'pendingPackets',
          'maximumPendingBytes',
          'maximumPendingPackets',
          'overflowCount',
          'spillLagMilliseconds',
          'maximumSpillLagMilliseconds',
          'memoryWatermarkBytes',
          'lateWindowMemorySlopeBytesPerSecond',
          'degradationState',
          'authoritativeOutcome'
        ])
      );
    }

    expect(shortTelemetryContract).toMatchObject({
      streamId: 'short-packet',
      runtimeFileName: 'short-packet-buffering-telemetry.json'
    });
    expect(longTelemetryContract).toMatchObject({
      streamId: 'long-packet',
      runtimeFileName: 'long-packet-buffering-telemetry.json'
    });
  });
});
