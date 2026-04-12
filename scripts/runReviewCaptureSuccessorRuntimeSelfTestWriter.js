#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  loadSuccessorRuntimeSelfTestWriterProfile,
  defaultSuccessorRuntimeSelfTestWriterProfilePath
} = require('./loadSuccessorRuntimeSelfTestWriterProfile.js');
const {
  loadSuccessorFeedbackSchemaProfile
} = require('./loadSuccessorFeedbackSchemaProfile.js');
const {
  loadSuccessorFeedbackPairedSealedSegmentProfile
} = require('./loadSuccessorFeedbackPairedSealedSegmentProfile.js');

const expectedReceiptSchema = 'mprr-successor-runtime-self-test-receipt-v1';
const expectedRuntimeManifestSchema = 'mprr-successor-runtime-self-test-manifest-v1';
const expectedSegmentManifestSchema = 'mprr-successor-runtime-segment-manifest-v1';
const expectedPlaceholderArtifactSchema = 'mprr-successor-runtime-foundation-artifact-v1';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorRuntimeSelfTestWriter.js [--profile-path <path>] [--output-dir <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Retain one explicit-opt-in successor runtime self-test writer foundation with one paired sealed successor segment root and one runtime manifest.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDir: null,
    attemptId: null,
    profilePath: defaultSuccessorRuntimeSelfTestWriterProfilePath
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
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue('--attempt-id');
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

function resolveAttemptId(parsed, profile, date = new Date()) {
  if (parsed.attemptId) {
    return parsed.attemptId;
  }

  return `${profile.outputContract.attemptIdPrefix}-${timestampForPath(date)}`;
}

function resolveOutputDirectory(parsed, profile, attemptId) {
  if (parsed.outputDir) {
    return parsed.outputDir;
  }

  return path.join(profile.outputContract.outputRoot, attemptId);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function writePlaceholderArtifact(filePath, artifactRole, segmentId, attemptId) {
  writeJson(filePath, {
    schemaVersion: expectedPlaceholderArtifactSchema,
    artifactRole,
    attemptId,
    segmentId,
    packetFamilyEmissionStatus: 'foundation-only'
  });
}

function validateAlignment(profile, schemaProfile, pairedProfile) {
  if (profile.runtimeBoundary.activationMode !== schemaProfile.activationPolicy.activationMode) {
    throw new Error('Successor runtime self-test writer requires activation-mode parity with the successor schema profile.');
  }
  if (
    profile.runtimeBoundary.successorRuntimeMode !==
    schemaProfile.activationPolicy.successorRuntimeMode
  ) {
    throw new Error('Successor runtime self-test writer requires successor-runtime-mode parity with the successor schema profile.');
  }
  if (
    profile.runtimeBoundary.governedTransportSchemaId !==
    schemaProfile.transportSchemaBoundary.currentFrozenTransportSchemaId
  ) {
    throw new Error('Successor runtime self-test writer requires governed transport schema parity with the successor schema profile.');
  }
  if (
    profile.runtimeBoundary.successorExperimentalSchemaId !==
    schemaProfile.transportSchemaBoundary.successorExperimentalSchemaId
  ) {
    throw new Error('Successor runtime self-test writer requires successor experimental schema parity with the successor schema profile.');
  }
  if (
    profile.segmentFoundation.publicationMode !==
    pairedProfile.publicationBoundary.publicationMode
  ) {
    throw new Error('Successor runtime self-test writer requires sealed publication-mode parity with the paired segment profile.');
  }
  if (
    profile.segmentFoundation.targetSegmentDurationSeconds !==
    pairedProfile.publicationBoundary.targetSegmentDurationSeconds
  ) {
    throw new Error('Successor runtime self-test writer requires target segment duration parity with the paired segment profile.');
  }
  if (
    profile.segmentFoundation.sharedSegmentIdentityField !==
    pairedProfile.publicationBoundary.sharedSegmentIdentityField
  ) {
    throw new Error('Successor runtime self-test writer requires shared segment identity parity with the paired segment profile.');
  }
  if (
    profile.segmentFoundation.shortArtifactFileName !==
    pairedProfile.artifactContract.shortArtifactFileName
  ) {
    throw new Error('Successor runtime self-test writer requires short artifact filename parity with the paired segment profile.');
  }
  if (
    profile.segmentFoundation.longArtifactFileName !==
    pairedProfile.artifactContract.longArtifactFileName
  ) {
    throw new Error('Successor runtime self-test writer requires long artifact filename parity with the paired segment profile.');
  }
  if (profile.runtimeBoundary.mutatesGovernedTransportSchemaInPlace) {
    throw new Error('Successor runtime self-test writer must not mutate governed transport schema `1.0` in place.');
  }
}

function retainInitialSegment(outputDirectory, profile, attemptId) {
  const segmentOrdinal = 1;
  const segmentDirectoryName = `${profile.outputContract.segmentDirectoryPrefix}${String(
    segmentOrdinal
  ).padStart(4, '0')}`;
  const segmentDirectory = path.join(
    outputDirectory,
    profile.outputContract.segmentsDirectoryName,
    segmentDirectoryName
  );
  const segmentId = `${attemptId}-segment-${String(segmentOrdinal).padStart(4, '0')}`;
  const shortArtifactPath = path.join(
    segmentDirectory,
    profile.segmentFoundation.shortArtifactFileName
  );
  const longArtifactPath = path.join(
    segmentDirectory,
    profile.segmentFoundation.longArtifactFileName
  );
  const segmentManifestPath = path.join(
    segmentDirectory,
    profile.segmentFoundation.segmentManifestFileName
  );

  fs.mkdirSync(segmentDirectory, { recursive: true });
  writePlaceholderArtifact(shortArtifactPath, 'successor-short-packet-foundation', segmentId, attemptId);
  writePlaceholderArtifact(longArtifactPath, 'successor-long-packet-foundation', segmentId, attemptId);

  const segmentManifest = {
    schemaVersion: expectedSegmentManifestSchema,
    attemptId,
    segmentId,
    segmentOrdinal,
    publicationState: 'sealed-not-yet-published-readable',
    packetFamilyEmissionStatus: profile.segmentFoundation.packetFamilyEmissionStatus,
    shortArtifactRelativePath: path.relative(outputDirectory, shortArtifactPath),
    longArtifactRelativePath: path.relative(outputDirectory, longArtifactPath),
    sharedSegmentIdentityField: profile.segmentFoundation.sharedSegmentIdentityField,
    targetSegmentDurationSeconds: profile.segmentFoundation.targetSegmentDurationSeconds
  };
  writeJson(segmentManifestPath, segmentManifest);

  return {
    segmentId,
    segmentOrdinal,
    segmentDirectoryName,
    publicationState: segmentManifest.publicationState,
    packetFamilyEmissionStatus: segmentManifest.packetFamilyEmissionStatus,
    shortArtifactRelativePath: segmentManifest.shortArtifactRelativePath,
    longArtifactRelativePath: segmentManifest.longArtifactRelativePath,
    segmentManifestRelativePath: path.relative(outputDirectory, segmentManifestPath)
  };
}

function buildRuntimeArtifacts(parsed) {
  const profile = loadSuccessorRuntimeSelfTestWriterProfile(parsed.profilePath);
  const schemaProfile = loadSuccessorFeedbackSchemaProfile();
  const pairedProfile = loadSuccessorFeedbackPairedSealedSegmentProfile();
  validateAlignment(profile, schemaProfile, pairedProfile);

  const attemptId = resolveAttemptId(parsed, profile);
  const outputDirectory = resolveOutputDirectory(parsed, profile, attemptId);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const retainedProfilePath = path.join(
    outputDirectory,
    profile.outputContract.retainedProfileFileName
  );
  writeJson(retainedProfilePath, profile);

  const retainedSegment = retainInitialSegment(outputDirectory, profile, attemptId);
  const runtimeManifestPath = path.join(
    outputDirectory,
    profile.outputContract.runtimeManifestFileName
  );
  const receiptPath = path.join(outputDirectory, profile.outputContract.receiptFileName);

  const runtimeManifest = {
    schemaVersion: expectedRuntimeManifestSchema,
    attemptId,
    runtimeScope: profile.runtimeBoundary.runtimeScope,
    runtimeMode: profile.runtimeBoundary.successorRuntimeMode,
    governedTransportSchemaId: profile.runtimeBoundary.governedTransportSchemaId,
    successorExperimentalSchemaId: profile.runtimeBoundary.successorExperimentalSchemaId,
    packetFamilyEmissionStatus: profile.segmentFoundation.packetFamilyEmissionStatus,
    segmentCount: profile.segmentFoundation.initialSegmentCount,
    segmentsDirectoryName: profile.outputContract.segmentsDirectoryName,
    segments: [retainedSegment]
  };
  writeJson(runtimeManifestPath, runtimeManifest);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    attemptId,
    governingRequirements: ['MPRR-REQ-161'],
    governingAdrs: ['ADR-0041', 'ADR-0042'],
    retainedProfilePath,
    runtimeManifestPath,
    runtimeScope: profile.runtimeBoundary.runtimeScope,
    runtimeMode: profile.runtimeBoundary.successorRuntimeMode,
    activationMode: profile.runtimeBoundary.activationMode,
    governedTransportSchemaId: profile.runtimeBoundary.governedTransportSchemaId,
    successorExperimentalSchemaId: profile.runtimeBoundary.successorExperimentalSchemaId,
    mutatesGovernedTransportSchemaInPlace:
      profile.runtimeBoundary.mutatesGovernedTransportSchemaInPlace,
    packetFamilyEmissionStatus: profile.segmentFoundation.packetFamilyEmissionStatus,
    publicationMode: profile.segmentFoundation.publicationMode,
    targetSegmentDurationSeconds: profile.segmentFoundation.targetSegmentDurationSeconds,
    segmentCount: runtimeManifest.segmentCount,
    segmentsDirectoryName: profile.outputContract.segmentsDirectoryName,
    firstSegmentId: retainedSegment.segmentId,
    firstSegmentManifestPath: retainedSegment.segmentManifestRelativePath
  };
  writeJson(receiptPath, receipt);

  return receipt;
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = buildRuntimeArtifacts(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor runtime self-test writer foundation at ${receipt.outputDirectory}\n`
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
  buildRuntimeArtifacts,
  expectedPlaceholderArtifactSchema,
  expectedReceiptSchema,
  expectedRuntimeManifestSchema,
  expectedSegmentManifestSchema,
  getUsage,
  parseArgs,
  resolveAttemptId,
  resolveOutputDirectory,
  validateAlignment
};
