#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  loadSuccessorFeedbackPacketFamiliesProfile,
  defaultSuccessorFeedbackPacketFamiliesProfilePath
} = require('./loadSuccessorFeedbackPacketFamiliesProfile.js');

const expectedReceiptSchema = 'mprr-successor-packet-families-contract-receipt-v1';
const expectedShortPacketContractSchema = 'mprr-successor-short-packet-family-contract-v1';
const expectedLongPacketContractSchema = 'mprr-successor-long-packet-family-contract-v1';
const expectedSynchronizationPatternContractSchema =
  'mprr-successor-synchronization-pattern-family-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('successor-packet-families-contract');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorPacketFamiliesContract.js [--profile-path <path>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed successor short, long, and synchronization-pattern packet-family contract.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDir: null,
    profilePath: defaultSuccessorFeedbackPacketFamiliesProfilePath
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
    if (current === '--profile-path') {
      parsed.profilePath = path.resolve(requireValue('--profile-path'));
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
    `successor-packet-families-contract-${timestampForPath()}`
  );
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildShortPacketFamilyContract(profile) {
  return {
    schemaVersion: expectedShortPacketContractSchema,
    frameStart: profile.shortPacketFamily.frameStart,
    frameEnd: profile.shortPacketFamily.frameEnd,
    invariants: [
      'frame-start payload capability is general rather than benchmark-only',
      'frame-end header retains compact user-event summary',
      'frame-end payload retains authoritative detailed user-event records'
    ]
  };
}

function buildLongPacketFamilyContract(profile) {
  return {
    schemaVersion: expectedLongPacketContractSchema,
    longPacketFamily: profile.longPacketFamily,
    invariants: [
      'long-packet payload remains the authoritative image source',
      'header-declared payloadByteCount is authoritative for packet payload size',
      'packet-derived image reconstruction remains byte-equivalent'
    ]
  };
}

function buildSynchronizationPatternFamilyContract(profile) {
  return {
    schemaVersion: expectedSynchronizationPatternContractSchema,
    synchronizationPatternFamily: profile.synchronizationPatternFamily,
    invariants: [
      'short-stream synchronization-pattern placement occurs between frame pairs',
      'long-stream synchronization-pattern placement occurs after every long packet',
      'synchronization-pattern does not govern publication authority'
    ]
  };
}

function buildContractReceipt(outputDirectory, profile) {
  const shortPacketContractPath = path.join(
    outputDirectory,
    'successor-short-packet-family.contract.json'
  );
  const longPacketContractPath = path.join(
    outputDirectory,
    'successor-long-packet-family.contract.json'
  );
  const synchronizationPatternContractPath = path.join(
    outputDirectory,
    'successor-synchronization-pattern-family.contract.json'
  );
  const retainedProfilePath = path.join(
    outputDirectory,
    'successor-feedback-packet-families-profile.json'
  );
  const receiptPath = path.join(
    outputDirectory,
    'successor-packet-families-contract-receipt.json'
  );

  writeJson(shortPacketContractPath, buildShortPacketFamilyContract(profile));
  writeJson(longPacketContractPath, buildLongPacketFamilyContract(profile));
  writeJson(
    synchronizationPatternContractPath,
    buildSynchronizationPatternFamilyContract(profile)
  );
  writeJson(retainedProfilePath, profile);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-157'],
    governingAdrs: ['ADR-0041'],
    retainedProfilePath,
    contractArtifacts: {
      shortPacketContractPath,
      longPacketContractPath,
      synchronizationPatternContractPath
    },
    shortPacketFamily: {
      frameStartPayloadCapability: profile.shortPacketFamily.frameStart.payloadCapability,
      frameEndHeaderSummaryRole: profile.shortPacketFamily.frameEnd.headerSummaryRole,
      frameEndPayloadRole: profile.shortPacketFamily.frameEnd.payloadRole
    },
    longPacketFamily: {
      headerPayloadSizeField: profile.longPacketFamily.headerPayloadSizeField,
      imageReconstructionMode: profile.longPacketFamily.imageReconstructionMode
    },
    synchronizationPatternFamily: {
      shortStreamPlacement: profile.synchronizationPatternFamily.shortStreamPlacement,
      longStreamPlacement: profile.synchronizationPatternFamily.longStreamPlacement,
      publicationAuthority: profile.synchronizationPatternFamily.publicationAuthority
    }
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function runSuccessorPacketFamiliesContract(parsed) {
  const profile = loadSuccessorFeedbackPacketFamiliesProfile(parsed.profilePath);
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });
  return buildContractReceipt(outputDirectory, profile);
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));

    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = runSuccessorPacketFamiliesContract(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor packet families contract at ${receipt.outputDirectory}\n`
      );
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  expectedReceiptSchema,
  expectedShortPacketContractSchema,
  expectedLongPacketContractSchema,
  expectedSynchronizationPatternContractSchema,
  runSuccessorPacketFamiliesContract,
  parseArgs
};
