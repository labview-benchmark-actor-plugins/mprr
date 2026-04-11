#!/usr/bin/env node

const path = require('node:path');

const { runFailClosedGate } = require('./runReviewCaptureSelfTestFailClosedGate.js');
const {
  runDualPacketFailClosedGate
} = require('./runReviewCaptureDualPacketFailClosedGate.js');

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
    outputPath: receipt.outputPath ?? null
  };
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

  const receipt =
    fixtureGatePolicy.gateType === 'dual-packet-proof-set'
      ? runDualPacketFailClosedGate({
          liveCaptureRoot: fixtureGatePolicy.liveCaptureRoot,
          operatorControlRoot: fixtureGatePolicy.operatorControlRoot,
          timingAuthorityRoot: fixtureGatePolicy.timingAuthorityRoot,
          triggerHandshakeRoot: fixtureGatePolicy.triggerHandshakeRoot,
          bufferingEvidenceRoot: fixtureGatePolicy.bufferingEvidenceRoot,
          consolidationRoot: fixtureGatePolicy.consolidationRoot,
          maxAgeHours: fixtureGatePolicy.maxAgeHours,
          outputPath
        })
      : runFailClosedGate({
          stressEvidenceRoot: fixtureGatePolicy.stressEvidenceRoot,
          maxAgeHours: fixtureGatePolicy.maxAgeHours,
          outputPath
        });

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
