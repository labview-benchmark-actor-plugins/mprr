#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSuccessorShadowDashboardTimepointResolverProfilePath,
  loadSuccessorShadowDashboardTimepointResolverProfile
} = require('./loadSuccessorShadowDashboardTimepointResolverProfile.js');

const expectedReceiptSchema =
  'mprr-successor-shadow-dashboard-timepoint-resolver-receipt-v1';
const expectedTimepointResolutionSchema =
  'mprr-successor-shadow-dashboard-timepoint-resolution-v1';
const {
  resolvePortableSelfTestSurfaceRoot
} = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot(
  '/mnt/e/MPRR/review-capture-self-test-surface/successor-shadow-dashboard-timepoint-resolver'
);

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorShadowDashboardTimepointResolver.js [--profile-path <path>] [--artifact-root <path>] [--packet-timestamp <timestamp>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the sealed-only dashboard timepoint resolver for successor shadow review.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorShadowDashboardTimepointResolverProfilePath,
    artifactRoot: null,
    packetTimestamp: null,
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
    if (current === '--profile-path') {
      parsed.profilePath = path.resolve(requireValue('--profile-path'));
      continue;
    }
    if (current === '--artifact-root') {
      parsed.artifactRoot = path.resolve(requireValue('--artifact-root'));
      continue;
    }
    if (current === '--packet-timestamp') {
      parsed.packetTimestamp = requireValue('--packet-timestamp');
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

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function readJsonIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return null;
  }

  return readJson(filePath);
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function materializeSyntheticDataset(outputDirectory, profile, frameImages = null) {
  const attemptId = `vihs-vm-guest-ready-from-zero-dashboard-timepoint-${timestampForPath()}`;
  const attemptOutputDirectory = path.join(outputDirectory, 'retained-attempts', attemptId);
  const fullAttemptRoot = path.join(attemptOutputDirectory, 'full-attempt-2026-04-13T00-52-43-367Z');
  const shadowDirectory = path.join(fullAttemptRoot, profile.datasetContract.shadowDirectoryName);
  const segmentDirectory = path.join(shadowDirectory, 'segments', 'segment-0001');
  const runtimeManifestPath = path.join(
    shadowDirectory,
    profile.datasetContract.runtimeManifestFileName
  );
  const shadowReceiptPath = path.join(
    shadowDirectory,
    profile.datasetContract.shadowReceiptFileName
  );
  const authorityFloorReceiptPath = path.join(
    shadowDirectory,
    profile.datasetContract.authorityFloorReceiptFileName
  );
  const readyReceiptPath = path.join(
    attemptOutputDirectory,
    profile.datasetContract.readyReceiptFileName
  );
  const segmentManifestPath = path.join(segmentDirectory, 'successor-shadow-segment-manifest.json');
  const shortArtifactPath = path.join(segmentDirectory, 'successor-short.tdms');
  const longArtifactPath = path.join(segmentDirectory, 'successor-long.tdms');
  const screenshotFallbackPath = path.join(
    segmentDirectory,
    'successor-shadow-segment-screenshot-fallback.png'
  );
  const writerReceiptPath = path.join(
    shadowDirectory,
    'writer-publication-receipts',
    'published-readable-receipt-0001.json'
  );
  const readerEvidencePath = path.join(
    shadowDirectory,
    'reader-evidence-receipts',
    'reader-evidence-receipt-0001.json'
  );
  const firstTimestamp = '2026-04-12T00:00:00.120Z';
  const secondTimestamp = '2026-04-12T00:00:05.120Z';
  const placeholderBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+bY7sAAAAASUVORK5CYII=';
  const frameOneBytes =
    frameImages && frameImages.frameOneBytes ? frameImages.frameOneBytes : Buffer.from(placeholderBase64, 'base64');
  const frameTwoBytes =
    frameImages && frameImages.frameTwoBytes ? frameImages.frameTwoBytes : Buffer.from(placeholderBase64, 'base64');
  const payloadBase64 =
    frameImages && frameImages.frameOneBytes ? frameOneBytes.toString('base64') : placeholderBase64;
  const frameTwoBase64 =
    frameImages && frameImages.frameTwoBytes ? frameTwoBytes.toString('base64') : placeholderBase64;
  const payloadBuffer = frameOneBytes;

  writeJson(shortArtifactPath, {
    schemaVersion: 'mprr-successor-runtime-short-artifact-v1',
    artifactRole: 'successor-short-packet-stream',
    attemptId,
    segmentId: `${attemptId}-segment-0001`,
    packetFamilyEmissionStatus: 'packet-families-emitted',
    packetCount: 5,
    framePairCount: 2,
    packets: [
      {
        packetKind: 'frame-start',
        packetTimestamp: '2026-04-12T00:00:00.000Z',
        frameId: 'frame-0001',
        frameOrdinal: 1,
        payloadCapability: 'general',
        payload: {
          benchmarkPayloadUse: 'benchmark-data',
          sampleCadenceHz: 1,
          samplingStatus: 'fresh',
          metrics: {
            cpuUsagePercent: 17.5,
            ramUsageBytes: 8606711808,
            governedCaptureVolumeId: 'active-capture-volume',
            activeTimePercent: 11.2,
            transferRateBytesPerSecond: 11010048,
            availableStorageBytes: 812334567790
          }
        }
      },
      {
        packetKind: 'frame-end',
        packetTimestamp: firstTimestamp,
        frameId: 'frame-0001',
        frameOrdinal: 1,
        headerSummary: {
          eventCountByKind: {
            keyboard: 1,
            mouse: 1
          },
          eventDigest: 'segment-1-keyboard:1|mouse:1'
        },
        payload: {
          events: [
            {
              eventKind: 'keyboard',
              eventTimestamp: firstTimestamp,
              eventData: {
                key: 'F1',
                state: 'down'
              }
            }
          ]
        }
      },
      {
        packetKind: 'synchronization-pattern',
        packetTimestamp: '2026-04-12T00:00:02.500Z',
        placement: 'between-frame-pairs',
        precedingFrameId: 'frame-0001',
        followingFrameId: 'frame-0002',
        responsibilities: ['parsing-recovery', 'inter-packet-timing-measurement']
      },
      {
        packetKind: 'frame-start',
        packetTimestamp: '2026-04-12T00:00:05.000Z',
        frameId: 'frame-0002',
        frameOrdinal: 2,
        payloadCapability: 'general',
        payload: {
          benchmarkPayloadUse: 'benchmark-data',
          sampleCadenceHz: 1,
          samplingStatus: 'carried-forward',
          carriedForwardFromPacketTimestamp: '2026-04-12T00:00:00.000Z',
          metrics: {
            cpuUsagePercent: 17.5,
            ramUsageBytes: 8606711808,
            governedCaptureVolumeId: 'active-capture-volume',
            activeTimePercent: 11.2,
            transferRateBytesPerSecond: 11010048,
            availableStorageBytes: 812334567790
          }
        }
      },
      {
        packetKind: 'frame-end',
        packetTimestamp: secondTimestamp,
        frameId: 'frame-0002',
        frameOrdinal: 2,
        headerSummary: {
          eventCountByKind: {
            keyboard: 1
          },
          eventDigest: 'segment-1-keyboard:1'
        },
        payload: {
          events: [
            {
              eventKind: 'keyboard',
              eventTimestamp: secondTimestamp,
              eventData: {
                key: 'F11',
                state: 'down'
              }
            }
          ]
        }
      }
    ]
  });
  writeJson(longArtifactPath, {
    schemaVersion: 'mprr-successor-runtime-long-artifact-v1',
    artifactRole: 'successor-long-packet-stream',
    attemptId,
    segmentId: `${attemptId}-segment-0001`,
    authoritativeImageSource: true,
    imageReconstructionMode: 'byte-equivalent',
    packetFamilyEmissionStatus: 'packet-families-emitted',
    packetCount: 4,
    packets: [
      {
        packetKind: 'frame-payload',
        packetTimestamp: firstTimestamp,
        frameId: 'frame-0001',
        payloadDescriptorId: 'image-payload-0001-0001',
        payloadByteCount: payloadBuffer.length,
        payloadBytesBase64: payloadBase64
      },
      {
        packetKind: 'synchronization-pattern',
        packetTimestamp: '2026-04-12T00:00:00.130Z',
        placement: 'after-every-long-packet',
        precedingFrameId: 'frame-0001',
        responsibilities: ['parsing-recovery', 'inter-packet-timing-measurement']
      },
      {
        packetKind: 'frame-payload',
        packetTimestamp: secondTimestamp,
        frameId: 'frame-0002',
        payloadDescriptorId: 'image-payload-0001-0002',
        payloadByteCount: frameTwoBytes.length,
        payloadBytesBase64: frameTwoBase64
      },
      {
        packetKind: 'synchronization-pattern',
        packetTimestamp: '2026-04-12T00:00:05.130Z',
        placement: 'after-every-long-packet',
        precedingFrameId: 'frame-0002',
        responsibilities: ['parsing-recovery', 'inter-packet-timing-measurement']
      }
    ]
  });
  fs.mkdirSync(path.dirname(screenshotFallbackPath), { recursive: true });
  fs.writeFileSync(screenshotFallbackPath, payloadBuffer);
  writeJson(segmentManifestPath, {
    schemaVersion: 'mprr-successor-runtime-segment-manifest-v1',
    attemptId,
    segmentId: `${attemptId}-segment-0001`,
    segmentOrdinal: 1,
    publicationState: 'published-readable',
    retentionState: 'retained-after-handshake',
    packetFamilyEmissionStatus: 'packet-families-emitted',
    shortArtifactRelativePath: 'segments/segment-0001/successor-short.tdms',
    longArtifactRelativePath: 'segments/segment-0001/successor-long.tdms',
    screenshotFallbackRelativePath: 'segments/segment-0001/successor-shadow-segment-screenshot-fallback.png',
    sharedSegmentIdentityField: 'segmentId',
    targetSegmentDurationSeconds: 10,
    segmentStartTimestamp: '2026-04-12T00:00:00.000Z',
    segmentEndTimestamp: '2026-04-12T00:00:05.000Z',
    screenshotFallbackPacketTimestamp: firstTimestamp,
    screenshotFallbackPayloadByteCount: payloadBuffer.length,
    benchmarkFreshnessField: 'samplingStatus',
    benchmarkFreshnessStates: ['fresh', 'carried-forward'],
    shortPacketCount: 5,
    longPacketCount: 4,
    shortSynchronizationPatternCount: 1,
    longSynchronizationPatternCount: 2,
    segmentSizeBytes: payloadBuffer.length + 4096,
    writerPublicationReceiptRelativePath: 'writer-publication-receipts/published-readable-receipt-0001.json',
    readerEvidenceReceiptRelativePath: 'reader-evidence-receipts/reader-evidence-receipt-0001.json',
    readerEvidenceType: 'read-position'
  });
  writeJson(runtimeManifestPath, {
    schemaVersion: 'mprr-successor-runtime-self-test-manifest-v1',
    attemptId,
    runtimeScope: 'fixture-shadow-advisory',
    runtimeMode: 'successor-experimental',
    governedTransportSchemaId: '1.0',
    successorExperimentalSchemaId: 'successor-feedback-experimental-v1',
    packetFamilyEmissionStatus: 'packet-families-emitted',
    segmentCount: 1,
    emittedSegmentCount: 1,
    evictedSegmentCount: 0,
    writerPublicationReceiptCount: 1,
    readerEvidenceReceiptCount: 1,
    retentionStatus: 'within-budget-without-eviction',
    segmentsDirectoryName: 'segments',
    segments: [
      {
        segmentId: `${attemptId}-segment-0001`,
        segmentOrdinal: 1,
        publicationState: 'published-readable',
        retentionState: 'retained-after-handshake',
        packetFamilyEmissionStatus: 'packet-families-emitted',
        shortPacketCount: 5,
        longPacketCount: 4,
        shortArtifactRelativePath: 'segments/segment-0001/successor-short.tdms',
        longArtifactRelativePath: 'segments/segment-0001/successor-long.tdms',
        screenshotFallbackRelativePath: 'segments/segment-0001/successor-shadow-segment-screenshot-fallback.png',
        screenshotFallbackPacketTimestamp: firstTimestamp,
        segmentManifestRelativePath: 'segments/segment-0001/successor-shadow-segment-manifest.json',
        writerPublicationReceiptRelativePath: 'writer-publication-receipts/published-readable-receipt-0001.json',
        readerEvidenceReceiptRelativePath: 'reader-evidence-receipts/reader-evidence-receipt-0001.json',
        readerEvidenceType: 'read-position',
        benchmarkFreshnessStates: ['fresh', 'carried-forward'],
        segmentSizeBytes: payloadBuffer.length + 4096
      }
    ]
  });
  writeJson(writerReceiptPath, {
    generatedAtUtc: '2026-04-13T00:00:00.000Z',
    publicationState: 'published-readable'
  });
  writeJson(readerEvidencePath, {
    generatedAtUtc: '2026-04-13T00:00:00.005Z',
    evidenceType: 'read-position',
    segmentId: `${attemptId}-segment-0001`
  });
  writeJson(shadowReceiptPath, {
    schemaVersion: 'mprr-successor-fixture-shadow-segment-emission-receipt-v1',
    authoritativeOutcome: 'authoritative',
    attemptId,
    attemptRoot: fullAttemptRoot,
    shadowDirectory,
    runtimeManifestPath,
    publicationMode: 'sealed-only',
    targetSegmentDurationSeconds: 10,
    sharedSegmentIdentityField: 'segmentId',
    writerPublicationReceiptCount: 1,
    readerEvidenceReceiptCount: 1,
    sameSegmentScreenshotFallbackCount: 1,
    retainedSegments: [
      {
        segmentId: `${attemptId}-segment-0001`,
        segmentOrdinal: 1,
        segmentManifestPath,
        writerPublicationReceiptPath: writerReceiptPath,
        readerEvidenceReceiptPath: readerEvidencePath
      }
    ],
    receiptPath: shadowReceiptPath
  });
  writeJson(authorityFloorReceiptPath, {
    schemaVersion: 'mprr-successor-fixture-shadow-authority-floor-gate-receipt-v1',
    authoritativeOutcome: 'authoritative',
    authoritativeAttemptClassification:
      profile.authorityPresentation.requiredAuthorityFloorClassification,
    requiredAuthoritativeSurfaces:
      profile.authorityPresentation.requiredAuthoritativeSurfaces,
    shadowPromotionAllowed: false,
    shadowOutcomeRetainedExplicitly: true,
    shadowFeedbackClassification: 'advisory-agent-feedback',
    receiptPath: authorityFloorReceiptPath
  });
  writeJson(readyReceiptPath, {
    schemaVersion: 'virtualbox-vm-guest-ready-from-zero-procedure-lane-v1',
    attemptId,
    successorShadow: {
      receiptPath: shadowReceiptPath,
      shadowDirectory,
      attemptRoot: fullAttemptRoot,
      authoritativeOutcome: 'authoritative',
      runtimeManifestPath
    },
    successorShadowAuthorityFloor: {
      receiptPath: authorityFloorReceiptPath,
      authoritativeOutcome: 'authoritative',
      authoritativeAttemptClassification:
        profile.authorityPresentation.requiredAuthorityFloorClassification
    }
  });

  return attemptOutputDirectory;
}

function resolveOutputDirectory(parsed) {
  if (parsed.outputDir) {
    return parsed.outputDir;
  }

  return path.join(
    defaultOutputRoot,
    `successor-shadow-dashboard-timepoint-resolver-${timestampForPath()}`
  );
}

function inferArtifactRootKind(artifactRoot, profile) {
  const readyReceiptPath = path.join(artifactRoot, profile.datasetContract.readyReceiptFileName);
  const fullAttemptShadowPath = path.join(
    artifactRoot,
    profile.datasetContract.shadowDirectoryName,
    profile.datasetContract.shadowReceiptFileName
  );
  const directShadowPath = path.join(artifactRoot, profile.datasetContract.shadowReceiptFileName);

  if (fs.existsSync(readyReceiptPath)) {
    return 'attempt-output-directory';
  }
  if (fs.existsSync(fullAttemptShadowPath)) {
    return 'full-attempt-root';
  }
  if (fs.existsSync(directShadowPath)) {
    return 'successor-shadow-directory';
  }

  throw new Error(
    `Artifact root ${artifactRoot} is not a retained attempt-output directory, full-attempt root, or successor-shadow directory.`
  );
}

function resolveDatasetSource(profile, artifactRoot) {
  const artifactRootPath = path.resolve(artifactRoot);
  const artifactRootKind = inferArtifactRootKind(artifactRootPath, profile);
  const readyReceiptPath =
    artifactRootKind === 'attempt-output-directory'
      ? path.join(artifactRootPath, profile.datasetContract.readyReceiptFileName)
      : null;
  const readyReceipt = readJsonIfExists(readyReceiptPath);

  const shadowDirectory =
    artifactRootKind === 'successor-shadow-directory'
      ? artifactRootPath
      : artifactRootKind === 'full-attempt-root'
        ? path.join(artifactRootPath, profile.datasetContract.shadowDirectoryName)
        : readyReceipt?.successorShadow?.shadowDirectory
          ? path.resolve(readyReceipt.successorShadow.shadowDirectory)
          : readyReceipt?.successorShadow?.attemptRoot
            ? path.join(
                path.resolve(readyReceipt.successorShadow.attemptRoot),
                profile.datasetContract.shadowDirectoryName
              )
            : null;

  if (!shadowDirectory) {
    throw new Error('Dashboard timepoint resolver could not resolve successor-shadow directory.');
  }

  const shadowReceiptPath = path.join(
    shadowDirectory,
    profile.datasetContract.shadowReceiptFileName
  );
  const authorityFloorReceiptPath = path.join(
    shadowDirectory,
    profile.datasetContract.authorityFloorReceiptFileName
  );
  const runtimeManifestPath = path.join(
    shadowDirectory,
    profile.datasetContract.runtimeManifestFileName
  );
  const shadowReceipt = readJsonIfExists(shadowReceiptPath);
  const authorityFloorReceipt = readJsonIfExists(authorityFloorReceiptPath);
  const runtimeManifest = readJsonIfExists(runtimeManifestPath);

  if (!shadowReceipt) {
    throw new Error(`Dashboard timepoint resolver requires retained shadow receipt at ${shadowReceiptPath}.`);
  }
  if (!authorityFloorReceipt) {
    throw new Error(
      `Dashboard timepoint resolver requires retained authority-floor receipt at ${authorityFloorReceiptPath}.`
    );
  }
  if (!runtimeManifest) {
    throw new Error(
      `Dashboard timepoint resolver requires retained runtime manifest at ${runtimeManifestPath}.`
    );
  }

  return {
    artifactRootPath,
    artifactRootKind,
    attemptOutputDirectory:
      artifactRootKind === 'attempt-output-directory' ? artifactRootPath : null,
    fullAttemptRoot:
      artifactRootKind === 'full-attempt-root'
        ? artifactRootPath
        : artifactRootKind === 'successor-shadow-directory'
          ? path.dirname(artifactRootPath)
          : shadowReceipt.attemptRoot ?? null,
    shadowDirectory,
    readyReceiptPath,
    readyReceipt,
    shadowReceiptPath,
    shadowReceipt,
    authorityFloorReceiptPath,
    authorityFloorReceipt,
    runtimeManifestPath,
    runtimeManifest
  };
}

function assertDatasetMeetsContract(profile, source) {
  if (source.shadowReceipt.authoritativeOutcome !== 'authoritative') {
    throw new Error('Dashboard timepoint resolver requires authoritative successor shadow emission.');
  }
  if (source.authorityFloorReceipt.authoritativeOutcome !== 'authoritative') {
    throw new Error('Dashboard timepoint resolver requires authoritative shadow authority-floor retention.');
  }
  if (
    source.authorityFloorReceipt.authoritativeAttemptClassification
    !== profile.authorityPresentation.requiredAuthorityFloorClassification
  ) {
    throw new Error('Dashboard timepoint resolver requires governed capture floor classification.');
  }
  if (
    JSON.stringify(source.authorityFloorReceipt.requiredAuthoritativeSurfaces ?? [])
    !== JSON.stringify(profile.authorityPresentation.requiredAuthoritativeSurfaces)
  ) {
    throw new Error(
      'Dashboard timepoint resolver requires the current governed authority floor surface set.'
    );
  }
  if (
    profile.authorityPresentation.requireShadowPromotionDisabled
    && source.authorityFloorReceipt.shadowPromotionAllowed !== false
  ) {
    throw new Error('Dashboard timepoint resolver requires shadow promotion to remain disabled.');
  }
  if (
    profile.datasetContract.requiresSealedArtifactsOnly
    && source.shadowReceipt.publicationMode !== 'sealed-only'
  ) {
    throw new Error('Dashboard timepoint resolver requires sealed-only successor shadow artifacts.');
  }
  if (!Array.isArray(source.runtimeManifest.segments) || source.runtimeManifest.segments.length === 0) {
    throw new Error('Dashboard timepoint resolver requires at least one retained successor shadow segment.');
  }
}

function resolveSelectedPacketTimestamp(parsed, source) {
  if (parsed.packetTimestamp) {
    return parsed.packetTimestamp;
  }

  const firstSegment = source.runtimeManifest.segments.find(
    (segment) =>
      segment.publicationState === 'published-readable'
      && typeof segment.screenshotFallbackPacketTimestamp === 'string'
  );
  if (!firstSegment) {
    throw new Error(
      'Dashboard timepoint resolver requires at least one published-readable shadow segment with one screenshot fallback packet timestamp.'
    );
  }

  return firstSegment.screenshotFallbackPacketTimestamp;
}

function resolveLongPacketByTimestamp(source, profile, packetTimestamp) {
  for (const segment of source.runtimeManifest.segments) {
    if (segment.publicationState !== profile.datasetContract.requiredPublicationState) {
      continue;
    }

    const longArtifactPath = path.join(source.shadowDirectory, segment.longArtifactRelativePath);
    const longArtifact = readJson(longArtifactPath);
    const packetIndex = longArtifact.packets.findIndex(
      (packet) =>
        packet.packetKind === profile.timepointResolution.longPacketKind
        && packet.packetTimestamp === packetTimestamp
    );
    if (packetIndex >= 0) {
      const segmentManifestPath = path.join(source.shadowDirectory, segment.segmentManifestRelativePath);
      return {
        segment,
        segmentManifestPath,
        segmentManifest: readJson(segmentManifestPath),
        longArtifactPath,
        longArtifact,
        packetIndex,
        packet: longArtifact.packets[packetIndex]
      };
    }
  }

  throw new Error(
    `Dashboard timepoint resolver could not resolve packet timestamp ${packetTimestamp} to one retained successor shadow segment.`
  );
}

function resolveBenchmarkOverlay(source, profile, resolvedLongPacket) {
  const shortArtifactPath = path.join(
    source.shadowDirectory,
    resolvedLongPacket.segment.shortArtifactRelativePath
  );
  const shortArtifact = readJson(shortArtifactPath);
  const frameStartPackets = shortArtifact.packets.filter(
    (packet) => packet.packetKind === profile.timepointResolution.shortFrameStartPacketKind
  );
  if (frameStartPackets.length === 0) {
    throw new Error('Dashboard timepoint resolver requires at least one frame-start benchmark packet.');
  }

  let resolvedPacket = frameStartPackets[0];
  if (profile.timepointResolution.benchmarkSelectionMode === 'nearest-preceding-frame-start') {
    for (const candidate of frameStartPackets) {
      if (candidate.packetTimestamp <= resolvedLongPacket.packet.packetTimestamp) {
        resolvedPacket = candidate;
      }
    }
  }

  return {
    shortArtifactPath,
    packet: resolvedPacket,
    metricState: resolvedPacket.payload?.metrics ?? null,
    freshnessState:
      resolvedPacket.payload?.[profile.timepointResolution.benchmarkFreshnessField] ?? null
  };
}

function buildTimepointResolution(profile, outputDirectory, source, resolvedLongPacket, benchmarkOverlay) {
  const payloadBuffer = Buffer.from(resolvedLongPacket.packet.payloadBytesBase64, 'base64');
  const packetDerivedImagePath = path.join(
    outputDirectory,
    profile.outputContract.packetDerivedImageFileName
  );
  fs.writeFileSync(packetDerivedImagePath, payloadBuffer);

  const screenshotFallbackPath = path.join(
    source.shadowDirectory,
    resolvedLongPacket.segment.screenshotFallbackRelativePath
  );
  const screenshotFallbackBuffer = fs.readFileSync(screenshotFallbackPath);
  const packetDerivedImageSha256 = sha256(payloadBuffer);
  const screenshotFallbackSha256 = sha256(screenshotFallbackBuffer);
  const samePacketTimestamp =
    resolvedLongPacket.packet.packetTimestamp
    === resolvedLongPacket.segment.screenshotFallbackPacketTimestamp;

  if (
    samePacketTimestamp
    && profile.timepointResolution.requiresByteEquivalentPacketDerivedImage
    && packetDerivedImageSha256 !== screenshotFallbackSha256
  ) {
    throw new Error(
      'Dashboard timepoint resolver requires byte-equivalent packet-derived image reconstruction for same-packet screenshot fallback resolution.'
    );
  }

  const screenshotProofPath = path.join(
    outputDirectory,
    profile.outputContract.screenshotProofFileName
  );
  const screenshotProof = {
    classification: profile.timepointResolution.screenshotProofPolicy,
    segmentId: resolvedLongPacket.segment.segmentId,
    selectedPacketTimestamp: resolvedLongPacket.packet.packetTimestamp,
    screenshotFallbackPacketTimestamp: resolvedLongPacket.segment.screenshotFallbackPacketTimestamp,
    screenshotFallbackPath,
    sameSegment: true,
    samePacketTimestamp,
    packetDerivedImageSha256,
    screenshotFallbackSha256,
    byteEquivalent: samePacketTimestamp ? packetDerivedImageSha256 === screenshotFallbackSha256 : null
  };
  writeJson(screenshotProofPath, screenshotProof);

  const timepointResolutionPath = path.join(
    outputDirectory,
    profile.outputContract.timepointResolutionFileName
  );
  const resolution = {
    schemaVersion: expectedTimepointResolutionSchema,
    artifactRoot: {
      path: source.artifactRootPath,
      kind: source.artifactRootKind
    },
    canonicalDataset: {
      attemptId: source.shadowReceipt.attemptId ?? source.readyReceipt?.attemptId ?? null,
      fullAttemptRoot: source.fullAttemptRoot,
      shadowDirectory: source.shadowDirectory,
      runtimeManifestPath: source.runtimeManifestPath
    },
    selection: {
      primaryLookupKey: profile.datasetContract.primaryLookupKey,
      selectedPacketTimestamp: resolvedLongPacket.packet.packetTimestamp
    },
    resolvedSegment: {
      segmentId: resolvedLongPacket.segment.segmentId,
      segmentOrdinal: resolvedLongPacket.segment.segmentOrdinal,
      publicationState: resolvedLongPacket.segment.publicationState,
      segmentManifestPath: resolvedLongPacket.segmentManifestPath,
      segmentStartTimestamp: resolvedLongPacket.segmentManifest.segmentStartTimestamp,
      segmentEndTimestamp: resolvedLongPacket.segmentManifest.segmentEndTimestamp
    },
    packetDerivedImage: {
      packetTimestamp: resolvedLongPacket.packet.packetTimestamp,
      packetKind: resolvedLongPacket.packet.packetKind,
      longPacketIndex: resolvedLongPacket.packetIndex,
      payloadByteCount: resolvedLongPacket.packet.payloadByteCount,
      packetDerivedImagePath,
      packetDerivedImageSha256
    },
    screenshotFallback: {
      screenshotFallbackPath,
      screenshotProofPath,
      screenshotFallbackPacketTimestamp: resolvedLongPacket.segment.screenshotFallbackPacketTimestamp,
      sameSegment: true,
      samePacketTimestamp
    },
    benchmarkOverlay: {
      selectionMode: profile.timepointResolution.benchmarkSelectionMode,
      resolvedPacketTimestamp: benchmarkOverlay.packet.packetTimestamp,
      frameId: benchmarkOverlay.packet.frameId,
      frameOrdinal: benchmarkOverlay.packet.frameOrdinal,
      samplingStatus: benchmarkOverlay.freshnessState,
      sampleCadenceHz: benchmarkOverlay.packet.payload?.sampleCadenceHz ?? null,
      metrics: benchmarkOverlay.metricState
    }
  };
  writeJson(timepointResolutionPath, resolution);

  return {
    resolution,
    timepointResolutionPath,
    packetDerivedImagePath,
    screenshotProofPath
  };
}

function buildReceipt(profile, outputDirectory, source, resolutionArtifacts) {
  const retainedProfilePath = path.join(
    outputDirectory,
    profile.outputContract.retainedProfileFileName
  );
  writeJson(retainedProfilePath, profile);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-173'],
    governingAdrs: ['ADR-0044'],
    retainedProfilePath,
    artifactRoot: {
      path: source.artifactRootPath,
      kind: source.artifactRootKind
    },
    resolutionArtifacts: {
      timepointResolutionPath: resolutionArtifacts.timepointResolutionPath,
      packetDerivedImagePath: resolutionArtifacts.packetDerivedImagePath,
      screenshotProofPath: resolutionArtifacts.screenshotProofPath
    },
    resolvedTimepoint: {
      attemptId: resolutionArtifacts.resolution.canonicalDataset.attemptId,
      segmentId: resolutionArtifacts.resolution.resolvedSegment.segmentId,
      selectedPacketTimestamp: resolutionArtifacts.resolution.selection.selectedPacketTimestamp,
      screenshotFallbackPacketTimestamp:
        resolutionArtifacts.resolution.screenshotFallback.screenshotFallbackPacketTimestamp,
      benchmarkOverlayPacketTimestamp:
        resolutionArtifacts.resolution.benchmarkOverlay.resolvedPacketTimestamp
    },
    authorityPresentation: {
      authoritativeAttemptClassification:
        source.authorityFloorReceipt.authoritativeAttemptClassification,
      requiredAuthoritativeSurfaces:
        source.authorityFloorReceipt.requiredAuthoritativeSurfaces
        ?? profile.authorityPresentation.requiredAuthoritativeSurfaces,
      shadowPromotionAllowed: source.authorityFloorReceipt.shadowPromotionAllowed
    }
  };

  const receiptPath = path.join(outputDirectory, profile.outputContract.receiptFileName);
  writeJson(receiptPath, receipt);
  return receipt;
}

function runSuccessorShadowDashboardTimepointResolver(parsed) {
  const profile = loadSuccessorShadowDashboardTimepointResolverProfile(parsed.profilePath);
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });
  const artifactRoot = parsed.artifactRoot ?? materializeSyntheticDataset(outputDirectory, profile);
  const source = resolveDatasetSource(profile, artifactRoot);
  assertDatasetMeetsContract(profile, source);
  const selectedPacketTimestamp = resolveSelectedPacketTimestamp(parsed, source);
  const resolvedLongPacket = resolveLongPacketByTimestamp(source, profile, selectedPacketTimestamp);
  const benchmarkOverlay = resolveBenchmarkOverlay(source, profile, resolvedLongPacket);
  const resolutionArtifacts = buildTimepointResolution(
    profile,
    outputDirectory,
    source,
    resolvedLongPacket,
    benchmarkOverlay
  );
  return buildReceipt(profile, outputDirectory, source, resolutionArtifacts);
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = runSuccessorShadowDashboardTimepointResolver(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor shadow dashboard timepoint resolver at ${receipt.outputDirectory}\n`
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
  expectedTimepointResolutionSchema,
  materializeSyntheticDataset,
  parseArgs,
  runSuccessorShadowDashboardTimepointResolver
};
