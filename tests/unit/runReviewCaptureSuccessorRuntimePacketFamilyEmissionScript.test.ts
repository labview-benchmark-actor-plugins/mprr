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
  'runReviewCaptureSuccessorRuntimePacketFamilyEmission.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
};

describe('runReviewCaptureSuccessorRuntimePacketFamilyEmission script', () => {
  it('retains one authoritative proof of actual successor packet-family emission', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-successor-runtime-packets-'));
    const outputDirectory = path.join(tempRoot, 'runtime');

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'mprr-successor-runtime-packet-family-smoke',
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
      attemptId: 'mprr-successor-runtime-packet-family-smoke',
      governingRequirements: ['MPRR-REQ-162'],
      governingAdrs: ['ADR-0041', 'ADR-0042'],
      packetFamilyEmissionStatus: 'packet-families-emitted',
      shortPacketFamily: {
        frameStartPacketKind: 'frame-start',
        frameStartPayloadUse: 'benchmark-data',
        frameEndPacketKind: 'frame-end',
        frameEndHeaderSummaryFacts: ['eventCountByKind', 'eventDigest'],
        frameEndPayloadEventFacts: ['eventKind', 'eventTimestamp', 'eventData'],
        synchronizationPlacement: ['between-frame-pairs']
      },
      longPacketFamily: {
        packetKind: 'frame-payload',
        headerPayloadSizeField: 'payloadByteCount',
        imageReconstructionMode: 'byte-equivalent',
        synchronizationPlacement: [
          'after-every-long-packet',
          'after-every-long-packet'
        ]
      }
    });

    const proofReceiptPath = path.join(
      outputDirectory,
      'successor-runtime-packet-family-emission-receipt.json'
    );
    expect(fs.existsSync(proofReceiptPath)).toBe(true);
  });
});
