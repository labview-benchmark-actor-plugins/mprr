#!/usr/bin/env node

const path = require('node:path');

const { runFailClosedGate } = require('./runReviewCaptureSelfTestFailClosedGate.js');
const {
  runDualPacketFailClosedGate
} = require('./runReviewCaptureDualPacketFailClosedGate.js');
const {
  runWindowsZeroCopyFailClosedGate
} = require('./runReviewCaptureWindowsZeroCopyFailClosedGate.js');
const fs = require('node:fs');

function sanitizePathSegment(value) {
  return String(value ?? 'fixture-self-test-gate')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'fixture-self-test-gate';
}

function formatUtcPathTimestamp(now) {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'z')
    .replace('T', '-');
}

function buildFixtureSelfTestGateOutputPath(fixtureGatePolicy, procedureProfile, attemptId, now = new Date()) {
  const stem = attemptId ?? procedureProfile.procedureId;
  return path.join(
    fixtureGatePolicy.fixtureGateReceiptRoot,
    `${sanitizePathSegment(stem)}-${formatUtcPathTimestamp(now)}-self-test-gate.json`
  );
}

function summarizeFixtureSelfTestGate(receipt) {
  if (!receipt) {
    return null;
  }

  return {
    gateStatus: receipt.gateStatus,
    blockingReasons: receipt.blockingReasons ?? [],
    nextAdvisedAction: receipt.nextAdvisedAction ?? null,
    evaluatedStressReceiptPath: receipt.evaluatedStressReceiptPath ?? null,
    requiredProofSet: receipt.requiredProofSet ?? [],
    outputPath: receipt.outputPath ?? null,
    dualPacketGate: receipt.dualPacketGate ?? null,
    windowsZeroCopyGate: receipt.windowsZeroCopyGate ?? null
  };
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildSiblingOutputPath(outputPath, suffix) {
  const parsed = path.parse(outputPath);
  return path.join(parsed.dir, `${parsed.name}.${suffix}${parsed.ext || '.json'}`);
}

function enforceFixtureSelfTestGate(
  procedureProfile,
  { attemptId = null, phase = null, now = new Date() } = {}
) {
  if (!procedureProfile.requiresLowerLayerSelfTestGate) {
    return null;
  }
  if (phase === 'stop') {
    return null;
  }

  const fixtureGatePolicy = procedureProfile.fixtureLowerLayerSelfTestGate;
  if (!fixtureGatePolicy?.requiredForFixtureProcedures) {
    return null;
  }

  const outputPath = buildFixtureSelfTestGateOutputPath(
    fixtureGatePolicy,
    procedureProfile,
    attemptId,
    now
  );

  const dualPacketGate =
    fixtureGatePolicy.gateType === 'dual-packet-proof-set'
      ? runDualPacketFailClosedGate({
          liveCaptureRoot: fixtureGatePolicy.liveCaptureRoot,
          operatorControlRoot: fixtureGatePolicy.operatorControlRoot,
          timingAuthorityRoot: fixtureGatePolicy.timingAuthorityRoot,
          triggerHandshakeRoot: fixtureGatePolicy.triggerHandshakeRoot,
          bufferingEvidenceRoot: fixtureGatePolicy.bufferingEvidenceRoot,
          consolidationRoot: fixtureGatePolicy.consolidationRoot,
          maxAgeHours: fixtureGatePolicy.maxAgeHours,
          outputPath: buildSiblingOutputPath(outputPath, 'dual-packet')
        })
      : null;
  const stressGate =
    fixtureGatePolicy.gateType === 'self-test-stress-only'
      ? runFailClosedGate({
          stressEvidenceRoot: fixtureGatePolicy.stressEvidenceRoot,
          maxAgeHours: fixtureGatePolicy.maxAgeHours,
          outputPath: buildSiblingOutputPath(outputPath, 'stress')
        })
      : null;
  const windowsZeroCopyGate =
    fixtureGatePolicy.windowsZeroCopyProofRoot && fixtureGatePolicy.windowsZeroCopyPressureRoot
      ? runWindowsZeroCopyFailClosedGate({
          proofRoot: fixtureGatePolicy.windowsZeroCopyProofRoot,
          pressureRoot: fixtureGatePolicy.windowsZeroCopyPressureRoot,
          maxAgeHours: fixtureGatePolicy.maxAgeHours,
          outputPath: buildSiblingOutputPath(outputPath, 'windows-zero-copy')
        })
      : null;

  const gateComponents = [dualPacketGate, stressGate, windowsZeroCopyGate].filter(Boolean);
  const blockingReasons = gateComponents
    .flatMap((component) => component.blockingReasons ?? [])
    .filter((value, index, values) => values.indexOf(value) === index);
  const receipt = {
    schemaVersion: 'mprr-fixture-lower-layer-self-test-gate-receipt-v1',
    evaluatedAtUtc: now.toISOString(),
    outputPath,
    gateStatus: blockingReasons.length === 0 ? 'authoritative' : 'blocked',
    nextAdvisedAction:
      blockingReasons.length === 0
        ? 'allow-downstream-promotion'
        : 'rerun-lower-layer-self-test-gates',
    blockingReasons,
    dualPacketGate: dualPacketGate
      ? summarizeFixtureSelfTestGate(dualPacketGate)
      : null,
    windowsZeroCopyGate: windowsZeroCopyGate
      ? summarizeFixtureSelfTestGate(windowsZeroCopyGate)
      : null,
    stressGate: stressGate ? summarizeFixtureSelfTestGate(stressGate) : null,
    requiredProofSet: gateComponents.flatMap((component) => component.requiredProofSet ?? [])
  };
  writeJson(outputPath, receipt);

  if (receipt.gateStatus !== 'authoritative') {
    const error = new Error(
      `fixture-self-test-gate-blocked: ${receipt.blockingReasons.join(', ') || 'unknown self-test gate failure'}`
    );
    error.fixtureSelfTestGateReceipt = receipt;
    throw error;
  }

  return receipt;
}

module.exports = {
  buildFixtureSelfTestGateOutputPath,
  enforceFixtureSelfTestGate,
  summarizeFixtureSelfTestGate
};
