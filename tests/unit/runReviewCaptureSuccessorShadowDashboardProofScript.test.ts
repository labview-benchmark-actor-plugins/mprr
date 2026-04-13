import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const timepointResolverScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSuccessorShadowDashboardTimepointResolver.js'
);
const proofScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSuccessorShadowDashboardProof.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const proofScript = require(proofScriptPath) as {
  expectedSuccessorShadowDashboardProofReceiptSchema: string;
};

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

describe('runReviewCaptureSuccessorShadowDashboardProof script', () => {
  it('retains an authoritative dashboard proof when the read-only sealed dashboard evidence is complete', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-shadow-dashboard-proof-'));
    const datasetOutputDirectory = path.join(tempRoot, 'dataset-bootstrap');

    const datasetResult = spawnSync(
      'node',
      [timepointResolverScriptPath, '--output-dir', datasetOutputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(datasetResult.status, datasetResult.stderr || datasetResult.stdout).toBe(0);
    const datasetPayload = JSON.parse(datasetResult.stdout) as Record<string, unknown>;
    const artifactRoot = String((datasetPayload.artifactRoot as Record<string, unknown>).path);
    const adoptionProofPath = path.join(
      artifactRoot,
      'successor-shadow-adoption-proof',
      'real-vm-successor-shadow-adoption-proof.json'
    );

    writeJson(adoptionProofPath, {
      status: 'authoritative',
      governingRequirements: ['MPRR-REQ-171']
    });

    const result = spawnSync(
      'node',
      [proofScriptPath, '--attempt-output-dir', artifactRoot, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: proofScript.expectedSuccessorShadowDashboardProofReceiptSchema,
      status: 'authoritative',
      attemptOutputDirectory: artifactRoot,
      governingRequirements: ['MPRR-REQ-176'],
      proofBoundary: {
        realAttemptDatasetConsumedReadOnly: true,
        explicitAuthorityFloorClassification: true,
        synchronizedGraphAndImageEvidence: true,
        sealedOnlyConsumerBoundary: true
      }
    });
    expect((payload.synchronizedSelection as Record<string, unknown>).selectedPacketTimestamp).toBeTruthy();
    expect(fs.existsSync(String(payload.receiptPath))).toBe(true);
  });

  it('retains a blocked dashboard proof when the adoption proof prerequisite is missing', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-shadow-dashboard-blocked-'));
    const attemptOutputDirectory = path.join(tempRoot, 'vihs-vm-guest-ready-from-zero-blocked');

    writeJson(
      path.join(attemptOutputDirectory, 'virtualbox-vm-guest-ready-from-zero-receipt.json'),
      {
        attemptId: 'vihs-vm-guest-ready-from-zero-blocked'
      }
    );

    const result = spawnSync(
      'node',
      [proofScriptPath, '--attempt-output-dir', attemptOutputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: proofScript.expectedSuccessorShadowDashboardProofReceiptSchema,
      status: 'blocked'
    });
    expect(String(JSON.stringify(payload.blockingReasons))).toContain(
      'dashboard-prerequisite-adoption-proof-missing'
    );
  });
});
