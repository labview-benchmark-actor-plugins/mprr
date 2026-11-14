import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'verifyReviewCaptureIndependentWitness.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  parseArgs: (argv: string[]) => {
    helpRequested: boolean;
    json: boolean;
    witnessReceiptPath: string | null;
    candidateFramePaths: string[];
    minimumSsim: number;
  };
  verifyReviewCaptureIndependentWitness: (
    options: {
      witness: {
        outputPath: string;
        screenBounds?: { width?: number; height?: number };
      };
      candidateFramePaths: string[];
      minimumSsim?: number;
      ffmpegPath?: string;
      cwd?: string;
    },
    deps?: {
      existsImpl?: (filePath: string) => boolean;
      readPngGeometryImpl?: (filePath: string) => { widthPixels: number; heightPixels: number };
      compareImagesImpl?: (options: {
        ffmpegPath?: string;
        referenceImagePath: string;
        candidateImagePath: string;
        cwd?: string;
      }) => { ssimAll: number };
    }
  ) => {
    authorityStatus: string;
    comparedFrameCount: number;
    geometryMatchedFrameCount: number;
    bestCandidate: { candidateFramePath: string; ssimAll: number } | null;
    candidateComparisons: Array<{ candidateFramePath: string; geometryMatched: boolean; reason: string }>;
    reason: string;
  };
};

describe('verifyReviewCaptureIndependentWitness', () => {
  it('parses witness and candidate frame arguments', () => {
    const parsed = script.parseArgs([
      '--witness-receipt-path',
      '/tmp/witness.json',
      '--candidate-frame',
      '/tmp/frame-1.png',
      '--candidate-frame',
      '/tmp/frame-2.png',
      '--minimum-ssim',
      '0.99',
      '--json'
    ]);

    expect(parsed.witnessReceiptPath).toBe('/tmp/witness.json');
    expect(parsed.candidateFramePaths).toEqual(['/tmp/frame-1.png', '/tmp/frame-2.png']);
    expect(parsed.minimumSsim).toBe(0.99);
    expect(parsed.json).toBe(true);
  });

  it('marks the witness authoritative when one geometry-matched frame meets the SSIM threshold', () => {
    const result = script.verifyReviewCaptureIndependentWitness(
      {
        witness: {
          outputPath: '/tmp/witness.png',
          screenBounds: { width: 1280, height: 800 }
        },
        candidateFramePaths: ['/tmp/frame-1.png', '/tmp/frame-2.png'],
        minimumSsim: 0.98
      },
      {
        existsImpl: () => true,
        readPngGeometryImpl: () => ({ widthPixels: 1280, heightPixels: 800 }),
        compareImagesImpl: ({ candidateImagePath }) => ({
          ssimAll: candidateImagePath.endsWith('frame-1.png') ? 0.972 : 0.993
        })
      }
    );

    expect(result.authorityStatus).toBe('authoritative');
    expect(result.comparedFrameCount).toBe(2);
    expect(result.geometryMatchedFrameCount).toBe(2);
    expect(result.bestCandidate?.candidateFramePath).toBe('/tmp/frame-2.png');
    expect(result.bestCandidate?.ssimAll).toBe(0.993);
  });

  it('fails closed when all candidate frames diverge in geometry', () => {
    const result = script.verifyReviewCaptureIndependentWitness(
      {
        witness: {
          outputPath: '/tmp/witness.png',
          screenBounds: { width: 1280, height: 800 }
        },
        candidateFramePaths: ['/tmp/frame-1.png']
      },
      {
        existsImpl: () => true,
        readPngGeometryImpl: () => ({ widthPixels: 1278, heightPixels: 800 })
      }
    );

    expect(result.authorityStatus).toBe('non-authoritative');
    expect(result.geometryMatchedFrameCount).toBe(0);
    expect(result.candidateComparisons[0].reason).toBe('geometry-mismatch:1280x800!=1278x800');
  });
});
