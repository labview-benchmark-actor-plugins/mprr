import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const lagGateScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSuccessorShadowLiveTailLagGate.js'
);
const proofScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSuccessorShadowLiveTailDashboardProof.js'
);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const proofScript = require(proofScriptPath) as {
  expectedSuccessorShadowLiveTailDashboardProofReceiptSchema: string;
};

describe('runReviewCaptureSuccessorShadowLiveTailDashboardProof script', () => {
  it('retains an authoritative proof when live-tail mode stays within the governed boundary', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-shadow-live-tail-proof-'));
    const lagGateBootstrapDirectory = path.join(tempRoot, 'lag-gate-bootstrap');

    const lagGateResult = spawnSync(
      'node',
      [lagGateScriptPath, '--output-dir', lagGateBootstrapDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(lagGateResult.status, lagGateResult.stderr || lagGateResult.stdout).toBe(0);
    const lagGatePayload = JSON.parse(lagGateResult.stdout) as Record<string, unknown>;
    const artifactRoot = String((lagGatePayload.artifactRoot as Record<string, unknown>).path);
    const outputDirectory = path.join(tempRoot, 'proof');

    const result = spawnSync(
      'node',
      [proofScriptPath, '--artifact-root', artifactRoot, '--output-dir', outputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: proofScript.expectedSuccessorShadowLiveTailDashboardProofReceiptSchema,
      status: 'authoritative',
      artifactRoot,
      governingRequirements: ['MPRR-REQ-181'],
      liveTailModeClassification: 'healthy',
      failClosed: false,
      proofBoundary: {
        liveTailSegmentsConsumedFromArtifactRoot: true,
        explicitAuthorityFloorClassification: true,
        synchronizedGraphAndImageEvidence: true,
        stayedWithinCharacterizedRefreshBoundary: true
      }
    });
    expect((payload.synchronizedSelection as Record<string, unknown>).selectedPacketTimestamp).toBeTruthy();
    expect(fs.existsSync(String(payload.receiptPath))).toBe(true);
    expect((payload.proofBoundary as Record<string, unknown>).consumedFromRetainedReadyFromZeroAttempt).toBe(true);
    expect((payload.sourceArtifacts as Record<string, unknown>).readyReceiptPath).toBe(
      path.join(artifactRoot, 'virtualbox-vm-guest-ready-from-zero-receipt.json')
    );
  });

  it('retains a blocked proof when the attempt-output directory has no ready-from-zero receipt', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-shadow-live-tail-proof-no-ready-'));
    const lagGateBootstrapDirectory = path.join(tempRoot, 'lag-gate-bootstrap');
    const lagGateResult = spawnSync(
      'node',
      [lagGateScriptPath, '--output-dir', lagGateBootstrapDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(lagGateResult.status, lagGateResult.stderr || lagGateResult.stdout).toBe(0);
    const lagGatePayload = JSON.parse(lagGateResult.stdout) as Record<string, unknown>;
    const attemptOutputDirectory = String(
      (lagGatePayload.artifactRoot as Record<string, unknown>).path
    );
    const readyReceiptPath = path.join(
      attemptOutputDirectory,
      'virtualbox-vm-guest-ready-from-zero-receipt.json'
    );
    const readyReceipt = JSON.parse(fs.readFileSync(readyReceiptPath, 'utf8')) as Record<string, unknown>;
    const fullAttemptRoot = path.dirname(
      String((readyReceipt.successorShadow as Record<string, unknown>).shadowDirectory)
    );
    fs.rmSync(readyReceiptPath, { force: true });

    for (const artifactRoot of [fullAttemptRoot, path.join(fullAttemptRoot, 'successor-shadow')]) {
      const outputDirectory = path.join(tempRoot, `proof-${path.basename(artifactRoot)}`);
      const result = spawnSync(
        'node',
        [proofScriptPath, '--artifact-root', artifactRoot, '--output-dir', outputDirectory, '--json'],
        {
          cwd: tempRoot,
          encoding: 'utf8',
          shell: false
        }
      );

      expect(result.status, result.stderr || result.stdout).toBe(0);
      const payload = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(payload).toMatchObject({
        status: 'blocked',
        governingRequirements: ['MPRR-REQ-181'],
        proofBoundary: {
          consumedFromRetainedReadyFromZeroAttempt: false
        }
      });
      const reasons = (payload.blockingReasons as Array<Record<string, unknown>>).map(
        (entry) => entry.reason
      );
      expect(reasons).toContain('ready-receipt-missing');
      expect(reasons).toContain('live-tail-artifact-root-kind-mismatch');
      expect((payload.sourceArtifacts as Record<string, unknown>).readyReceiptPath).toBeNull();
    }
  });

  it('retains a blocked proof when the live-tail lag gate falls back to sealed-only mode', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-shadow-live-tail-proof-blocked-'));
    const lagGateBootstrapDirectory = path.join(tempRoot, 'lag-gate-bootstrap');
    const lagGateResult = spawnSync(
      'node',
      [lagGateScriptPath, '--output-dir', lagGateBootstrapDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(lagGateResult.status, lagGateResult.stderr || lagGateResult.stdout).toBe(0);
    const lagGatePayload = JSON.parse(lagGateResult.stdout) as Record<string, unknown>;
    const artifactRoot = String((lagGatePayload.artifactRoot as Record<string, unknown>).path);
    fs.rmSync(
      path.dirname(
        String((lagGatePayload.sourceArtifacts as Record<string, unknown>).readerEvidenceReceiptPath)
      ),
      { recursive: true, force: true }
    );
    const outputDirectory = path.join(tempRoot, 'proof');

    const result = spawnSync(
      'node',
      [
        proofScriptPath,
        '--artifact-root',
        artifactRoot,
        '--output-dir',
        outputDirectory,
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: proofScript.expectedSuccessorShadowLiveTailDashboardProofReceiptSchema,
      status: 'blocked',
      liveTailModeClassification: 'sealed-only-fallback',
      failClosed: true
    });
    expect(String(JSON.stringify(payload.blockingReasons))).toContain(
      'live-tail-lag-gate-failed'
    );
  });
});
