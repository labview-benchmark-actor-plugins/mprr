#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const liveCapture = require('./runReviewCaptureSelfTestDualPacketLiveCapture.js');
const bufferingPolicy = require('./runReviewCaptureDualPacketBufferingPolicy.js');

const expectedReceiptSetSchema = 'mprr-dual-packet-optimization-receipt-set-v1';
const expectedProfileReceiptSchema = 'mprr-dual-packet-optimization-profile-receipt-v1';
const expectedRuntimeTelemetrySchema = 'mprr-dual-packet-buffering-telemetry-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('dual-packet-optimization-telemetry');

const profileDefinitions = {
  burst: {
    profileName: 'burst',
    tuningChangeCategory: 'buffer-budget',
    frameCount: 8,
    frameIntervalMilliseconds: 40,
    environment: {
      shortDrainBytesPerSecond: 20_000,
      longDrainBytesPerSecond: 160_000
    },
    baseline: {
      shortByteBudgetBytes: 8_192,
      shortPacketBudget: 96,
      shortSpillThresholdMilliseconds: 1_000,
      longByteBudgetBytes: 131_072,
      longPacketBudget: 2,
      longSpillThresholdMilliseconds: 160,
      longDegradationPolicyId: 'wait-for-budget-overflow'
    },
    tuned: {
      shortByteBudgetBytes: 8_192,
      shortPacketBudget: 96,
      shortSpillThresholdMilliseconds: 1_000,
      longByteBudgetBytes: 524_288,
      longPacketBudget: 16,
      longSpillThresholdMilliseconds: 160,
      longDegradationPolicyId: 'wait-for-budget-overflow'
    }
  },
  soak: {
    profileName: 'soak',
    tuningChangeCategory: 'spill-threshold',
    frameCount: 24,
    frameIntervalMilliseconds: 250,
    environment: {
      shortDrainBytesPerSecond: 20_000,
      longDrainBytesPerSecond: 220_000
    },
    baseline: {
      shortByteBudgetBytes: 12_288,
      shortPacketBudget: 192,
      shortSpillThresholdMilliseconds: 1_000,
      longByteBudgetBytes: 393_216,
      longPacketBudget: 12,
      longSpillThresholdMilliseconds: 150,
      longDegradationPolicyId: 'wait-for-budget-overflow'
    },
    tuned: {
      shortByteBudgetBytes: 12_288,
      shortPacketBudget: 192,
      shortSpillThresholdMilliseconds: 1_000,
      longByteBudgetBytes: 393_216,
      longPacketBudget: 12,
      longSpillThresholdMilliseconds: 6_000,
      longDegradationPolicyId: 'wait-for-budget-overflow'
    }
  },
  'resource-pressure': {
    profileName: 'resource-pressure',
    tuningChangeCategory: 'degradation-policy',
    frameCount: 16,
    frameIntervalMilliseconds: 60,
    environment: {
      shortDrainBytesPerSecond: 20_000,
      longDrainBytesPerSecond: 90_000
    },
    baseline: {
      shortByteBudgetBytes: 12_288,
      shortPacketBudget: 192,
      shortSpillThresholdMilliseconds: 1_000,
      longByteBudgetBytes: 65_536,
      longPacketBudget: 2,
      longSpillThresholdMilliseconds: 120,
      longDegradationPolicyId: 'wait-for-budget-overflow'
    },
    tuned: {
      shortByteBudgetBytes: 12_288,
      shortPacketBudget: 192,
      shortSpillThresholdMilliseconds: 1_000,
      longByteBudgetBytes: 131_072,
      longPacketBudget: 4,
      longSpillThresholdMilliseconds: 120,
      longDegradationPolicyId: 'shed-long-on-threshold'
    }
  }
};

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureDualPacketOptimizationTelemetry.js [--surface-metadata-path <path>] [--ground-truth-ledger-path <path>] [--output-dir <path>] [--attempt-id <id>] [--profile <name>] [--json] [--help]',
    '',
    'Retain comparative dual-packet burst, soak, and resource-pressure optimization receipts that support iterative tuning of buffer budgets, spill thresholds, and degradation policy.',
    '',
    'Supported profiles: burst, soak, resource-pressure, all'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    surfaceMetadataPath: liveCapture.defaultMetadataPath,
    groundTruthLedgerPath: liveCapture.defaultGroundTruthLedgerPath,
    outputDirectory: null,
    attemptId: null,
    profiles: []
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
    if (current === '--surface-metadata-path') {
      parsed.surfaceMetadataPath = path.resolve(requireValue('--surface-metadata-path'));
      continue;
    }
    if (current === '--ground-truth-ledger-path') {
      parsed.groundTruthLedgerPath = path.resolve(requireValue('--ground-truth-ledger-path'));
      continue;
    }
    if (current === '--output-dir') {
      parsed.outputDirectory = path.resolve(requireValue('--output-dir'));
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue('--attempt-id');
      continue;
    }
    if (current === '--profile') {
      const profileName = requireValue('--profile');
      if (profileName === 'all') {
        parsed.profiles = Object.keys(profileDefinitions);
        continue;
      }

      if (!profileDefinitions[profileName]) {
        throw new Error(`Unsupported profile: ${profileName}.\n\n${getUsage()}`);
      }

      if (!parsed.profiles.includes(profileName)) {
        parsed.profiles.push(profileName);
      }
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (parsed.profiles.length === 0) {
    parsed.profiles = Object.keys(profileDefinitions);
  }

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function resolveAttemptId(parsed, date = new Date()) {
  if (parsed.attemptId) {
    return parsed.attemptId;
  }

  return `mprr-dual-packet-optimization-${timestampForPath(date)}`;
}

function resolveOutputDirectory(parsed, attemptId) {
  if (parsed.outputDirectory) {
    return parsed.outputDirectory;
  }

  return path.join(defaultOutputRoot, attemptId);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function roundNumber(value) {
  return Number(value.toFixed(3));
}

function resolveVariantAttemptId(rootAttemptId, profileName, variantId) {
  return `${rootAttemptId}-${profileName}-${variantId}`;
}

function ensureArtifacts(parsed, deps = {}) {
  return liveCapture.ensureSurfaceArtifacts(
    {
      surfaceMetadataPath: parsed.surfaceMetadataPath,
      groundTruthLedgerPath: parsed.groundTruthLedgerPath
    },
    deps
  );
}

function loadDualPacketArtifacts(outputDirectory) {
  const receipt = readJson(path.join(outputDirectory, 'dual-packet-live-capture-receipt.json'));
  const analysisSummary = readJson(path.join(outputDirectory, 'short-packet-analysis-summary.json'));
  const shortPacketPath = path.join(outputDirectory, 'short.tdms');
  const longPacketPath = path.join(outputDirectory, 'long.tdms');

  return {
    receipt,
    analysisSummary,
    shortPacketPath,
    longPacketPath,
    shortPacketFileSizeBytes: fs.statSync(shortPacketPath).size,
    longPacketFileSizeBytes: fs.statSync(longPacketPath).size
  };
}

function buildShortPacketEvents(analysisSummary, shortPacketFileSizeBytes) {
  const averagePacketBytes =
    analysisSummary.timeline.length > 0
      ? shortPacketFileSizeBytes / analysisSummary.timeline.length
      : 0;

  return {
    averagePacketBytes,
    events: analysisSummary.timeline.map((entry) => ({
      timeMilliseconds: entry.timingTicks64 / 10_000,
      packetBytes: averagePacketBytes
    }))
  };
}

function buildLongPacketEvents(receipt, longPacketFileSizeBytes) {
  const frameCount = receipt.renderedFrames.length;
  const averagePacketBytes = frameCount > 0 ? longPacketFileSizeBytes / frameCount : 0;
  return {
    averagePacketBytes,
    events: receipt.renderedFrames.map((entry) => ({
      timeMilliseconds: entry.relativeMilliseconds,
      packetBytes: averagePacketBytes
    }))
  };
}

function rankDegradationState(degradationState) {
  switch (degradationState) {
    case 'continuity-at-risk':
      return 4;
    case 'payload-incomplete':
      return 3;
    case 'overflow-observed':
      return 2;
    case 'spill-lag-observed':
      return 1;
    default:
      return 0;
  }
}

function simulateStreamTelemetry(streamId, eventModel, tuning, drainBytesPerSecond, captureOutcome) {
  const byteBudgetBytes =
    streamId === 'short-packet' ? tuning.shortByteBudgetBytes : tuning.longByteBudgetBytes;
  const packetBudget =
    streamId === 'short-packet' ? tuning.shortPacketBudget : tuning.longPacketBudget;
  const spillThresholdMilliseconds =
    streamId === 'short-packet'
      ? tuning.shortSpillThresholdMilliseconds
      : tuning.longSpillThresholdMilliseconds;
  const degradationPolicyId =
    streamId === 'short-packet' ? 'preserve-short-before-long' : tuning.longDegradationPolicyId;
  const queue = [];
  let currentTimeMilliseconds = 0;
  let pendingBytes = 0;
  let maximumPendingBytes = 0;
  let maximumPendingPackets = 0;
  let overflowCount = 0;
  let degradationEventsCount = 0;
  let maximumSpillLagMilliseconds = 0;
  let backlogStartedAtMilliseconds = null;
  const samples = [];

  const drainUntil = (targetTimeMilliseconds) => {
    const deltaMilliseconds = Math.max(0, targetTimeMilliseconds - currentTimeMilliseconds);
    let drainBytes = (deltaMilliseconds / 1000) * drainBytesPerSecond;
    while (drainBytes > 0 && queue.length > 0) {
      const head = queue[0];
      if (drainBytes >= head.remainingBytes) {
        drainBytes -= head.remainingBytes;
        pendingBytes -= head.remainingBytes;
        queue.shift();
      } else {
        head.remainingBytes -= drainBytes;
        pendingBytes -= drainBytes;
        drainBytes = 0;
      }
    }

    currentTimeMilliseconds = targetTimeMilliseconds;
    if (queue.length === 0 && backlogStartedAtMilliseconds !== null) {
      maximumSpillLagMilliseconds = Math.max(
        maximumSpillLagMilliseconds,
        currentTimeMilliseconds - backlogStartedAtMilliseconds
      );
      backlogStartedAtMilliseconds = null;
    }
  };

  const registerSample = () => {
    maximumPendingBytes = Math.max(maximumPendingBytes, pendingBytes);
    maximumPendingPackets = Math.max(maximumPendingPackets, queue.length);
    samples.push({
      timeMilliseconds: currentTimeMilliseconds,
      pendingBytes: roundNumber(pendingBytes)
    });
  };

  const shedLongBacklogIfRequired = () => {
    if (streamId !== 'long-packet' || degradationPolicyId !== 'shed-long-on-threshold') {
      return;
    }

    if (backlogStartedAtMilliseconds === null) {
      return;
    }

    if (currentTimeMilliseconds - backlogStartedAtMilliseconds <= spillThresholdMilliseconds) {
      return;
    }

    while (
      queue.length > 1
      && (pendingBytes > byteBudgetBytes / 2 || queue.length > Math.max(1, Math.floor(packetBudget / 2)))
    ) {
      const dropped = queue.shift();
      pendingBytes -= dropped.remainingBytes;
      overflowCount += 1;
      degradationEventsCount += 1;
    }
  };

  for (const event of eventModel.events) {
    drainUntil(event.timeMilliseconds);
    queue.push({ remainingBytes: event.packetBytes });
    pendingBytes += event.packetBytes;
    if (backlogStartedAtMilliseconds === null && queue.length > 0) {
      backlogStartedAtMilliseconds = currentTimeMilliseconds;
    }

    if (pendingBytes > byteBudgetBytes || queue.length > packetBudget) {
      overflowCount += 1;
    }

    shedLongBacklogIfRequired();
    registerSample();
  }

  const finalObservedTimeMilliseconds =
    eventModel.events.length > 0
      ? eventModel.events[eventModel.events.length - 1].timeMilliseconds
      : currentTimeMilliseconds;
  drainUntil(finalObservedTimeMilliseconds);
  if (backlogStartedAtMilliseconds !== null) {
    maximumSpillLagMilliseconds = Math.max(
      maximumSpillLagMilliseconds,
      currentTimeMilliseconds - backlogStartedAtMilliseconds
    );
  }
  registerSample();

  const lateWindowSamples = samples.slice(Math.max(0, Math.floor(samples.length * 0.75) - 1));
  let lateWindowMemorySlopeBytesPerSecond = 0;
  if (lateWindowSamples.length >= 2) {
    const first = lateWindowSamples[0];
    const last = lateWindowSamples[lateWindowSamples.length - 1];
    const deltaMilliseconds = Math.max(1, last.timeMilliseconds - first.timeMilliseconds);
    lateWindowMemorySlopeBytesPerSecond =
      ((last.pendingBytes - first.pendingBytes) / deltaMilliseconds) * 1000;
  }

  let degradationState = 'normal';
  if (streamId === 'short-packet' && overflowCount > 0) {
    degradationState = 'continuity-at-risk';
  } else if (streamId === 'long-packet' && (overflowCount > 0 || degradationEventsCount > 0)) {
    degradationState = 'payload-incomplete';
  } else if (maximumSpillLagMilliseconds > spillThresholdMilliseconds) {
    degradationState = 'spill-lag-observed';
  }

  let authoritativeOutcome = 'non-authoritative';
  if (captureOutcome === 'authoritative') {
    if (streamId === 'short-packet') {
      authoritativeOutcome =
        overflowCount === 0 && maximumSpillLagMilliseconds <= spillThresholdMilliseconds
          ? 'authoritative'
          : 'non-authoritative';
    } else if (degradationPolicyId === 'shed-long-on-threshold') {
      authoritativeOutcome = 'authoritative';
    } else {
      authoritativeOutcome =
        overflowCount === 0 && maximumSpillLagMilliseconds <= spillThresholdMilliseconds
          ? 'authoritative'
          : 'non-authoritative';
    }
  }

  return {
    schemaVersion: expectedRuntimeTelemetrySchema,
    streamId,
    byteBudgetBytes,
    packetBudget,
    pendingBytes: roundNumber(pendingBytes),
    pendingPackets: queue.length,
    maximumPendingBytes: roundNumber(maximumPendingBytes),
    maximumPendingPackets,
    overflowCount,
    spillLagMilliseconds: roundNumber(queue.length > 0 && backlogStartedAtMilliseconds !== null
      ? currentTimeMilliseconds - backlogStartedAtMilliseconds
      : 0),
    maximumSpillLagMilliseconds: roundNumber(maximumSpillLagMilliseconds),
    memoryWatermarkBytes: roundNumber(maximumPendingBytes),
    lateWindowMemorySlopeBytesPerSecond: roundNumber(lateWindowMemorySlopeBytesPerSecond),
    degradationState,
    authoritativeOutcome,
    spillThresholdMilliseconds,
    degradationPolicyId,
    degradationEventsCount,
    drainBytesPerSecond,
    observedEventCount: eventModel.events.length,
    averagePacketBytes: roundNumber(eventModel.averagePacketBytes)
  };
}

function writeTelemetryArtifacts(profileName, variantId, variantDirectory, artifacts, tuning, profileDefinition) {
  const shortEvents = buildShortPacketEvents(
    artifacts.analysisSummary,
    artifacts.shortPacketFileSizeBytes
  );
  const longEvents = buildLongPacketEvents(artifacts.receipt, artifacts.longPacketFileSizeBytes);

  const shortTelemetry = simulateStreamTelemetry(
    'short-packet',
    shortEvents,
    tuning,
    profileDefinition.environment.shortDrainBytesPerSecond,
    artifacts.receipt.authoritativeOutcome
  );
  shortTelemetry.profileName = profileName;
  shortTelemetry.variantId = variantId;

  const longTelemetry = simulateStreamTelemetry(
    'long-packet',
    longEvents,
    tuning,
    profileDefinition.environment.longDrainBytesPerSecond,
    artifacts.receipt.authoritativeOutcome
  );
  longTelemetry.profileName = profileName;
  longTelemetry.variantId = variantId;

  const shortTelemetryPath = path.join(variantDirectory, 'short-packet-buffering-telemetry.json');
  const longTelemetryPath = path.join(variantDirectory, 'long-packet-buffering-telemetry.json');
  writeJson(shortTelemetryPath, shortTelemetry);
  writeJson(longTelemetryPath, longTelemetry);

  return {
    shortTelemetry,
    longTelemetry,
    shortTelemetryPath,
    longTelemetryPath
  };
}

function computeVariantScore(telemetryPair) {
  const shortPenalty =
    (telemetryPair.shortTelemetry.authoritativeOutcome === 'authoritative' ? 0 : 10_000)
    + (telemetryPair.longTelemetry.authoritativeOutcome === 'authoritative' ? 0 : 500)
    + telemetryPair.shortTelemetry.overflowCount * 1000
    + rankDegradationState(telemetryPair.shortTelemetry.degradationState) * 250
    + telemetryPair.shortTelemetry.maximumSpillLagMilliseconds;
  const longPenalty =
    telemetryPair.longTelemetry.overflowCount * 10
    + telemetryPair.longTelemetry.degradationEventsCount * 5
    + rankDegradationState(telemetryPair.longTelemetry.degradationState) * 10
    + telemetryPair.longTelemetry.maximumSpillLagMilliseconds / 10
    + telemetryPair.longTelemetry.maximumPendingBytes / 1024;
  return shortPenalty + longPenalty;
}

function buildImprovementClassification(profileDefinition, baselineTelemetry, tunedTelemetry) {
  if (profileDefinition.tuningChangeCategory === 'buffer-budget') {
    if (tunedTelemetry.longTelemetry.overflowCount < baselineTelemetry.longTelemetry.overflowCount) {
      return 'budget-increase-reduced-long-overflow';
    }

    return 'budget-increase-retained-long-stability';
  }

  if (profileDefinition.tuningChangeCategory === 'spill-threshold') {
    if (
      baselineTelemetry.longTelemetry.authoritativeOutcome !== 'authoritative'
      && tunedTelemetry.longTelemetry.authoritativeOutcome === 'authoritative'
    ) {
      return 'spill-threshold-relaxed-authority-classification';
    }

    return 'spill-threshold-retained-stable-watermark';
  }

  if (tunedTelemetry.longTelemetry.degradationEventsCount > 0) {
    return 'degradation-policy-shed-long-backlog-before-short-risk';
  }

  return 'degradation-policy-retained-preferred-variant';
}

function runProfile(profileName, rootAttemptId, outputDirectory, writerAssembly, parsed) {
  const profileDefinition = profileDefinitions[profileName];
  const profileDirectory = path.join(outputDirectory, profileName);
  fs.mkdirSync(profileDirectory, { recursive: true });

  const variants = {};
  for (const variantId of ['baseline', 'tuned']) {
    const variantDirectory = path.join(profileDirectory, variantId);
    fs.mkdirSync(variantDirectory, { recursive: true });

    const variantAttemptId = resolveVariantAttemptId(rootAttemptId, profileName, variantId);
    const variantParsed = {
      surfaceMetadataPath: parsed.surfaceMetadataPath,
      groundTruthLedgerPath: parsed.groundTruthLedgerPath,
      outputDirectory: variantDirectory,
      frameCount: profileDefinition.frameCount,
      frameIntervalMilliseconds: profileDefinition.frameIntervalMilliseconds
    };
    liveCapture.runDualPacketWriter(variantParsed, variantAttemptId, variantDirectory, {
      buildWriterExecutableImpl: () => writerAssembly
    });

    const artifacts = loadDualPacketArtifacts(variantDirectory);
    const telemetry = writeTelemetryArtifacts(
      profileName,
      variantId,
      variantDirectory,
      artifacts,
      profileDefinition[variantId],
      profileDefinition
    );
    variants[variantId] = {
      variantId,
      attemptId: variantAttemptId,
      outputDirectory: variantDirectory,
      liveCaptureReceiptPath: path.join(variantDirectory, 'dual-packet-live-capture-receipt.json'),
      manifestPath: path.join(variantDirectory, 'dual-packet-manifest.json'),
      correlationReceiptPath: path.join(variantDirectory, 'dual-packet-correlation-receipt.json'),
      shortPacketAnalysisSummaryPath: path.join(variantDirectory, 'short-packet-analysis-summary.json'),
      shortPacketTelemetryPath: telemetry.shortTelemetryPath,
      longPacketTelemetryPath: telemetry.longTelemetryPath,
      tuning: profileDefinition[variantId],
      captureAuthoritativeOutcome: artifacts.receipt.authoritativeOutcome,
      shortTelemetry: telemetry.shortTelemetry,
      longTelemetry: telemetry.longTelemetry
    };
  }

  const preferredVariant =
    computeVariantScore(variants.tuned) <= computeVariantScore(variants.baseline)
      ? 'tuned'
      : 'baseline';
  const improvementClassification = buildImprovementClassification(
    profileDefinition,
    variants.baseline,
    variants.tuned
  );
  const shortContinuityPreserved =
    variants.baseline.shortTelemetry.authoritativeOutcome === 'authoritative'
    && variants.tuned.shortTelemetry.authoritativeOutcome === 'authoritative';
  const profileOutcome = shortContinuityPreserved ? 'authoritative' : 'non-authoritative';

  const profileReceipt = {
    schemaVersion: expectedProfileReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    profileName,
    tuningChangeCategory: profileDefinition.tuningChangeCategory,
    frameCount: profileDefinition.frameCount,
    frameIntervalMilliseconds: profileDefinition.frameIntervalMilliseconds,
    environment: profileDefinition.environment,
    preferredVariant,
    shortContinuityPreserved,
    improvementClassification,
    profileOutcome,
    baseline: variants.baseline,
    tuned: variants.tuned
  };

  const receiptPath = path.join(profileDirectory, 'dual-packet-optimization-profile-receipt.json');
  writeJson(receiptPath, profileReceipt);
  return {
    receiptPath,
    receipt: profileReceipt
  };
}

function runOptimizationTelemetry(parsed) {
  const attemptId = resolveAttemptId(parsed);
  const outputDirectory = resolveOutputDirectory(parsed, attemptId);
  fs.mkdirSync(outputDirectory, { recursive: true });

  ensureArtifacts(parsed);
  const writerAssembly = liveCapture.buildWriterExecutable();
  const contractReceipt = bufferingPolicy.runDualPacketBufferingPolicy({
    outputDir: path.join(outputDirectory, 'buffering-policy-contract')
  });

  const profileResults = parsed.profiles.map((profileName) =>
    runProfile(profileName, attemptId, outputDirectory, writerAssembly, parsed)
  );
  const authoritativeOutcome = profileResults.every(
    (entry) => entry.receipt.profileOutcome === 'authoritative'
  )
    ? 'authoritative'
    : 'non-authoritative';

  const receiptSet = {
    schemaVersion: expectedReceiptSetSchema,
    generatedAtUtc: new Date().toISOString(),
    attemptId,
    outputDirectory,
    implementedRequirements: ['MPRR-REQ-096'],
    authoritativeOutcome,
    contractReceiptPath: path.join(outputDirectory, 'buffering-policy-contract', 'dual-packet-buffering-policy-receipt.json'),
    profileReceiptPaths: profileResults.map((entry) => entry.receiptPath),
    preferredVariants: profileResults.map((entry) => ({
      profileName: entry.receipt.profileName,
      preferredVariant: entry.receipt.preferredVariant,
      improvementClassification: entry.receipt.improvementClassification,
      profileOutcome: entry.receipt.profileOutcome
    })),
    nextGate: 'feature/mprr-self-test-post-seal-consolidation'
  };

  writeJson(
    path.join(outputDirectory, 'dual-packet-optimization-receipt-set.json'),
    receiptSet
  );

  return receiptSet;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ? deps.parseArgsImpl(argv) : parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const receipt = (deps.runOptimizationTelemetryImpl ?? runOptimizationTelemetry)(parsed);
  (deps.stdout ?? process.stdout).write(
    `${JSON.stringify(receipt, null, parsed.json ? 2 : 0)}\n`
  );
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  defaultOutputRoot,
  expectedProfileReceiptSchema,
  expectedReceiptSetSchema,
  expectedRuntimeTelemetrySchema,
  getUsage,
  parseArgs,
  resolveAttemptId,
  resolveOutputDirectory,
  runOptimizationTelemetry,
  simulateStreamTelemetry
};
