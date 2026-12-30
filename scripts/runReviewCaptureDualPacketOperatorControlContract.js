#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const expectedReceiptSchema = 'mprr-dual-packet-operator-control-contract-receipt-v1';
const expectedSessionContractSchema =
  'mprr-dual-packet-operator-control-session-contract-v1';
const expectedLifecycleContractSchema =
  'mprr-dual-packet-operator-control-lifecycle-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('dual-packet-operator-control');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureDualPacketOperatorControlContract.js [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed operator-control session and lifecycle contract for the MPRR dual-packet self-test phase.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDir: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requireValue = (flag) => {
      const candidate = argv[index + 1];
      if (!candidate || candidate.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
      }

      index += 1;
      return candidate;
    };

    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--output-dir') {
      parsed.outputDir = path.resolve(requireValue('--output-dir'));
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function resolveOutputDirectory(parsed) {
  if (parsed.outputDir) {
    return parsed.outputDir;
  }

  return path.join(defaultOutputRoot, `dual-packet-operator-control-${timestampForPath()}`);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildSessionContract() {
  return {
    schemaVersion: expectedSessionContractSchema,
    runtimeFileName: 'operator-control-session.json',
    targetMonitorRole: 'target-monitor',
    targetMonitorControlId: 'target-monitor-start-control',
    offTargetStopControlId: 'off-target-stop-control',
    emergencyAbortHotkey: 'Ctrl+Shift+F12',
    countdownSeconds: 5,
    controlSurfaceSeparationRule:
      'operator-control surface shall remain separate from live progress surface'
  };
}

function buildLifecycleContract() {
  return {
    schemaVersion: expectedLifecycleContractSchema,
    runtimeFileName: 'operator-control-lifecycle.contract.json',
    requiredFields: [
      'schemaVersion',
      'controlSessionId',
      'controlSessionState',
      'stateTimeline',
      'countdownStartedAtUtc',
      'countdownCompletedAtUtc',
      'startAcceptedAtUtc',
      'triggerIssuedAtUtc',
      'captureLiveAtUtc',
      'stopRequestedAtUtc',
      'abortRequestedAtUtc',
      'stopAcknowledgedAtUtc',
      'finalStopDisposition',
      'emergencyAbortAvailable',
      'authoritativeOutcome'
    ],
    governedLifecycleStates: [
      'armed',
      'countdown-running',
      'countdown-completed',
      'start-accepted',
      'trigger-issued',
      'capture-live',
      'stop-requested',
      'abort-requested',
      'stop-acknowledged',
      'sealed',
      'aborted'
    ],
    finalStopDispositions: [
      'sealed',
      'aborted',
      'cancelled-before-start',
      'failed-closed'
    ]
  };
}

function buildReceipt(outputDirectory) {
  const sessionContractPath = path.join(outputDirectory, 'operator-control-session.contract.json');
  const lifecycleContractPath = path.join(
    outputDirectory,
    'operator-control-lifecycle.contract.json'
  );
  const receiptPath = path.join(
    outputDirectory,
    'dual-packet-operator-control-contract-receipt.json'
  );

  const sessionContract = buildSessionContract();
  const lifecycleContract = buildLifecycleContract();

  writeJson(sessionContractPath, sessionContract);
  writeJson(lifecycleContractPath, lifecycleContract);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    implementedRequirements: ['MPRR-REQ-091', 'MPRR-REQ-097', 'MPRR-REQ-098', 'MPRR-REQ-099'],
    sessionContractPath,
    lifecycleContractPath,
    operatorControlSummary: {
      targetMonitorControlId: 'target-monitor-start-control',
      offTargetStopControlId: 'off-target-stop-control',
      emergencyAbortHotkey: 'Ctrl+Shift+F12',
      countdownSeconds: 5
    }
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function runDualPacketOperatorControlContract(parsed) {
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });
  return buildReceipt(outputDirectory);
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      console.log(getUsage());
      return;
    }

    const receipt = runDualPacketOperatorControlContract(parsed);
    const output = JSON.stringify(receipt, null, parsed.json ? 2 : 0);
    console.log(output);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  expectedReceiptSchema,
  expectedSessionContractSchema,
  expectedLifecycleContractSchema,
  defaultOutputRoot,
  buildSessionContract,
  buildLifecycleContract,
  buildReceipt,
  runDualPacketOperatorControlContract
};
