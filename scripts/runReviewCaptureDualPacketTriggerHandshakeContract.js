#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const expectedReceiptSchema = 'mprr-dual-packet-trigger-handshake-contract-receipt-v1';
const expectedReadinessContractSchema = 'mprr-dual-packet-trigger-readiness-contract-v1';
const expectedHandshakeContractSchema = 'mprr-dual-packet-trigger-handshake-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('dual-packet-trigger-handshake');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureDualPacketTriggerHandshakeContract.js [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed trigger-coordinator readiness and handshake contract for the MPRR dual-packet self-test phase.'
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

  return path.join(defaultOutputRoot, `dual-packet-trigger-handshake-${timestampForPath()}`);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildReadinessContract() {
  return {
    schemaVersion: expectedReadinessContractSchema,
    runtimeFileName: 'trigger-readiness.contract.json',
    triggerCoordinatorId: 'dual-packet-trigger-coordinator',
    timingAuthorityDependency: 'dual-packet-timing-authority',
    requiredWriterReadiness: [
      {
        writerId: 'short-packet-writer',
        requiredState: 'ready-for-trigger',
        requiredAuthority: 'authoritative',
        requiredTimingAuthorityId: 'dual-packet-timing-authority'
      },
      {
        writerId: 'long-packet-writer',
        requiredState: 'ready-for-trigger',
        requiredAuthority: 'authoritative',
        requiredTimingAuthorityId: 'dual-packet-timing-authority'
      }
    ],
    readyStateName: 'ready-for-trigger',
    maximumReadinessDriftMicroseconds: 2000,
    faultClasses: [
      'timing-authority-not-authoritative',
      'short-writer-not-ready',
      'long-writer-not-ready',
      'ready-state-drift-exceeded'
    ]
  };
}

function buildHandshakeContract() {
  return {
    schemaVersion: expectedHandshakeContractSchema,
    runtimeFileName: 'trigger-handshake-receipt.json',
    requiredFields: [
      'schemaVersion',
      'triggerCoordinatorId',
      'timingAuthorityId',
      'triggerIssuedTick',
      'triggerIssuedAtUtc',
      'shortWriterReadyTick',
      'longWriterReadyTick',
      'shortWriterAcknowledgedTick',
      'longWriterAcknowledgedTick',
      'shortWriterStartObservedTick',
      'longWriterStartObservedTick',
      'measuredStartSkewMicroseconds',
      'skewClassification',
      'authoritativeOutcome',
      'faultClassification'
    ],
    skewThresholdMicroseconds: 5000,
    skewClasses: [
      'within-threshold',
      'ready-drift-exceeded',
      'acknowledgement-missing',
      'start-observation-missing',
      'start-skew-exceeded'
    ],
    faultClasses: [
      'timing-authority-not-authoritative',
      'short-writer-not-ready',
      'long-writer-not-ready',
      'ready-state-drift-exceeded',
      'short-acknowledgement-missing',
      'long-acknowledgement-missing',
      'short-start-observation-missing',
      'long-start-observation-missing',
      'trigger-to-writer-start-skew-exceeded'
    ]
  };
}

function buildReceipt(outputDirectory) {
  const readinessContractPath = path.join(outputDirectory, 'trigger-readiness.contract.json');
  const handshakeContractPath = path.join(outputDirectory, 'trigger-handshake.contract.json');
  const receiptPath = path.join(
    outputDirectory,
    'dual-packet-trigger-handshake-contract-receipt.json'
  );

  const readinessContract = buildReadinessContract();
  const handshakeContract = buildHandshakeContract();

  writeJson(readinessContractPath, readinessContract);
  writeJson(handshakeContractPath, handshakeContract);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    implementedRequirements: ['MPRR-REQ-087', 'MPRR-REQ-101'],
    readinessContractPath,
    handshakeContractPath,
    triggerSummary: {
      triggerCoordinatorId: 'dual-packet-trigger-coordinator',
      timingAuthorityDependency: 'dual-packet-timing-authority',
      readyStateName: 'ready-for-trigger',
      maximumReadinessDriftMicroseconds: 2000,
      skewThresholdMicroseconds: 5000
    }
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function runDualPacketTriggerHandshakeContract(parsed) {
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

    const receipt = runDualPacketTriggerHandshakeContract(parsed);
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
  expectedReadinessContractSchema,
  expectedHandshakeContractSchema,
  defaultOutputRoot,
  buildReadinessContract,
  buildHandshakeContract,
  buildReceipt,
  runDualPacketTriggerHandshakeContract
};
