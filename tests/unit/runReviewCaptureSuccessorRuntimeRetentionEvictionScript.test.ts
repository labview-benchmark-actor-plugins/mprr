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
  'runReviewCaptureSuccessorRuntimeRetentionEviction.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
};

describe('runReviewCaptureSuccessorRuntimeRetentionEviction script', () => {
  it('retains one authoritative proof of successor runtime retention and eviction', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-successor-runtime-retention-'));
    const outputDirectory = path.join(tempRoot, 'runtime');

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'mprr-successor-runtime-retention-smoke',
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const receipt = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(receipt).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      authoritativeOutcome: 'authoritative',
      outputDirectory,
      attemptId: 'mprr-successor-runtime-retention-smoke',
      governingRequirements: ['MPRR-REQ-163'],
      governingAdrs: ['ADR-0041', 'ADR-0042'],
      segmentationMode: 'time-based',
      targetSegmentDurationSeconds: 10,
      storageBudgetBytes: 13200,
      storageBudgetScope: 'successor-artifact-root',
      evictionPolicy: 'delete-oldest-sealed-segment-first',
      benchmarkFreshnessSemantics: {
        measuredState: 'fresh',
        propagatedState: 'carried-forward',
        preservedStates: ['carried-forward', 'fresh']
      },
      emittedSegmentCount: 3,
      retainedSegmentCount: 2,
      evictedSegmentCount: 1,
      retainedSegmentIds: [
        'mprr-successor-runtime-retention-smoke-segment-0002',
        'mprr-successor-runtime-retention-smoke-segment-0003'
      ],
      evictedSegmentIds: ['mprr-successor-runtime-retention-smoke-segment-0001']
    });
    expect(receipt.evictionReceipts).toHaveLength(1);
    expect(receipt.evictionReceipts[0]).toMatchObject({
      evictionOrdinal: 1,
      evictedSegmentId: 'mprr-successor-runtime-retention-smoke-segment-0001'
    });

    const proofReceiptPath = path.join(
      outputDirectory,
      'successor-runtime-retention-eviction-receipt.json'
    );
    expect(fs.existsSync(proofReceiptPath)).toBe(true);
  });
});
