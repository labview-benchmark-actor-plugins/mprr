#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  loadSuccessorFeedbackPairedSealedSegmentProfile,
  defaultSuccessorFeedbackPairedSealedSegmentProfilePath
} = require('./loadSuccessorFeedbackPairedSealedSegmentProfile.js');

const expectedReceiptSchema = 'mprr-successor-paired-sealed-segment-contract-receipt-v1';
const expectedPublicationContractSchema =
  'mprr-successor-paired-sealed-segment-publication-contract-v1';
const expectedLookupContractSchema =
  'mprr-successor-paired-sealed-segment-lookup-contract-v1';
const expectedArtifactContractSchema =
  'mprr-successor-paired-sealed-segment-artifact-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('successor-paired-sealed-segment-contract');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorPairedSealedSegmentContract.js [--profile-path <path>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed paired sealed segment publication, lookup, and artifact contract for successor feedback.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDir: null,
    profilePath: defaultSuccessorFeedbackPairedSealedSegmentProfilePath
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
    `successor-paired-sealed-segment-contract-${timestampForPath()}`
  );
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildPublicationContract(profile) {
  return {
    schemaVersion: expectedPublicationContractSchema,
    publicationBoundary: {
      publicationMode: profile.publicationBoundary.publicationMode,
      sharedSegmentIdentityField: profile.publicationBoundary.sharedSegmentIdentityField,
      targetSegmentDurationSeconds: profile.publicationBoundary.targetSegmentDurationSeconds,
      maxFeedbackLagSeconds: profile.publicationBoundary.maxFeedbackLagSeconds,
      publishesShortAndLongAsOneUnit: profile.publicationBoundary.publishesShortAndLongAsOneUnit
    }
  };
}

function buildArtifactContract(profile) {
  return {
    schemaVersion: expectedArtifactContractSchema,
    artifactContract: profile.artifactContract,
    requiredManifestFields: [
      'segmentId',
      'shortArtifactRelativePath',
      'longArtifactRelativePath',
      'firstPacketTimestamp',
      'lastPacketTimestamp',
      'firstFrameOrdinal',
      'lastFrameOrdinal',
      'sealedAtUtc'
    ]
  };
}

function buildLookupContract(profile) {
  return {
    schemaVersion: expectedLookupContractSchema,
    lookupContract: profile.lookupContract,
    invariants: [
      'packet timestamp is the primary external lookup key',
      'frame ordinal and segment offset remain secondary indexes',
      'reader resolves only sealed paired segments in the first slice'
    ]
  };
}

function buildContractReceipt(outputDirectory, profile) {
  const publicationContractPath = path.join(
    outputDirectory,
    'successor-paired-sealed-segment-publication.contract.json'
  );
  const artifactContractPath = path.join(
    outputDirectory,
    'successor-paired-sealed-segment-artifact.contract.json'
  );
  const lookupContractPath = path.join(
    outputDirectory,
    'successor-paired-sealed-segment-lookup.contract.json'
  );
  const retainedProfilePath = path.join(
    outputDirectory,
    'successor-feedback-paired-sealed-segment-profile.json'
  );
  const receiptPath = path.join(
    outputDirectory,
    'successor-paired-sealed-segment-contract-receipt.json'
  );

  writeJson(publicationContractPath, buildPublicationContract(profile));
  writeJson(artifactContractPath, buildArtifactContract(profile));
  writeJson(lookupContractPath, buildLookupContract(profile));
  writeJson(retainedProfilePath, profile);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-156'],
    governingAdrs: ['ADR-0041'],
    retainedProfilePath,
    contractArtifacts: {
      publicationContractPath,
      artifactContractPath,
      lookupContractPath
    },
    publicationBoundary: {
      publicationMode: profile.publicationBoundary.publicationMode,
      targetSegmentDurationSeconds: profile.publicationBoundary.targetSegmentDurationSeconds,
      maxFeedbackLagSeconds: profile.publicationBoundary.maxFeedbackLagSeconds,
      sharedSegmentIdentityField: profile.publicationBoundary.sharedSegmentIdentityField
    },
    lookupBoundary: {
      primaryExternalLookupKey: profile.lookupContract.primaryExternalLookupKey,
      secondaryLookupKeys: profile.lookupContract.secondaryLookupKeys
    }
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function runSuccessorPairedSealedSegmentContract(parsed) {
  const profile = loadSuccessorFeedbackPairedSealedSegmentProfile(parsed.profilePath);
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

    const receipt = runSuccessorPairedSealedSegmentContract(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor paired sealed segment contract at ${receipt.outputDirectory}\n`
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
  expectedPublicationContractSchema,
  expectedLookupContractSchema,
  expectedArtifactContractSchema,
  runSuccessorPairedSealedSegmentContract,
  parseArgs
};
