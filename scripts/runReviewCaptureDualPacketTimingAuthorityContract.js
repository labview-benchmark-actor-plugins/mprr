#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const expectedReceiptSchema = 'mprr-dual-packet-timing-authority-contract-receipt-v1';
const expectedInterfaceContractSchema =
  'mprr-dual-packet-timing-authority-interface-contract-v1';
const expectedHeartbeatContractSchema =
  'mprr-dual-packet-timing-authority-heartbeat-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('dual-packet-timing-authority');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureDualPacketTimingAuthorityContract.js [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed timing-authority interface and heartbeat contract for the MPRR dual-packet self-test phase.'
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

  return path.join(defaultOutputRoot, `dual-packet-timing-authority-${timestampForPath()}`);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildInterfaceContract() {
  return {
    schemaVersion: expectedInterfaceContractSchema,
    runtimeFileName: 'timing-authority-interface.json',
    timingAuthorityId: 'dual-packet-timing-authority',
    timingSourceKind: 'hardware-backed-high-resolution-monotonic-counter',
    accessMode: 'memory-mapped-shared-page',
    tickBitWidth: 64,
    monotonicityExpectation: 'strictly-non-decreasing',
    lateReadThresholdMicroseconds: 250,
    writerConsumers: ['short-packet-writer', 'long-packet-writer'],
    faultClasses: [
      'timing-source-unavailable',
      'timing-read-late',
      'timing-non-monotonic'
    ]
  };
}

function buildHeartbeatContract() {
  return {
    schemaVersion: expectedHeartbeatContractSchema,
    runtimeFileName: 'timing-authority-heartbeat.json',
    requiredFields: [
      'schemaVersion',
      'timingAuthorityId',
      'timingSourceIdentity',
      'heartbeatIssuedAtUtc',
      'latestTick64',
      'monotonicityState',
      'accessMode',
      'lastObservedReadLatencyMicroseconds',
      'unavailableFaultObserved',
      'lateFaultObserved',
      'nonMonotonicFaultObserved'
    ],
    monotonicityStates: ['healthy', 'non-monotonic'],
    faultClasses: [
      'timing-source-unavailable',
      'timing-read-late',
      'timing-non-monotonic'
    ]
  };
}

function buildReceipt(outputDirectory) {
  const interfaceContractPath = path.join(
    outputDirectory,
    'timing-authority-interface.contract.json'
  );
  const heartbeatContractPath = path.join(
    outputDirectory,
    'timing-authority-heartbeat.contract.json'
  );
  const receiptPath = path.join(
    outputDirectory,
    'dual-packet-timing-authority-contract-receipt.json'
  );

  const interfaceContract = buildInterfaceContract();
  const heartbeatContract = buildHeartbeatContract();

  writeJson(interfaceContractPath, interfaceContract);
  writeJson(heartbeatContractPath, heartbeatContract);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    implementedRequirements: ['MPRR-REQ-086', 'MPRR-REQ-100'],
    interfaceContractPath,
    heartbeatContractPath,
    timingAuthoritySummary: {
      timingAuthorityId: 'dual-packet-timing-authority',
      accessMode: 'memory-mapped-shared-page',
      timingSourceKind: 'hardware-backed-high-resolution-monotonic-counter',
      lateReadThresholdMicroseconds: 250,
      writerConsumers: ['short-packet-writer', 'long-packet-writer']
    }
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function runDualPacketTimingAuthorityContract(parsed) {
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

    const receipt = runDualPacketTimingAuthorityContract(parsed);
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
  expectedInterfaceContractSchema,
  expectedHeartbeatContractSchema,
  defaultOutputRoot,
  buildInterfaceContract,
  buildHeartbeatContract,
  buildReceipt,
  runDualPacketTimingAuthorityContract
};
