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
  'runReviewCaptureSuccessorBenchmarkOverlayRetentionContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedBenchmarkContractSchema: string;
  expectedRetentionContractSchema: string;
};

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

describe('runReviewCaptureSuccessorBenchmarkOverlayRetentionContract script', () => {
  it('retains the governed benchmark overlay and retention contract', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-benchmark-overlay-retention-contract-')
    );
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
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      authoritativeOutcome: 'authoritative',
      outputDirectory,
      governingRequirements: ['MPRR-REQ-158'],
      governingAdrs: ['ADR-0041'],
      benchmarkOverlay: {
        sampleCadenceHz: 1,
        authoritySources: [
          'windows-host-cpu',
          'windows-host-ram',
          'active-capture-volume-active-time',
          'active-capture-volume-transfer-rate',
          'active-capture-volume-available-storage'
        ],
        measuredState: 'fresh',
        propagatedState: 'carried-forward'
      },
      retentionPolicy: {
        segmentDurationSeconds: 10,
        evictionMode: 'storage-budget-based',
        storageBudgetScope: 'successor-artifact-root',
        evictionPolicy: 'delete-oldest-sealed-segment-first'
      }
    });

    const benchmarkContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).benchmarkContractPath)
    );
    const retentionContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).retentionContractPath)
    );
    const retainedProfile = readJson(String(payload.retainedProfilePath));

    expect(benchmarkContract).toMatchObject({
      schemaVersion: script.expectedBenchmarkContractSchema,
      benchmarkOverlay: {
        sampleCadenceHz: 1,
        freshnessSemantics: {
          measuredState: 'fresh',
          propagatedState: 'carried-forward',
          requiresExplicitStateTag: true
        }
      }
    });
    expect(benchmarkContract.benchmarkOverlay.authoritySources).toEqual(
      expect.arrayContaining([
        'windows-host-cpu',
        'windows-host-ram',
        'active-capture-volume-active-time',
        'active-capture-volume-transfer-rate',
        'active-capture-volume-available-storage'
      ])
    );
    expect(retentionContract).toMatchObject({
      schemaVersion: script.expectedRetentionContractSchema,
      retentionPolicy: {
        segmentationMode: 'time-based',
        segmentDurationSeconds: 10,
        evictionMode: 'storage-budget-based',
        storageBudgetScope: 'successor-artifact-root',
        evictionPolicy: 'delete-oldest-sealed-segment-first',
        requiresRetentionReceipt: true
      }
    });
    expect(retainedProfile.profileId).toBe(
      'successor-feedback-benchmark-overlay-retention-v1'
    );
  });
});
