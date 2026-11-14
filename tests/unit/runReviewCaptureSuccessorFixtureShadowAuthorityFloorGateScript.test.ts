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
  'runReviewCaptureSuccessorFixtureShadowAuthorityFloorGate.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedSuccessorFixtureShadowAuthorityFloorGateReceiptSchema: string;
};

describe('runReviewCaptureSuccessorFixtureShadowAuthorityFloorGate script', () => {
  it('retains one authority-floor receipt that keeps shadow feedback advisory only', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-fixture-shadow-authority-floor-')
    );
    const attemptRoot = path.join(tempRoot, 'vihs-vm-guest-ready-from-zero-attempt');
    const attemptId = 'vihs-vm-guest-ready-from-zero-shadow-authority-floor';

    const result = spawnSync(
      'node',
      [scriptPath, '--attempt-root', attemptRoot, '--attempt-id', attemptId, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedSuccessorFixtureShadowAuthorityFloorGateReceiptSchema,
      authoritativeOutcome: 'authoritative',
      attemptId,
      governingRequirements: ['MPRR-REQ-170'],
      governingAdrs: ['ADR-0043'],
      authoritativeAttemptClassification: 'governed-capture-floor-only',
      shadowPromotionAllowed: false,
      shadowOutcomeRetainedExplicitly: true,
      shadowOutcomeStatus: 'shadow-feedback-advisory-available',
      advisoryShadowFeedbackAvailable: true
    });

    expect(fs.existsSync(String(payload.receiptPath))).toBe(true);
    expect(payload.shadowReceipts).toMatchObject({
      shadowReceiptPath: expect.stringContaining(
        'successor-fixture-shadow-segment-emission-receipt.json'
      ),
      agentFeedbackReceiptPath: expect.stringContaining(
        'successor-fixture-shadow-agent-feedback-reader-receipt.json'
      )
    });
  });
});
