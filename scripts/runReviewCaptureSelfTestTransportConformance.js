#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const readerProject = path.join(
  repoRoot,
  'tools',
  'review-capture-transport-reader',
  'ReviewCaptureTransportReader.csproj'
);
const expectedGroundTruthSchema = 'mprr-self-test-ground-truth-ledger-v1';
const expectedImageDerivedTimingSchema = 'mprr-self-test-image-derived-timing-v1';
const expectedMetadataSchema = 'mprr-self-test-surface-v1';
const expectedReceiptSchema = 'mprr-self-test-transport-conformance-v1';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSelfTestTransportConformance.js --ground-truth-ledger-path <path> --surface-metadata-path <path> --image-derived-timing-path <path> --fixture-manifest-path <path> --capture-bus-path <path> [--output-path <path>] [--json] [--help]',
    '',
    'Compare retained self-test ground truth, image-derived timing, TDMS short-packet timing slots, and reader replay projection.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    groundTruthLedgerPath: null,
    surfaceMetadataPath: null,
    imageDerivedTimingPath: null,
    fixtureManifestPath: null,
    captureBusPath: null,
    outputPath: null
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
    if (current === '--ground-truth-ledger-path') {
      parsed.groundTruthLedgerPath = path.resolve(requireValue('--ground-truth-ledger-path'));
      continue;
    }
    if (current === '--surface-metadata-path') {
      parsed.surfaceMetadataPath = path.resolve(requireValue('--surface-metadata-path'));
      continue;
    }
    if (current === '--image-derived-timing-path') {
      parsed.imageDerivedTimingPath = path.resolve(requireValue('--image-derived-timing-path'));
      continue;
    }
    if (current === '--fixture-manifest-path') {
      parsed.fixtureManifestPath = path.resolve(requireValue('--fixture-manifest-path'));
      continue;
    }
    if (current === '--capture-bus-path') {
      parsed.captureBusPath = path.resolve(requireValue('--capture-bus-path'));
      continue;
    }
    if (current === '--output-path') {
      parsed.outputPath = path.resolve(requireValue('--output-path'));
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested) {
    for (const [flag, value] of Object.entries({
      '--ground-truth-ledger-path': parsed.groundTruthLedgerPath,
      '--surface-metadata-path': parsed.surfaceMetadataPath,
      '--image-derived-timing-path': parsed.imageDerivedTimingPath,
      '--fixture-manifest-path': parsed.fixtureManifestPath,
      '--capture-bus-path': parsed.captureBusPath
    })) {
      if (!value) {
        throw new Error(`${flag} is required.\n\n${getUsage()}`);
      }
    }
  }

  return parsed;
}

function readJsonRequired(filePath, description) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${description} is missing at ${filePath}.`);
  }

  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function loadCaptureBusEntries(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Capture bus is missing at ${filePath}.`);
  }

  return fs
    .readFileSync(filePath, 'utf8')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function parseStopwatchTextToCentiseconds(text) {
  const match = /^(\d{2}):(\d{2}):(\d{2})\.(\d{2})$/.exec(String(text).trim());
  if (!match) {
    throw new Error(`Unsupported stopwatch text format: ${text}`);
  }

  const [, hoursText, minutesText, secondsText, centisecondsText] = match;
  const hours = Number.parseInt(hoursText, 10);
  const minutes = Number.parseInt(minutesText, 10);
  const seconds = Number.parseInt(secondsText, 10);
  const centiseconds = Number.parseInt(centisecondsText, 10);
  return (((hours * 60) + minutes) * 60 * 100) + (seconds * 100) + centiseconds;
}

function computeMean(values) {
  if (!values.length) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function computeStandardDeviation(values) {
  if (values.length <= 1) {
    return 0;
  }

  const mean = computeMean(values);
  const variance = computeMean(values.map((value) => (value - mean) ** 2));
  return Math.sqrt(variance);
}

function computeIntervalJitter(samples, observedField, expectedField) {
  if (samples.length <= 1) {
    return 0;
  }

  const intervalResiduals = [];
  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1];
    const current = samples[index];
    const observedInterval = current[observedField] - previous[observedField];
    const expectedInterval = current[expectedField] - previous[expectedField];
    intervalResiduals.push(observedInterval - expectedInterval);
  }

  return computeStandardDeviation(intervalResiduals);
}

function buildImageTimingComparison(groundTruthLedger, imageDerivedTiming) {
  const timingAuthority = groundTruthLedger.timingAuthority ?? {};
  const expectedTickIntervalMilliseconds = timingAuthority.tickIntervalMilliseconds;
  const samples = (imageDerivedTiming.timingSamples ?? []).map((sample) => {
    const expectedRelativeMilliseconds = Number(sample.observedCentiseconds) * 10;
    const parsedCentiseconds = parseStopwatchTextToCentiseconds(sample.observedText);
    if (parsedCentiseconds !== Number(sample.observedCentiseconds)) {
      throw new Error(
        `Image-derived timing sample ${sample.sampleId ?? '<unknown>'} text ${sample.observedText} does not match observedCentiseconds ${sample.observedCentiseconds}.`
      );
    }

    return {
      sampleId: sample.sampleId,
      observedRelativeMilliseconds: Number(sample.observedRelativeMilliseconds),
      expectedRelativeMilliseconds,
      observedCentiseconds: Number(sample.observedCentiseconds),
      observedText: sample.observedText,
      skewMilliseconds: Number(sample.observedRelativeMilliseconds) - expectedRelativeMilliseconds
    };
  });

  return {
    expectedTickIntervalMilliseconds,
    sampleCount: samples.length,
    meanSkewMilliseconds: computeMean(samples.map((sample) => sample.skewMilliseconds)),
    maxAbsoluteSkewMilliseconds: samples.length
      ? Math.max(...samples.map((sample) => Math.abs(sample.skewMilliseconds)))
      : 0,
    jitterStandardDeviationMilliseconds: computeIntervalJitter(
      samples,
      'observedRelativeMilliseconds',
      'expectedRelativeMilliseconds'
    ),
    samples
  };
}

function runReaderReplayPlan(fixtureManifestPath, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const result = spawnSyncImpl(
    'dotnet',
    ['run', '--project', readerProject, '--', '--fixture-manifest', fixtureManifestPath, '--replay-plan', '--json'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to compute replay plan from fixture manifest.');
  }

  return JSON.parse(String(result.stdout ?? '').trim());
}

function buildReplayComparisonEntries(captureBusEntries, replayPlan) {
  const captureBusByPacketSequence = new Map(
    captureBusEntries.map((entry) => [Number(entry.packetSequence), entry])
  );

  return (replayPlan.timeline ?? []).map((entry) => {
    const captureBusEntry = captureBusByPacketSequence.get(Number(entry.packetSequence));
    return {
      packetSequence: Number(entry.packetSequence),
      kind: entry.kind,
      logicalReplayTimestamp: Number(entry.logicalReplayTimestamp),
      tdmsTimestampRelativeToSegment: captureBusEntry
        ? Number(captureBusEntry.timestampRelativeToSegment)
        : Number(entry.timestampRelativeToSegment),
      packetKindCode: captureBusEntry ? Number(captureBusEntry.packetKindCode) : null,
      text:
        entry.text?.text ??
        entry.text ??
        null
    };
  });
}

function buildTransportComparisons(imageDerivedTiming, replayEntries) {
  const expectedEvents = imageDerivedTiming.expectedTransportEvents ?? [];
  const unusedEntries = [...replayEntries];
  const samples = [];
  const missingComparisons = [];

  for (const expectedEvent of expectedEvents) {
    const matchIndex = unusedEntries.findIndex((entry) => {
      if (entry.kind !== expectedEvent.expectedKind) {
        return false;
      }

      if (expectedEvent.expectedTextContains) {
        return String(entry.text ?? '').includes(String(expectedEvent.expectedTextContains));
      }

      return true;
    });

    if (matchIndex < 0) {
      missingComparisons.push({
        comparisonId: expectedEvent.comparisonId,
        reason: `No replay entry matched ${expectedEvent.expectedKind}.`
      });
      continue;
    }

    const matched = unusedEntries.splice(matchIndex, 1)[0];
    samples.push({
      comparisonId: expectedEvent.comparisonId,
      expectedKind: expectedEvent.expectedKind,
      expectedRelativeMilliseconds: Number(expectedEvent.expectedRelativeMilliseconds),
      packetSequence: matched.packetSequence,
      tdmsTimestampRelativeToSegment: matched.tdmsTimestampRelativeToSegment,
      logicalReplayTimestamp: matched.logicalReplayTimestamp,
      tdmsSlotSkewMilliseconds:
        matched.tdmsTimestampRelativeToSegment - Number(expectedEvent.expectedRelativeMilliseconds),
      readerProjectionSkewMilliseconds:
        matched.logicalReplayTimestamp - Number(expectedEvent.expectedRelativeMilliseconds),
      packetKindCode: matched.packetKindCode,
      text: matched.text
    });
  }

  const tdmsSkews = samples.map((sample) => sample.tdmsSlotSkewMilliseconds);
  const replaySkews = samples.map((sample) => sample.readerProjectionSkewMilliseconds);

  return {
    missingComparisons,
    tdmsShortPacketTimingComparison: {
      comparedEventCount: samples.length,
      meanSkewMilliseconds: computeMean(tdmsSkews),
      maxAbsoluteSkewMilliseconds: tdmsSkews.length
        ? Math.max(...tdmsSkews.map((value) => Math.abs(value)))
        : 0,
      jitterStandardDeviationMilliseconds: computeIntervalJitter(
        samples,
        'tdmsTimestampRelativeToSegment',
        'expectedRelativeMilliseconds'
      ),
      samples
    },
    readerProjectionComparison: {
      comparedEventCount: samples.length,
      meanSkewMilliseconds: computeMean(replaySkews),
      maxAbsoluteSkewMilliseconds: replaySkews.length
        ? Math.max(...replaySkews.map((value) => Math.abs(value)))
        : 0,
      jitterStandardDeviationMilliseconds: computeIntervalJitter(
        samples,
        'logicalReplayTimestamp',
        'expectedRelativeMilliseconds'
      ),
      samples
    }
  };
}

function resolveOutputPath(parsed) {
  if (parsed.outputPath) {
    return parsed.outputPath;
  }

  return path.join(
    path.dirname(parsed.imageDerivedTimingPath),
    'self-test-transport-conformance-receipt.json'
  );
}

function runReviewCaptureSelfTestTransportConformance(options, deps = {}) {
  const groundTruthLedger = readJsonRequired(options.groundTruthLedgerPath, 'Ground-truth ledger');
  const surfaceMetadata = readJsonRequired(options.surfaceMetadataPath, 'Surface metadata');
  const imageDerivedTiming = readJsonRequired(options.imageDerivedTimingPath, 'Image-derived timing receipt');

  if (groundTruthLedger.schemaVersion !== expectedGroundTruthSchema) {
    throw new Error(
      `Ground-truth ledger at ${options.groundTruthLedgerPath} must use ${expectedGroundTruthSchema}.`
    );
  }
  if (surfaceMetadata.schemaVersion !== expectedMetadataSchema) {
    throw new Error(
      `Surface metadata at ${options.surfaceMetadataPath} must use ${expectedMetadataSchema}.`
    );
  }
  if (imageDerivedTiming.schemaVersion !== expectedImageDerivedTimingSchema) {
    throw new Error(
      `Image-derived timing receipt at ${options.imageDerivedTimingPath} must use ${expectedImageDerivedTimingSchema}.`
    );
  }

  const declaredGroundTruthLedgerPath =
    typeof surfaceMetadata.groundTruthLedgerPath === 'string'
      ? path.resolve(path.dirname(options.surfaceMetadataPath), surfaceMetadata.groundTruthLedgerPath)
      : surfaceMetadata.groundTruthLedgerPath;
  if (declaredGroundTruthLedgerPath !== options.groundTruthLedgerPath) {
    throw new Error(
      `Surface metadata groundTruthLedgerPath ${surfaceMetadata.groundTruthLedgerPath} does not resolve to ${options.groundTruthLedgerPath}.`
    );
  }

  const captureBusEntries = loadCaptureBusEntries(options.captureBusPath);
  const replayPayload = runReaderReplayPlan(options.fixtureManifestPath, deps);
  const replayPlan = replayPayload.replayPlan;
  const replayEntries = buildReplayComparisonEntries(captureBusEntries, replayPlan);
  const imageTimingComparison = buildImageTimingComparison(groundTruthLedger, imageDerivedTiming);
  const transportComparisons = buildTransportComparisons(imageDerivedTiming, replayEntries);
  const authoritativeOutcome =
    transportComparisons.missingComparisons.length === 0 ? 'authoritative' : 'non-authoritative';

  return {
    schemaVersion: expectedReceiptSchema,
    comparedAtUtc: new Date().toISOString(),
    authoritativeOutcome,
    groundTruthLedgerPath: options.groundTruthLedgerPath,
    surfaceMetadataPath: options.surfaceMetadataPath,
    imageDerivedTimingPath: options.imageDerivedTimingPath,
    fixtureManifestPath: options.fixtureManifestPath,
    captureBusPath: options.captureBusPath,
    replayPlanPacketCount: Number(replayPlan.packetCount ?? replayEntries.length),
    replayPlanSegmentCount: Number(replayPlan.segmentCount ?? 0),
    imageTimingComparison,
    tdmsShortPacketTimingComparison: transportComparisons.tdmsShortPacketTimingComparison,
    readerProjectionComparison: transportComparisons.readerProjectionComparison,
    missingComparisons: transportComparisons.missingComparisons
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ?? parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const receipt = runReviewCaptureSelfTestTransportConformance(parsed, deps);
  const outputPath = resolveOutputPath(parsed);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');

  if (parsed.json) {
    (deps.stdout ?? process.stdout).write(`${JSON.stringify(receipt, null, 2)}\n`);
  } else {
    (deps.stdout ?? process.stdout).write(
      `[mprr-self-test-transport-conformance] retained ${outputPath} with outcome ${receipt.authoritativeOutcome}.\n`
    );
  }

  if (receipt.authoritativeOutcome !== 'authoritative') {
    process.exitCode = 1;
  }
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
  buildImageTimingComparison,
  buildReplayComparisonEntries,
  buildTransportComparisons,
  computeIntervalJitter,
  computeMean,
  computeStandardDeviation,
  expectedGroundTruthSchema,
  expectedImageDerivedTimingSchema,
  expectedMetadataSchema,
  expectedReceiptSchema,
  getUsage,
  main,
  parseArgs,
  parseStopwatchTextToCentiseconds,
  resolveOutputPath,
  runReaderReplayPlan,
  runReviewCaptureSelfTestTransportConformance
};
