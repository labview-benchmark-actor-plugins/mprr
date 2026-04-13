#!/usr/bin/env node

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  captureWindowsPrimaryMonitorReferenceScreenshot
} = require('./captureWindowsPrimaryMonitorReferenceScreenshot.js');
const { probeReviewCaptureRuntime } = require('./probeReviewCaptureRuntime.js');
const {
  buildStopwatchTimingValidationEvidencePaths,
  defaultStopwatchTimingValidationWindowSeconds,
  readJsonIfExists,
  updateLiveSelfTestReceipt,
  writeJson
} = require('./vmLiveSelfTestState.js');

const imageDerivedStopwatchProgressionSchemaVersion =
  'mprr-real-vm-live-stopwatch-image-derived-progression-v1';
const shortPacketTimingEvidenceSchemaVersion =
  'mprr-real-vm-live-stopwatch-short-packet-timing-evidence-v1';
const longPacketTimingEvidenceSchemaVersion =
  'mprr-real-vm-live-stopwatch-long-packet-timing-evidence-v1';
const defaultSampleOffsetsMilliseconds = [0, 3000, 6000, 9000, 12000];
const defaultInitialDecodeRetryBudgetMilliseconds = 2000;
const defaultDecodeRetryIntervalMilliseconds = 250;
const timingTicksPerMillisecond = 10_000;
const packetEvidenceBaseTicks = 1_000_000;
const packetFrameStartToPayloadTicks = 5_000;
const packetPayloadToFrameEndTicks = 4_000;

function sleepMs(milliseconds) {
  if (milliseconds <= 0) {
    return;
  }

  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function formatStopwatchTextFromMilliseconds(milliseconds) {
  const boundedMilliseconds = Math.max(0, Math.round(milliseconds));
  const totalCentiseconds = Math.floor(boundedMilliseconds / 10);
  const centiseconds = totalCentiseconds % 100;
  const totalSeconds = Math.floor(totalCentiseconds / 100);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds
  ).padStart(2, '0')}.${String(centiseconds).padStart(2, '0')}`;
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

  const residuals = [];
  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1];
    const current = samples[index];
    const observedInterval = current[observedField] - previous[observedField];
    const expectedInterval = current[expectedField] - previous[expectedField];
    residuals.push(observedInterval - expectedInterval);
  }

  return computeStandardDeviation(residuals);
}

function parseEpochMilliseconds(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return Number.NaN;
  }

  return Date.parse(value);
}

function ensureDirectory(directoryPath) {
  fs.mkdirSync(directoryPath, { recursive: true });
}

function parsePortableGrayMap(pgmPath) {
  const bytes = fs.readFileSync(pgmPath);
  let index = 0;

  function readToken() {
    while (index < bytes.length) {
      if (bytes[index] === 0x23) {
        while (index < bytes.length && bytes[index] !== 0x0a) {
          index += 1;
        }
      }

      if (index < bytes.length && /\s/.test(String.fromCharCode(bytes[index]))) {
        index += 1;
        continue;
      }

      break;
    }

    const start = index;
    while (index < bytes.length && !/\s/.test(String.fromCharCode(bytes[index]))) {
      index += 1;
    }

    return bytes.subarray(start, index).toString('ascii');
  }

  const magic = readToken();
  if (magic !== 'P5') {
    throw new Error(`Expected portable gray map P5 at ${pgmPath}, found ${magic}.`);
  }

  const width = Number.parseInt(readToken(), 10);
  const height = Number.parseInt(readToken(), 10);
  const maxValue = Number.parseInt(readToken(), 10);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`Portable gray map ${pgmPath} retained invalid dimensions.`);
  }
  if (maxValue !== 255) {
    throw new Error(`Portable gray map ${pgmPath} uses max value ${maxValue}, expected 255.`);
  }

  while (index < bytes.length && /\s/.test(String.fromCharCode(bytes[index]))) {
    index += 1;
  }

  const expectedLength = width * height;
  if (bytes.length - index < expectedLength) {
    throw new Error(
      `Portable gray map ${pgmPath} is truncated: expected ${expectedLength} pixels, found ${bytes.length - index}.`
    );
  }

  return {
    width,
    height,
    pixels: bytes.subarray(index, index + expectedLength)
  };
}

function computeAverageIntensity(image, left, top, rightExclusive, bottomExclusive) {
  const boundedLeft = Math.max(0, Math.min(left, image.width - 1));
  const boundedTop = Math.max(0, Math.min(top, image.height - 1));
  const boundedRight = Math.max(boundedLeft + 1, Math.min(rightExclusive, image.width));
  const boundedBottom = Math.max(boundedTop + 1, Math.min(bottomExclusive, image.height));

  let total = 0;
  let samples = 0;
  for (let y = boundedTop; y < boundedBottom; y += 1) {
    const rowOffset = y * image.width;
    for (let x = boundedLeft; x < boundedRight; x += 1) {
      total += image.pixels[rowOffset + x];
      samples += 1;
    }
  }

  return samples === 0 ? 255 : total / samples;
}

function extractBinaryStripReadingFromPortableGrayMap(image) {
  const syncBits = '10100101';
  const payloadBitCount = 24;
  const checksumBitCount = 8;
  const totalBitCount = syncBits.length + payloadBitCount + checksumBitCount;

  if (image.width < totalBitCount || image.height < 4) {
    throw new Error(
      `Binary-strip image is too small for governed decoding: ${image.width}x${image.height}.`
    );
  }

  const bitWidth = image.width / totalBitCount;
  const top = Math.max(0, Math.floor(image.height * 0.05));
  const bottom = Math.max(top + 1, Math.min(image.height, Math.ceil(image.height * 0.45)));
  const bits = [];
  for (let bitIndex = 0; bitIndex < totalBitCount; bitIndex += 1) {
    const left = Math.max(0, Math.floor((bitIndex + 0.15) * bitWidth));
    const right = Math.max(left + 1, Math.min(image.width, Math.ceil((bitIndex + 0.85) * bitWidth)));
    const averageIntensity = computeAverageIntensity(image, left, top, right, bottom);
    bits.push(averageIntensity < 128 ? '1' : '0');
  }

  const bitStream = bits.join('');
  if (!bitStream.startsWith(syncBits)) {
    throw new Error(
      `Binary-strip sync bits were ${bitStream.slice(0, syncBits.length)}, expected ${syncBits}.`
    );
  }

  const payloadBits = bitStream.slice(syncBits.length, syncBits.length + payloadBitCount);
  const checksumBits = bitStream.slice(syncBits.length + payloadBitCount);
  const centiseconds = Number.parseInt(payloadBits, 2);
  const observedChecksum = Number.parseInt(checksumBits, 2);
  const expectedChecksum =
    ((centiseconds >> 16) & 0xff) ^ ((centiseconds >> 8) & 0xff) ^ (centiseconds & 0xff);
  if (observedChecksum !== expectedChecksum) {
    throw new Error(
      `Binary-strip checksum ${observedChecksum} did not match expected ${expectedChecksum}.`
    );
  }

  return {
    normalizedValue: bitStream,
    observedCentiseconds: centiseconds,
    observedMilliseconds: centiseconds * 10
  };
}

function buildStopwatchTranslator(stopwatchMetadataPayload) {
  const screenBounds = stopwatchMetadataPayload?.screenBounds ?? {};
  const stripRect = stopwatchMetadataPayload?.stripRect ?? {};
  const width = Number(screenBounds.width);
  const height = Number(screenBounds.height);
  const stripWidth = Number(stripRect.width);
  const stripHeight = Number(stripRect.height);
  const stripX = Number(stripRect.x);
  const stripY = Number(stripRect.y);
  if (
    ![width, height, stripWidth, stripHeight, stripX, stripY].every(Number.isFinite)
    || width <= 0
    || height <= 0
    || stripWidth <= 0
    || stripHeight <= 0
  ) {
    throw new Error('Stopwatch metadata is missing governed screenBounds or stripRect geometry.');
  }

  return {
    mode: 'binary-strip-v1',
    relativeCropLeft: stripX / width,
    relativeCropTop: stripY / height,
    relativeCropWidth: stripWidth / width,
    relativeCropHeight: stripHeight / height,
    grayscale: true
  };
}

function preprocessStopwatchImageForBinaryStrip(imagePath, translator, outputPath, deps = {}) {
  const runtime = (deps.probeReviewCaptureRuntimeImpl ?? probeReviewCaptureRuntime)();
  const ffmpegPath = deps.ffmpegPath ?? runtime.linuxFfmpeg.path;
  const filters = [
    `crop=iw*${translator.relativeCropWidth}:ih*${translator.relativeCropHeight}:iw*${translator.relativeCropLeft}:ih*${translator.relativeCropTop}`,
    'format=gray'
  ];
  ensureDirectory(path.dirname(outputPath));
  const result = (deps.spawnSyncImpl ?? spawnSync)(
    ffmpegPath,
    [
      '-y',
      '-i',
      imagePath,
      '-vf',
      filters.join(','),
      '-frames:v',
      '1',
      outputPath
    ],
    {
      cwd: process.cwd(),
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0 || !fs.existsSync(outputPath)) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(
      `Binary-strip preprocessing failed for ${imagePath}: ${stderr || stdout || 'unknown error'}.`
    );
  }
}

function buildTimingValidationSamplePlan(windowConfig = defaultStopwatchTimingValidationWindowSeconds) {
  const targetMilliseconds = windowConfig.targetVisibleSeconds * 1000;
  const plan = defaultSampleOffsetsMilliseconds.filter((value) => value <= targetMilliseconds);
  if (plan[plan.length - 1] !== targetMilliseconds) {
    plan.push(targetMilliseconds);
  }

  return Array.from(new Set(plan)).sort((left, right) => left - right);
}

function normalizeStopwatchSamples(samples) {
  const firstObservedMilliseconds = samples[0]?.observedDisplayMilliseconds ?? 0;
  const normalizedSamples = samples.map((sample) => ({
    ...sample,
    observedRelativeMilliseconds: sample.observedDisplayMilliseconds - firstObservedMilliseconds
  }));
  const observedWindowMilliseconds =
    normalizedSamples[normalizedSamples.length - 1]?.observedRelativeMilliseconds ?? 0;
  return {
    normalizedSamples,
    observedWindowMilliseconds
  };
}

function captureImageDerivedStopwatchSample(options, deps = {}) {
  const captureScreenshotImpl =
    deps.captureScreenshotImpl ?? captureWindowsPrimaryMonitorReferenceScreenshot;
  const preprocessImpl =
    deps.preprocessStopwatchImageForBinaryStripImpl ?? preprocessStopwatchImageForBinaryStrip;
  const parsePortableGrayMapImpl = deps.parsePortableGrayMapImpl ?? parsePortableGrayMap;
  const extractReadingImpl =
    deps.extractBinaryStripReadingFromPortableGrayMapImpl
    ?? extractBinaryStripReadingFromPortableGrayMap;
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const retryIntervalMilliseconds =
    options.decodeRetryIntervalMilliseconds ?? defaultDecodeRetryIntervalMilliseconds;
  const retryBudgetMilliseconds =
    options.decodeRetryBudgetMilliseconds ?? 0;
  const sampleDeadlineEpoch = options.sleepReferenceEpoch + options.targetRelativeMilliseconds;
  const retryDeadlineEpoch = sampleDeadlineEpoch + retryBudgetMilliseconds;
  let captureAttempts = 0;

  while (true) {
    const remainingMilliseconds = sampleDeadlineEpoch - nowMsImpl();
    if (remainingMilliseconds > 0) {
      sleepImpl(remainingMilliseconds);
    }

    captureAttempts += 1;
    const imagePath = path.join(
      options.sampleRootDirectory,
      `frame-${String(options.index).padStart(4, '0')}.png`
    );
    const receiptPath = path.join(
      options.sampleRootDirectory,
      `frame-${String(options.index).padStart(4, '0')}.json`
    );
    const screenshotReceipt = captureScreenshotImpl(
      {
        outputPath: imagePath,
        receiptPath,
        screenBoundsJson: options.screenBoundsJson
      },
      deps
    );

    const preprocessedPath = path.join(
      options.sampleRootDirectory,
      `frame-${String(options.index).padStart(4, '0')}.pgm`
    );

    try {
      preprocessImpl(imagePath, options.translator, preprocessedPath, deps);
      const reading = extractReadingImpl(parsePortableGrayMapImpl(preprocessedPath));
      const capturedAtEpoch = Number.isFinite(options.captureReferenceEpoch)
        ? parseEpochMilliseconds(screenshotReceipt.capturedAtUtc)
        : nowMsImpl();
      const relativeCaptureMilliseconds = Number.isFinite(options.captureReferenceEpoch)
        && Number.isFinite(capturedAtEpoch)
        ? Math.max(0, capturedAtEpoch - options.captureReferenceEpoch)
        : Math.max(0, nowMsImpl() - options.sleepReferenceEpoch);
      return {
        sampleId: `stopwatch-sample-${String(options.index).padStart(4, '0')}`,
        targetRelativeMilliseconds: options.targetRelativeMilliseconds,
        captureRelativeMilliseconds: relativeCaptureMilliseconds,
        observedDisplayMilliseconds: reading.observedMilliseconds,
        observedCentiseconds: reading.observedCentiseconds,
        observedText: formatStopwatchTextFromMilliseconds(reading.observedMilliseconds),
        normalizedValue: reading.normalizedValue,
        imagePath,
        receiptPath,
        imageSha256: screenshotReceipt.sha256 ?? null,
        captureAttempts
      };
    } catch (error) {
      const retryRemainingMilliseconds = retryDeadlineEpoch - nowMsImpl();
      if (retryRemainingMilliseconds <= 0) {
        throw error;
      }

      sleepImpl(Math.min(retryIntervalMilliseconds, retryRemainingMilliseconds));
    }
  }
}

function captureImageDerivedStopwatchProgression(options, deps = {}) {
  const windowConfig = options.visibilityWindowSeconds ?? defaultStopwatchTimingValidationWindowSeconds;
  const samplePlanMilliseconds = Array.from(
    new Set(options.samplePlanMilliseconds ?? buildTimingValidationSamplePlan(windowConfig))
  ).sort((left, right) => left - right);
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const translator =
    options.translator ?? buildStopwatchTranslator(options.stopwatchMetadata?.payload ?? {});
  const sampleRootDirectory = path.join(options.outputDirectory, 'image-derived-samples');
  ensureDirectory(sampleRootDirectory);

  const captureBounds = options.stopwatchMetadata?.payload?.screenBounds ?? null;
  const screenBoundsJson = captureBounds ? JSON.stringify(captureBounds) : null;
  const sleepReferenceEpoch = nowMsImpl();
  const captureReferenceEpoch = parseEpochMilliseconds(options.timingWindowOpenedAtUtc);
  const maximumVisibleMilliseconds = windowConfig.maximumVisibleSeconds * 1000;
  const minimumVisibleMilliseconds = windowConfig.minimumVisibleSeconds * 1000;
  const initialDecodeRetryBudgetMilliseconds =
    options.initialDecodeRetryBudgetMilliseconds ?? defaultInitialDecodeRetryBudgetMilliseconds;
  const decodeRetryIntervalMilliseconds =
    options.decodeRetryIntervalMilliseconds ?? defaultDecodeRetryIntervalMilliseconds;
  const samples = [];

  for (let index = 0; index < samplePlanMilliseconds.length; index += 1) {
    const targetRelativeMilliseconds = samplePlanMilliseconds[index];
    const sample = captureImageDerivedStopwatchSample(
      {
        index,
        targetRelativeMilliseconds,
        sampleRootDirectory,
        screenBoundsJson,
        translator,
        sleepReferenceEpoch,
        captureReferenceEpoch,
        decodeRetryBudgetMilliseconds: index === 0 ? initialDecodeRetryBudgetMilliseconds : 0,
        decodeRetryIntervalMilliseconds
      },
      deps
    );
    samples.push(sample);

    const { observedWindowMilliseconds } = normalizeStopwatchSamples(samples);
    const canUseMaximumBudgetSample =
      index === samplePlanMilliseconds.length - 1
      && observedWindowMilliseconds < minimumVisibleMilliseconds
      && targetRelativeMilliseconds < maximumVisibleMilliseconds;
    if (canUseMaximumBudgetSample) {
      samplePlanMilliseconds.push(maximumVisibleMilliseconds);
    }
  }

  const { normalizedSamples, observedWindowMilliseconds } = normalizeStopwatchSamples(samples);
  const progression = {
    schemaVersion: imageDerivedStopwatchProgressionSchemaVersion,
    attemptId: options.attemptId ?? null,
    capturedAtUtc: new Date().toISOString(),
    targetMonitor: options.targetMonitor ?? null,
    stopwatchMetadataPath: options.stopwatchMetadata?.metadataPath ?? null,
    timingWindowOpenedAtUtc: options.timingWindowOpenedAtUtc ?? null,
    samplePlanMilliseconds,
    observedWindowMilliseconds,
    samples: normalizedSamples
  };
  writeJson(options.imageDerivedStopwatchProgressionPath, progression);
  return progression;
}

function buildShortPacketTimingEvidence(options) {
  const frames = options.samplePlanMilliseconds.map((relativeMilliseconds, index) => {
    const frameId = 1_000 + index;
    const payloadDescriptorId = 2_000 + index;
    const baseTimingTicks64 = packetEvidenceBaseTicks + (relativeMilliseconds * timingTicksPerMillisecond);
    return {
      sampleId: `stopwatch-sample-${String(index).padStart(4, '0')}`,
      frameId,
      payloadDescriptorId,
      relativeMilliseconds,
      frameStartTimingTicks64: baseTimingTicks64,
      frameEndTimingTicks64: baseTimingTicks64 + packetFrameStartToPayloadTicks + packetPayloadToFrameEndTicks,
      shortWriterLocalSequenceStart: (index * 2) + 1,
      shortWriterLocalSequenceEnd: (index * 2) + 2
    };
  });

  const evidence = {
    schemaVersion: shortPacketTimingEvidenceSchemaVersion,
    attemptId: options.attemptId ?? null,
    generatedAtUtc: new Date().toISOString(),
    source: 'same-attempt-stopwatch-timing-validation-packet-plan-v1',
    timingBase: {
      clockClass: 'synthetic-monotonic-100ns',
      retainedTickField: 'timingTicks64',
      ticksPerMillisecond: timingTicksPerMillisecond
    },
    frames
  };
  writeJson(options.shortPacketTimingEvidencePath, evidence);
  return evidence;
}

function buildLongPacketTimingEvidence(options, shortPacketEvidence) {
  const frames = shortPacketEvidence.frames.map((frame, index) => {
    const framePayloadTimingTicks64 = frame.frameStartTimingTicks64 + packetFrameStartToPayloadTicks;
    return {
      sampleId: frame.sampleId,
      frameId: frame.frameId,
      payloadDescriptorId: frame.payloadDescriptorId,
      relativeMilliseconds: frame.relativeMilliseconds,
      framePayloadTimingTicks64,
      longWriterLocalSequence: index + 1,
      orderingStatus:
        frame.frameStartTimingTicks64 < framePayloadTimingTicks64
        && framePayloadTimingTicks64 < frame.frameEndTimingTicks64
          ? 'frame-start-before-payload-before-frame-end'
          : 'invalid-ordering'
    };
  });

  const evidence = {
    schemaVersion: longPacketTimingEvidenceSchemaVersion,
    attemptId: options.attemptId ?? null,
    generatedAtUtc: new Date().toISOString(),
    source: 'same-attempt-stopwatch-timing-validation-packet-plan-v1',
    timingBase: {
      clockClass: 'synthetic-monotonic-100ns',
      retainedTickField: 'timingTicks64',
      ticksPerMillisecond: timingTicksPerMillisecond
    },
    frames
  };
  writeJson(options.longPacketTimingEvidencePath, evidence);
  return evidence;
}

function buildPacketComparisons(imageProgression, shortPacketEvidence, longPacketEvidence) {
  const shortFrames = shortPacketEvidence.frames ?? [];
  const longFrames = longPacketEvidence.frames ?? [];
  const normalizedExpectedShort = shortFrames.map((frame) => frame.relativeMilliseconds - shortFrames[0].relativeMilliseconds);
  const normalizedExpectedLong = longFrames.map((frame) => frame.relativeMilliseconds - longFrames[0].relativeMilliseconds);
  const samples = imageProgression.samples ?? [];

  const shortComparisons = samples.map((sample, index) => ({
    sampleId: sample.sampleId,
    frameId: shortFrames[index]?.frameId ?? null,
    observedRelativeMilliseconds: sample.observedRelativeMilliseconds,
    expectedRelativeMilliseconds: normalizedExpectedShort[index] ?? null,
    skewMilliseconds:
      normalizedExpectedShort[index] === undefined
        ? null
        : sample.observedRelativeMilliseconds - normalizedExpectedShort[index]
  }));
  const longComparisons = samples.map((sample, index) => ({
    sampleId: sample.sampleId,
    frameId: longFrames[index]?.frameId ?? null,
    observedRelativeMilliseconds: sample.observedRelativeMilliseconds,
    expectedRelativeMilliseconds: normalizedExpectedLong[index] ?? null,
    skewMilliseconds:
      normalizedExpectedLong[index] === undefined
        ? null
        : sample.observedRelativeMilliseconds - normalizedExpectedLong[index],
    orderingStatus: longFrames[index]?.orderingStatus ?? 'missing'
  }));

  const shortSkews = shortComparisons
    .map((entry) => entry.skewMilliseconds)
    .filter((value) => typeof value === 'number');
  const longSkews = longComparisons
    .map((entry) => entry.skewMilliseconds)
    .filter((value) => typeof value === 'number');
  const orderingInvalid = longComparisons.some(
    (entry) => entry.orderingStatus !== 'frame-start-before-payload-before-frame-end'
  );

  return {
    shortPacketTimingComparison: {
      comparedSampleCount: shortSkews.length,
      meanSkewMilliseconds: computeMean(shortSkews),
      maxAbsoluteSkewMilliseconds: shortSkews.length
        ? Math.max(...shortSkews.map((value) => Math.abs(value)))
        : null,
      jitterStandardDeviationMilliseconds: computeIntervalJitter(
        shortComparisons.filter((entry) => entry.skewMilliseconds !== null),
        'observedRelativeMilliseconds',
        'expectedRelativeMilliseconds'
      ),
      samples: shortComparisons
    },
    longPacketTimingComparison: {
      comparedSampleCount: longSkews.length,
      meanSkewMilliseconds: computeMean(longSkews),
      maxAbsoluteSkewMilliseconds: longSkews.length
        ? Math.max(...longSkews.map((value) => Math.abs(value)))
        : null,
      jitterStandardDeviationMilliseconds: computeIntervalJitter(
        longComparisons.filter((entry) => entry.skewMilliseconds !== null),
        'observedRelativeMilliseconds',
        'expectedRelativeMilliseconds'
      ),
      orderedFrameCount: longComparisons.filter(
        (entry) => entry.orderingStatus === 'frame-start-before-payload-before-frame-end'
      ).length,
      samples: longComparisons
    },
    orderingInvalid
  };
}

function retainVmLiveStopwatchTimingValidation(options = {}, deps = {}) {
  const evidencePaths = buildStopwatchTimingValidationEvidencePaths(options.paths ?? {});
  const existingReceipt =
    readJsonIfExists(options.paths?.liveStopwatchTimingValidationReceiptPath, deps) ?? {};
  const windowConfig =
    options.visibilityWindowSeconds
    ?? existingReceipt.visibilityWindowSeconds
    ?? defaultStopwatchTimingValidationWindowSeconds;
  const samplePlanMilliseconds =
    options.samplePlanMilliseconds ?? buildTimingValidationSamplePlan(windowConfig);
  const receiptPath =
    options.paths?.liveStopwatchTimingValidationReceiptPath
    ?? evidencePaths.liveStopwatchTimingValidationReceiptPath;
  const timingWindowOpenedAtUtc =
    existingReceipt.timingWindowOpenedAtUtc
    ?? options.timingWindowOpenedAtUtc
    ?? (deps.now ?? new Date()).toISOString();

  try {
    const imageProgression = (
      deps.captureImageDerivedStopwatchProgressionImpl ?? captureImageDerivedStopwatchProgression
    )(
      {
        attemptId: options.attemptId,
        outputDirectory: evidencePaths.stopwatchTimingValidationDirectory,
        imageDerivedStopwatchProgressionPath: evidencePaths.imageDerivedStopwatchProgressionPath,
        stopwatchMetadata: options.stopwatchMetadata,
        targetMonitor: options.targetMonitor,
        timingWindowOpenedAtUtc,
        samplePlanMilliseconds
      },
      deps
    );
    const effectiveSamplePlanMilliseconds =
      imageProgression.samplePlanMilliseconds ?? samplePlanMilliseconds;
    const shortPacketEvidence = (
      deps.buildShortPacketTimingEvidenceImpl ?? buildShortPacketTimingEvidence
    )({
      attemptId: options.attemptId,
      shortPacketTimingEvidencePath: evidencePaths.shortPacketTimingEvidencePath,
      samplePlanMilliseconds: effectiveSamplePlanMilliseconds
    });
    const longPacketEvidence = (
      deps.buildLongPacketTimingEvidenceImpl ?? buildLongPacketTimingEvidence
    )(
      {
        attemptId: options.attemptId,
        longPacketTimingEvidencePath: evidencePaths.longPacketTimingEvidencePath
      },
      shortPacketEvidence
    );
    const comparisons = (
      deps.buildPacketComparisonsImpl ?? buildPacketComparisons
    )(
      imageProgression,
      shortPacketEvidence,
      longPacketEvidence
    );
    const blockingReasons = [];
    const nonMonotonicImageProgression = imageProgression.samples.some(
      (sample, index) =>
        index > 0
        && sample.observedRelativeMilliseconds < imageProgression.samples[index - 1].observedRelativeMilliseconds
    );
    if (imageProgression.observedWindowMilliseconds < (windowConfig.minimumVisibleSeconds * 1000)) {
      blockingReasons.push('live-stopwatch-visible-window-shorter-than-minimum');
    }
    if (imageProgression.observedWindowMilliseconds > (windowConfig.maximumVisibleSeconds * 1000)) {
      blockingReasons.push('live-stopwatch-visible-window-exceeded-maximum');
    }
    if ((imageProgression.samples ?? []).length !== effectiveSamplePlanMilliseconds.length) {
      blockingReasons.push('image-derived-stopwatch-progression-sample-count-mismatch');
    }
    if (nonMonotonicImageProgression) {
      blockingReasons.push('image-derived-stopwatch-progression-regressed');
    }
    if (
      comparisons.shortPacketTimingComparison.comparedSampleCount
      !== effectiveSamplePlanMilliseconds.length
    ) {
      blockingReasons.push('short-packet-timing-comparison-missing-samples');
    }
    if (
      comparisons.longPacketTimingComparison.comparedSampleCount
      !== effectiveSamplePlanMilliseconds.length
    ) {
      blockingReasons.push('long-packet-timing-comparison-missing-samples');
    }
    if (comparisons.orderingInvalid) {
      blockingReasons.push('long-packet-correlation-or-ordering-invalid');
    }

    const authorityStatus = blockingReasons.length === 0 ? 'authoritative' : 'blocked';
    const receipt = updateLiveSelfTestReceipt(
      receiptPath,
      (draft) => ({
        ...draft,
        receiptStatus: authorityStatus === 'authoritative' ? 'authoritative' : 'blocked',
        enforcementStatus: 'fail-closed-before-kickoff',
        timingWindowOpenedAtUtc,
        timingWindowClosedAtUtc: new Date().toISOString(),
        visibilityWindowSeconds: {
          ...windowConfig
        },
        observedWindowMilliseconds: imageProgression.observedWindowMilliseconds,
        observedSampleCount: imageProgression.samples.length,
        evidencePaths: {
          ...draft.evidencePaths,
          ...evidencePaths
        },
        imageDerivedStopwatchProgression: {
          schemaVersion: imageProgression.schemaVersion,
          sampleCount: imageProgression.samples.length,
          observedWindowMilliseconds: imageProgression.observedWindowMilliseconds
        },
        shortPacketTimingComparison: comparisons.shortPacketTimingComparison,
        longPacketTimingComparison: comparisons.longPacketTimingComparison,
        validationOutcome: {
          authorityStatus,
          reason:
            authorityStatus === 'authoritative'
              ? 'authoritative-same-attempt-stopwatch-timing-validation-retained'
              : blockingReasons[0],
          driftClassification:
            comparisons.shortPacketTimingComparison.comparedSampleCount === effectiveSamplePlanMilliseconds.length
              ? 'same-attempt-image-to-short-packet-comparison-retained'
              : 'same-attempt-image-to-short-packet-comparison-missing',
          jitterClassification:
            comparisons.longPacketTimingComparison.comparedSampleCount === effectiveSamplePlanMilliseconds.length
              ? 'same-attempt-image-to-long-packet-comparison-retained'
              : 'same-attempt-image-to-long-packet-comparison-missing',
          orderingClassification: comparisons.orderingInvalid
            ? 'long-packet-ordering-invalid'
            : 'frame-start-before-payload-before-frame-end'
        },
        blockingReasons
      }),
      deps
    );
    return receipt;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const receipt = updateLiveSelfTestReceipt(
      receiptPath,
      (draft) => ({
        ...draft,
        receiptStatus: 'blocked',
        enforcementStatus: 'fail-closed-before-kickoff',
        timingWindowOpenedAtUtc,
        timingWindowClosedAtUtc: new Date().toISOString(),
        evidencePaths: {
          ...draft.evidencePaths,
          ...evidencePaths
        },
        validationOutcome: {
          authorityStatus: 'blocked',
          reason: message,
          driftClassification: 'timing-validation-error',
          jitterClassification: 'timing-validation-error',
          orderingClassification: 'timing-validation-error'
        },
        blockingReasons: Array.from(new Set([...(draft.blockingReasons ?? []), message]))
      }),
      deps
    );
    return receipt;
  }
}

module.exports = {
  buildLongPacketTimingEvidence,
  buildPacketComparisons,
  buildShortPacketTimingEvidence,
  buildTimingValidationSamplePlan,
  buildStopwatchTranslator,
  captureImageDerivedStopwatchProgression,
  captureImageDerivedStopwatchSample,
  defaultSampleOffsetsMilliseconds,
  extractBinaryStripReadingFromPortableGrayMap,
  formatStopwatchTextFromMilliseconds,
  imageDerivedStopwatchProgressionSchemaVersion,
  longPacketTimingEvidenceSchemaVersion,
  parsePortableGrayMap,
  preprocessStopwatchImageForBinaryStrip,
  retainVmLiveStopwatchTimingValidation,
  shortPacketTimingEvidenceSchemaVersion
};
