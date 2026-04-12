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
  'runReviewCaptureSuccessorRuntimePacketDerivedImageReader.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
};

describe('runReviewCaptureSuccessorRuntimePacketDerivedImageReader script', () => {
  it('retains one authoritative proof of real packet-derived image resolution', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-successor-runtime-image-'));
    const outputDirectory = path.join(tempRoot, 'runtime');

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'mprr-successor-runtime-image-smoke',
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
      attemptId: 'mprr-successor-runtime-image-smoke',
      governingRequirements: ['MPRR-REQ-165'],
      governingAdrs: ['ADR-0041', 'ADR-0042'],
      resolvedSegmentId: 'mprr-successor-runtime-image-smoke-segment-0002',
      publicationState: 'published-readable',
      longPacketIndex: 0,
      imageReconstructionMode: 'byte-equivalent',
      screenshotFallbackRelativePath:
        'segments/segment-0002/successor-segment-screenshot-fallback.png',
      byteEquivalent: true,
      sameSegmentCrossCheck: true
    });

    const proofArtifacts = receipt.proofArtifacts as Record<string, string>;
    expect(fs.existsSync(proofArtifacts.reconstructedImagePath)).toBe(true);
    expect(fs.existsSync(proofArtifacts.screenshotFallbackPath)).toBe(true);
    expect(fs.existsSync(proofArtifacts.crossCheckProofPath)).toBe(true);
    expect(receipt.digests.reconstructedImageSha256).toBe(
      receipt.digests.screenshotFallbackSha256
    );
  });
});
