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
  'runReviewCaptureSuccessorPairedSealedSegmentContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedPublicationContractSchema: string;
  expectedLookupContractSchema: string;
  expectedArtifactContractSchema: string;
};

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

describe('runReviewCaptureSuccessorPairedSealedSegmentContract script', () => {
  it('retains the governed paired sealed segment publication and lookup contract', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-paired-sealed-segment-contract-')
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
      governingRequirements: ['MPRR-REQ-156'],
      governingAdrs: ['ADR-0041'],
      publicationBoundary: {
        publicationMode: 'sealed-only',
        targetSegmentDurationSeconds: 10,
        maxFeedbackLagSeconds: 10,
        sharedSegmentIdentityField: 'segmentId'
      },
      lookupBoundary: {
        primaryExternalLookupKey: 'packetTimestamp',
        secondaryLookupKeys: ['frameOrdinal', 'segmentOffset']
      }
    });

    const publicationContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).publicationContractPath)
    );
    const artifactContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).artifactContractPath)
    );
    const lookupContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).lookupContractPath)
    );
    const retainedProfile = readJson(String(payload.retainedProfilePath));

    expect(publicationContract).toMatchObject({
      schemaVersion: script.expectedPublicationContractSchema,
      publicationBoundary: {
        publicationMode: 'sealed-only',
        sharedSegmentIdentityField: 'segmentId',
        targetSegmentDurationSeconds: 10,
        maxFeedbackLagSeconds: 10,
        publishesShortAndLongAsOneUnit: true
      }
    });
    expect(artifactContract).toMatchObject({
      schemaVersion: script.expectedArtifactContractSchema,
      artifactContract: {
        shortArtifactFileName: 'successor-short.tdms',
        longArtifactFileName: 'successor-long.tdms',
        manifestFileName: 'successor-paired-sealed-segment-manifest.json',
        publicationReceiptFileName: 'successor-paired-sealed-segment-publication-receipt.json'
      }
    });
    expect(artifactContract.requiredManifestFields).toEqual(
      expect.arrayContaining([
        'segmentId',
        'shortArtifactRelativePath',
        'longArtifactRelativePath',
        'firstPacketTimestamp',
        'lastPacketTimestamp',
        'firstFrameOrdinal',
        'lastFrameOrdinal',
        'sealedAtUtc'
      ])
    );
    expect(lookupContract).toMatchObject({
      schemaVersion: script.expectedLookupContractSchema,
      lookupContract: {
        primaryExternalLookupKey: 'packetTimestamp',
        secondaryLookupKeys: ['frameOrdinal', 'segmentOffset']
      }
    });
    expect(retainedProfile.profileId).toBe('successor-feedback-paired-sealed-segment-v1');
  });
});
