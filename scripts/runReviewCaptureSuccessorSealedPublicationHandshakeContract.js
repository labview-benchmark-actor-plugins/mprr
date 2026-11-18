#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  loadSuccessorFeedbackSealedPublicationHandshakeProfile,
  defaultSuccessorFeedbackSealedPublicationHandshakeProfilePath
} = require('./loadSuccessorFeedbackSealedPublicationHandshakeProfile.js');

const expectedReceiptSchema =
  'mprr-successor-sealed-publication-handshake-contract-receipt-v1';
const expectedSynchronizationContractSchema =
  'mprr-successor-synchronization-pattern-authority-contract-v1';
const expectedHandshakeContractSchema =
  'mprr-successor-sealed-publication-handshake-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('successor-sealed-publication-handshake-contract');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorSealedPublicationHandshakeContract.js [--profile-path <path>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed successor synchronization-pattern and sealed publication handshake contract.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDir: null,
    profilePath: defaultSuccessorFeedbackSealedPublicationHandshakeProfilePath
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
    `successor-sealed-publication-handshake-contract-${timestampForPath()}`
  );
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildSynchronizationContract(profile) {
  return {
    schemaVersion: expectedSynchronizationContractSchema,
    synchronizationPattern: profile.synchronizationPattern,
    invariants: [
      'synchronization-pattern remains in-band in the first slice',
      'short-stream placement remains between frame pairs only',
      'long-stream placement remains after every long packet',
      'synchronization-pattern responsibilities exclude sealed publication authority'
    ]
  };
}

function buildHandshakeContract(profile) {
  return {
    schemaVersion: expectedHandshakeContractSchema,
    sealedPublicationHandshake: profile.sealedPublicationHandshake,
    invariants: [
      'writer publishes only sealed paired segments',
      'publication authority stays separate from synchronization-pattern packets',
      'reader consumes only published-readable paired segments',
      'reader retains acknowledgement or current read position against segment identity'
    ]
  };
}

function buildContractReceipt(outputDirectory, profile) {
  const synchronizationContractPath = path.join(
    outputDirectory,
    'successor-synchronization-pattern-authority.contract.json'
  );
  const handshakeContractPath = path.join(
    outputDirectory,
    'successor-sealed-publication-handshake.contract.json'
  );
  const retainedProfilePath = path.join(
    outputDirectory,
    'successor-feedback-sealed-publication-handshake-profile.json'
  );
  const receiptPath = path.join(
    outputDirectory,
    'successor-sealed-publication-handshake-contract-receipt.json'
  );

  writeJson(synchronizationContractPath, buildSynchronizationContract(profile));
  writeJson(handshakeContractPath, buildHandshakeContract(profile));
  writeJson(retainedProfilePath, profile);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-159'],
    governingAdrs: ['ADR-0041'],
    retainedProfilePath,
    contractArtifacts: {
      synchronizationContractPath,
      handshakeContractPath
    },
    synchronizationPattern: {
      storageMode: profile.synchronizationPattern.storageMode,
      shortStreamPlacement: profile.synchronizationPattern.shortStreamPlacement,
      longStreamPlacement: profile.synchronizationPattern.longStreamPlacement,
      responsibilities: profile.synchronizationPattern.responsibilities,
      excludedAuthority: profile.synchronizationPattern.excludedAuthority
    },
    sealedPublicationHandshake: {
      phaseModel: profile.sealedPublicationHandshake.phaseModel,
      coordinatorScope: profile.sealedPublicationHandshake.coordinatorScope,
      phaseIds: profile.sealedPublicationHandshake.phases.map((phase) => phase.phaseId),
      publicationInvariants: profile.sealedPublicationHandshake.publicationInvariants
    }
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function runSuccessorSealedPublicationHandshakeContract(parsed) {
  const profile = loadSuccessorFeedbackSealedPublicationHandshakeProfile(parsed.profilePath);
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

    const receipt = runSuccessorSealedPublicationHandshakeContract(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor sealed publication handshake contract at ${receipt.outputDirectory}\n`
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
  expectedSynchronizationContractSchema,
  expectedHandshakeContractSchema,
  runSuccessorSealedPublicationHandshakeContract,
  parseArgs
};
