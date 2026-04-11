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
  'runReviewCaptureSelfTestFailClosedGate.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
};
// eslint-disable-next-line @typescript-eslint/no-var-requires
const stressProfilesScript = require(path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSelfTestStressProfiles.js'
)) as {
  expectedReceiptSchema: string;
  supportedProfiles: string[];
};

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildStressReceipt(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    schemaVersion: stressProfilesScript.expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    executedProfileCount: stressProfilesScript.supportedProfiles.length,
    profilesExecuted: stressProfilesScript.supportedProfiles,
    profileResults: stressProfilesScript.supportedProfiles.map((profile) => ({
      profile,
      profileExpectationSatisfied: true
    })),
    ...overrides
  };
}

describe('runReviewCaptureSelfTestFailClosedGate script', () => {
  it('passes when the latest self-test stress receipt is recent and authoritative', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-self-test-gate-pass-'));
    const stressReceiptPath = path.join(tempRoot, 'stress', 'self-test-stress-profiles-receipt.json');
    const outputPath = path.join(tempRoot, 'gate', 'self-test-fail-closed-gate.json');
    writeJson(stressReceiptPath, buildStressReceipt());

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--stress-evidence-root',
        path.join(tempRoot, 'stress'),
        '--output-path',
        outputPath,
        '--json'
      ],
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
      gateStatus: 'authoritative',
      nextAdvisedAction: 'allow-downstream-promotion',
      blockingReasons: [],
      evaluatedStressReceiptPath: stressReceiptPath,
      missingProfiles: [],
      failedProfiles: []
    });
    expect(fs.existsSync(outputPath)).toBe(true);
  });

  it('fails closed when self-test evidence is missing', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-self-test-gate-missing-'));
    const outputPath = path.join(tempRoot, 'gate.json');
    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--stress-evidence-root',
        path.join(tempRoot, 'missing-root'),
        '--output-path',
        outputPath,
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    const payload = JSON.parse(result.stdout);
    expect(payload).toMatchObject({
      gateStatus: 'blocked',
      nextAdvisedAction: 'rerun-review-capture-self-test-stress-profiles'
    });
    expect(payload.blockingReasons).toContain('missing-self-test-evidence');
    expect(payload.missingProfiles).toEqual(stressProfilesScript.supportedProfiles);
  });

  it('fails closed when the latest self-test evidence is stale', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-self-test-gate-stale-'));
    const stressReceiptPath = path.join(tempRoot, 'stress', 'self-test-stress-profiles-receipt.json');
    const outputPath = path.join(tempRoot, 'gate.json');
    writeJson(
      stressReceiptPath,
      buildStressReceipt({
        generatedAtUtc: '2026-01-01T00:00:00.000Z'
      })
    );

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--stress-evidence-root',
        path.join(tempRoot, 'stress'),
        '--output-path',
        outputPath,
        '--max-age-hours',
        '24',
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    const payload = JSON.parse(result.stdout);
    expect(payload.gateStatus).toBe('blocked');
    expect(payload.blockingReasons).toContain('stale-self-test-evidence');
    expect(payload.evaluatedStressReceiptPath).toBe(stressReceiptPath);
  });

  it('fails closed when the latest self-test evidence is non-authoritative', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-self-test-gate-nonauth-'));
    const stressReceiptPath = path.join(tempRoot, 'stress', 'self-test-stress-profiles-receipt.json');
    const outputPath = path.join(tempRoot, 'gate.json');
    writeJson(
      stressReceiptPath,
      buildStressReceipt({
        authoritativeOutcome: 'non-authoritative',
        profileResults: stressProfilesScript.supportedProfiles.map((profile, index) => ({
          profile,
          profileExpectationSatisfied: index !== 3
        }))
      })
    );

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--stress-evidence-root',
        path.join(tempRoot, 'stress'),
        '--output-path',
        outputPath,
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    const payload = JSON.parse(result.stdout);
    expect(payload.gateStatus).toBe('blocked');
    expect(payload.blockingReasons).toContain('non-authoritative-self-test-evidence');
    expect(payload.blockingReasons).toContain('failed-self-test-profiles');
    expect(payload.failedProfiles).toEqual(['resource-pressure']);
  });
});
