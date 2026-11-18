#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const expectedReceiptSchema = 'mprr-windows-zero-copy-packet-harness-contract-receipt-v1';
const expectedManifestContractSchema =
  'mprr-windows-zero-copy-packet-harness-manifest-contract-v1';
const expectedScheduleContractSchema =
  'mprr-windows-zero-copy-packet-harness-schedule-contract-v1';
const expectedPayloadCorpusContractSchema =
  'mprr-windows-zero-copy-packet-harness-payload-corpus-contract-v1';
const expectedRateProfileContractSchema =
  'mprr-windows-zero-copy-packet-harness-rate-profile-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const realEStorage = require('./runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfiles.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('windows-zero-copy-packet-harness-contract');

const governedScenarioIds = [
  'warmup-current-plus-next',
  'steady-state-current-plus-next',
  'late-steady-state-current-plus-next',
  'boundary-crossing-current-plus-next'
];

const governedRateProfileIds = [
  'steady',
  'burst',
  'jittered',
  'boundary-crossing',
  'reclaim-pressure',
  'asymmetric-short-vs-long',
  'real-E-near-full',
  'real-E-full'
];

const governedPayloadSourceModes = ['generated-synthetic', 'prerecorded-playback'];

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureWindowsZeroCopyPacketHarnessContract.js [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed manifest, schedule, payload-corpus, and rate-profile contract for the Windows zero-copy packet-harness CLI boundary.'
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

  return path.join(
    defaultOutputRoot,
    `windows-zero-copy-packet-harness-contract-${timestampForPath()}`
  );
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildManifestContract() {
  return {
    schemaVersion: expectedManifestContractSchema,
    runtimeFileName: 'packet-harness-manifest.json',
    primaryAnalysisSurface: 'short-packet',
    requiredManifestFields: [
      'schemaVersion',
      'attemptId',
      'scenarioId',
      'scheduleId',
      'payloadCorpusId',
      'rateProfileId',
      'payloadSourceMode',
      'expectedShortPacketCount',
      'expectedLongPacketCount',
      'expectedShortPacketBytes',
      'expectedLongPacketBytes',
      'plannedArtifacts'
    ],
    governedPayloadSourceModes,
    plannedArtifacts: {
      shortPacketSourcePath: 'source-short.tdms',
      longPacketSourcePath: 'source-long.tdms',
      schedulePath: 'packet-harness-schedule.json'
    },
    downstreamBoundary: {
      transportSchemaDecision: '1.0 remains frozen',
      governingAdrs: ['ADR-0031', 'ADR-0032']
    }
  };
}

function buildScheduleContract() {
  return {
    schemaVersion: expectedScheduleContractSchema,
    runtimeFileName: 'packet-harness-schedule.json',
    governedScenarioIds,
    requiredScheduleFields: [
      'schemaVersion',
      'scheduleId',
      'scenarioId',
      'blockDurationMilliseconds',
      'timingBase',
      'packetPlacementPlan',
      'expectedShortPacketCount',
      'expectedLongPacketCount',
      'expectedShortPacketBytes',
      'expectedLongPacketBytes'
    ],
    requiredPacketPlacementFields: [
      'streamId',
      'packetKind',
      'timingTicks64',
      'frameId',
      'payloadDescriptorId',
      'payloadBytes'
    ],
    timingBase: {
      clockClass: 'monotonic-high-resolution',
      retainedTickField: 'timingTicks64'
    }
  };
}

function buildPayloadCorpusContract() {
  return {
    schemaVersion: expectedPayloadCorpusContractSchema,
    runtimeFileName: 'packet-harness-payload-corpus.json',
    payloadSourceModes: governedPayloadSourceModes,
    requiredCorpusFields: [
      'payloadCorpusId',
      'payloadSourceMode',
      'shortPacketPayloadShape',
      'longPacketPayloadShape',
      'integrityMode'
    ],
    requiredGeneratedSyntheticFields: [
      'generatorId',
      'payloadDescriptorStrategy'
    ],
    requiredPrerecordedPlaybackFields: [
      'relativePath',
      'sha256',
      'byteLength'
    ]
  };
}

// The storage-pressure drills have no default root. The contract records the explicitly
// configured root, or null when none is set, and refuses one on the temp filesystem.
function resolveContractStorageTargetRoot() {
  const storageRoot = realEStorage.resolveConfiguredStorageRoot();
  return storageRoot === null ? null : realEStorage.assertStoragePressureRoot(storageRoot);
}

function buildRateProfileContract() {
  return {
    schemaVersion: expectedRateProfileContractSchema,
    runtimeFileName: 'packet-harness-rate-profile.json',
    governedRateProfileIds,
    requiredRateProfileFields: [
      'rateProfileId',
      'profileClass',
      'targetShortPacketBytesPerSecond',
      'targetLongPacketBytesPerSecond',
      'realizedRateReceiptFields'
    ],
    storagePressureProfiles: {
      storageTargetRoot: resolveContractStorageTargetRoot(),
      storageTargetRootSource: `--storage-root or ${realEStorage.storagePressureRootEnvKey}; no default`,
      reserveFileStrategy: 'reclaimable-reserve-file',
      realENearFullRemainingFreeSpaceGb: 100,
      sustainedBenchmarkMegabytesPerSecond: 150
    },
    realizedRateReceiptFields: [
      'realizedShortPacketBytesPerSecond',
      'realizedLongPacketBytesPerSecond',
      'realizedShortPacketCount',
      'realizedLongPacketCount'
    ]
  };
}

function buildContractReceipt(outputDirectory) {
  const manifestContractPath = path.join(outputDirectory, 'packet-harness-manifest.contract.json');
  const scheduleContractPath = path.join(outputDirectory, 'packet-harness-schedule.contract.json');
  const payloadCorpusContractPath = path.join(
    outputDirectory,
    'packet-harness-payload-corpus.contract.json'
  );
  const rateProfileContractPath = path.join(
    outputDirectory,
    'packet-harness-rate-profile.contract.json'
  );
  const receiptPath = path.join(
    outputDirectory,
    'windows-zero-copy-packet-harness-contract-receipt.json'
  );

  const manifestContract = buildManifestContract();
  const scheduleContract = buildScheduleContract();
  const payloadCorpusContract = buildPayloadCorpusContract();
  const rateProfileContract = buildRateProfileContract();

  writeJson(manifestContractPath, manifestContract);
  writeJson(scheduleContractPath, scheduleContract);
  writeJson(payloadCorpusContractPath, payloadCorpusContract);
  writeJson(rateProfileContractPath, rateProfileContract);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-115'],
    governingAdrs: ['ADR-0031', 'ADR-0032'],
    contractArtifacts: {
      manifestContractPath,
      scheduleContractPath,
      payloadCorpusContractPath,
      rateProfileContractPath
    },
    plannedRuntimeArtifacts: {
      manifestPath: 'packet-harness-manifest.json',
      schedulePath: 'packet-harness-schedule.json',
      shortPacketSourcePath: 'source-short.tdms',
      longPacketSourcePath: 'source-long.tdms'
    },
    governedScenarioIds,
    governedPayloadSourceModes,
    governedRateProfileIds
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function runWindowsZeroCopyPacketHarnessContract(parsed) {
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

    const receipt = runWindowsZeroCopyPacketHarnessContract(parsed);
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
  expectedScheduleContractSchema,
  expectedPayloadCorpusContractSchema,
  expectedRateProfileContractSchema,
  defaultOutputRoot,
  governedScenarioIds,
  governedPayloadSourceModes,
  governedRateProfileIds,
  buildManifestContract,
  buildScheduleContract,
  buildPayloadCorpusContract,
  buildRateProfileContract,
  buildContractReceipt,
  runWindowsZeroCopyPacketHarnessContract
};
