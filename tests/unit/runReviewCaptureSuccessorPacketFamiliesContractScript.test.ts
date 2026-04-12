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
  'runReviewCaptureSuccessorPacketFamiliesContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedShortPacketContractSchema: string;
  expectedLongPacketContractSchema: string;
  expectedSynchronizationPatternContractSchema: string;
};

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

describe('runReviewCaptureSuccessorPacketFamiliesContract script', () => {
  it('retains the governed successor short, long, and synchronization-pattern contract', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-successor-packet-families-contract-'));
    const outputDirectory = path.join(tempRoot, 'contract');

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
      governingRequirements: ['MPRR-REQ-157'],
      governingAdrs: ['ADR-0041'],
      shortPacketFamily: {
        frameStartPayloadCapability: 'general',
        frameEndHeaderSummaryRole: 'compact-user-event-summary',
        frameEndPayloadRole: 'authoritative-detailed-user-event-records'
      },
      longPacketFamily: {
        headerPayloadSizeField: 'payloadByteCount',
        imageReconstructionMode: 'byte-equivalent'
      },
      synchronizationPatternFamily: {
        shortStreamPlacement: 'between-frame-pairs',
        longStreamPlacement: 'after-every-long-packet',
        publicationAuthority: false
      }
    });

    const shortPacketContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).shortPacketContractPath)
    );
    const longPacketContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).longPacketContractPath)
    );
    const synchronizationPatternContract = readJson(
      String(
        (payload.contractArtifacts as Record<string, unknown>).synchronizationPatternContractPath
      )
    );
    const retainedProfile = readJson(String(payload.retainedProfilePath));

    expect(shortPacketContract).toMatchObject({
      schemaVersion: script.expectedShortPacketContractSchema,
      frameStart: {
        packetKind: 'frame-start',
        payloadCapability: 'general',
        firstAuthoritativePayloadUse: 'benchmark-data'
      },
      frameEnd: {
        packetKind: 'frame-end',
        headerSummaryRole: 'compact-user-event-summary',
        payloadRole: 'authoritative-detailed-user-event-records'
      }
    });
    expect(longPacketContract).toMatchObject({
      schemaVersion: script.expectedLongPacketContractSchema,
      longPacketFamily: {
        packetKind: 'frame-payload',
        authoritativeImageSource: true,
        headerPayloadSizeField: 'payloadByteCount',
        imageReconstructionMode: 'byte-equivalent'
      }
    });
    expect(longPacketContract.longPacketFamily.requiredHeaderFields).toEqual(
      expect.arrayContaining(['packetTimestamp', 'frameId', 'payloadDescriptorId', 'payloadByteCount'])
    );
    expect(synchronizationPatternContract).toMatchObject({
      schemaVersion: script.expectedSynchronizationPatternContractSchema,
      synchronizationPatternFamily: {
        storageMode: 'in-band',
        shortStreamPlacement: 'between-frame-pairs',
        longStreamPlacement: 'after-every-long-packet',
        publicationAuthority: false
      }
    });
    expect(synchronizationPatternContract.synchronizationPatternFamily.responsibilities).toEqual(
      expect.arrayContaining(['parsing-recovery', 'inter-packet-timing-measurement'])
    );
    expect(retainedProfile.profileId).toBe('successor-feedback-packet-families-v1');
  });
});
