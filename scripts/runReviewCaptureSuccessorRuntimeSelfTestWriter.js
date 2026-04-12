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
const {
  loadSuccessorFeedbackPacketFamiliesProfile
} = require('./loadSuccessorFeedbackPacketFamiliesProfile.js');

const expectedReceiptSchema = 'mprr-successor-runtime-self-test-receipt-v1';
const expectedRuntimeManifestSchema = 'mprr-successor-runtime-self-test-manifest-v1';
const expectedSegmentManifestSchema = 'mprr-successor-runtime-segment-manifest-v1';
const expectedShortArtifactSchema = 'mprr-successor-runtime-short-artifact-v1';
const expectedLongArtifactSchema = 'mprr-successor-runtime-long-artifact-v1';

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

function isoAt(baseTime, offsetMilliseconds) {
  return new Date(baseTime.getTime() + offsetMilliseconds).toISOString();
}

function buildShortArtifact(packetFamiliesProfile, attemptId, segmentId) {
  const baseTime = new Date('2026-04-12T00:00:00.000Z');
  const frameOneId = 'frame-0001';
  const frameTwoId = 'frame-0002';
  const frameOneStartTimestamp = isoAt(baseTime, 0);
  const frameOneEndTimestamp = isoAt(baseTime, 120);
  const frameTwoStartTimestamp = isoAt(baseTime, 5000);
  const frameTwoEndTimestamp = isoAt(baseTime, 5120);

  return {
    schemaVersion: expectedShortArtifactSchema,
    artifactRole: 'successor-short-packet-stream',
    attemptId,
    segmentId,
    packetFamilyEmissionStatus: 'packet-families-emitted',
    packetCount: 5,
    framePairCount: 2,
    packets: [
      {
        packetKind: packetFamiliesProfile.shortPacketFamily.frameStart.packetKind,
        packetTimestamp: frameOneStartTimestamp,
        frameId: frameOneId,
        frameOrdinal: 1,
        payloadCapability: packetFamiliesProfile.shortPacketFamily.frameStart.payloadCapability,
        payload: {
          benchmarkPayloadUse:
            packetFamiliesProfile.shortPacketFamily.frameStart.firstAuthoritativePayloadUse,
          samplingStatus: 'fresh',
          metrics: {
            cpuUsagePercent: 17.5,
            ramUsageBytes: 8589934592,
            governedCaptureVolumeId: 'active-capture-volume',
            activeTimePercent: 11.2,
            transferRateBytesPerSecond: 10485760,
            availableStorageBytes: 812345678901
          }
        }
      },
      {
        packetKind: packetFamiliesProfile.shortPacketFamily.frameEnd.packetKind,
        packetTimestamp: frameOneEndTimestamp,
        frameId: frameOneId,
        frameOrdinal: 1,
        headerSummary: {
          eventCountByKind: {
            keyboard: 1,
            mouse: 1
          },
          eventDigest: 'keyboard:1|mouse:1'
        },
        payload: {
          events: [
            {
              eventKind: 'keyboard',
              eventTimestamp: frameOneEndTimestamp,
              eventData: {
                key: 'F1',
                state: 'down'
              }
            },
            {
              eventKind: 'mouse',
              eventTimestamp: frameOneEndTimestamp,
              eventData: {
                button: 'left',
                action: 'click',
                x: 640,
                y: 360
              }
            }
          ]
        }
      },
      {
        packetKind: 'synchronization-pattern',
        packetTimestamp: isoAt(baseTime, 2500),
        placement: packetFamiliesProfile.synchronizationPatternFamily.shortStreamPlacement,
        precedingFrameId: frameOneId,
        followingFrameId: frameTwoId,
        responsibilities: packetFamiliesProfile.synchronizationPatternFamily.responsibilities
      },
      {
        packetKind: packetFamiliesProfile.shortPacketFamily.frameStart.packetKind,
        packetTimestamp: frameTwoStartTimestamp,
        frameId: frameTwoId,
        frameOrdinal: 2,
        payloadCapability: packetFamiliesProfile.shortPacketFamily.frameStart.payloadCapability,
        payload: {
          benchmarkPayloadUse:
            packetFamiliesProfile.shortPacketFamily.frameStart.firstAuthoritativePayloadUse,
          samplingStatus: 'fresh',
          metrics: {
            cpuUsagePercent: 19.25,
            ramUsageBytes: 8606711808,
            governedCaptureVolumeId: 'active-capture-volume',
            activeTimePercent: 13.4,
            transferRateBytesPerSecond: 11534336,
            availableStorageBytes: 812334567890
          }
        }
      },
      {
        packetKind: packetFamiliesProfile.shortPacketFamily.frameEnd.packetKind,
        packetTimestamp: frameTwoEndTimestamp,
        frameId: frameTwoId,
        frameOrdinal: 2,
        headerSummary: {
          eventCountByKind: {
            keyboard: 1
          },
          eventDigest: 'keyboard:1'
        },
        payload: {
          events: [
            {
              eventKind: 'keyboard',
              eventTimestamp: frameTwoEndTimestamp,
              eventData: {
                key: 'F2',
                state: 'down'
              }
            }
          ]
        }
      }
    ]
  };
}

function buildLongArtifact(packetFamiliesProfile, attemptId, segmentId) {
  const baseTime = new Date('2026-04-12T00:00:00.000Z');
  const payloadSizeField = packetFamiliesProfile.longPacketFamily.headerPayloadSizeField;
  const payloadOne = Buffer.from('successor-frame-0001-image', 'utf8');
  const payloadTwo = Buffer.from('successor-frame-0002-image', 'utf8');

  return {
    schemaVersion: expectedLongArtifactSchema,
    artifactRole: 'successor-long-packet-stream',
    attemptId,
    segmentId,
    authoritativeImageSource: packetFamiliesProfile.longPacketFamily.authoritativeImageSource,
    imageReconstructionMode: packetFamiliesProfile.longPacketFamily.imageReconstructionMode,
    packetFamilyEmissionStatus: 'packet-families-emitted',
    packetCount: 4,
    packets: [
      {
        packetKind: packetFamiliesProfile.longPacketFamily.packetKind,
        packetTimestamp: isoAt(baseTime, 120),
        frameId: 'frame-0001',
        payloadDescriptorId: 'image-payload-0001',
        [payloadSizeField]: payloadOne.byteLength,
        payloadBytesBase64: payloadOne.toString('base64')
      },
      {
        packetKind: 'synchronization-pattern',
        packetTimestamp: isoAt(baseTime, 130),
        placement: packetFamiliesProfile.synchronizationPatternFamily.longStreamPlacement,
        precedingFrameId: 'frame-0001',
        responsibilities: packetFamiliesProfile.synchronizationPatternFamily.responsibilities
      },
      {
        packetKind: packetFamiliesProfile.longPacketFamily.packetKind,
        packetTimestamp: isoAt(baseTime, 5120),
        frameId: 'frame-0002',
        payloadDescriptorId: 'image-payload-0002',
        [payloadSizeField]: payloadTwo.byteLength,
        payloadBytesBase64: payloadTwo.toString('base64')
      },
      {
        packetKind: 'synchronization-pattern',
        packetTimestamp: isoAt(baseTime, 5130),
        placement: packetFamiliesProfile.synchronizationPatternFamily.longStreamPlacement,
        precedingFrameId: 'frame-0002',
        responsibilities: packetFamiliesProfile.synchronizationPatternFamily.responsibilities
      }
    ]
  };
}

function writePacketArtifacts(shortArtifactPath, longArtifactPath, packetFamiliesProfile, segmentId, attemptId) {
  const shortArtifact = buildShortArtifact(packetFamiliesProfile, attemptId, segmentId);
  const longArtifact = buildLongArtifact(packetFamiliesProfile, attemptId, segmentId);
  writeJson(shortArtifactPath, shortArtifact);
  writeJson(longArtifactPath, longArtifact);
  return {
    shortArtifact,
    longArtifact
  };
}

function validatePayloadSizes(longArtifact, packetFamiliesProfile) {
  const payloadSizeField = packetFamiliesProfile.longPacketFamily.headerPayloadSizeField;
  for (const packet of longArtifact.packets) {
    if (packet.packetKind !== packetFamiliesProfile.longPacketFamily.packetKind) {
      continue;
    }

    const payloadBytes = Buffer.from(packet.payloadBytesBase64, 'base64');
    if (payloadBytes.byteLength !== packet[payloadSizeField]) {
      throw new Error('Successor runtime self-test writer emitted one long-packet payloadByteCount that does not match the retained payload bytes.');
    }
  }
}

function validateArtifactEmission(shortArtifact, longArtifact, packetFamiliesProfile) {
  const shortPacketKinds = shortArtifact.packets.map((packet) => packet.packetKind);
  const longPacketKinds = longArtifact.packets.map((packet) => packet.packetKind);
  if (
    shortPacketKinds.join(',') !==
    'frame-start,frame-end,synchronization-pattern,frame-start,frame-end'
  ) {
    throw new Error('Successor runtime self-test writer requires short-stream ordering of frame-start, frame-end, synchronization-pattern, frame-start, frame-end.');
  }
  if (
    longPacketKinds.join(',') !==
    'frame-payload,synchronization-pattern,frame-payload,synchronization-pattern'
  ) {
    throw new Error('Successor runtime self-test writer requires long-stream ordering of frame-payload and synchronization-pattern alternation.');
  }
  validatePayloadSizes(longArtifact, packetFamiliesProfile);
}

function validateAlignment(profile, schemaProfile, pairedProfile, packetFamiliesProfile) {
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
  if (packetFamiliesProfile.shortPacketFamily.frameStart.packetKind !== 'frame-start') {
    throw new Error('Successor runtime self-test writer requires frame-start packet-kind parity with the packet families profile.');
  }
  if (packetFamiliesProfile.shortPacketFamily.frameEnd.packetKind !== 'frame-end') {
    throw new Error('Successor runtime self-test writer requires frame-end packet-kind parity with the packet families profile.');
  }
  if (packetFamiliesProfile.longPacketFamily.packetKind !== 'frame-payload') {
    throw new Error('Successor runtime self-test writer requires long packet-kind parity with the packet families profile.');
  }
  if (packetFamiliesProfile.longPacketFamily.headerPayloadSizeField !== 'payloadByteCount') {
    throw new Error('Successor runtime self-test writer requires the long-packet payload-size field to remain payloadByteCount.');
  }
  if (!packetFamiliesProfile.longPacketFamily.authoritativeImageSource) {
    throw new Error('Successor runtime self-test writer requires the long-packet payload to remain the authoritative image source.');
  }
  if (packetFamiliesProfile.synchronizationPatternFamily.storageMode !== 'in-band') {
    throw new Error('Successor runtime self-test writer requires the synchronization-pattern family to remain in-band.');
  }
  if (
    packetFamiliesProfile.synchronizationPatternFamily.shortStreamPlacement !==
    'between-frame-pairs'
  ) {
    throw new Error('Successor runtime self-test writer requires short-stream synchronization placement between frame pairs.');
  }
  if (
    packetFamiliesProfile.synchronizationPatternFamily.longStreamPlacement !==
    'after-every-long-packet'
  ) {
    throw new Error('Successor runtime self-test writer requires long-stream synchronization placement after every long packet.');
  }
  if (packetFamiliesProfile.synchronizationPatternFamily.publicationAuthority) {
    throw new Error('Successor runtime self-test writer requires the synchronization-pattern family to remain separate from publication authority.');
  }
  if (profile.runtimeBoundary.mutatesGovernedTransportSchemaInPlace) {
    throw new Error('Successor runtime self-test writer must not mutate governed transport schema `1.0` in place.');
  }
}

function retainInitialSegment(outputDirectory, profile, packetFamiliesProfile, attemptId) {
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
  const emittedArtifacts = writePacketArtifacts(
    shortArtifactPath,
    longArtifactPath,
    packetFamiliesProfile,
    segmentId,
    attemptId
  );
  validateArtifactEmission(
    emittedArtifacts.shortArtifact,
    emittedArtifacts.longArtifact,
    packetFamiliesProfile
  );

  const segmentManifest = {
    schemaVersion: expectedSegmentManifestSchema,
    attemptId,
    segmentId,
    segmentOrdinal,
    publicationState: 'sealed-not-yet-published-readable',
    packetFamilyEmissionStatus: emittedArtifacts.shortArtifact.packetFamilyEmissionStatus,
    shortArtifactRelativePath: path.relative(outputDirectory, shortArtifactPath),
    longArtifactRelativePath: path.relative(outputDirectory, longArtifactPath),
    sharedSegmentIdentityField: profile.segmentFoundation.sharedSegmentIdentityField,
    targetSegmentDurationSeconds: profile.segmentFoundation.targetSegmentDurationSeconds,
    shortPacketCount: emittedArtifacts.shortArtifact.packetCount,
    longPacketCount: emittedArtifacts.longArtifact.packetCount,
    shortSynchronizationPatternCount: emittedArtifacts.shortArtifact.packets.filter(
      (packet) => packet.packetKind === 'synchronization-pattern'
    ).length,
    longSynchronizationPatternCount: emittedArtifacts.longArtifact.packets.filter(
      (packet) => packet.packetKind === 'synchronization-pattern'
    ).length
  };
  writeJson(segmentManifestPath, segmentManifest);

  return {
    segmentId,
    segmentOrdinal,
    segmentDirectoryName,
    publicationState: segmentManifest.publicationState,
    packetFamilyEmissionStatus: segmentManifest.packetFamilyEmissionStatus,
    shortPacketCount: segmentManifest.shortPacketCount,
    longPacketCount: segmentManifest.longPacketCount,
    shortArtifactRelativePath: segmentManifest.shortArtifactRelativePath,
    longArtifactRelativePath: segmentManifest.longArtifactRelativePath,
    segmentManifestRelativePath: path.relative(outputDirectory, segmentManifestPath)
  };
}

function buildRuntimeArtifacts(parsed) {
  const profile = loadSuccessorRuntimeSelfTestWriterProfile(parsed.profilePath);
  const schemaProfile = loadSuccessorFeedbackSchemaProfile();
  const pairedProfile = loadSuccessorFeedbackPairedSealedSegmentProfile();
  const packetFamiliesProfile = loadSuccessorFeedbackPacketFamiliesProfile();
  validateAlignment(profile, schemaProfile, pairedProfile, packetFamiliesProfile);

  const attemptId = resolveAttemptId(parsed, profile);
  const outputDirectory = resolveOutputDirectory(parsed, profile, attemptId);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const retainedProfilePath = path.join(
    outputDirectory,
    profile.outputContract.retainedProfileFileName
  );
  writeJson(retainedProfilePath, profile);

  const retainedSegment = retainInitialSegment(
    outputDirectory,
    profile,
    packetFamiliesProfile,
    attemptId
  );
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
    packetFamilyEmissionStatus: retainedSegment.packetFamilyEmissionStatus,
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
    packetFamilyEmissionStatus: retainedSegment.packetFamilyEmissionStatus,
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
  expectedLongArtifactSchema,
  expectedReceiptSchema,
  expectedRuntimeManifestSchema,
  expectedSegmentManifestSchema,
  expectedShortArtifactSchema,
  getUsage,
  parseArgs,
  resolveAttemptId,
  resolveOutputDirectory,
  validateAlignment
};
