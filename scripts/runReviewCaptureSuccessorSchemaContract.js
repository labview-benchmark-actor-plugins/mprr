#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  loadSuccessorFeedbackSchemaProfile,
  defaultSuccessorFeedbackSchemaProfilePath
} = require('./loadSuccessorFeedbackSchemaProfile.js');

const expectedReceiptSchema = 'mprr-successor-schema-contract-receipt-v1';
const expectedActivationContractSchema = 'mprr-successor-schema-activation-contract-v1';
const expectedAuthorityContractSchema = 'mprr-successor-schema-authority-surface-contract-v1';
const expectedMigrationContractSchema = 'mprr-successor-schema-migration-boundary-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('successor-schema-contract');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorSchemaContract.js [--profile-path <path>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed successor experimental-mode activation, authority-surface, and migration-boundary contract.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDir: null,
    profilePath: defaultSuccessorFeedbackSchemaProfilePath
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

  return path.join(defaultOutputRoot, `successor-schema-contract-${timestampForPath()}`);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildActivationContract(profile) {
  return {
    schemaVersion: expectedActivationContractSchema,
    activationRule: {
      currentFrozenTransportSchemaId: profile.transportSchemaBoundary.currentFrozenTransportSchemaId,
      defaultActiveSchemaId: profile.transportSchemaBoundary.defaultActiveSchemaId,
      successorExperimentalSchemaId:
        profile.transportSchemaBoundary.successorExperimentalSchemaId,
      activationMode: profile.activationPolicy.activationMode,
      defaultRuntimeMode: profile.activationPolicy.defaultRuntimeMode,
      successorRuntimeMode: profile.activationPolicy.successorRuntimeMode,
      requiresExplicitProfileSelection: profile.activationPolicy.requiresExplicitProfileSelection,
      activationInputs: profile.activationPolicy.activationInputs
    }
  };
}

function buildAuthoritySurfaceContract(profile) {
  return {
    schemaVersion: expectedAuthorityContractSchema,
    authoritySurface: {
      authoritativeCore: profile.authoritySurface.authoritativeCore,
      diagnosticOverlays: profile.authoritySurface.diagnosticOverlays
    },
    invariants: [
      'governed transport schema 1.0 remains unchanged by successor experimental mode',
      'diagnostic overlays shall not silently become replay authority',
      'successor experimental mode requires explicit opt-in'
    ]
  };
}

function buildMigrationBoundaryContract(profile) {
  return {
    schemaVersion: expectedMigrationContractSchema,
    migrationBoundary: {
      productionDefaultMode: profile.migrationBoundary.productionDefaultMode,
      successorModeAvailability: profile.migrationBoundary.successorModeAvailability,
      defaultReplayAuthorityRemainsCurrentSchema:
        profile.migrationBoundary.defaultReplayAuthorityRemainsCurrentSchema,
      supportsDefaultDualWrite: profile.migrationBoundary.supportsDefaultDualWrite,
      requiresDedicatedSuccessorArtifacts:
        profile.migrationBoundary.requiresDedicatedSuccessorArtifacts,
      allowInPlaceCurrentSchemaMutation:
        profile.transportSchemaBoundary.allowInPlaceCurrentSchemaMutation,
      defaultDualWriteEnabled: profile.transportSchemaBoundary.defaultDualWriteEnabled
    }
  };
}

function buildContractReceipt(outputDirectory, profile) {
  const activationContractPath = path.join(outputDirectory, 'successor-schema-activation.contract.json');
  const authorityContractPath = path.join(outputDirectory, 'successor-schema-authority-surface.contract.json');
  const migrationContractPath = path.join(outputDirectory, 'successor-schema-migration-boundary.contract.json');
  const retainedProfilePath = path.join(outputDirectory, 'successor-feedback-schema-profile.json');
  const receiptPath = path.join(outputDirectory, 'successor-schema-contract-receipt.json');

  writeJson(activationContractPath, buildActivationContract(profile));
  writeJson(authorityContractPath, buildAuthoritySurfaceContract(profile));
  writeJson(migrationContractPath, buildMigrationBoundaryContract(profile));
  writeJson(retainedProfilePath, profile);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-155'],
    governingAdrs: ['ADR-0041'],
    retainedProfilePath,
    contractArtifacts: {
      activationContractPath,
      authorityContractPath,
      migrationContractPath
    },
    activationRule: {
      defaultRuntimeMode: profile.activationPolicy.defaultRuntimeMode,
      successorRuntimeMode: profile.activationPolicy.successorRuntimeMode,
      activationMode: profile.activationPolicy.activationMode,
      requiresExplicitProfileSelection: profile.activationPolicy.requiresExplicitProfileSelection
    },
    transportSchemaBoundary: {
      currentFrozenTransportSchemaId: profile.transportSchemaBoundary.currentFrozenTransportSchemaId,
      defaultActiveSchemaId: profile.transportSchemaBoundary.defaultActiveSchemaId,
      successorExperimentalSchemaId:
        profile.transportSchemaBoundary.successorExperimentalSchemaId
    },
    authoritySurfaceCounts: {
      authoritativeCore: profile.authoritySurface.authoritativeCore.length,
      diagnosticOverlays: profile.authoritySurface.diagnosticOverlays.length
    }
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function runSuccessorSchemaContract(parsed) {
  const profile = loadSuccessorFeedbackSchemaProfile(parsed.profilePath);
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

    const receipt = runSuccessorSchemaContract(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor schema contract at ${receipt.outputDirectory}\n`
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
  expectedActivationContractSchema,
  expectedAuthorityContractSchema,
  expectedMigrationContractSchema,
  runSuccessorSchemaContract,
  parseArgs
};
