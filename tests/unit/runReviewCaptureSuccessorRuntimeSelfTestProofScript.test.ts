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
  'runReviewCaptureSuccessorRuntimeSelfTestProof.js'
);
const packetDerivedImageReaderScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSuccessorRuntimePacketDerivedImageReader.js'
);
const defaultProfilePath = path.resolve(
  __dirname,
  '..',
  '..',
  'profiles',
  'review-capture',
  'successor-runtime.self-test-proof.profile.json'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
};

function writeJson(filePath: string, value: unknown) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

describe('runReviewCaptureSuccessorRuntimeSelfTestProof script', () => {
  it('retains one authoritative machine-characterization proof for successor runtime lag', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-successor-runtime-proof-'));
    const outputDirectory = path.join(tempRoot, 'runtime');

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'mprr-successor-runtime-proof-smoke',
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
      attemptId: 'mprr-successor-runtime-proof-smoke',
      governingRequirements: ['MPRR-REQ-166'],
      governingAdrs: ['ADR-0041', 'ADR-0042'],
      characterizedSegmentId: 'mprr-successor-runtime-proof-smoke-segment-0002',
      contractDriftChecks: {
        runtimeMode: 'successor-experimental',
        publicationState: 'published-readable',
        writerReceiptType: 'published-readable-receipt',
        readerEvidenceType: 'read-position',
        imageReconstructionMode: 'byte-equivalent',
        byteEquivalent: true,
        sameSegmentCrossCheck: true
      }
    });

    expect(receipt.feedbackBudget.maxFeedbackLagSeconds).toBe(10);
    expect(receipt.feedbackBudget.withinBudget).toBe(true);
    expect(receipt.feedbackBudget.measuredFeedbackLagMilliseconds).toBeGreaterThanOrEqual(0);
    expect(receipt.feedbackBudget.measuredFeedbackLagMilliseconds).toBeLessThanOrEqual(10000);

    const proofArtifacts = receipt.proofArtifacts as Record<string, string>;
    expect(fs.existsSync(proofArtifacts.characterizationPath)).toBe(true);
    expect(fs.existsSync(proofArtifacts.packetDerivedImagePath)).toBe(true);
    expect(fs.existsSync(proofArtifacts.screenshotFallbackPath)).toBe(true);
    expect(fs.existsSync(proofArtifacts.crossCheckProofPath)).toBe(true);
  });

  it('fails closed when the measured lag exceeds the governed budget', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-runtime-proof-over-budget-')
    );
    const outputDirectory = path.join(tempRoot, 'runtime');
    const profilePath = path.join(tempRoot, 'proof-profile.json');
    const profile = JSON.parse(fs.readFileSync(defaultProfilePath, 'utf8')) as Record<
      string,
      unknown
    >;
    (profile.feedbackBudget as Record<string, unknown>).maxFeedbackLagSeconds = 0;
    writeJson(profilePath, profile);

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--profile-path',
        profilePath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'mprr-successor-runtime-proof-over-budget',
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('exceeded the governed 0-second feedback budget');
  });

  it('fails closed when retained runtime artifacts drift from the frozen contract', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-successor-runtime-proof-drift-'));
    const outputDirectory = path.join(tempRoot, 'runtime');

    const seedResult = spawnSync(
      'node',
      [
        packetDerivedImageReaderScriptPath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'mprr-successor-runtime-proof-drift',
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );
    expect(seedResult.status, seedResult.stderr || seedResult.stdout).toBe(0);

    const packetDerivedReceiptPath = path.join(
      outputDirectory,
      'successor-runtime-packet-derived-image-reader-receipt.json'
    );
    const packetDerivedReceipt = JSON.parse(
      fs.readFileSync(packetDerivedReceiptPath, 'utf8')
    ) as Record<string, unknown>;
    packetDerivedReceipt.imageReconstructionMode = 'lossy';
    writeJson(packetDerivedReceiptPath, packetDerivedReceipt);

    const result = spawnSync(
      'node',
      [scriptPath, '--existing-output-dir', outputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('contract drift in image reconstruction mode');
  });
});
