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
  'runReviewCaptureSuccessorRuntimeHandshakeReaderReceipts.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
};

describe('runReviewCaptureSuccessorRuntimeHandshakeReaderReceipts script', () => {
  it('retains one authoritative proof of successor runtime handshake receipts', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-successor-runtime-handshake-'));
    const outputDirectory = path.join(tempRoot, 'runtime');

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'mprr-successor-runtime-handshake-smoke',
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
      attemptId: 'mprr-successor-runtime-handshake-smoke',
      governingRequirements: ['MPRR-REQ-164'],
      governingAdrs: ['ADR-0041', 'ADR-0042'],
      phaseModel: '4-phase',
      phaseIds: [
        'writer-seals-paired-segment',
        'writer-publishes-readable-paired-segment',
        'reader-consumes-published-readable-paired-segment',
        'reader-retains-read-evidence'
      ],
      publishedReadableState: 'published-readable',
      writerPublicationReceiptCount: 2,
      readerEvidenceReceiptCount: 2,
      retainedSegmentIds: [
        'mprr-successor-runtime-handshake-smoke-segment-0002',
        'mprr-successor-runtime-handshake-smoke-segment-0003'
      ],
      firstPublishedReadableReceipt: {
        phaseId: 'writer-publishes-readable-paired-segment',
        segmentId: 'mprr-successor-runtime-handshake-smoke-segment-0002',
        receiptType: 'published-readable-receipt',
        publicationState: 'published-readable'
      },
      firstReaderEvidenceReceipt: {
        segmentId: 'mprr-successor-runtime-handshake-smoke-segment-0002',
        evidenceType: 'read-position',
        consumerId: 'successor-self-test-reader-v1',
        consumedPublicationState: 'published-readable',
        phaseThreeId: 'reader-consumes-published-readable-paired-segment',
        phaseFourId: 'reader-retains-read-evidence',
        readPosition: {
          shortPacketIndex: 4,
          longPacketIndex: 3
        }
      }
    });

    const proofReceiptPath = path.join(
      outputDirectory,
      'successor-runtime-handshake-reader-receipts-receipt.json'
    );
    expect(fs.existsSync(proofReceiptPath)).toBe(true);
  });
});
