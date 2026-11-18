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
  'runReviewCaptureWindowsZeroCopyPacketHarnessRateProfiles.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSetSchema: string;
  defaultProfiles: string[];
  supportedProfiles: string[];
};

describe('runReviewCaptureWindowsZeroCopyPacketHarnessRateProfiles script', () => {
  it(
    'retains governed non-storage rate profiles with realized timing and byte-rate facts',
    { timeout: 40000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-rate-profiles-'));
      const outputDirectory = path.join(tempRoot, 'rate-profiles-output');

      const result = spawnSync(
        'node',
        [scriptPath, '--output-dir', outputDirectory, '--attempt-id', 'mprr-zero-copy-rate-profiles-smoke', '--json'],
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
        attemptId: 'mprr-zero-copy-rate-profiles-smoke',
        outputDirectory,
        authoritativeOutcome: 'authoritative',
        governedProfileNames: script.defaultProfiles
      });
      expect(script.supportedProfiles).toContain('real-E-near-full');
      expect(script.supportedProfiles).toContain('real-E-full');

      const profileResults = payload.profileResults as Array<Record<string, unknown>>;
      expect(profileResults).toHaveLength(script.defaultProfiles.length);

      const byProfile = new Map(
        profileResults.map((profile) => [String(profile.profileName), profile])
      );
      expect(byProfile.get('steady')).toMatchObject({
        payloadSourceMode: 'prerecorded-playback',
        profileOutcome: 'authoritative'
      });
      expect(byProfile.get('boundary-crossing')).toMatchObject({
        payloadSourceMode: 'prerecorded-playback',
        profileOutcome: 'authoritative'
      });
      expect(byProfile.get('burst')).toMatchObject({
        payloadSourceMode: 'generated-synthetic',
        profileOutcome: 'authoritative'
      });

      const steadySummary = byProfile.get('steady')?.rateProfileSummary as Record<string, unknown>;
      const jitteredSummary = byProfile.get('jittered')?.rateProfileSummary as Record<string, unknown>;
      const asymmetricSummary = byProfile.get('asymmetric-short-vs-long')?.rateProfileSummary as Record<string, unknown>;
      const steadyLongRate = Number(steadySummary.realizedLongPacketByteRateBytesPerSecond);
      const asymmetricLongRate = Number(asymmetricSummary.realizedLongPacketByteRateBytesPerSecond);

      expect(Number(steadySummary.maxAbsoluteTimingAdjustmentMilliseconds)).toBe(0);
      expect(Number(jitteredSummary.maxAbsoluteTimingAdjustmentMilliseconds)).toBeGreaterThan(0);
      expect(asymmetricLongRate).toBeGreaterThan(steadyLongRate);
      expect(Number(asymmetricSummary.payloadPaddingBytes)).toBeGreaterThan(
        Number(steadySummary.payloadPaddingBytes)
      );

      for (const profile of profileResults) {
        const profileConfigPath = String(profile.profileConfigPath);
        expect(fs.existsSync(profileConfigPath)).toBe(true);
        const summary = profile.rateProfileSummary as Record<string, unknown>;
        expect(Number(summary.realizedWindowMilliseconds)).toBeGreaterThan(0);
        expect(Number(summary.realizedLongPacketByteRateBytesPerSecond)).toBeGreaterThan(0);
      }
    }
  );

  it('fails closed on a storage-pressure profile when no storage root is named', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-rate-profiles-no-root-'));
    const env = { ...process.env };
    delete env.MPRR_STORAGE_PRESSURE_ROOT;

    const result = spawnSync(
      'node',
      [scriptPath, '--output-dir', path.join(tempRoot, 'out'), '--profile', 'real-E-full', '--json'],
      { cwd: tempRoot, encoding: 'utf8', env, shell: false }
    );

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      'Name a dedicated root with --storage-root <path> or MPRR_STORAGE_PRESSURE_ROOT.'
    );
  });
});
