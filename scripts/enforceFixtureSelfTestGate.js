#!/usr/bin/env node

const path = require('node:path');

const { runFailClosedGate } = require('./runReviewCaptureSelfTestFailClosedGate.js');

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

  const receipt = runFailClosedGate({
    stressEvidenceRoot: fixtureGatePolicy.stressEvidenceRoot,
    maxAgeHours: fixtureGatePolicy.maxAgeHours,
    outputPath: buildFixtureSelfTestGateOutputPath(
      fixtureGatePolicy,
      procedureProfile,
      attemptId,
      now
    )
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
