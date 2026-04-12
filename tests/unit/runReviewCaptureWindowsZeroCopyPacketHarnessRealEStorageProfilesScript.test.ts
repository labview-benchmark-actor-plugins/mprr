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
  'runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfiles.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSetSchema: string;
};

describe('runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfiles script', () => {
  it(
    'retains authoritative near-full storage evidence under a bounded writable-byte budget',
    { timeout: 20000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-real-e-near-full-'));
      const outputDirectory = path.join(tempRoot, 'storage-output');
      const storageRoot = path.join(tempRoot, 'storage-root');

      const result = spawnSync(
        'node',
        [
          scriptPath,
          '--profile',
          'real-E-near-full',
          '--output-dir',
          outputDirectory,
          '--storage-root',
          storageRoot,
          '--target-free-bytes',
          String(4 * 1024 * 1024),
          '--benchmark-rate-bytes-per-second',
          String(2 * 1024 * 1024),
          '--benchmark-duration-milliseconds',
          '1000',
          '--chunk-bytes',
          String(1024 * 1024),
          '--writable-byte-budget',
          String(10 * 1024 * 1024),
          '--json'
        ],
        {
          cwd: tempRoot,
          encoding: 'utf8',
          shell: false
        }
      );

      expect(result.status, result.stderr || result.stdout).toBe(0);
      const payload = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(payload).toMatchObject({
        schemaVersion: script.expectedReceiptSetSchema,
        authoritativeOutcome: 'authoritative'
      });

      const profile = (payload.profileResults as Array<Record<string, unknown>>)[0];
      expect(profile).toMatchObject({
        profileName: 'real-E-near-full',
        profileOutcome: 'authoritative'
      });
      const recovery = profile.recoveryOutcome as string;
      expect(recovery).toBe('recovered-space-restored');
      expect(Number(profile.freeSpaceAfterBenchmarkBytes)).toBeLessThanOrEqual(4 * 1024 * 1024);
      expect(Number(profile.realizedWriteRateBytesPerSecond)).toBeGreaterThan(0);
    }
  );

  it(
    'retains authoritative full-storage evidence with benchmark-write failure under a bounded writable-byte budget',
    { timeout: 20000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-real-e-full-'));
      const outputDirectory = path.join(tempRoot, 'storage-output');
      const storageRoot = path.join(tempRoot, 'storage-root');

      const result = spawnSync(
        'node',
        [
          scriptPath,
          '--profile',
          'real-E-full',
          '--output-dir',
          outputDirectory,
          '--storage-root',
          storageRoot,
          '--benchmark-rate-bytes-per-second',
          String(2 * 1024 * 1024),
          '--benchmark-duration-milliseconds',
          '1000',
          '--chunk-bytes',
          String(1024 * 1024),
          '--full-headroom-bytes',
          String(2 * 1024 * 1024),
          '--writable-byte-budget',
          String(5 * 1024 * 1024),
          '--json'
        ],
        {
          cwd: tempRoot,
          encoding: 'utf8',
          shell: false
        }
      );

      expect(result.status, result.stderr || result.stdout).toBe(0);
      const payload = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(payload).toMatchObject({
        schemaVersion: script.expectedReceiptSetSchema,
        authoritativeOutcome: 'authoritative'
      });

      const profile = (payload.profileResults as Array<Record<string, unknown>>)[0];
      expect(profile).toMatchObject({
        profileName: 'real-E-full',
        profileOutcome: 'authoritative',
        firstFailedWriteStage: 'benchmark-write',
        recoveryOutcome: 'recovered-space-restored'
      });
      expect(Number(profile.partialArtifactCount)).toBeGreaterThan(0);
    }
  );
});
