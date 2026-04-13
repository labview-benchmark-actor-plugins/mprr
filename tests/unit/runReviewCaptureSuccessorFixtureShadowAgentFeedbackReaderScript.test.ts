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
  'runReviewCaptureSuccessorFixtureShadowAgentFeedbackReader.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedSuccessorFixtureShadowAgentFeedbackReaderReceiptSchema: string;
  runReviewCaptureSuccessorFixtureShadowAgentFeedbackReader: (options: {
    attemptRoot: string;
    attemptId: string;
  }) => Record<string, unknown>;
};

describe('runReviewCaptureSuccessorFixtureShadowAgentFeedbackReader script', () => {
  it('retains one advisory packet-derived feedback proof on successor shadow artifacts', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-fixture-shadow-agent-feedback-')
    );
    const attemptRoot = path.join(tempRoot, 'vihs-vm-guest-ready-from-zero-attempt');
    const attemptId = 'vihs-vm-guest-ready-from-zero-shadow-feedback';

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
    expect(typeof script.runReviewCaptureSuccessorFixtureShadowAgentFeedbackReader).toBe(
      'function'
    );
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedSuccessorFixtureShadowAgentFeedbackReaderReceiptSchema,
      authoritativeOutcome: 'authoritative',
      attemptId,
      attemptRoot,
      shadowDirectory: path.join(attemptRoot, 'successor-shadow'),
      governingRequirements: ['MPRR-REQ-169'],
      governingAdrs: ['ADR-0043'],
      feedbackClassification: {
        classification: 'advisory-agent-feedback',
        advisorySurface: 'agent-or-operator-assistance',
        authoritativeCaptureTruth: false,
        preserveAuthorityFloor: true
      },
      primaryLookupKey: 'packetTimestamp',
      publicationState: 'published-readable',
      byteEquivalent: true,
      sameSegmentCrossCheck: true
    });

    expect(String(payload.resolvedSegmentId)).toContain(`${attemptId}-segment-0001`);
    expect(fs.existsSync(String(payload.runtimeManifestPath))).toBe(true);
    expect(fs.existsSync(String(payload.receiptPath))).toBe(true);
    const proofArtifacts = payload.proofArtifacts as Record<string, unknown>;
    expect(fs.existsSync(String(proofArtifacts.reconstructedImagePath))).toBe(true);
    expect(fs.existsSync(String(proofArtifacts.crossCheckProofPath))).toBe(true);
    expect(String(proofArtifacts.screenshotFallbackPath)).toContain(
      'successor-shadow-segment-screenshot-fallback.png'
    );
  });
});
