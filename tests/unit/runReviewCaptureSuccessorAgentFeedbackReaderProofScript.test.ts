import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSuccessorAgentFeedbackReaderProof.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
};

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

function sha256(filePath: string) {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

describe('runReviewCaptureSuccessorAgentFeedbackReaderProof script', () => {
  it('retains the governed sealed-only agent-feedback proof', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-agent-feedback-reader-proof-')
    );
    const outputDirectory = path.join(tempRoot, 'proof');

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
      governingRequirements: ['MPRR-REQ-160'],
      governingAdrs: ['ADR-0041'],
      lookupResolution: {
        primaryLookupKey: 'packetTimestamp',
        packetTimestamp: '2026-04-12T21:40:00.000Z',
        segmentId: 'successor-segment-0001',
        publicationState: 'published-readable',
        frameOrdinal: 120,
        segmentOffset: 4096
      },
      feedbackBudget: {
        maxFeedbackLagSeconds: 10,
        measuredFeedbackLagSeconds: 9,
        withinTarget: true,
        characterizationBasis: 'governed-machine-capability'
      },
      packetDerivedImage: {
        payloadSource: 'long-packet-payload',
        byteEquivalenceRequired: true,
        digestAlgorithm: 'sha256'
      },
      screenshotFallbackCrossCheck: {
        retainedPerSealedSegment: true,
        crossCheckScope: 'same-sealed-segment',
        byteEquivalent: true
      }
    });

    const proofArtifacts = payload.proofArtifacts as Record<string, string>;
    const publishedReadableSegment = readJson(proofArtifacts.publishedReadableSegmentPath);
    const crossCheckProof = readJson(proofArtifacts.crossCheckProofPath);

    expect(publishedReadableSegment).toMatchObject({
      segmentId: 'successor-segment-0001',
      publicationState: 'published-readable',
      primaryLookupKey: 'packetTimestamp',
      packetTimestamp: '2026-04-12T21:40:00.000Z'
    });
    expect(crossCheckProof).toMatchObject({
      segmentId: 'successor-segment-0001',
      sameSealedSegment: true,
      byteEquivalent: true,
      retainedPerSealedSegment: true
    });

    const payloadDigest = sha256(proofArtifacts.longPayloadPath);
    const imageDigest = sha256(proofArtifacts.packetDerivedImagePath);
    const screenshotDigest = sha256(proofArtifacts.screenshotFallbackPath);

    expect(imageDigest).toBe(payloadDigest);
    expect(screenshotDigest).toBe(payloadDigest);
    expect(crossCheckProof.packetDerivedImageSha256).toBe(payloadDigest);
    expect(crossCheckProof.screenshotFallbackSha256).toBe(payloadDigest);
  });
});
