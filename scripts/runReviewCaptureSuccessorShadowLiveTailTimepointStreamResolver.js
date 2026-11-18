#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSuccessorShadowLiveTailTimepointStreamResolverProfilePath,
  loadSuccessorShadowLiveTailTimepointStreamResolverProfile
} = require('./loadSuccessorShadowLiveTailTimepointStreamResolverProfile.js');
const {
  runSuccessorShadowLiveTailDatasetWatcherContract
} = require('./runReviewCaptureSuccessorShadowLiveTailDatasetWatcherContract.js');

const expectedReceiptSchema =
  'mprr-successor-shadow-live-tail-timepoint-stream-resolver-receipt-v1';
const expectedStreamContractSchema =
  'mprr-successor-shadow-live-tail-timepoint-stream-resolver-contract-v1';
const expectedStreamStateSchema =
  'mprr-successor-shadow-live-tail-timepoint-stream-state-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('successor-shadow-live-tail-timepoint-stream-resolver');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorShadowLiveTailTimepointStreamResolver.js [--profile-path <path>] [--artifact-root <path>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the advisory live-tail timepoint stream resolver over published-readable successor shadow segments.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorShadowLiveTailTimepointStreamResolverProfilePath,
    artifactRoot: null,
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

function isoAtOffset(date, millisecondsOffset) {
  return new Date(date.getTime() + millisecondsOffset).toISOString();
}

function resolveOutputDirectory(parsed) {
  if (parsed.outputDir) {
    return parsed.outputDir;
  }

  return path.join(
    defaultOutputRoot,
    `successor-shadow-live-tail-timepoint-stream-resolver-${timestampForPath()}`
  );
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function pathExists(filePath) {
  return Boolean(filePath) && fs.existsSync(filePath);
}

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Live-tail timepoint stream resolver requires ${label} to be one non-empty string.`);
  }

  return value.trim();
}

function createPngPayload() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+bY7sAAAAASUVORK5CYII=',
    'base64'
  );
}

function writeSyntheticJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function materializeSyntheticDataset(outputDirectory) {
  const syntheticNow = new Date();
  const attemptId = `vihs-vm-guest-ready-from-zero-live-tail-${timestampForPath()}`;
  const attemptOutputDirectory = path.join(outputDirectory, 'retained-attempts', attemptId);
  const fullAttemptRoot = path.join(attemptOutputDirectory, 'full-attempt-2026-04-13T00-52-43-367Z');
  const shadowDirectory = path.join(fullAttemptRoot, 'successor-shadow');
  const runtimeManifestPath = path.join(
    shadowDirectory,
    'successor-fixture-shadow-runtime-manifest.json'
  );
  const shadowReceiptPath = path.join(
    shadowDirectory,
    'successor-fixture-shadow-segment-emission-receipt.json'
  );
  const authorityFloorReceiptPath = path.join(
    shadowDirectory,
    'successor-fixture-shadow-authority-floor-gate-receipt.json'
  );
  const readyReceiptPath = path.join(
    attemptOutputDirectory,
    'virtualbox-vm-guest-ready-from-zero-receipt.json'
  );
  const payloadBuffer = createPngPayload();
  const payloadBase64 = payloadBuffer.toString('base64');

  const segmentDefinitions = [
    {
      segmentId: `${attemptId}-segment-0001`,
      segmentOrdinal: 1,
      baseTimestamp: '2026-04-12T00:00:00',
      firstFrameTimestamp: '2026-04-12T00:00:00.120Z',
      secondFrameTimestamp: '2026-04-12T00:00:05.120Z',
      frameStartTimestamps: ['2026-04-12T00:00:00.000Z', '2026-04-12T00:00:05.000Z'],
      publicationState: 'published-readable',
      includeWriterReceipt: true,
      includeReaderEvidence: true,
      cpuValues: [17.5, 18.25]
    },
    {
      segmentId: `${attemptId}-segment-0002`,
      segmentOrdinal: 2,
      baseTimestamp: '2026-04-12T00:00:10',
      firstFrameTimestamp: '2026-04-12T00:00:10.120Z',
      secondFrameTimestamp: '2026-04-12T00:00:15.120Z',
      frameStartTimestamps: ['2026-04-12T00:00:10.000Z', '2026-04-12T00:00:15.000Z'],
      publicationState: 'published-readable',
      includeWriterReceipt: true,
      includeReaderEvidence: true,
      cpuValues: [20.75, 21.0]
    },
    {
      segmentId: `${attemptId}-segment-0003`,
      segmentOrdinal: 3,
      baseTimestamp: '2026-04-12T00:00:20',
      firstFrameTimestamp: '2026-04-12T00:00:20.120Z',
      secondFrameTimestamp: '2026-04-12T00:00:25.120Z',
      frameStartTimestamps: ['2026-04-12T00:00:20.000Z', '2026-04-12T00:00:25.000Z'],
      publicationState: 'capturing',
      includeWriterReceipt: false,
      includeReaderEvidence: false,
      cpuValues: [23.5, 24.0]
    }
  ];

  const retainedSegments = [];
  const manifestSegments = [];
  for (const definition of segmentDefinitions) {
    const segmentDirectory = path.join(
      shadowDirectory,
      'segments',
      `segment-${String(definition.segmentOrdinal).padStart(4, '0')}`
    );
    const shortArtifactRelativePath =
      `segments/segment-${String(definition.segmentOrdinal).padStart(4, '0')}/successor-short.tdms`;
    const longArtifactRelativePath =
      `segments/segment-${String(definition.segmentOrdinal).padStart(4, '0')}/successor-long.tdms`;
    const screenshotFallbackRelativePath =
      `segments/segment-${String(definition.segmentOrdinal).padStart(4, '0')}/successor-shadow-segment-screenshot-fallback.png`;
    const segmentManifestRelativePath =
      `segments/segment-${String(definition.segmentOrdinal).padStart(4, '0')}/successor-shadow-segment-manifest.json`;
    const writerReceiptRelativePath =
      `writer-publication-receipts/published-readable-receipt-${String(definition.segmentOrdinal).padStart(4, '0')}.json`;
    const readerEvidenceRelativePath =
      `reader-evidence-receipts/reader-evidence-receipt-${String(definition.segmentOrdinal).padStart(4, '0')}.json`;

    writeSyntheticJson(path.join(shadowDirectory, shortArtifactRelativePath), {
      schemaVersion: 'mprr-successor-runtime-short-artifact-v1',
      artifactRole: 'successor-short-packet-stream',
      attemptId,
      segmentId: definition.segmentId,
      packetFamilyEmissionStatus: 'packet-families-emitted',
      packets: [
        {
          packetKind: 'frame-start',
          packetTimestamp: definition.frameStartTimestamps[0],
          frameId: `${definition.segmentId}-frame-0001`,
          frameOrdinal: 1,
          payloadCapability: 'general',
          payload: {
            benchmarkPayloadUse: 'benchmark-data',
            sampleCadenceHz: 1,
            samplingStatus: 'fresh',
            metrics: {
              cpuUsagePercent: definition.cpuValues[0],
              ramUsageBytes: 8606711808,
              governedCaptureVolumeId: 'active-capture-volume'
            }
          }
        },
        {
          packetKind: 'frame-end',
          packetTimestamp: definition.firstFrameTimestamp,
          frameId: `${definition.segmentId}-frame-0001`,
          frameOrdinal: 1,
          headerSummary: {
            eventCountByKind: {
              keyboard: 1
            }
          },
          payload: {
            events: [
              {
                eventKind: 'keyboard',
                eventTimestamp: definition.firstFrameTimestamp,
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
          packetTimestamp: `${definition.baseTimestamp}.500Z`,
          placement: 'between-frame-pairs',
          precedingFrameId: `${definition.segmentId}-frame-0001`,
          followingFrameId: `${definition.segmentId}-frame-0002`,
          responsibilities: ['parsing-recovery', 'inter-packet-timing-measurement']
        },
        {
          packetKind: 'frame-start',
          packetTimestamp: definition.frameStartTimestamps[1],
          frameId: `${definition.segmentId}-frame-0002`,
          frameOrdinal: 2,
          payloadCapability: 'general',
          payload: {
            benchmarkPayloadUse: 'benchmark-data',
            sampleCadenceHz: 1,
            samplingStatus: 'carried-forward',
            carriedForwardFromPacketTimestamp: definition.frameStartTimestamps[0],
            metrics: {
              cpuUsagePercent: definition.cpuValues[1],
              ramUsageBytes: 8606711808,
              governedCaptureVolumeId: 'active-capture-volume'
            }
          }
        },
        {
          packetKind: 'frame-end',
          packetTimestamp: definition.secondFrameTimestamp,
          frameId: `${definition.segmentId}-frame-0002`,
          frameOrdinal: 2,
          headerSummary: {
            eventCountByKind: {
              keyboard: 1
            }
          },
          payload: {
            events: [
              {
                eventKind: 'keyboard',
                eventTimestamp: definition.secondFrameTimestamp,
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

    writeSyntheticJson(path.join(shadowDirectory, longArtifactRelativePath), {
      schemaVersion: 'mprr-successor-runtime-long-artifact-v1',
      artifactRole: 'successor-long-packet-stream',
      attemptId,
      segmentId: definition.segmentId,
      authoritativeImageSource: true,
      imageReconstructionMode: 'byte-equivalent',
      packetFamilyEmissionStatus: 'packet-families-emitted',
      packets: [
        {
          packetKind: 'frame-payload',
          packetTimestamp: definition.firstFrameTimestamp,
          frameId: `${definition.segmentId}-frame-0001`,
          payloadDescriptorId: `${definition.segmentId}-image-0001`,
          payloadByteCount: payloadBuffer.length,
          payloadBytesBase64: payloadBase64
        },
        {
          packetKind: 'synchronization-pattern',
          packetTimestamp: `${definition.baseTimestamp}.130Z`,
          placement: 'after-every-long-packet',
          precedingFrameId: `${definition.segmentId}-frame-0001`,
          responsibilities: ['parsing-recovery', 'inter-packet-timing-measurement']
        },
        {
          packetKind: 'frame-payload',
          packetTimestamp: definition.secondFrameTimestamp,
          frameId: `${definition.segmentId}-frame-0002`,
          payloadDescriptorId: `${definition.segmentId}-image-0002`,
          payloadByteCount: payloadBuffer.length,
          payloadBytesBase64: payloadBase64
        },
        {
          packetKind: 'synchronization-pattern',
          packetTimestamp: `${definition.baseTimestamp}.630Z`,
          placement: 'after-every-long-packet',
          precedingFrameId: `${definition.segmentId}-frame-0002`,
          responsibilities: ['parsing-recovery', 'inter-packet-timing-measurement']
        }
      ]
    });

    fs.mkdirSync(path.dirname(path.join(shadowDirectory, screenshotFallbackRelativePath)), {
      recursive: true
    });
    fs.writeFileSync(path.join(shadowDirectory, screenshotFallbackRelativePath), payloadBuffer);

    writeSyntheticJson(path.join(shadowDirectory, segmentManifestRelativePath), {
      schemaVersion: 'mprr-successor-runtime-segment-manifest-v1',
      segmentId: definition.segmentId,
      segmentOrdinal: definition.segmentOrdinal,
      publicationState: definition.publicationState,
      shortArtifactRelativePath,
      longArtifactRelativePath,
      screenshotFallbackRelativePath,
      screenshotFallbackPacketTimestamp: definition.firstFrameTimestamp
    });

    if (definition.includeWriterReceipt) {
      writeSyntheticJson(path.join(shadowDirectory, writerReceiptRelativePath), {
        schemaVersion: 'mprr-successor-shadow-writer-publication-receipt-v1',
        authoritativeOutcome: 'authoritative',
        generatedAtUtc: isoAtOffset(
          syntheticNow,
          -2000 + ((definition.segmentOrdinal - 1) * 500)
        ),
        publicationState: 'published-readable',
        segmentId: definition.segmentId
      });
    }
    if (definition.includeReaderEvidence) {
      writeSyntheticJson(path.join(shadowDirectory, readerEvidenceRelativePath), {
        schemaVersion: 'mprr-successor-shadow-reader-evidence-receipt-v1',
        authoritativeOutcome: 'authoritative',
        generatedAtUtc: isoAtOffset(
          syntheticNow,
          -1975 + ((definition.segmentOrdinal - 1) * 500)
        ),
        evidenceType: 'read-position',
        segmentId: definition.segmentId
      });
    }

    manifestSegments.push({
      segmentId: definition.segmentId,
      segmentOrdinal: definition.segmentOrdinal,
      publicationState: definition.publicationState,
      shortArtifactRelativePath,
      longArtifactRelativePath,
      screenshotFallbackRelativePath,
      screenshotFallbackPacketTimestamp: definition.firstFrameTimestamp,
      segmentManifestRelativePath,
      writerPublicationReceiptRelativePath: writerReceiptRelativePath,
      readerEvidenceReceiptRelativePath: readerEvidenceRelativePath
    });

    if (definition.includeWriterReceipt && definition.includeReaderEvidence && definition.publicationState === 'published-readable') {
      retainedSegments.push({
        segmentId: definition.segmentId,
        segmentOrdinal: definition.segmentOrdinal,
        segmentManifestPath: path.join(shadowDirectory, segmentManifestRelativePath),
        writerPublicationReceiptPath: path.join(shadowDirectory, writerReceiptRelativePath),
        readerEvidenceReceiptPath: path.join(shadowDirectory, readerEvidenceRelativePath)
      });
    }
  }

  writeSyntheticJson(runtimeManifestPath, {
    schemaVersion: 'mprr-successor-runtime-self-test-manifest-v1',
    attemptId,
    runtimeScope: 'fixture-shadow-advisory',
    runtimeMode: 'successor-experimental',
    governedTransportSchemaId: '1.0',
    successorExperimentalSchemaId: 'successor-feedback-experimental-v1',
    packetFamilyEmissionStatus: 'packet-families-emitted',
    segmentCount: manifestSegments.length,
    emittedSegmentCount: manifestSegments.length,
    evictedSegmentCount: 0,
    writerPublicationReceiptCount: 2,
    readerEvidenceReceiptCount: 2,
    retentionStatus: 'within-budget-without-eviction',
    segmentsDirectoryName: 'segments',
    segments: manifestSegments
  });

  writeSyntheticJson(shadowReceiptPath, {
    schemaVersion: 'mprr-successor-fixture-shadow-segment-emission-receipt-v1',
    authoritativeOutcome: 'authoritative',
    attemptId,
    attemptRoot: fullAttemptRoot,
    shadowDirectory,
    runtimeManifestPath,
    publicationMode: 'sealed-only',
    targetSegmentDurationSeconds: 10,
    sharedSegmentIdentityField: 'segmentId',
    writerPublicationReceiptCount: 2,
    readerEvidenceReceiptCount: 2,
    sameSegmentScreenshotFallbackCount: 2,
    retainedSegments,
    receiptPath: shadowReceiptPath
  });
  writeSyntheticJson(authorityFloorReceiptPath, {
    schemaVersion: 'mprr-successor-fixture-shadow-authority-floor-gate-receipt-v1',
    authoritativeOutcome: 'authoritative',
    authoritativeAttemptClassification: 'governed-capture-floor-only',
    requiredAuthoritativeSurfaces: [
      'current-governed-capture',
      'raw-replay-family',
      'stop-path-authority'
    ],
    shadowPromotionAllowed: false,
    shadowOutcomeRetainedExplicitly: true,
    shadowFeedbackClassification: 'advisory-agent-feedback',
    receiptPath: authorityFloorReceiptPath
  });
  writeSyntheticJson(readyReceiptPath, {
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
      authoritativeAttemptClassification: 'governed-capture-floor-only'
    }
  });

  return attemptOutputDirectory;
}

function assertReceipt(receipt, requirement, label) {
  if (receipt.authoritativeOutcome !== 'authoritative') {
    throw new Error(`${label} requires authoritative outcome.`);
  }
  if (!Array.isArray(receipt.governingRequirements) || !receipt.governingRequirements.includes(requirement)) {
    throw new Error(`${label} requires governing requirement ${requirement}.`);
  }
}

function buildTimepointsForSegment(profile, outputDirectory, shadowDirectory, eligibleSegment) {
  const shortArtifact = readJson(
    path.join(shadowDirectory, eligibleSegment.shortArtifactRelativePath)
  );
  const longArtifact = readJson(
    path.join(shadowDirectory, eligibleSegment.longArtifactRelativePath)
  );
  const packetDerivedImagesDirectory = path.join(
    outputDirectory,
    profile.outputContract.packetDerivedImagesDirectoryName
  );
  fs.mkdirSync(packetDerivedImagesDirectory, { recursive: true });

  const frameStarts = shortArtifact.packets.filter(
    (packet) => packet.packetKind === profile.streamContract.frameStartPacketKind
  );
  return frameStarts.map((frameStart) => {
    const longPacket = longArtifact.packets.find(
      (packet) =>
        packet.packetKind === profile.streamContract.longPacketKind
        && packet.frameId === frameStart.frameId
    );
    if (!longPacket) {
      throw new Error(
        `Live-tail timepoint stream resolver could not resolve long packet for frame ${frameStart.frameId}.`
      );
    }

    const imagePath = path.join(
      packetDerivedImagesDirectory,
      `${eligibleSegment.segmentId}-${frameStart.frameId}.png`
    );
    fs.writeFileSync(imagePath, Buffer.from(longPacket.payloadBytesBase64, 'base64'));

    return {
      streamPointId: `${eligibleSegment.segmentId}-${frameStart.frameId}`,
      segmentId: eligibleSegment.segmentId,
      segmentOrdinal: eligibleSegment.segmentOrdinal,
      segmentManifestPath: eligibleSegment.segmentManifestPath,
      frameId: frameStart.frameId,
      frameOrdinal: frameStart.frameOrdinal,
      benchmarkPacketTimestamp: frameStart.packetTimestamp,
      selectedPacketTimestamp: longPacket.packetTimestamp,
      metricValue:
        frameStart.payload?.metrics?.[profile.streamContract.frameStartMetricField] ?? null,
      samplingStatus: frameStart.payload?.samplingStatus ?? null,
      metrics: frameStart.payload?.metrics ?? null,
      packetDerivedImagePath: imagePath,
      screenshotFallbackPath: eligibleSegment.screenshotFallbackPath,
      screenshotFallbackPacketTimestamp: eligibleSegment.screenshotFallbackPacketTimestamp,
      shortArtifactPath: path.join(shadowDirectory, eligibleSegment.shortArtifactRelativePath),
      longArtifactPath: path.join(shadowDirectory, eligibleSegment.longArtifactRelativePath),
      sameSegment: true
    };
  });
}

function buildEligibleSegmentContexts(profile, watcherContract) {
  const canonicalDataset = watcherContract.canonicalDataset ?? {};
  const shadowDirectory = requireNonEmptyString(
    canonicalDataset.shadowDirectory,
    'watcherContract.canonicalDataset.shadowDirectory'
  );
  const runtimeManifestPath = requireNonEmptyString(
    canonicalDataset.runtimeManifestPath,
    'watcherContract.canonicalDataset.runtimeManifestPath'
  );
  const runtimeManifest = readJson(runtimeManifestPath);
  const runtimeSegments = Array.isArray(runtimeManifest.segments)
    ? runtimeManifest.segments
    : [];
  const runtimeSegmentIndex = new Map(
    runtimeSegments.map((segment) => [segment.segmentId, segment])
  );

  return watcherContract.segmentSelection.eligibleSegments.map((eligibleSegment) => {
    const runtimeSegment = runtimeSegmentIndex.get(eligibleSegment.segmentId);
    if (!runtimeSegment) {
      throw new Error(
        `Live-tail timepoint stream resolver could not locate runtime-manifest entry for segment ${eligibleSegment.segmentId}.`
      );
    }

    const segmentManifestPath = runtimeSegment.segmentManifestRelativePath
      ? path.join(shadowDirectory, runtimeSegment.segmentManifestRelativePath)
      : null;
    const segmentManifest = pathExists(segmentManifestPath) ? readJson(segmentManifestPath) : null;
    const shortArtifactRelativePath =
      runtimeSegment.shortArtifactRelativePath
      ?? segmentManifest?.shortArtifactRelativePath;
    const longArtifactRelativePath =
      runtimeSegment.longArtifactRelativePath
      ?? segmentManifest?.longArtifactRelativePath;
    const screenshotFallbackRelativePath =
      runtimeSegment.screenshotFallbackRelativePath
      ?? segmentManifest?.screenshotFallbackRelativePath;
    const screenshotFallbackPath =
      eligibleSegment.screenshotFallbackPath
      ?? (screenshotFallbackRelativePath
        ? path.join(shadowDirectory, screenshotFallbackRelativePath)
        : null);

    return {
      ...eligibleSegment,
      segmentManifestPath,
      shortArtifactRelativePath: requireNonEmptyString(
        shortArtifactRelativePath,
        `runtime manifest short artifact relative path for segment ${eligibleSegment.segmentId}`
      ),
      longArtifactRelativePath: requireNonEmptyString(
        longArtifactRelativePath,
        `runtime manifest long artifact relative path for segment ${eligibleSegment.segmentId}`
      ),
      screenshotFallbackRelativePath: requireNonEmptyString(
        screenshotFallbackRelativePath,
        `runtime manifest screenshot fallback relative path for segment ${eligibleSegment.segmentId}`
      ),
      screenshotFallbackPath: requireNonEmptyString(
        screenshotFallbackPath,
        `screenshot fallback path for segment ${eligibleSegment.segmentId}`
      ),
      screenshotFallbackPacketTimestamp:
        runtimeSegment.screenshotFallbackPacketTimestamp
        ?? segmentManifest?.screenshotFallbackPacketTimestamp
        ?? null,
      segmentStartTimestamp:
        runtimeSegment.segmentStartTimestamp ?? segmentManifest?.segmentStartTimestamp ?? null,
      segmentEndTimestamp:
        runtimeSegment.segmentEndTimestamp ?? segmentManifest?.segmentEndTimestamp ?? null
    };
  });
}

function buildStreamArtifacts(profile, outputDirectory, watcherReceipt, watcherContract) {
  const shadowDirectory = watcherContract.canonicalDataset.shadowDirectory;
  const eligibleSegments = buildEligibleSegmentContexts(profile, watcherContract).sort(
    (left, right) => (left.segmentOrdinal ?? 0) - (right.segmentOrdinal ?? 0)
  );

  const streamEntries = [];
  const segmentIntegrations = [];
  for (const eligibleSegment of eligibleSegments) {
    const timepoints = buildTimepointsForSegment(
      profile,
      outputDirectory,
      shadowDirectory,
      eligibleSegment
    );
    streamEntries.push(...timepoints);
    segmentIntegrations.push({
      segmentId: eligibleSegment.segmentId,
      segmentOrdinal: eligibleSegment.segmentOrdinal,
      publicationState: eligibleSegment.publicationState,
      integratedTimepointCount: timepoints.length,
      segmentManifestPath: eligibleSegment.segmentManifestPath,
      shortArtifactPath: path.join(shadowDirectory, eligibleSegment.shortArtifactRelativePath),
      longArtifactPath: path.join(shadowDirectory, eligibleSegment.longArtifactRelativePath),
      firstPacketTimestamp: timepoints[0]?.selectedPacketTimestamp ?? null,
      lastPacketTimestamp: timepoints[timepoints.length - 1]?.selectedPacketTimestamp ?? null
    });
  }

  if (streamEntries.length === 0) {
    throw new Error('Live-tail timepoint stream resolver requires at least one resolved timepoint.');
  }

  return {
    watcherReceipt,
    watcherContract,
    streamEntries,
    segmentIntegrations
  };
}

function buildStreamContract(profile, watcherReceipt, watcherContract, streamStatePath) {
  return {
    schemaVersion: expectedStreamContractSchema,
    resolverBoundary: {
      hostPlatform: profile.resolverBoundary.hostPlatform,
      consumerMode: profile.resolverBoundary.consumerMode,
      reviewMode: profile.resolverBoundary.reviewMode,
      attemptScope: profile.resolverBoundary.attemptScope,
      unrelatedAttemptRescanPolicy: profile.resolverBoundary.unrelatedAttemptRescanPolicy,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.resolverBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    sourceContracts: {
      watcherReceiptPath: path.join(
        watcherReceipt.outputDirectory,
        'successor-shadow-live-tail-dataset-watcher-receipt.json'
      ),
      watcherContractPath: watcherReceipt.contractArtifacts.watcherContractPath,
      streamStatePath
    },
    canonicalDataset: watcherContract.canonicalDataset,
    authorityPresentation: watcherContract.authorityPresentation,
    streamContract: {
      requiredPublicationState: profile.streamContract.requiredPublicationState,
      frameStartMetricField: profile.streamContract.frameStartMetricField,
      requireSameSegmentContext: profile.streamContract.requireSameSegmentContext
    }
  };
}

function runSuccessorShadowLiveTailTimepointStreamResolver(parsed) {
  const profile = loadSuccessorShadowLiveTailTimepointStreamResolverProfile(parsed.profilePath);
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const artifactRoot =
    parsed.artifactRoot ?? materializeSyntheticDataset(outputDirectory);
  const watcherOutputDirectory = path.join(
    outputDirectory,
    profile.outputContract.watcherDirectoryName
  );
  const watcherReceipt = runSuccessorShadowLiveTailDatasetWatcherContract({
    artifactRoot,
    outputDir: watcherOutputDirectory
  });
  assertReceipt(
    watcherReceipt,
    profile.sourceRequirements.requiredWatcherRequirement,
    'Live-tail timepoint stream resolver'
  );

  const watcherContract = readJson(watcherReceipt.contractArtifacts.watcherContractPath);
  const streamArtifacts = buildStreamArtifacts(
    profile,
    outputDirectory,
    watcherReceipt,
    watcherContract
  );

  const streamStatePath = path.join(outputDirectory, profile.outputContract.streamStateFileName);
  const streamContractPath = path.join(
    outputDirectory,
    profile.outputContract.streamContractFileName
  );
  const retainedProfilePath = path.join(
    outputDirectory,
    profile.outputContract.retainedProfileFileName
  );

  const streamState = {
    schemaVersion: expectedStreamStateSchema,
    artifactRoot: watcherReceipt.artifactRoot,
    authorityPresentation: watcherReceipt.authorityPresentation,
    streamMetricField: profile.streamContract.frameStartMetricField,
    integrationOrder: streamArtifacts.segmentIntegrations,
    ignoredSegments: watcherReceipt.ignoredSegments,
    streamEntries: streamArtifacts.streamEntries
  };
  const streamContract = buildStreamContract(
    profile,
    watcherReceipt,
    watcherContract,
    streamStatePath
  );

  writeJson(streamStatePath, streamState);
  writeJson(streamContractPath, streamContract);
  writeJson(retainedProfilePath, profile);

  const latestStreamEntry = streamArtifacts.streamEntries[streamArtifacts.streamEntries.length - 1];
  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-178'],
    governingAdrs: profile.sourceRequirements.requiredAdrs,
    retainedProfilePath,
    sourceArtifacts: {
      watcherReceiptPath: streamContract.sourceContracts.watcherReceiptPath,
      watcherContractPath: streamContract.sourceContracts.watcherContractPath
    },
    streamArtifacts: {
      streamContractPath,
      streamStatePath
    },
    artifactRoot: watcherReceipt.artifactRoot,
    resolverBoundary: {
      hostPlatform: profile.resolverBoundary.hostPlatform,
      consumerMode: profile.resolverBoundary.consumerMode,
      reviewMode: profile.resolverBoundary.reviewMode,
      attemptScope: profile.resolverBoundary.attemptScope,
      unrelatedAttemptRescanPolicy: profile.resolverBoundary.unrelatedAttemptRescanPolicy,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.resolverBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    authorityPresentation: watcherReceipt.authorityPresentation,
    streamSummary: {
      integratedSegmentCount: streamArtifacts.segmentIntegrations.length,
      ignoredSegmentCount: watcherReceipt.ignoredSegments.length,
      streamEntryCount: streamArtifacts.streamEntries.length,
      latestResolvedPacketTimestamp: latestStreamEntry.selectedPacketTimestamp,
      latestResolvedSegmentId: latestStreamEntry.segmentId,
      streamMetricField: profile.streamContract.frameStartMetricField
    }
  };

  const receiptPath = path.join(outputDirectory, profile.outputContract.receiptFileName);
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

    const receipt = runSuccessorShadowLiveTailTimepointStreamResolver(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor shadow live-tail timepoint stream resolver at ${receipt.outputDirectory}\n`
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
  expectedStreamContractSchema,
  expectedStreamStateSchema,
  parseArgs,
  runSuccessorShadowLiveTailTimepointStreamResolver
};
