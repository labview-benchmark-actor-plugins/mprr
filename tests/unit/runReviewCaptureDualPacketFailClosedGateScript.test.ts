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
  'runReviewCaptureDualPacketFailClosedGate.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  requiredProofIds: string[];
};
// eslint-disable-next-line @typescript-eslint/no-var-requires
const operatorControlScript = require('../../scripts/runReviewCaptureDualPacketOperatorControlContract.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const timingAuthorityScript = require('../../scripts/runReviewCaptureDualPacketTimingAuthorityContract.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const triggerHandshakeScript = require('../../scripts/runReviewCaptureDualPacketTriggerHandshakeContract.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const optimizationScript = require('../../scripts/runReviewCaptureDualPacketOptimizationTelemetry.js');

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildGatePolicy(tempRoot: string) {
  return {
    liveCaptureRoot: path.join(tempRoot, 'dual-packet-live-capture'),
    operatorControlRoot: path.join(tempRoot, 'dual-packet-operator-control'),
    timingAuthorityRoot: path.join(tempRoot, 'dual-packet-timing-authority'),
    triggerHandshakeRoot: path.join(tempRoot, 'dual-packet-trigger-handshake'),
    bufferingEvidenceRoot: path.join(tempRoot, 'dual-packet-optimization'),
    consolidationRoot: path.join(tempRoot, 'dual-packet-post-seal')
  };
}

function seedAuthoritativeDualPacketProofSet(tempRoot: string) {
  const policy = buildGatePolicy(tempRoot);
  const generatedAtUtc = new Date().toISOString();

  const liveAttemptRoot = path.join(policy.liveCaptureRoot, 'attempt-a');
  fs.mkdirSync(liveAttemptRoot, { recursive: true });
  fs.writeFileSync(path.join(liveAttemptRoot, 'short.tdms'), 'short', 'utf8');
  fs.writeFileSync(path.join(liveAttemptRoot, 'long.tdms'), 'long', 'utf8');
  writeJson(path.join(liveAttemptRoot, 'dual-packet-manifest.json'), {
    runId: 'run-a'
  });
  writeJson(path.join(liveAttemptRoot, 'dual-packet-live-capture-receipt.json'), {
    schemaVersion: 'mprr-self-test-dual-packet-live-capture-v1',
    generatedAtUtc,
    attemptId: 'attempt-a',
    runId: 'run-a',
    outputDirectory: liveAttemptRoot,
    authoritativeOutcome: 'authoritative'
  });

  const operatorRoot = path.join(policy.operatorControlRoot, 'contract-a');
  const operatorSessionPath = path.join(operatorRoot, 'operator-control-session.contract.json');
  writeJson(operatorSessionPath, { schemaVersion: operatorControlScript.expectedSessionContractSchema });
  writeJson(path.join(operatorRoot, 'operator-control-lifecycle.contract.json'), {
    schemaVersion: operatorControlScript.expectedLifecycleContractSchema
  });
  writeJson(path.join(operatorRoot, 'dual-packet-operator-control-contract-receipt.json'), {
    schemaVersion: operatorControlScript.expectedReceiptSchema,
    generatedAtUtc,
    authoritativeOutcome: 'authoritative',
    sessionContractPath: operatorSessionPath,
    lifecycleContractPath: path.join(operatorRoot, 'operator-control-lifecycle.contract.json')
  });

  const timingRoot = path.join(policy.timingAuthorityRoot, 'contract-a');
  const heartbeatPath = path.join(timingRoot, 'timing-authority-heartbeat.contract.json');
  writeJson(path.join(timingRoot, 'timing-authority-interface.contract.json'), {
    schemaVersion: timingAuthorityScript.expectedInterfaceContractSchema
  });
  writeJson(heartbeatPath, {
    schemaVersion: timingAuthorityScript.expectedHeartbeatContractSchema
  });
  writeJson(path.join(timingRoot, 'dual-packet-timing-authority-contract-receipt.json'), {
    schemaVersion: timingAuthorityScript.expectedReceiptSchema,
    generatedAtUtc,
    authoritativeOutcome: 'authoritative',
    heartbeatContractPath: heartbeatPath
  });

  const triggerRoot = path.join(policy.triggerHandshakeRoot, 'contract-a');
  const handshakePath = path.join(triggerRoot, 'trigger-handshake.contract.json');
  writeJson(path.join(triggerRoot, 'trigger-readiness.contract.json'), {
    schemaVersion: triggerHandshakeScript.expectedReadinessContractSchema
  });
  writeJson(handshakePath, {
    schemaVersion: triggerHandshakeScript.expectedHandshakeContractSchema
  });
  writeJson(path.join(triggerRoot, 'dual-packet-trigger-handshake-contract-receipt.json'), {
    schemaVersion: triggerHandshakeScript.expectedReceiptSchema,
    generatedAtUtc,
    authoritativeOutcome: 'authoritative',
    handshakeContractPath: handshakePath
  });

  const optimizationRoot = path.join(policy.bufferingEvidenceRoot, 'optimization-a');
  const contractReceiptPath = path.join(
    optimizationRoot,
    'buffering-policy-contract',
    'dual-packet-buffering-policy-receipt.json'
  );
  writeJson(contractReceiptPath, {
    schemaVersion: 'mprr-dual-packet-buffering-policy-receipt-v1',
    generatedAtUtc,
    authoritativeOutcome: 'authoritative'
  });
  const profileReceiptPaths: string[] = [];
  const preferredVariants = ['burst', 'soak', 'resource-pressure'].map((profileName) => ({
    profileName,
    preferredVariant: 'tuned',
    profileOutcome: 'authoritative'
  }));
  for (const profileName of ['burst', 'soak', 'resource-pressure']) {
    const profileRoot = path.join(optimizationRoot, profileName);
    const tunedRoot = path.join(profileRoot, 'tuned');
    const shortTelemetryPath = path.join(tunedRoot, 'short-packet-buffering-telemetry.json');
    const longTelemetryPath = path.join(tunedRoot, 'long-packet-buffering-telemetry.json');
    writeJson(shortTelemetryPath, {
      schemaVersion: optimizationScript.expectedRuntimeTelemetrySchema,
      authoritativeOutcome: 'authoritative'
    });
    writeJson(longTelemetryPath, {
      schemaVersion: optimizationScript.expectedRuntimeTelemetrySchema,
      authoritativeOutcome: profileName === 'burst' ? 'non-authoritative' : 'authoritative'
    });
    const profileReceiptPath = path.join(profileRoot, 'dual-packet-optimization-profile-receipt.json');
    writeJson(profileReceiptPath, {
      schemaVersion: optimizationScript.expectedProfileReceiptSchema,
      generatedAtUtc,
      profileName,
      preferredVariant: 'tuned',
      profileOutcome: 'authoritative',
      tuned: {
        shortPacketTelemetryPath: shortTelemetryPath,
        longPacketTelemetryPath: longTelemetryPath
      }
    });
    profileReceiptPaths.push(profileReceiptPath);
  }
  writeJson(path.join(optimizationRoot, 'dual-packet-optimization-receipt-set.json'), {
    schemaVersion: optimizationScript.expectedReceiptSetSchema,
    generatedAtUtc,
    authoritativeOutcome: 'authoritative',
    contractReceiptPath,
    profileReceiptPaths,
    preferredVariants
  });

  const consolidationRoot = path.join(policy.consolidationRoot, 'post-seal-a');
  fs.mkdirSync(consolidationRoot, { recursive: true });
  fs.writeFileSync(path.join(consolidationRoot, 'consolidated.tdms'), 'merged', 'utf8');
  writeJson(path.join(consolidationRoot, 'dual-packet-consolidation-receipt.json'), {
    schemaVersion: 'mprr-dual-packet-consolidation-receipt-v1',
    generatedAtUtc,
    consolidatedArtifactRelativePath: 'consolidated.tdms',
    mergeAuthorityClass: 'authoritative-merge',
    verificationOutcome: 'authoritative'
  });
  writeJson(path.join(consolidationRoot, 'dual-packet-verification-receipt.json'), {
    schemaVersion: 'mprr-dual-packet-verification-receipt-v1',
    generatedAtUtc,
    mergeAuthorityClass: 'authoritative-merge',
    verificationOutcome: 'authoritative'
  });

  return policy;
}

describe('runReviewCaptureDualPacketFailClosedGate script', () => {
  it('passes when the required dual-packet proof set is recent and authoritative', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-dual-packet-gate-pass-'));
    const policy = seedAuthoritativeDualPacketProofSet(tempRoot);
    const outputPath = path.join(tempRoot, 'gate', 'dual-packet-fail-closed-gate.json');

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--live-capture-root',
        policy.liveCaptureRoot,
        '--operator-control-root',
        policy.operatorControlRoot,
        '--timing-authority-root',
        policy.timingAuthorityRoot,
        '--trigger-handshake-root',
        policy.triggerHandshakeRoot,
        '--buffering-evidence-root',
        policy.bufferingEvidenceRoot,
        '--consolidation-root',
        policy.consolidationRoot,
        '--output-path',
        outputPath,
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      gateStatus: 'authoritative',
      nextAdvisedAction: 'allow-downstream-promotion',
      blockingReasons: []
    });
    expect(payload.requiredProofIds).toEqual(script.requiredProofIds);
    expect(payload.requiredProofSet).toHaveLength(script.requiredProofIds.length);
    for (const proof of payload.requiredProofSet) {
      expect(proof.status).toBe('authoritative');
    }
    expect(fs.existsSync(outputPath)).toBe(true);
  });

  it('fails closed and classifies the exact missing prerequisite when the proof set is incomplete', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-dual-packet-gate-missing-'));
    const policy = seedAuthoritativeDualPacketProofSet(tempRoot);
    fs.rmSync(path.join(policy.liveCaptureRoot, 'attempt-a', 'long.tdms'));
    const outputPath = path.join(tempRoot, 'gate', 'dual-packet-fail-closed-gate.json');

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--live-capture-root',
        policy.liveCaptureRoot,
        '--operator-control-root',
        policy.operatorControlRoot,
        '--timing-authority-root',
        policy.timingAuthorityRoot,
        '--trigger-handshake-root',
        policy.triggerHandshakeRoot,
        '--buffering-evidence-root',
        policy.bufferingEvidenceRoot,
        '--consolidation-root',
        policy.consolidationRoot,
        '--output-path',
        outputPath,
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    const payload = JSON.parse(result.stdout);
    expect(payload.gateStatus).toBe('blocked');
    expect(payload.blockingReasons).toContain('missing-long-packet-stream');
    const longPacketProof = payload.requiredProofSet.find(
      (proof: { proofId: string }) => proof.proofId === 'long-packet-stream'
    );
    expect(longPacketProof.status).toBe('missing');
    expect(longPacketProof.blockingReason).toBe('missing-long-packet-stream');
  });
});
