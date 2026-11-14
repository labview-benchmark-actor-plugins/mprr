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
  'runReviewCaptureSuccessorSchemaContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedActivationContractSchema: string;
  expectedAuthorityContractSchema: string;
  expectedMigrationContractSchema: string;
};

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

describe('runReviewCaptureSuccessorSchemaContract script', () => {
  it('retains the governed successor experimental-mode activation and migration boundary contract', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-successor-schema-contract-'));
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
      governingRequirements: ['MPRR-REQ-155'],
      governingAdrs: ['ADR-0041'],
      activationRule: {
        defaultRuntimeMode: 'governed-v1',
        successorRuntimeMode: 'successor-experimental',
        activationMode: 'explicit-opt-in-only',
        requiresExplicitProfileSelection: true
      },
      transportSchemaBoundary: {
        currentFrozenTransportSchemaId: '1.0',
        defaultActiveSchemaId: '1.0',
        successorExperimentalSchemaId: 'successor-feedback-experimental-v1'
      },
      authoritySurfaceCounts: {
        authoritativeCore: 6,
        diagnosticOverlays: 3
      }
    });

    const activationContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).activationContractPath)
    );
    const authorityContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).authorityContractPath)
    );
    const migrationContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).migrationContractPath)
    );
    const retainedProfile = readJson(String(payload.retainedProfilePath));

    expect(activationContract).toMatchObject({
      schemaVersion: script.expectedActivationContractSchema,
      activationRule: {
        activationMode: 'explicit-opt-in-only',
        defaultRuntimeMode: 'governed-v1',
        successorRuntimeMode: 'successor-experimental',
        requiresExplicitProfileSelection: true,
        activationInputs: {
          profileFlag: '--successor-schema-profile',
          profileEnvVar: 'MPRR_SUCCESSOR_SCHEMA_PROFILE'
        }
      }
    });
    expect(authorityContract).toMatchObject({
      schemaVersion: script.expectedAuthorityContractSchema,
      authoritySurface: {
        authoritativeCore: expect.arrayContaining([
          'successor-short-packet-family',
          'successor-long-packet-family',
          'sealed-segment-writer-reader-handshake'
        ]),
        diagnosticOverlays: expect.arrayContaining([
          'benchmark-overlay',
          'future-dashboard-consumer'
        ])
      }
    });
    expect(migrationContract).toMatchObject({
      schemaVersion: script.expectedMigrationContractSchema,
      migrationBoundary: {
        productionDefaultMode: 'governed-v1',
        successorModeAvailability: 'experimental-only',
        defaultReplayAuthorityRemainsCurrentSchema: true,
        supportsDefaultDualWrite: false,
        requiresDedicatedSuccessorArtifacts: true,
        allowInPlaceCurrentSchemaMutation: false,
        defaultDualWriteEnabled: false
      }
    });
    expect(retainedProfile.profileId).toBe('successor-feedback-experimental-v1');
  });
});
