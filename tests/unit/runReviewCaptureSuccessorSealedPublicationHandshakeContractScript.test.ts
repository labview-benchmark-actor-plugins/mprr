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
  'runReviewCaptureSuccessorSealedPublicationHandshakeContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedSynchronizationContractSchema: string;
  expectedHandshakeContractSchema: string;
};

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

describe('runReviewCaptureSuccessorSealedPublicationHandshakeContract script', () => {
  it('retains the governed synchronization-pattern and sealed publication handshake contract', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-sealed-publication-handshake-contract-')
    );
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
      governingRequirements: ['MPRR-REQ-159'],
      governingAdrs: ['ADR-0041'],
      synchronizationPattern: {
        storageMode: 'in-band',
        shortStreamPlacement: 'between-frame-pairs',
        longStreamPlacement: 'after-every-long-packet',
        responsibilities: ['parsing-recovery', 'inter-packet-timing-measurement'],
        excludedAuthority: ['sealed-publication-authority']
      },
      sealedPublicationHandshake: {
        phaseModel: '4-phase',
        coordinatorScope: 'sealed-paired-segment-boundary',
        phaseIds: [
          'writer-seals-paired-segment',
          'writer-publishes-readable-paired-segment',
          'reader-consumes-published-readable-paired-segment',
          'reader-retains-read-evidence'
        ],
        publicationInvariants: [
          'sealed-before-publish',
          'shared-segment-identity',
          'reader-rejects-unpublished-segments',
          'read-evidence-retained-per-segment'
        ]
      }
    });

    const synchronizationContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).synchronizationContractPath)
    );
    const handshakeContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).handshakeContractPath)
    );
    const retainedProfile = readJson(String(payload.retainedProfilePath));

    expect(synchronizationContract).toMatchObject({
      schemaVersion: script.expectedSynchronizationContractSchema,
      synchronizationPattern: {
        storageMode: 'in-band',
        shortStreamPlacement: 'between-frame-pairs',
        longStreamPlacement: 'after-every-long-packet'
      }
    });
    expect(synchronizationContract.synchronizationPattern.responsibilities).toEqual(
      expect.arrayContaining(['parsing-recovery', 'inter-packet-timing-measurement'])
    );
    expect(synchronizationContract.synchronizationPattern.excludedAuthority).toEqual(
      ['sealed-publication-authority']
    );

    expect(handshakeContract).toMatchObject({
      schemaVersion: script.expectedHandshakeContractSchema,
      sealedPublicationHandshake: {
        phaseModel: '4-phase',
        coordinatorScope: 'sealed-paired-segment-boundary'
      }
    });
    expect(
      (handshakeContract.sealedPublicationHandshake as Record<string, unknown>).phases
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          phaseNumber: 1,
          phaseId: 'writer-seals-paired-segment'
        }),
        expect.objectContaining({
          phaseNumber: 4,
          phaseId: 'reader-retains-read-evidence'
        })
      ])
    );
    expect(retainedProfile.profileId).toBe(
      'successor-feedback-sealed-publication-handshake-v1'
    );
  });
});
