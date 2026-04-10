#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { probeReviewCaptureRuntime } = require('./probeReviewCaptureRuntime.js');

const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const defaultMinimumSsim = 0.98;
const defaultMaxCandidateFrames = 5;

function getUsage() {
  return [
    'Usage: node scripts/verifyReviewCaptureIndependentWitness.js --witness-receipt-path <path> --candidate-frame <path> [--candidate-frame <path> ...] [--minimum-ssim <n>] [--json] [--help]',
    '',
    'Compare one independent host-side screenshot witness against one or more candidate review-capture frames and classify witness authority.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    witnessReceiptPath: null,
    candidateFramePaths: [],
    minimumSsim: defaultMinimumSsim
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requireValue = (flag) => {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
      }
      index += 1;
      return value;
    };

    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--witness-receipt-path') {
      parsed.witnessReceiptPath = path.resolve(requireValue('--witness-receipt-path'));
      continue;
    }
    if (current === '--candidate-frame') {
      parsed.candidateFramePaths.push(path.resolve(requireValue('--candidate-frame')));
      continue;
    }
    if (current === '--minimum-ssim') {
      parsed.minimumSsim = Number.parseFloat(requireValue('--minimum-ssim'));
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested) {
    if (!parsed.witnessReceiptPath) {
      throw new Error(`--witness-receipt-path is required.\n\n${getUsage()}`);
    }
    if (parsed.candidateFramePaths.length === 0) {
      throw new Error(`At least one --candidate-frame is required.\n\n${getUsage()}`);
    }
    if (!Number.isFinite(parsed.minimumSsim) || parsed.minimumSsim <= 0 || parsed.minimumSsim > 1) {
      throw new Error(`Unsupported --minimum-ssim value: ${String(parsed.minimumSsim)}.`);
    }
  }

  return parsed;
}

function readPngGeometry(filePath, readFileImpl = fs.readFileSync) {
  const buffer = readFileImpl(filePath);
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) {
    throw new Error(`PNG payload is too small to read geometry from ${filePath}.`);
  }
  if (!buffer.subarray(0, pngSignature.length).equals(pngSignature)) {
    throw new Error(`File is not a PNG: ${filePath}.`);
  }
  return {
    widthPixels: buffer.readUInt32BE(16),
    heightPixels: buffer.readUInt32BE(20)
  };
}

function parseSsimAllMetric(text) {
  const matches = Array.from(text.matchAll(/All:([0-9.]+)/g));
  if (matches.length === 0) {
    throw new Error('ffmpeg ssim output did not contain one All metric.');
  }
  return Number.parseFloat(matches.at(-1)[1]);
}

function compareImagesWithFfmpeg(options, deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const ffmpegPath = options.ffmpegPath ?? (deps.probeRuntimeImpl ?? probeReviewCaptureRuntime)().linuxFfmpeg.path;

  const result = spawnImpl(
    ffmpegPath,
    [
      '-v',
      'info',
      '-i',
      options.referenceImagePath,
      '-i',
      options.candidateImagePath,
      '-lavfi',
      'ssim',
      '-f',
      'null',
      '-'
    ],
    {
      cwd: options.cwd ?? process.cwd(),
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'ffmpeg image comparison failed.');
  }

  const combined = `${String(result.stdout ?? '')}\n${String(result.stderr ?? '')}`;
  return {
    ssimAll: parseSsimAllMetric(combined)
  };
}

function buildComparisonFailure(options) {
  return {
    authorityStatus: 'non-authoritative',
    reason: options.reason,
    minimumSsim: options.minimumSsim,
    witnessImagePath: options.witnessImagePath,
    witnessGeometry: options.witnessGeometry,
    comparedFrameCount: options.comparedFrameCount ?? 0,
    geometryMatchedFrameCount: options.geometryMatchedFrameCount ?? 0,
    candidateComparisons: options.candidateComparisons ?? [],
    bestCandidate: options.bestCandidate ?? null
  };
}

function verifyReviewCaptureIndependentWitness(options, deps = {}) {
  const existsImpl = deps.existsImpl ?? fs.existsSync;
  const readPngGeometryImpl = deps.readPngGeometryImpl ?? readPngGeometry;
  const compareImagesImpl = deps.compareImagesImpl ?? compareImagesWithFfmpeg;
  const minimumSsim = options.minimumSsim ?? defaultMinimumSsim;
  const witness = options.witness;

  if (!witness?.outputPath || !existsImpl(witness.outputPath)) {
    return buildComparisonFailure({
      reason: 'witness-image-missing',
      minimumSsim,
      witnessImagePath: witness?.outputPath ?? null,
      witnessGeometry: null
    });
  }

  const witnessGeometry = {
    widthPixels: witness.screenBounds?.width ?? null,
    heightPixels: witness.screenBounds?.height ?? null
  };

  if (!Number.isFinite(witnessGeometry.widthPixels) || !Number.isFinite(witnessGeometry.heightPixels)) {
    return buildComparisonFailure({
      reason: 'witness-geometry-missing',
      minimumSsim,
      witnessImagePath: witness.outputPath,
      witnessGeometry
    });
  }

  const candidateFramePaths = (options.candidateFramePaths ?? []).filter((candidatePath) => existsImpl(candidatePath));
  if (candidateFramePaths.length === 0) {
    return buildComparisonFailure({
      reason: 'candidate-frames-missing',
      minimumSsim,
      witnessImagePath: witness.outputPath,
      witnessGeometry
    });
  }

  const candidateComparisons = [];
  for (const candidateFramePath of candidateFramePaths) {
    const frameGeometry = readPngGeometryImpl(candidateFramePath);
    if (
      frameGeometry.widthPixels !== witnessGeometry.widthPixels ||
      frameGeometry.heightPixels !== witnessGeometry.heightPixels
    ) {
      candidateComparisons.push({
        candidateFramePath,
        frameGeometry,
        geometryMatched: false,
        ssimAll: null,
        reason: `geometry-mismatch:${witnessGeometry.widthPixels}x${witnessGeometry.heightPixels}!=${frameGeometry.widthPixels}x${frameGeometry.heightPixels}`
      });
      continue;
    }

    try {
      const comparison = compareImagesImpl(
        {
          ffmpegPath: options.ffmpegPath,
          referenceImagePath: witness.outputPath,
          candidateImagePath: candidateFramePath,
          cwd: options.cwd
        },
        deps
      );
      candidateComparisons.push({
        candidateFramePath,
        frameGeometry,
        geometryMatched: true,
        ssimAll: comparison.ssimAll,
        reason: comparison.ssimAll >= minimumSsim ? 'ssim-met-threshold' : 'ssim-below-threshold'
      });
    } catch (error) {
      candidateComparisons.push({
        candidateFramePath,
        frameGeometry,
        geometryMatched: true,
        ssimAll: null,
        reason: `comparison-error:${error instanceof Error ? error.message : String(error)}`
      });
    }
  }

  const bestCandidate =
    candidateComparisons
      .filter((entry) => entry.geometryMatched && Number.isFinite(entry.ssimAll))
      .sort((left, right) => right.ssimAll - left.ssimAll)[0] ??
    candidateComparisons[0] ??
    null;

  const geometryMatchedFrameCount = candidateComparisons.filter((entry) => entry.geometryMatched).length;
  if (!bestCandidate || !bestCandidate.geometryMatched || !Number.isFinite(bestCandidate.ssimAll)) {
    return buildComparisonFailure({
      reason: bestCandidate?.reason ?? 'no-geometry-matched-frame',
      minimumSsim,
      witnessImagePath: witness.outputPath,
      witnessGeometry,
      comparedFrameCount: candidateComparisons.length,
      geometryMatchedFrameCount,
      candidateComparisons,
      bestCandidate
    });
  }

  if (bestCandidate.ssimAll < minimumSsim) {
    return buildComparisonFailure({
      reason: `ssim-below-threshold:${bestCandidate.ssimAll.toFixed(6)}<${minimumSsim.toFixed(6)}`,
      minimumSsim,
      witnessImagePath: witness.outputPath,
      witnessGeometry,
      comparedFrameCount: candidateComparisons.length,
      geometryMatchedFrameCount,
      candidateComparisons,
      bestCandidate
    });
  }

  return {
    schemaVersion: 'review-capture-independent-witness-comparison-v1',
    authorityStatus: 'authoritative',
    reason: 'best-candidate-met-ssim-threshold',
    minimumSsim,
    witnessImagePath: witness.outputPath,
    witnessGeometry,
    comparedFrameCount: candidateComparisons.length,
    geometryMatchedFrameCount,
    candidateComparisons,
    bestCandidate
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;

  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const witness = JSON.parse(fs.readFileSync(parsed.witnessReceiptPath, 'utf8'));
  const result = verifyReviewCaptureIndependentWitness(
    {
      witness,
      candidateFramePaths: parsed.candidateFramePaths,
      minimumSsim: parsed.minimumSsim
    },
    deps
  );

  if (parsed.json) {
    stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[review-capture-independent-witness] ${result.authorityStatus} best=${result.bestCandidate?.candidateFramePath ?? 'none'} reason=${result.reason}\n`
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
  compareImagesWithFfmpeg,
  defaultMaxCandidateFrames,
  defaultMinimumSsim,
  getUsage,
  main,
  parseArgs,
  parseSsimAllMetric,
  readPngGeometry,
  verifyReviewCaptureIndependentWitness
};
