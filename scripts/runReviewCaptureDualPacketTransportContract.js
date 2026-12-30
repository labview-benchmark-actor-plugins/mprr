#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');

const expectedReceiptSchema = 'mprr-dual-packet-transport-contract-receipt-v1';
const expectedManifestContractSchema = 'mprr-dual-packet-manifest-contract-v1';
const expectedCorrelationContractSchema =
  'mprr-dual-packet-correlation-receipt-contract-v1';
const expectedResponsibilityContractSchema =
  'mprr-dual-packet-stream-responsibilities-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('dual-packet-transport-contract');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureDualPacketTransportContract.js [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed raw artifact, manifest, packet-responsibility, and correlation contract for the MPRR dual-packet-stream self-test phase.'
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

  return path.join(defaultOutputRoot, `dual-packet-transport-contract-${timestampForPath()}`);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildResponsibilitiesContract() {
  return {
    schemaVersion: expectedResponsibilityContractSchema,
    shortPacketStream: {
      streamId: 'short-packet',
      runtimeFileName: 'short.tdms',
      role: 'primary-analysis-surface',
      packetKinds: [
        'frame-start',
        'frame-end',
        'cursor-sample',
        'click',
        'keyboard',
        'operator-annotation',
        'ungoverned-trigger',
        'governed-trigger'
      ]
    },
    longPacketStream: {
      streamId: 'long-packet',
      runtimeFileName: 'long.tdms',
      role: 'payload-surface',
      packetKinds: ['frame-payload', 'frame-payload-chunk']
    },
    sharedInvariants: [
      'short-packet stream remains the primary agent-analysis surface',
      'long-packet payloads shall correlate to short-packet frame-start and frame-end through frameId and payloadDescriptorId',
      'descriptor identity facts shall not be inferred from long-packet payload bytes alone'
    ]
  };
}

function buildManifestContract() {
  return {
    schemaVersion: expectedManifestContractSchema,
    runtimeFileName: 'dual-packet-manifest.json',
    transportSchemaDecision: {
      currentFrozenTransportSchemaId: '1.0',
      successorPacketSchemaId: '2.0',
      packetStructureAdr: 'ADR-0022'
    },
    requiredManifestFields: [
      'schemaVersion',
      'runId',
      'attemptId',
      'transportSchemaId',
      'packetSchemaId',
      'timingAuthorityId',
      'triggerSessionId',
      'streamArtifacts'
    ],
    requiredStreamArtifactFields: [
      'streamId',
      'relativePath',
      'role',
      'packetSchemaId',
      'wireClass',
      'authoritativeOutcome',
      'packetCount',
      'firstWriterLocalSequence',
      'lastWriterLocalSequence',
      'firstTimingTicks64',
      'lastTimingTicks64',
      'packetKindsRetained',
      'frameRangeStart',
      'frameRangeEnd'
    ],
    streamArtifacts: [
      {
        streamId: 'short-packet',
        relativePath: 'short.tdms',
        role: 'primary-analysis-surface',
        packetSchemaId: '2.0',
        wireClass: 'short-packet'
      },
      {
        streamId: 'long-packet',
        relativePath: 'long.tdms',
        role: 'payload-surface',
        packetSchemaId: '2.0',
        wireClass: 'long-packet'
      }
    ]
  };
}

function buildCorrelationContract() {
  return {
    schemaVersion: expectedCorrelationContractSchema,
    runtimeFileName: 'dual-packet-correlation-receipt.json',
    manifestScopedKeys: ['runId', 'attemptId', 'timingAuthorityId', 'triggerSessionId'],
    packetScopedKeys: [
      'streamId',
      'writerLocalSequence',
      'timingTicks64',
      'frameId',
      'payloadDescriptorId'
    ],
    requiredHandshakeKeys: [
      'triggerIssuedTick',
      'shortWriterAcknowledgedTick',
      'longWriterAcknowledgedTick',
      'shortWriterStartObservedTick',
      'longWriterStartObservedTick'
    ],
    requiredPerFrameFields: [
      'frameId',
      'payloadDescriptorId',
      'shortFrameStartPacketSequence',
      'longPayloadPacketSequences',
      'shortFrameEndPacketSequence',
      'correlationOutcome',
      'driftClass'
    ],
    governedFrameRelationship: [
      'short-packet:frame-start',
      'long-packet:frame-payload',
      'short-packet:frame-end'
    ],
    correlationOutcomeValues: ['authoritative', 'non-authoritative', 'failed'],
    driftClasses: [
      'none',
      'missing-short-frame-start',
      'missing-long-payload',
      'missing-short-frame-end',
      'duplicate-long-payload',
      'frame-id-mismatch',
      'payload-descriptor-mismatch',
      'timing-order-drift'
    ]
  };
}

function buildContractReceipt(outputDirectory) {
  const manifestContractPath = path.join(outputDirectory, 'dual-packet-manifest.contract.json');
  const correlationContractPath = path.join(
    outputDirectory,
    'dual-packet-correlation-receipt.contract.json'
  );
  const responsibilitiesPath = path.join(
    outputDirectory,
    'packet-stream-responsibilities.contract.json'
  );
  const receiptPath = path.join(outputDirectory, 'dual-packet-transport-contract-receipt.json');

  const manifestContract = buildManifestContract();
  const correlationContract = buildCorrelationContract();
  const responsibilitiesContract = buildResponsibilitiesContract();

  writeJson(manifestContractPath, manifestContract);
  writeJson(correlationContractPath, correlationContract);
  writeJson(responsibilitiesPath, responsibilitiesContract);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    packetSchemaDecision: {
      currentFrozenTransportSchemaId: '1.0',
      successorPacketSchemaId: '2.0',
      governingAdrs: [
        'ADR-0021',
        'ADR-0022',
        'ADR-0023'
      ]
    },
    plannedRuntimeArtifacts: {
      shortPacketStreamPath: 'short.tdms',
      longPacketStreamPath: 'long.tdms',
      manifestPath: 'dual-packet-manifest.json',
      correlationReceiptPath: 'dual-packet-correlation-receipt.json'
    },
    manifestContractPath,
    correlationContractPath,
    responsibilitiesPath,
    primaryAnalysisSurface: 'short-packet',
    requiredProofArtifacts: [
      'short.tdms',
      'long.tdms',
      'dual-packet-manifest.json',
      'dual-packet-correlation-receipt.json'
    ]
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function runDualPacketTransportContract(parsed) {
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });
  return buildContractReceipt(outputDirectory);
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      console.log(getUsage());
      return;
    }

    const receipt = runDualPacketTransportContract(parsed);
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
  expectedManifestContractSchema,
  expectedCorrelationContractSchema,
  expectedResponsibilityContractSchema,
  defaultOutputRoot,
  buildResponsibilitiesContract,
  buildManifestContract,
  buildCorrelationContract,
  buildContractReceipt,
  runDualPacketTransportContract
};
