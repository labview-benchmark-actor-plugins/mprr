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
const {
  loadSuccessorFeedbackBenchmarkOverlayRetentionProfile
} = require('./loadSuccessorFeedbackBenchmarkOverlayRetentionProfile.js');
const {
  loadSuccessorFeedbackSealedPublicationHandshakeProfile
} = require('./loadSuccessorFeedbackSealedPublicationHandshakeProfile.js');

const expectedReceiptSchema = 'mprr-successor-runtime-self-test-receipt-v1';
const expectedRuntimeManifestSchema = 'mprr-successor-runtime-self-test-manifest-v1';
const expectedRetentionManifestSchema = 'mprr-successor-runtime-retention-manifest-v1';
const expectedHandshakeManifestSchema = 'mprr-successor-runtime-handshake-manifest-v1';
const expectedSegmentManifestSchema = 'mprr-successor-runtime-segment-manifest-v1';
const expectedEvictionReceiptSchema = 'mprr-successor-runtime-eviction-receipt-v1';
const expectedPublishedReadableReceiptSchema =
  'mprr-successor-runtime-published-readable-receipt-v1';
const expectedReaderEvidenceReceiptSchema =
  'mprr-successor-runtime-reader-evidence-receipt-v1';
const expectedShortArtifactSchema = 'mprr-successor-runtime-short-artifact-v1';
const expectedLongArtifactSchema = 'mprr-successor-runtime-long-artifact-v1';
const samplePngBase64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+bY7sAAAAASUVORK5CYII=';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorRuntimeSelfTestWriter.js [--profile-path <path>] [--output-dir <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Retain one explicit-opt-in successor runtime self-test writer foundation with paired sealed successor segments, continuous-measurement retention, retained eviction evidence, and real writer-reader handshake receipts.'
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

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function isoAt(baseTime, offsetMilliseconds) {
  return new Date(baseTime.getTime() + offsetMilliseconds).toISOString();
}

function directorySizeBytes(filePath) {
  const stats = fs.statSync(filePath);
  if (stats.isFile()) {
    return stats.size;
  }

  return fs
    .readdirSync(filePath, { withFileTypes: true })
    .reduce((total, entry) => total + directorySizeBytes(path.join(filePath, entry.name)), 0);
}

function buildBenchmarkMetrics(segmentOrdinal) {
  return {
    cpuUsagePercent: 16 + segmentOrdinal * 1.5,
    ramUsageBytes: 8589934592 + segmentOrdinal * 16777216,
    governedCaptureVolumeId: 'active-capture-volume',
    activeTimePercent: 10 + segmentOrdinal * 1.2,
    transferRateBytesPerSecond: 10485760 + segmentOrdinal * 524288,
    availableStorageBytes: 812345678901 - segmentOrdinal * 11111111
  };
}

function buildShortArtifact(
  packetFamiliesProfile,
  benchmarkOverlayProfile,
  attemptId,
  segmentId,
  segmentOrdinal,
  segmentDurationSeconds
) {
  const baseTime = new Date('2026-04-12T00:00:00.000Z');
  const segmentBaseOffsetMilliseconds = (segmentOrdinal - 1) * segmentDurationSeconds * 1000;
  const freshState = benchmarkOverlayProfile.benchmarkOverlay.freshnessSemantics.measuredState;
  const carriedForwardState =
    benchmarkOverlayProfile.benchmarkOverlay.freshnessSemantics.propagatedState;
  const freshMetrics = buildBenchmarkMetrics(segmentOrdinal);
  const frameOneId = `frame-${String((segmentOrdinal - 1) * 2 + 1).padStart(4, '0')}`;
  const frameTwoId = `frame-${String((segmentOrdinal - 1) * 2 + 2).padStart(4, '0')}`;
  const frameOneStartTimestamp = isoAt(baseTime, segmentBaseOffsetMilliseconds);
  const frameOneEndTimestamp = isoAt(baseTime, segmentBaseOffsetMilliseconds + 120);
  const frameTwoStartTimestamp = isoAt(baseTime, segmentBaseOffsetMilliseconds + 5000);
  const frameTwoEndTimestamp = isoAt(baseTime, segmentBaseOffsetMilliseconds + 5120);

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
        frameOrdinal: (segmentOrdinal - 1) * 2 + 1,
        payloadCapability: packetFamiliesProfile.shortPacketFamily.frameStart.payloadCapability,
        payload: {
          benchmarkPayloadUse:
            packetFamiliesProfile.shortPacketFamily.frameStart.firstAuthoritativePayloadUse,
          sampleCadenceHz: benchmarkOverlayProfile.benchmarkOverlay.sampleCadenceHz,
          samplingStatus: freshState,
          metrics: freshMetrics
        }
      },
      {
        packetKind: packetFamiliesProfile.shortPacketFamily.frameEnd.packetKind,
        packetTimestamp: frameOneEndTimestamp,
        frameId: frameOneId,
        frameOrdinal: (segmentOrdinal - 1) * 2 + 1,
        headerSummary: {
          eventCountByKind: {
            keyboard: 1,
            mouse: 1
          },
          eventDigest: `segment-${segmentOrdinal}-keyboard:1|mouse:1`
        },
        payload: {
          events: [
            {
              eventKind: 'keyboard',
              eventTimestamp: frameOneEndTimestamp,
              eventData: {
                key: `F${segmentOrdinal}`,
                state: 'down'
              }
            },
            {
              eventKind: 'mouse',
              eventTimestamp: frameOneEndTimestamp,
              eventData: {
                button: 'left',
                action: 'click',
                x: 640 + segmentOrdinal,
                y: 360 + segmentOrdinal
              }
            }
          ]
        }
      },
      {
        packetKind: 'synchronization-pattern',
        packetTimestamp: isoAt(baseTime, segmentBaseOffsetMilliseconds + 2500),
        placement: packetFamiliesProfile.synchronizationPatternFamily.shortStreamPlacement,
        precedingFrameId: frameOneId,
        followingFrameId: frameTwoId,
        responsibilities: packetFamiliesProfile.synchronizationPatternFamily.responsibilities
      },
      {
        packetKind: packetFamiliesProfile.shortPacketFamily.frameStart.packetKind,
        packetTimestamp: frameTwoStartTimestamp,
        frameId: frameTwoId,
        frameOrdinal: (segmentOrdinal - 1) * 2 + 2,
        payloadCapability: packetFamiliesProfile.shortPacketFamily.frameStart.payloadCapability,
        payload: {
          benchmarkPayloadUse:
            packetFamiliesProfile.shortPacketFamily.frameStart.firstAuthoritativePayloadUse,
          sampleCadenceHz: benchmarkOverlayProfile.benchmarkOverlay.sampleCadenceHz,
          samplingStatus: carriedForwardState,
          carriedForwardFromPacketTimestamp: frameOneStartTimestamp,
          metrics: {
            ...freshMetrics
          }
        }
      },
      {
        packetKind: packetFamiliesProfile.shortPacketFamily.frameEnd.packetKind,
        packetTimestamp: frameTwoEndTimestamp,
        frameId: frameTwoId,
        frameOrdinal: (segmentOrdinal - 1) * 2 + 2,
        headerSummary: {
          eventCountByKind: {
            keyboard: 1
          },
          eventDigest: `segment-${segmentOrdinal}-keyboard:1`
        },
        payload: {
          events: [
            {
              eventKind: 'keyboard',
              eventTimestamp: frameTwoEndTimestamp,
              eventData: {
                key: `F${segmentOrdinal + 10}`,
                state: 'down'
              }
            }
          ]
        }
      }
    ]
  };
}

function buildLongArtifact(packetFamiliesProfile, attemptId, segmentId, segmentOrdinal, segmentDurationSeconds) {
  const baseTime = new Date('2026-04-12T00:00:00.000Z');
  const payloadSizeField = packetFamiliesProfile.longPacketFamily.headerPayloadSizeField;
  const segmentBaseOffsetMilliseconds = (segmentOrdinal - 1) * segmentDurationSeconds * 1000;
  const payloadOne = Buffer.from(samplePngBase64, 'base64');
  const payloadTwo = Buffer.from(samplePngBase64, 'base64');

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
        packetTimestamp: isoAt(baseTime, segmentBaseOffsetMilliseconds + 120),
        frameId: `frame-${String((segmentOrdinal - 1) * 2 + 1).padStart(4, '0')}`,
        payloadDescriptorId: `image-payload-${String(segmentOrdinal).padStart(4, '0')}-0001`,
        [payloadSizeField]: payloadOne.byteLength,
        payloadBytesBase64: payloadOne.toString('base64')
      },
      {
        packetKind: 'synchronization-pattern',
        packetTimestamp: isoAt(baseTime, segmentBaseOffsetMilliseconds + 130),
        placement: packetFamiliesProfile.synchronizationPatternFamily.longStreamPlacement,
        precedingFrameId: `frame-${String((segmentOrdinal - 1) * 2 + 1).padStart(4, '0')}`,
        responsibilities: packetFamiliesProfile.synchronizationPatternFamily.responsibilities
      },
      {
        packetKind: packetFamiliesProfile.longPacketFamily.packetKind,
        packetTimestamp: isoAt(baseTime, segmentBaseOffsetMilliseconds + 5120),
        frameId: `frame-${String((segmentOrdinal - 1) * 2 + 2).padStart(4, '0')}`,
        payloadDescriptorId: `image-payload-${String(segmentOrdinal).padStart(4, '0')}-0002`,
        [payloadSizeField]: payloadTwo.byteLength,
        payloadBytesBase64: payloadTwo.toString('base64')
      },
      {
        packetKind: 'synchronization-pattern',
        packetTimestamp: isoAt(baseTime, segmentBaseOffsetMilliseconds + 5130),
        placement: packetFamiliesProfile.synchronizationPatternFamily.longStreamPlacement,
        precedingFrameId: `frame-${String((segmentOrdinal - 1) * 2 + 2).padStart(4, '0')}`,
        responsibilities: packetFamiliesProfile.synchronizationPatternFamily.responsibilities
      }
    ]
  };
}

function writePacketArtifacts(
  shortArtifactPath,
  longArtifactPath,
  packetFamiliesProfile,
  benchmarkOverlayProfile,
  segmentId,
  attemptId,
  segmentOrdinal,
  segmentDurationSeconds
) {
  const shortArtifact = buildShortArtifact(
    packetFamiliesProfile,
    benchmarkOverlayProfile,
    attemptId,
    segmentId,
    segmentOrdinal,
    segmentDurationSeconds
  );
  const longArtifact = buildLongArtifact(
    packetFamiliesProfile,
    attemptId,
    segmentId,
    segmentOrdinal,
    segmentDurationSeconds
  );
  writeJson(shortArtifactPath, shortArtifact);
  writeJson(longArtifactPath, longArtifact);
  return {
    shortArtifact,
    longArtifact
  };
}

function writeSegmentScreenshotFallback(
  screenshotFallbackPath,
  longArtifact,
  packetFamiliesProfile
) {
  const firstLongPacket = longArtifact.packets.find(
    (packet) => packet.packetKind === packetFamiliesProfile.longPacketFamily.packetKind
  );
  const payloadBuffer = Buffer.from(firstLongPacket.payloadBytesBase64, 'base64');
  fs.mkdirSync(path.dirname(screenshotFallbackPath), { recursive: true });
  fs.writeFileSync(screenshotFallbackPath, payloadBuffer);
  return {
    screenshotFallbackPacketTimestamp: firstLongPacket.packetTimestamp,
    screenshotFallbackPayloadByteCount: payloadBuffer.byteLength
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
      throw new Error(
        'Successor runtime self-test writer emitted one long-packet payloadByteCount that does not match the retained payload bytes.'
      );
    }
  }
}

function validateFreshnessSemantics(shortArtifact, benchmarkOverlayProfile) {
  const frameStartPackets = shortArtifact.packets.filter(
    (packet) => packet.packetKind === 'frame-start'
  );
  const freshnessStates = frameStartPackets.map((packet) => packet.payload.samplingStatus);
  const freshState = benchmarkOverlayProfile.benchmarkOverlay.freshnessSemantics.measuredState;
  const carriedForwardState =
    benchmarkOverlayProfile.benchmarkOverlay.freshnessSemantics.propagatedState;

  if (freshnessStates.join(',') !== `${freshState},${carriedForwardState}`) {
    throw new Error(
      'Successor runtime self-test writer requires each retained short artifact to preserve explicit fresh then carried-forward benchmark states.'
    );
  }

  const freshMetrics = frameStartPackets[0].payload.metrics;
  const carriedForwardMetrics = frameStartPackets[1].payload.metrics;
  if (JSON.stringify(freshMetrics) !== JSON.stringify(carriedForwardMetrics)) {
    throw new Error(
      'Successor runtime self-test writer requires carried-forward benchmark packets to preserve the prior measured benchmark values.'
    );
  }
}

function validateArtifactEmission(shortArtifact, longArtifact, packetFamiliesProfile, benchmarkOverlayProfile) {
  const shortPacketKinds = shortArtifact.packets.map((packet) => packet.packetKind);
  const longPacketKinds = longArtifact.packets.map((packet) => packet.packetKind);
  if (
    shortPacketKinds.join(',') !==
    'frame-start,frame-end,synchronization-pattern,frame-start,frame-end'
  ) {
    throw new Error(
      'Successor runtime self-test writer requires short-stream ordering of frame-start, frame-end, synchronization-pattern, frame-start, frame-end.'
    );
  }
  if (
    longPacketKinds.join(',') !==
    'frame-payload,synchronization-pattern,frame-payload,synchronization-pattern'
  ) {
    throw new Error(
      'Successor runtime self-test writer requires long-stream ordering of frame-payload and synchronization-pattern alternation.'
    );
  }
  validatePayloadSizes(longArtifact, packetFamiliesProfile);
  validateFreshnessSemantics(shortArtifact, benchmarkOverlayProfile);
}

function validateAlignment(
  profile,
  schemaProfile,
  pairedProfile,
  packetFamiliesProfile,
  benchmarkOverlayProfile,
  handshakeProfile
) {
  if (profile.runtimeBoundary.activationMode !== schemaProfile.activationPolicy.activationMode) {
    throw new Error(
      'Successor runtime self-test writer requires activation-mode parity with the successor schema profile.'
    );
  }
  if (
    profile.runtimeBoundary.successorRuntimeMode !==
    schemaProfile.activationPolicy.successorRuntimeMode
  ) {
    throw new Error(
      'Successor runtime self-test writer requires successor-runtime-mode parity with the successor schema profile.'
    );
  }
  if (
    profile.runtimeBoundary.governedTransportSchemaId !==
    schemaProfile.transportSchemaBoundary.currentFrozenTransportSchemaId
  ) {
    throw new Error(
      'Successor runtime self-test writer requires governed transport schema parity with the successor schema profile.'
    );
  }
  if (
    profile.runtimeBoundary.successorExperimentalSchemaId !==
    schemaProfile.transportSchemaBoundary.successorExperimentalSchemaId
  ) {
    throw new Error(
      'Successor runtime self-test writer requires successor experimental schema parity with the successor schema profile.'
    );
  }
  if (
    profile.segmentFoundation.publicationMode !==
    pairedProfile.publicationBoundary.publicationMode
  ) {
    throw new Error(
      'Successor runtime self-test writer requires sealed publication-mode parity with the paired segment profile.'
    );
  }
  if (
    profile.segmentFoundation.targetSegmentDurationSeconds !==
    pairedProfile.publicationBoundary.targetSegmentDurationSeconds
  ) {
    throw new Error(
      'Successor runtime self-test writer requires target segment duration parity with the paired segment profile.'
    );
  }
  if (
    profile.segmentFoundation.sharedSegmentIdentityField !==
    pairedProfile.publicationBoundary.sharedSegmentIdentityField
  ) {
    throw new Error(
      'Successor runtime self-test writer requires shared segment identity parity with the paired segment profile.'
    );
  }
  if (
    profile.segmentFoundation.shortArtifactFileName !==
    pairedProfile.artifactContract.shortArtifactFileName
  ) {
    throw new Error(
      'Successor runtime self-test writer requires short artifact filename parity with the paired segment profile.'
    );
  }
  if (
    profile.segmentFoundation.longArtifactFileName !==
    pairedProfile.artifactContract.longArtifactFileName
  ) {
    throw new Error(
      'Successor runtime self-test writer requires long artifact filename parity with the paired segment profile.'
    );
  }
  if (packetFamiliesProfile.shortPacketFamily.frameStart.packetKind !== 'frame-start') {
    throw new Error(
      'Successor runtime self-test writer requires frame-start packet-kind parity with the packet families profile.'
    );
  }
  if (packetFamiliesProfile.shortPacketFamily.frameEnd.packetKind !== 'frame-end') {
    throw new Error(
      'Successor runtime self-test writer requires frame-end packet-kind parity with the packet families profile.'
    );
  }
  if (packetFamiliesProfile.longPacketFamily.packetKind !== 'frame-payload') {
    throw new Error(
      'Successor runtime self-test writer requires long packet-kind parity with the packet families profile.'
    );
  }
  if (packetFamiliesProfile.longPacketFamily.headerPayloadSizeField !== 'payloadByteCount') {
    throw new Error(
      'Successor runtime self-test writer requires the long-packet payload-size field to remain payloadByteCount.'
    );
  }
  if (!packetFamiliesProfile.longPacketFamily.authoritativeImageSource) {
    throw new Error(
      'Successor runtime self-test writer requires the long-packet payload to remain the authoritative image source.'
    );
  }
  if (packetFamiliesProfile.synchronizationPatternFamily.storageMode !== 'in-band') {
    throw new Error(
      'Successor runtime self-test writer requires the synchronization-pattern family to remain in-band.'
    );
  }
  if (
    packetFamiliesProfile.synchronizationPatternFamily.shortStreamPlacement !==
    'between-frame-pairs'
  ) {
    throw new Error(
      'Successor runtime self-test writer requires short-stream synchronization placement between frame pairs.'
    );
  }
  if (
    packetFamiliesProfile.synchronizationPatternFamily.longStreamPlacement !==
    'after-every-long-packet'
  ) {
    throw new Error(
      'Successor runtime self-test writer requires long-stream synchronization placement after every long packet.'
    );
  }
  if (packetFamiliesProfile.synchronizationPatternFamily.publicationAuthority) {
    throw new Error(
      'Successor runtime self-test writer requires the synchronization-pattern family to remain separate from publication authority.'
    );
  }
  if (
    profile.segmentFoundation.targetSegmentDurationSeconds !==
    benchmarkOverlayProfile.retentionPolicy.segmentDurationSeconds
  ) {
    throw new Error(
      'Successor runtime self-test writer requires target segment duration parity with the benchmark-overlay retention profile.'
    );
  }
  if (
    profile.continuousMeasurementRetention.segmentationMode !==
    benchmarkOverlayProfile.retentionPolicy.segmentationMode
  ) {
    throw new Error(
      'Successor runtime self-test writer requires segmentation-mode parity with the benchmark-overlay retention profile.'
    );
  }
  if (
    profile.continuousMeasurementRetention.evictionMode !==
    benchmarkOverlayProfile.retentionPolicy.evictionMode
  ) {
    throw new Error(
      'Successor runtime self-test writer requires eviction-mode parity with the benchmark-overlay retention profile.'
    );
  }
  if (
    profile.continuousMeasurementRetention.storageBudgetScope !==
    benchmarkOverlayProfile.retentionPolicy.storageBudgetScope
  ) {
    throw new Error(
      'Successor runtime self-test writer requires storage-budget scope parity with the benchmark-overlay retention profile.'
    );
  }
  if (
    profile.continuousMeasurementRetention.evictionPolicy !==
    benchmarkOverlayProfile.retentionPolicy.evictionPolicy
  ) {
    throw new Error(
      'Successor runtime self-test writer requires eviction policy parity with the benchmark-overlay retention profile.'
    );
  }
  if (
    profile.continuousMeasurementRetention.requiresEvictionReceipt !==
    benchmarkOverlayProfile.retentionPolicy.requiresRetentionReceipt
  ) {
    throw new Error(
      'Successor runtime self-test writer requires eviction-receipt parity with the benchmark-overlay retention profile.'
    );
  }
  if (handshakeProfile.sealedPublicationHandshake.phaseModel !== '4-phase') {
    throw new Error(
      'Successor runtime self-test writer requires the sealed publication handshake to remain 4-phase.'
    );
  }
  const phaseIds = handshakeProfile.sealedPublicationHandshake.phases.map((phase) => phase.phaseId);
  if (
    phaseIds.join(',') !==
    'writer-seals-paired-segment,writer-publishes-readable-paired-segment,reader-consumes-published-readable-paired-segment,reader-retains-read-evidence'
  ) {
    throw new Error(
      'Successor runtime self-test writer requires the governed 4-phase publish-consume handshake ordering.'
    );
  }
  if (
    profile.sealedPublicationHandshakeRuntime.publishedReadableState !== 'published-readable'
  ) {
    throw new Error(
      'Successor runtime self-test writer requires the runtime published-readable state to remain published-readable.'
    );
  }
  if (
    profile.sealedPublicationHandshakeRuntime.writerReceiptType !==
    'published-readable-receipt'
  ) {
    throw new Error(
      'Successor runtime self-test writer requires the runtime writer receipt type to remain published-readable-receipt.'
    );
  }
  if (profile.sealedPublicationHandshakeRuntime.readerEvidenceType !== 'read-position') {
    throw new Error(
      'Successor runtime self-test writer requires the runtime reader evidence type to remain read-position.'
    );
  }
  if (profile.runtimeBoundary.mutatesGovernedTransportSchemaInPlace) {
    throw new Error(
      'Successor runtime self-test writer must not mutate governed transport schema `1.0` in place.'
    );
  }
}

function retainSegment(
  outputDirectory,
  profile,
  packetFamiliesProfile,
  benchmarkOverlayProfile,
  attemptId,
  segmentOrdinal
) {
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
  const screenshotFallbackPath = path.join(
    segmentDirectory,
    profile.segmentFoundation.segmentScreenshotFallbackFileName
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
    benchmarkOverlayProfile,
    segmentId,
    attemptId,
    segmentOrdinal,
    profile.segmentFoundation.targetSegmentDurationSeconds
  );
  validateArtifactEmission(
    emittedArtifacts.shortArtifact,
    emittedArtifacts.longArtifact,
    packetFamiliesProfile,
    benchmarkOverlayProfile
  );
  const screenshotFallback = writeSegmentScreenshotFallback(
    screenshotFallbackPath,
    emittedArtifacts.longArtifact,
    packetFamiliesProfile
  );

  const frameStartPackets = emittedArtifacts.shortArtifact.packets.filter(
    (packet) => packet.packetKind === packetFamiliesProfile.shortPacketFamily.frameStart.packetKind
  );
  const segmentManifest = {
    schemaVersion: expectedSegmentManifestSchema,
    attemptId,
    segmentId,
    segmentOrdinal,
    publicationState: 'sealed-not-yet-published-readable',
    retentionState: 'retained-pending-eviction-check',
    packetFamilyEmissionStatus: emittedArtifacts.shortArtifact.packetFamilyEmissionStatus,
    shortArtifactRelativePath: path.relative(outputDirectory, shortArtifactPath),
    longArtifactRelativePath: path.relative(outputDirectory, longArtifactPath),
    screenshotFallbackRelativePath: path.relative(outputDirectory, screenshotFallbackPath),
    sharedSegmentIdentityField: profile.segmentFoundation.sharedSegmentIdentityField,
    targetSegmentDurationSeconds: profile.segmentFoundation.targetSegmentDurationSeconds,
    segmentStartTimestamp: frameStartPackets[0].packetTimestamp,
    segmentEndTimestamp: frameStartPackets[frameStartPackets.length - 1].packetTimestamp,
    screenshotFallbackPacketTimestamp: screenshotFallback.screenshotFallbackPacketTimestamp,
    screenshotFallbackPayloadByteCount: screenshotFallback.screenshotFallbackPayloadByteCount,
    benchmarkFreshnessField: 'samplingStatus',
    benchmarkFreshnessStates: frameStartPackets.map((packet) => packet.payload.samplingStatus),
    shortPacketCount: emittedArtifacts.shortArtifact.packetCount,
    longPacketCount: emittedArtifacts.longArtifact.packetCount,
    shortSynchronizationPatternCount: emittedArtifacts.shortArtifact.packets.filter(
      (packet) => packet.packetKind === 'synchronization-pattern'
    ).length,
    longSynchronizationPatternCount: emittedArtifacts.longArtifact.packets.filter(
      (packet) => packet.packetKind === 'synchronization-pattern'
    ).length,
    segmentSizeBytes: 0
  };
  writeJson(segmentManifestPath, segmentManifest);
  segmentManifest.segmentSizeBytes = directorySizeBytes(segmentDirectory);
  writeJson(segmentManifestPath, segmentManifest);

  return {
    segmentId,
    segmentOrdinal,
    segmentDirectory,
    segmentDirectoryName,
    publicationState: segmentManifest.publicationState,
    retentionState: segmentManifest.retentionState,
    packetFamilyEmissionStatus: segmentManifest.packetFamilyEmissionStatus,
    shortPacketCount: segmentManifest.shortPacketCount,
    longPacketCount: segmentManifest.longPacketCount,
    shortArtifactRelativePath: segmentManifest.shortArtifactRelativePath,
    longArtifactRelativePath: segmentManifest.longArtifactRelativePath,
    screenshotFallbackRelativePath: segmentManifest.screenshotFallbackRelativePath,
    screenshotFallbackPacketTimestamp: segmentManifest.screenshotFallbackPacketTimestamp,
    segmentManifestRelativePath: path.relative(outputDirectory, segmentManifestPath),
    benchmarkFreshnessStates: segmentManifest.benchmarkFreshnessStates,
    segmentSizeBytes: segmentManifest.segmentSizeBytes
  };
}

function writeEvictionReceipt(
  outputDirectory,
  profile,
  attemptId,
  evictionOrdinal,
  evictedSegment,
  totalRetainedBytesBeforeEviction,
  totalRetainedBytesAfterEviction,
  retainedSegmentIdsAfterEviction
) {
  const receipt = {
    schemaVersion: expectedEvictionReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    attemptId,
    evictionOrdinal,
    evictionReason: 'storage-budget-exceeded',
    storageBudgetBytes: profile.continuousMeasurementRetention.storageBudgetBytes,
    storageBudgetScope: profile.continuousMeasurementRetention.storageBudgetScope,
    evictionPolicy: profile.continuousMeasurementRetention.evictionPolicy,
    totalRetainedBytesBeforeEviction,
    totalRetainedBytesAfterEviction,
    retainedSegmentIdsAfterEviction,
    evictedSegment: {
      segmentId: evictedSegment.segmentId,
      segmentOrdinal: evictedSegment.segmentOrdinal,
      segmentSizeBytes: evictedSegment.segmentSizeBytes,
      shortArtifactRelativePath: evictedSegment.shortArtifactRelativePath,
      longArtifactRelativePath: evictedSegment.longArtifactRelativePath,
      segmentManifestRelativePath: evictedSegment.segmentManifestRelativePath,
      benchmarkFreshnessStates: evictedSegment.benchmarkFreshnessStates
    }
  };
  const receiptPath = path.join(
    outputDirectory,
    profile.outputContract.evictionReceiptsDirectoryName,
    `eviction-receipt-${String(evictionOrdinal).padStart(4, '0')}.json`
  );
  writeJson(receiptPath, receipt);
  fs.rmSync(evictedSegment.segmentDirectory, { recursive: true, force: true });

  return {
    receiptPath,
    receiptRelativePath: path.relative(outputDirectory, receiptPath),
    ...receipt
  };
}

function applyRetentionPolicy(outputDirectory, profile, attemptId, emittedSegments) {
  const retainedSegments = [...emittedSegments];
  const evictionReceipts = [];
  let totalRetainedBytes = retainedSegments.reduce(
    (total, segment) => total + segment.segmentSizeBytes,
    0
  );

  while (
    totalRetainedBytes > profile.continuousMeasurementRetention.storageBudgetBytes &&
    retainedSegments.length > profile.continuousMeasurementRetention.minimumRetainedSegmentCount
  ) {
    const evictedSegment = retainedSegments.shift();
    const totalRetainedBytesBeforeEviction = totalRetainedBytes;
    totalRetainedBytes -= evictedSegment.segmentSizeBytes;
    evictionReceipts.push(
      writeEvictionReceipt(
        outputDirectory,
        profile,
        attemptId,
        evictionReceipts.length + 1,
        evictedSegment,
        totalRetainedBytesBeforeEviction,
        totalRetainedBytes,
        retainedSegments.map((segment) => segment.segmentId)
      )
    );
  }

  if (totalRetainedBytes > profile.continuousMeasurementRetention.storageBudgetBytes) {
    throw new Error(
      'Successor runtime self-test writer could not satisfy the storage budget without violating the minimum retained segment count.'
    );
  }

  return {
    retainedSegments,
    evictionReceipts,
    totalRetainedBytes
  };
}

function buildRetentionManifest(
  outputDirectory,
  profile,
  benchmarkOverlayProfile,
  attemptId,
  emittedSegments,
  retainedSegments,
  evictionReceipts,
  totalRetainedBytes
) {
  const retentionManifest = {
    schemaVersion: expectedRetentionManifestSchema,
    attemptId,
    segmentationMode: profile.continuousMeasurementRetention.segmentationMode,
    targetSegmentDurationSeconds: profile.segmentFoundation.targetSegmentDurationSeconds,
    benchmarkSampleCadenceHz: benchmarkOverlayProfile.benchmarkOverlay.sampleCadenceHz,
    freshnessStates: benchmarkOverlayProfile.benchmarkOverlay.freshnessSemantics,
    emittedSegmentCount: emittedSegments.length,
    retainedSegmentCount: retainedSegments.length,
    evictedSegmentCount: evictionReceipts.length,
    storageBudgetBytes: profile.continuousMeasurementRetention.storageBudgetBytes,
    storageBudgetScope: profile.continuousMeasurementRetention.storageBudgetScope,
    evictionPolicy: profile.continuousMeasurementRetention.evictionPolicy,
    totalRetainedBytes,
    retainedSegmentIds: retainedSegments.map((segment) => segment.segmentId),
    evictedSegmentIds: evictionReceipts.map((receipt) => receipt.evictedSegment.segmentId),
    evictionReceiptRelativePaths: evictionReceipts.map((receipt) => receipt.receiptRelativePath)
  };
  const retentionManifestPath = path.join(
    outputDirectory,
    profile.outputContract.retentionManifestFileName
  );
  writeJson(retentionManifestPath, retentionManifest);
  return {
    retentionManifest,
    retentionManifestPath
  };
}

function writePublishedReadableReceipt(
  outputDirectory,
  profile,
  handshakeProfile,
  attemptId,
  segment,
  receiptOrdinal
) {
  const phase = handshakeProfile.sealedPublicationHandshake.phases[1];
  const receipt = {
    schemaVersion: expectedPublishedReadableReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    attemptId,
    segmentId: segment.segmentId,
    segmentOrdinal: segment.segmentOrdinal,
    phaseModel: handshakeProfile.sealedPublicationHandshake.phaseModel,
    phaseNumber: phase.phaseNumber,
    phaseId: phase.phaseId,
    actor: phase.actor,
    requiredOutcome: phase.requiredOutcome,
    receiptType: profile.sealedPublicationHandshakeRuntime.writerReceiptType,
    publicationState: profile.sealedPublicationHandshakeRuntime.publishedReadableState,
    coordinatorScope: handshakeProfile.sealedPublicationHandshake.coordinatorScope,
    publicationInvariants: handshakeProfile.sealedPublicationHandshake.publicationInvariants,
    sharedSegmentIdentityField: profile.segmentFoundation.sharedSegmentIdentityField,
    shortArtifactRelativePath: segment.shortArtifactRelativePath,
    longArtifactRelativePath: segment.longArtifactRelativePath,
    segmentManifestRelativePath: segment.segmentManifestRelativePath
  };
  const receiptPath = path.join(
    outputDirectory,
    profile.outputContract.writerPublicationReceiptsDirectoryName,
    `published-readable-receipt-${String(receiptOrdinal).padStart(4, '0')}.json`
  );
  writeJson(receiptPath, receipt);
  return {
    receiptPath,
    receiptRelativePath: path.relative(outputDirectory, receiptPath),
    ...receipt
  };
}

function writeReaderEvidenceReceipt(
  outputDirectory,
  profile,
  handshakeProfile,
  attemptId,
  segment,
  writerPublicationReceipt,
  receiptOrdinal
) {
  const phaseThree = handshakeProfile.sealedPublicationHandshake.phases[2];
  const phaseFour = handshakeProfile.sealedPublicationHandshake.phases[3];
  const receipt = {
    schemaVersion: expectedReaderEvidenceReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    attemptId,
    segmentId: segment.segmentId,
    segmentOrdinal: segment.segmentOrdinal,
    phaseModel: handshakeProfile.sealedPublicationHandshake.phaseModel,
    consumerId: profile.sealedPublicationHandshakeRuntime.readerConsumerId,
    consumedPublicationState: profile.sealedPublicationHandshakeRuntime.publishedReadableState,
    phaseThree: {
      phaseNumber: phaseThree.phaseNumber,
      phaseId: phaseThree.phaseId,
      actor: phaseThree.actor,
      requiredOutcome: phaseThree.requiredOutcome
    },
    phaseFour: {
      phaseNumber: phaseFour.phaseNumber,
      phaseId: phaseFour.phaseId,
      actor: phaseFour.actor,
      requiredOutcome: phaseFour.requiredOutcome
    },
    evidenceType: profile.sealedPublicationHandshakeRuntime.readerEvidenceType,
    writerPublicationReceiptRelativePath: writerPublicationReceipt.receiptRelativePath,
    readPosition: {
      shortPacketIndex: segment.shortPacketCount - 1,
      longPacketIndex: segment.longPacketCount - 1
    },
    publicationInvariants: handshakeProfile.sealedPublicationHandshake.publicationInvariants
  };
  const receiptPath = path.join(
    outputDirectory,
    profile.outputContract.readerEvidenceReceiptsDirectoryName,
    `reader-evidence-receipt-${String(receiptOrdinal).padStart(4, '0')}.json`
  );
  writeJson(receiptPath, receipt);
  return {
    receiptPath,
    receiptRelativePath: path.relative(outputDirectory, receiptPath),
    ...receipt
  };
}

function applySealedPublicationHandshake(
  outputDirectory,
  profile,
  handshakeProfile,
  attemptId,
  retainedSegments
) {
  const segments = retainedSegments.map((segment) => ({ ...segment }));
  const writerPublicationReceipts = [];
  const readerEvidenceReceipts = [];

  for (const segment of segments) {
    const writerPublicationReceipt = writePublishedReadableReceipt(
      outputDirectory,
      profile,
      handshakeProfile,
      attemptId,
      segment,
      writerPublicationReceipts.length + 1
    );
    const readerEvidenceReceipt = writeReaderEvidenceReceipt(
      outputDirectory,
      profile,
      handshakeProfile,
      attemptId,
      segment,
      writerPublicationReceipt,
      readerEvidenceReceipts.length + 1
    );
    const segmentManifestPath = path.join(outputDirectory, segment.segmentManifestRelativePath);
    const segmentManifest = readJson(segmentManifestPath);
    segmentManifest.publicationState =
      profile.sealedPublicationHandshakeRuntime.publishedReadableState;
    segmentManifest.retentionState = 'retained-after-handshake';
    segmentManifest.writerPublicationReceiptRelativePath =
      writerPublicationReceipt.receiptRelativePath;
    segmentManifest.readerEvidenceReceiptRelativePath =
      readerEvidenceReceipt.receiptRelativePath;
    segmentManifest.readerEvidenceType =
      profile.sealedPublicationHandshakeRuntime.readerEvidenceType;
    writeJson(segmentManifestPath, segmentManifest);

    segment.publicationState = segmentManifest.publicationState;
    segment.retentionState = segmentManifest.retentionState;
    segment.writerPublicationReceiptRelativePath =
      writerPublicationReceipt.receiptRelativePath;
    segment.readerEvidenceReceiptRelativePath =
      readerEvidenceReceipt.receiptRelativePath;
    segment.readerEvidenceType =
      profile.sealedPublicationHandshakeRuntime.readerEvidenceType;
    writerPublicationReceipts.push(writerPublicationReceipt);
    readerEvidenceReceipts.push(readerEvidenceReceipt);
  }

  const handshakeManifest = {
    schemaVersion: expectedHandshakeManifestSchema,
    attemptId,
    phaseModel: handshakeProfile.sealedPublicationHandshake.phaseModel,
    coordinatorScope: handshakeProfile.sealedPublicationHandshake.coordinatorScope,
    phaseIds: handshakeProfile.sealedPublicationHandshake.phases.map((phase) => phase.phaseId),
    publicationInvariants: handshakeProfile.sealedPublicationHandshake.publicationInvariants,
    publishedReadableState: profile.sealedPublicationHandshakeRuntime.publishedReadableState,
    writerPublicationReceiptCount: writerPublicationReceipts.length,
    readerEvidenceReceiptCount: readerEvidenceReceipts.length,
    retainedSegmentIds: segments.map((segment) => segment.segmentId),
    writerPublicationReceiptRelativePaths: writerPublicationReceipts.map(
      (receipt) => receipt.receiptRelativePath
    ),
    readerEvidenceReceiptRelativePaths: readerEvidenceReceipts.map(
      (receipt) => receipt.receiptRelativePath
    )
  };
  const handshakeManifestPath = path.join(
    outputDirectory,
    profile.outputContract.handshakeManifestFileName
  );
  writeJson(handshakeManifestPath, handshakeManifest);

  return {
    retainedSegments: segments,
    writerPublicationReceipts,
    readerEvidenceReceipts,
    handshakeManifest,
    handshakeManifestPath
  };
}

function buildRuntimeArtifacts(parsed) {
  const profile = loadSuccessorRuntimeSelfTestWriterProfile(parsed.profilePath);
  const schemaProfile = loadSuccessorFeedbackSchemaProfile();
  const pairedProfile = loadSuccessorFeedbackPairedSealedSegmentProfile();
  const packetFamiliesProfile = loadSuccessorFeedbackPacketFamiliesProfile();
  const benchmarkOverlayProfile = loadSuccessorFeedbackBenchmarkOverlayRetentionProfile();
  const handshakeProfile = loadSuccessorFeedbackSealedPublicationHandshakeProfile();
  validateAlignment(
    profile,
    schemaProfile,
    pairedProfile,
    packetFamiliesProfile,
    benchmarkOverlayProfile,
    handshakeProfile
  );

  const attemptId = resolveAttemptId(parsed, profile);
  const outputDirectory = resolveOutputDirectory(parsed, profile, attemptId);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const retainedProfilePath = path.join(
    outputDirectory,
    profile.outputContract.retainedProfileFileName
  );
  writeJson(retainedProfilePath, profile);

  const emittedSegments = [];
  for (let segmentOrdinal = 1; segmentOrdinal <= profile.segmentFoundation.initialSegmentCount; segmentOrdinal += 1) {
    emittedSegments.push(
      retainSegment(
        outputDirectory,
        profile,
        packetFamiliesProfile,
        benchmarkOverlayProfile,
        attemptId,
        segmentOrdinal
      )
    );
  }

  const retentionResult = applyRetentionPolicy(
    outputDirectory,
    profile,
    attemptId,
    emittedSegments
  );
  const { retentionManifest, retentionManifestPath } = buildRetentionManifest(
    outputDirectory,
    profile,
    benchmarkOverlayProfile,
    attemptId,
    emittedSegments,
    retentionResult.retainedSegments,
    retentionResult.evictionReceipts,
    retentionResult.totalRetainedBytes
  );
  const handshakeResult = applySealedPublicationHandshake(
    outputDirectory,
    profile,
    handshakeProfile,
    attemptId,
    retentionResult.retainedSegments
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
    packetFamilyEmissionStatus: 'packet-families-emitted',
    segmentCount: retentionResult.retainedSegments.length,
    emittedSegmentCount: emittedSegments.length,
    evictedSegmentCount: retentionResult.evictionReceipts.length,
    writerPublicationReceiptCount: handshakeResult.writerPublicationReceipts.length,
    readerEvidenceReceiptCount: handshakeResult.readerEvidenceReceipts.length,
    retentionStatus:
      retentionResult.evictionReceipts.length > 0 ? 'evicted-oldest-sealed-segment' : 'within-budget-without-eviction',
    retentionManifestRelativePath: path.relative(outputDirectory, retentionManifestPath),
    handshakeManifestRelativePath: path.relative(outputDirectory, handshakeResult.handshakeManifestPath),
    segmentsDirectoryName: profile.outputContract.segmentsDirectoryName,
    segments: handshakeResult.retainedSegments.map((segment) => ({
      segmentId: segment.segmentId,
      segmentOrdinal: segment.segmentOrdinal,
      publicationState: segment.publicationState,
      retentionState: segment.retentionState,
      packetFamilyEmissionStatus: segment.packetFamilyEmissionStatus,
      shortPacketCount: segment.shortPacketCount,
      longPacketCount: segment.longPacketCount,
      shortArtifactRelativePath: segment.shortArtifactRelativePath,
      longArtifactRelativePath: segment.longArtifactRelativePath,
      screenshotFallbackRelativePath: segment.screenshotFallbackRelativePath,
      screenshotFallbackPacketTimestamp: segment.screenshotFallbackPacketTimestamp,
      segmentManifestRelativePath: segment.segmentManifestRelativePath,
      writerPublicationReceiptRelativePath: segment.writerPublicationReceiptRelativePath,
      readerEvidenceReceiptRelativePath: segment.readerEvidenceReceiptRelativePath,
      readerEvidenceType: segment.readerEvidenceType,
      benchmarkFreshnessStates: segment.benchmarkFreshnessStates,
      segmentSizeBytes: segment.segmentSizeBytes
    }))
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
    retentionManifestPath,
    handshakeManifestPath: handshakeResult.handshakeManifestPath,
    runtimeScope: profile.runtimeBoundary.runtimeScope,
    runtimeMode: profile.runtimeBoundary.successorRuntimeMode,
    activationMode: profile.runtimeBoundary.activationMode,
    governedTransportSchemaId: profile.runtimeBoundary.governedTransportSchemaId,
    successorExperimentalSchemaId: profile.runtimeBoundary.successorExperimentalSchemaId,
    mutatesGovernedTransportSchemaInPlace:
      profile.runtimeBoundary.mutatesGovernedTransportSchemaInPlace,
    packetFamilyEmissionStatus: 'packet-families-emitted',
    publicationMode: profile.segmentFoundation.publicationMode,
    targetSegmentDurationSeconds: profile.segmentFoundation.targetSegmentDurationSeconds,
    segmentCount: runtimeManifest.segmentCount,
    emittedSegmentCount: runtimeManifest.emittedSegmentCount,
    evictedSegmentCount: runtimeManifest.evictedSegmentCount,
    writerPublicationReceiptCount: runtimeManifest.writerPublicationReceiptCount,
    readerEvidenceReceiptCount: runtimeManifest.readerEvidenceReceiptCount,
    storageBudgetBytes: profile.continuousMeasurementRetention.storageBudgetBytes,
    segmentsDirectoryName: profile.outputContract.segmentsDirectoryName,
    firstSegmentId: runtimeManifest.segments[0].segmentId,
    firstSegmentManifestPath: runtimeManifest.segments[0].segmentManifestRelativePath,
    firstPublicationReceiptPath: path.join(
      outputDirectory,
      runtimeManifest.segments[0].writerPublicationReceiptRelativePath
    ),
    firstReaderEvidenceReceiptPath: path.join(
      outputDirectory,
      runtimeManifest.segments[0].readerEvidenceReceiptRelativePath
    ),
    firstEvictionReceiptPath:
      retentionManifest.evictionReceiptRelativePaths[0]
        ? path.join(outputDirectory, retentionManifest.evictionReceiptRelativePaths[0])
        : null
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
  expectedEvictionReceiptSchema,
  expectedHandshakeManifestSchema,
  expectedLongArtifactSchema,
  expectedPublishedReadableReceiptSchema,
  expectedReaderEvidenceReceiptSchema,
  expectedReceiptSchema,
  expectedRetentionManifestSchema,
  expectedRuntimeManifestSchema,
  expectedSegmentManifestSchema,
  expectedShortArtifactSchema,
  getUsage,
  parseArgs,
  resolveAttemptId,
  resolveOutputDirectory,
  validateAlignment
};
