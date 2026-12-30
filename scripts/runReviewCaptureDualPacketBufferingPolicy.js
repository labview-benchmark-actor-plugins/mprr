#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const expectedReceiptSchema = 'mprr-dual-packet-buffering-policy-receipt-v1';
const expectedPolicyContractSchema = 'mprr-dual-packet-buffering-policy-contract-v1';
const expectedTelemetryContractSchema = 'mprr-dual-packet-buffering-telemetry-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('dual-packet-buffering-policy');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureDualPacketBufferingPolicy.js [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed bounded-RAM buffering policy and per-stream telemetry contract for the MPRR dual-packet self-test phase.'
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

  return path.join(defaultOutputRoot, `dual-packet-buffering-policy-${timestampForPath()}`);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildPolicyContract() {
  return {
    schemaVersion: expectedPolicyContractSchema,
    runtimeFileName: 'dual-packet-buffering-policy.json',
    packetSchemaId: '2.0',
    streams: [
      {
        streamId: 'short-packet',
        runtimeFileName: 'short.tdms',
        ringBufferKind: 'bounded-ram-ring-buffer',
        byteBudgetBytes: 16777216,
        packetBudget: 32768,
        preservationPriority: 'preserve-before-long-packet',
        overflowClassWhenBudgetExceeded: 'short-packet-continuity-risk'
      },
      {
        streamId: 'long-packet',
        runtimeFileName: 'long.tdms',
        ringBufferKind: 'bounded-ram-ring-buffer',
        byteBudgetBytes: 268435456,
        packetBudget: 512,
        preservationPriority: 'degrade-before-short-packet',
        overflowClassWhenBudgetExceeded: 'long-packet-payload-incomplete'
      }
    ],
    governedDegradationOrder: [
      'classify long-packet spill lag before short-packet overflow',
      'classify long-packet overflow and payload incompleteness before degrading short-packet continuity',
      'downgrade authority when short-packet continuity can no longer be preserved inside short-packet budgets'
    ],
    policyChangeRule:
      'Budget tuning requires retained optimization evidence and one updated governed buffering-policy receipt or contract version.'
  };
}

function buildTelemetryContract(streamId) {
  const runtimeFileName =
    streamId === 'short-packet'
      ? 'short-packet-buffering-telemetry.json'
      : 'long-packet-buffering-telemetry.json';

  return {
    schemaVersion: expectedTelemetryContractSchema,
    streamId,
    runtimeFileName,
    requiredFields: [
      'schemaVersion',
      'streamId',
      'byteBudgetBytes',
      'packetBudget',
      'pendingBytes',
      'pendingPackets',
      'maximumPendingBytes',
      'maximumPendingPackets',
      'overflowCount',
      'spillLagMilliseconds',
      'maximumSpillLagMilliseconds',
      'memoryWatermarkBytes',
      'lateWindowMemorySlopeBytesPerSecond',
      'degradationState',
      'authoritativeOutcome'
    ],
    degradationStates: [
      'normal',
      'spill-lag-observed',
      'overflow-observed',
      'payload-incomplete',
      'continuity-at-risk'
    ]
  };
}

function buildReceipt(outputDirectory) {
  const policyContractPath = path.join(outputDirectory, 'dual-packet-buffering-policy.contract.json');
  const shortTelemetryContractPath = path.join(
    outputDirectory,
    'short-packet-buffering-telemetry.contract.json'
  );
  const longTelemetryContractPath = path.join(
    outputDirectory,
    'long-packet-buffering-telemetry.contract.json'
  );
  const receiptPath = path.join(outputDirectory, 'dual-packet-buffering-policy-receipt.json');

  const policyContract = buildPolicyContract();
  const shortTelemetryContract = buildTelemetryContract('short-packet');
  const longTelemetryContract = buildTelemetryContract('long-packet');

  writeJson(policyContractPath, policyContract);
  writeJson(shortTelemetryContractPath, shortTelemetryContract);
  writeJson(longTelemetryContractPath, longTelemetryContract);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    implementedRequirements: ['MPRR-REQ-094', 'MPRR-REQ-095'],
    optimizationTelemetryCommand: 'npm run review:capture:self-test:dual-packet-optimization',
    policyContractPath,
    shortTelemetryContractPath,
    longTelemetryContractPath,
    governedBudgets: {
      shortPacket: {
        byteBudgetBytes: 16777216,
        packetBudget: 32768
      },
      longPacket: {
        byteBudgetBytes: 268435456,
        packetBudget: 512
      }
    },
    governedPriorityRule: 'preserve short-packet continuity before long-packet payload completeness',
    runtimeTelemetryArtifacts: [
      'short-packet-buffering-telemetry.json',
      'long-packet-buffering-telemetry.json'
    ]
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function runDualPacketBufferingPolicy(parsed) {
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

    const receipt = runDualPacketBufferingPolicy(parsed);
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
  expectedPolicyContractSchema,
  expectedTelemetryContractSchema,
  defaultOutputRoot,
  buildPolicyContract,
  buildTelemetryContract,
  buildReceipt,
  runDualPacketBufferingPolicy
};
