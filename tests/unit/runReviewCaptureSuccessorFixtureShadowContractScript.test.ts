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
  'runReviewCaptureSuccessorFixtureShadowContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedShadowActivationContractSchema: string;
  expectedAuthorityFloorContractSchema: string;
  expectedAttemptRootBoundaryContractSchema: string;
  expectedShadowContractReceiptSchema: string;
};

function readJson(filePath: string) {
  return JSON.parse(
    fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
  ) as Record<string, unknown>;
}

describe('runReviewCaptureSuccessorFixtureShadowContract script', () => {
  it('retains one explicit-opt-in successor shadow boundary beneath the same attempt root', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-successor-fixture-shadow-'));
    const attemptRoot = path.join(tempRoot, 'vihs-vm-guest-ready-from-zero-attempt');

    const result = spawnSync('node', [scriptPath, '--attempt-root', attemptRoot, '--json'], {
      cwd: tempRoot,
      encoding: 'utf8',
      shell: false
    });

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedShadowContractReceiptSchema,
      authoritativeOutcome: 'authoritative',
      attemptRoot,
      shadowDirectory: path.join(attemptRoot, 'successor-shadow'),
      governingRequirements: ['MPRR-REQ-167'],
      governingAdrs: ['ADR-0043'],
      fixtureLaneBoundary: {
        laneId: 'virtualbox-vm-guest-ready-from-zero',
        procedureKind: 'virtualbox-vm-guest-ready-from-zero',
        shadowActivationMode: 'explicit-opt-in-only',
        defaultShadowMode: 'disabled',
        enabledShadowMode: 'successor-shadow',
        captureActivationPhase: 'capture-live'
      },
      schemaBoundary: {
        governedTransportSchemaId: '1.0',
        successorExperimentalSchemaId: 'successor-feedback-experimental-v1',
        mutatesGovernedTransportSchemaInPlace: false,
        replacesCurrentRawReplayAuthorityFloor: false
      },
      authorityFloor: {
        requiredAuthoritativeSurfaces: [
          'current-governed-capture',
          'raw-replay-family',
          'stop-path-authority'
        ],
        shadowClassification: 'advisory-only',
        allowsShadowToReplaceAuthorityFloor: false
      },
      provenRuntimeSource: {
        runtimeScope: 'governed-self-test-proven',
        sourceProfileId: 'successor-runtime-self-test-writer-v1',
        sourceProofRequirement: 'MPRR-REQ-166'
      }
    });

    const contractArtifacts = payload.contractArtifacts as Record<string, string>;
    const activationContract = readJson(contractArtifacts.shadowActivationContractPath);
    const authorityFloorContract = readJson(contractArtifacts.authorityFloorContractPath);
    const attemptRootBoundaryContract = readJson(contractArtifacts.attemptRootBoundaryContractPath);
    const retainedProfile = readJson(String(payload.retainedProfilePath));

    expect(activationContract).toMatchObject({
      schemaVersion: script.expectedShadowActivationContractSchema,
      fixtureLaneBoundary: {
        laneId: 'virtualbox-vm-guest-ready-from-zero',
        shadowActivationMode: 'explicit-opt-in-only',
        defaultShadowMode: 'disabled',
        enabledShadowMode: 'successor-shadow',
        captureActivationPhase: 'capture-live',
        sameAttemptRootRequired: true
      }
    });
    expect(authorityFloorContract).toMatchObject({
      schemaVersion: script.expectedAuthorityFloorContractSchema,
      authorityFloor: {
        requiredAuthoritativeSurfaces: [
          'current-governed-capture',
          'raw-replay-family',
          'stop-path-authority'
        ],
        shadowClassification: 'advisory-only',
        allowsShadowToReplaceAuthorityFloor: false,
        requiresExplicitShadowOutcomeRetention: true
      }
    });
    expect(attemptRootBoundaryContract).toMatchObject({
      schemaVersion: script.expectedAttemptRootBoundaryContractSchema,
      attemptRoot,
      shadowDirectory: path.join(attemptRoot, 'successor-shadow'),
      coLocatedShadowArtifacts: {
        segmentsDirectory: path.join(attemptRoot, 'successor-shadow', 'segments'),
        writerPublicationReceiptsDirectory: path.join(
          attemptRoot,
          'successor-shadow',
          'writer-publication-receipts'
        ),
        readerEvidenceReceiptsDirectory: path.join(
          attemptRoot,
          'successor-shadow',
          'reader-evidence-receipts'
        )
      },
      sameAttemptRootRequired: true
    });
    expect(retainedProfile.profileId).toBe('successor-fixture-shadow-contract-v1');
  });
});
