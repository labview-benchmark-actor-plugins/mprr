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
  'runReviewCaptureSuccessorFixtureShadowAdoptionProof.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedSuccessorFixtureShadowAdoptionProofReceiptSchema: string;
};

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

describe('runReviewCaptureSuccessorFixtureShadowAdoptionProof script', () => {
  it('retains an authoritative downstream proof when the real-attempt shadow evidence is complete', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-shadow-adoption-proof-'));
    const attemptOutputDirectory = path.join(tempRoot, 'vihs-vm-guest-ready-from-zero-proof');
    const shadowDirectory = path.join(attemptOutputDirectory, 'successor-shadow');
    const runtimeManifestPath = path.join(
      shadowDirectory,
      'successor-fixture-shadow-runtime-manifest.json'
    );
    const writerReceiptPath = path.join(
      shadowDirectory,
      'writer-publication-receipts',
      'published-readable-receipt-0001.json'
    );
    const readerEvidenceReceiptPath = path.join(
      shadowDirectory,
      'reader-evidence-receipts',
      'reader-evidence-receipt-0001.json'
    );
    const shadowReceiptPath = path.join(
      shadowDirectory,
      'successor-fixture-shadow-segment-emission-receipt.json'
    );
    const agentFeedbackReceiptPath = path.join(
      shadowDirectory,
      'successor-fixture-shadow-agent-feedback-reader-receipt.json'
    );
    const authorityFloorReceiptPath = path.join(
      shadowDirectory,
      'successor-fixture-shadow-authority-floor-gate-receipt.json'
    );

    writeJson(writerReceiptPath, {
      generatedAtUtc: '2026-04-13T00:00:00.000Z',
      receiptType: 'published-readable-receipt',
      publicationState: 'published-readable'
    });
    writeJson(readerEvidenceReceiptPath, {
      generatedAtUtc: '2026-04-13T00:00:00.040Z',
      evidenceType: 'read-position'
    });
    writeJson(runtimeManifestPath, {
      segments: [
        {
          segmentId: 'shadow-segment-0001',
          publicationState: 'published-readable',
          writerPublicationReceiptRelativePath:
            'writer-publication-receipts/published-readable-receipt-0001.json',
          readerEvidenceReceiptRelativePath:
            'reader-evidence-receipts/reader-evidence-receipt-0001.json'
        }
      ]
    });
    writeJson(shadowReceiptPath, {
      receiptPath: shadowReceiptPath,
      authoritativeOutcome: 'authoritative',
      runtimeManifestPath
    });
    writeJson(agentFeedbackReceiptPath, {
      receiptPath: agentFeedbackReceiptPath,
      generatedAtUtc: '2026-04-13T00:00:00.066Z',
      authoritativeOutcome: 'authoritative',
      resolvedSegmentId: 'shadow-segment-0001',
      byteEquivalent: true,
      sameSegmentCrossCheck: true,
      feedbackClassification: {
        classification: 'advisory-agent-feedback'
      }
    });
    writeJson(authorityFloorReceiptPath, {
      receiptPath: authorityFloorReceiptPath,
      authoritativeOutcome: 'authoritative',
      authoritativeAttemptClassification: 'governed-capture-floor-only',
      shadowPromotionAllowed: false,
      shadowOutcomeRetainedExplicitly: true
    });
    writeJson(
      path.join(attemptOutputDirectory, 'virtualbox-vm-guest-ready-from-zero-receipt.json'),
      {
        authorityStatus: 'authoritative',
        successorShadow: {
          receiptPath: shadowReceiptPath,
          authoritativeOutcome: 'authoritative',
          runtimeManifestPath
        },
        successorShadowAgentFeedback: {
          receiptPath: agentFeedbackReceiptPath,
          generatedAtUtc: '2026-04-13T00:00:00.066Z',
          authoritativeOutcome: 'authoritative',
          resolvedSegmentId: 'shadow-segment-0001',
          byteEquivalent: true,
          sameSegmentCrossCheck: true,
          feedbackClassification: {
            classification: 'advisory-agent-feedback'
          }
        },
        successorShadowAuthorityFloor: {
          receiptPath: authorityFloorReceiptPath,
          authoritativeOutcome: 'authoritative',
          authoritativeAttemptClassification: 'governed-capture-floor-only',
          shadowPromotionAllowed: false,
          shadowOutcomeRetainedExplicitly: true
        }
      }
    );

    const result = spawnSync(
      'node',
      [scriptPath, '--attempt-output-dir', attemptOutputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedSuccessorFixtureShadowAdoptionProofReceiptSchema,
      status: 'authoritative',
      governingRequirements: ['MPRR-REQ-171'],
      proofBoundary: {
        shadowArtifactsRetained: true,
        advisoryFeedbackRetained: true,
        authorityFloorRetained: true,
        sameSegmentCrossCheck: true,
        byteEquivalent: true,
        publicationState: 'published-readable',
        authoritativeAttemptClassification: 'governed-capture-floor-only'
      }
    });
    expect((payload.feedbackBudget as Record<string, unknown>).measuredFeedbackLagMilliseconds).toBe(66);
    expect(fs.existsSync(String(payload.receiptPath))).toBe(true);
  });

  it('retains a blocked proof when the real attempt predates successor shadow adoption', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-shadow-adoption-blocked-'));
    const attemptOutputDirectory = path.join(tempRoot, 'vihs-vm-guest-ready-from-zero-blocked');
    writeJson(
      path.join(attemptOutputDirectory, 'virtualbox-vm-guest-ready-from-zero-receipt.json'),
      {
        authorityStatus: 'authoritative'
      }
    );

    const result = spawnSync(
      'node',
      [scriptPath, '--attempt-output-dir', attemptOutputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedSuccessorFixtureShadowAdoptionProofReceiptSchema,
      status: 'blocked'
    });
    expect(Array.isArray(payload.blockingReasons)).toBe(true);
    expect(String(JSON.stringify(payload.blockingReasons))).toContain(
      'successor-shadow-receipt-missing'
    );
  });
});
