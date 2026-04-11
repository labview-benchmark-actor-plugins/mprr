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
  'runReviewCaptureSelfTestStressProfiles.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  profileDefinitions: Record<string, { profileClass: string }>;
  supportedProfiles: string[];
};

describe('runReviewCaptureSelfTestStressProfiles script', () => {
  it('retains short-run, burst, soak, and resource-pressure profile evidence in one governed receipt', { timeout: 60000 }, () => {
    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-self-test-stress-'));
    const result = spawnSync(
      'node',
      [scriptPath, '--output-dir', outputDirectory, '--json'],
      {
        cwd: outputDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      outputDirectory,
      authoritativeOutcome: 'authoritative',
      executedProfileCount: 4,
      profilesExecuted: script.supportedProfiles
    });
    expect(fs.existsSync(payload.receiptPath)).toBe(true);

    const resultsByProfile = new Map(
      (payload.profileResults as Array<Record<string, unknown>>).map((entry) => [String(entry.profile), entry])
    );

    expect(resultsByProfile.get('short-run')).toMatchObject({
      profileClass: script.profileDefinitions['short-run'].profileClass,
      profileExpectationSatisfied: true,
      expectedOutcome: 'authoritative',
      actualOutcome: 'authoritative',
      replayPlanPacketCount: 5,
      comparedEventCount: 5,
      tdmsTimingMaxAbsoluteSkewMilliseconds: 0,
      readerProjectionMaxAbsoluteSkewMilliseconds: 0
    });
    expect(fs.existsSync(String(resultsByProfile.get('short-run')?.conformanceReceiptPath))).toBe(true);

    expect(resultsByProfile.get('burst')).toMatchObject({
      profileClass: script.profileDefinitions.burst.profileClass,
      profileExpectationSatisfied: true,
      expectedOutcome: 'authoritative',
      actualOutcome: 'authoritative',
      replayPlanPacketCount: 8,
      comparedEventCount: 8,
      tdmsTimingMaxAbsoluteSkewMilliseconds: 0,
      readerProjectionMaxAbsoluteSkewMilliseconds: 0
    });
    expect(fs.existsSync(String(resultsByProfile.get('burst')?.conformanceReceiptPath))).toBe(true);

    expect(resultsByProfile.get('soak')).toMatchObject({
      profileClass: script.profileDefinitions.soak.profileClass,
      profileExpectationSatisfied: true,
      expectedRunAuthorityStatus: 'authoritative',
      actualRunAuthorityStatus: 'authoritative',
      packetCount: 48,
      readerAuthoritativeOutcome: 'authoritative',
      readerCorruptionClass: 'none',
      readerPacketCount: 48,
      backlogEventCount: 0,
      overflowEventCount: 0,
      memoryGrowthClassification: 'stable',
      tailFloorSatisfied: true
    });
    expect(fs.existsSync(String(resultsByProfile.get('soak')?.reliabilityReceiptPath))).toBe(true);

    expect(resultsByProfile.get('resource-pressure')).toMatchObject({
      profileClass: script.profileDefinitions['resource-pressure'].profileClass,
      profileExpectationSatisfied: true,
      expectedRunAuthorityStatus: 'non-authoritative',
      actualRunAuthorityStatus: 'non-authoritative',
      packetCount: 12,
      readerAuthoritativeOutcome: 'authoritative',
      readerCorruptionClass: 'none',
      readerPacketCount: 12,
      memoryGrowthClassification: 'growing',
      tailFloorSatisfied: false
    });
    expect(Number(resultsByProfile.get('resource-pressure')?.backlogEventCount ?? 0)).toBeGreaterThan(0);
    expect(Number(resultsByProfile.get('resource-pressure')?.overflowEventCount ?? 0)).toBeGreaterThan(0);
    expect(fs.existsSync(String(resultsByProfile.get('resource-pressure')?.reliabilityReceiptPath))).toBe(true);
  });
});
