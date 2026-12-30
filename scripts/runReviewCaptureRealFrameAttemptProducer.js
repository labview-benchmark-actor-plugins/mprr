#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSuccessorShadowDashboardTimepointResolverProfilePath,
  loadSuccessorShadowDashboardTimepointResolverProfile
} = require('./loadSuccessorShadowDashboardTimepointResolverProfile.js');
const {
  materializeSyntheticDataset
} = require('./runReviewCaptureSuccessorShadowDashboardTimepointResolver.js');

const expectedReceiptSchema = 'mprr-review-capture-real-frame-attempt-producer-receipt-v1';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureRealFrameAttemptProducer.js --frame-one <png> --frame-two <png> --output-dir <path> [--profile-path <path>] [--json] [--help]',
    '',
    'Materialize a retained successor-shadow attempt whose frame-payload long packets carry real captured PNG bytes.',
    'The emitted attempt-output directory can be replayed through the dashboard surface via --artifact-root so the',
    'vertical-slider scrubber walks real captured frames instead of the synthetic self-test placeholder.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (value === undefined) {
    throw new Error(`Missing value for ${flag}.`);
  }
  return value;
}

function parseArgs(argv) {
  const parsed = {
    frameOnePath: null,
    frameTwoPath: null,
    outputDir: null,
    profilePath: defaultSuccessorShadowDashboardTimepointResolverProfilePath,
    json: false,
    helpRequested: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--frame-one') {
      parsed.frameOnePath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--frame-two') {
      parsed.frameTwoPath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--output-dir') {
      parsed.outputDir = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--profile-path') {
      parsed.profilePath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    throw new Error(`Unrecognized argument: ${current}`);
  }

  return parsed;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function readFrameImage(label, filePath) {
  if (!filePath) {
    throw new Error(`Missing ${label}; pass --frame-one and --frame-two with real PNG paths.`);
  }
  if (!fs.existsSync(filePath)) {
    throw new Error(`${label} not found at ${filePath}.`);
  }
  const bytes = fs.readFileSync(filePath);
  if (
    bytes.length < 8
    || bytes[0] !== 0x89
    || bytes[1] !== 0x50
    || bytes[2] !== 0x4e
    || bytes[3] !== 0x47
  ) {
    throw new Error(`${label} at ${filePath} is not a PNG (missing PNG signature).`);
  }
  return bytes;
}

function runRealFrameAttemptProducer(parsed) {
  if (!parsed.outputDir) {
    throw new Error('Missing --output-dir.');
  }
  const profile = loadSuccessorShadowDashboardTimepointResolverProfile(parsed.profilePath);
  const frameOneBytes = readFrameImage('--frame-one', parsed.frameOnePath);
  const frameTwoBytes = readFrameImage('--frame-two', parsed.frameTwoPath);
  fs.mkdirSync(parsed.outputDir, { recursive: true });
  const attemptOutputDirectory = materializeSyntheticDataset(parsed.outputDir, profile, {
    frameOneBytes,
    frameTwoBytes
  });

  const frameOneSha256 = sha256(frameOneBytes);
  const frameTwoSha256 = sha256(frameTwoBytes);
  const receipt = {
    schemaVersion: expectedReceiptSchema,
    attemptOutputDirectory,
    readyReceiptPath: path.join(
      attemptOutputDirectory,
      profile.datasetContract.readyReceiptFileName
    ),
    frameOne: {
      sourcePath: parsed.frameOnePath,
      byteCount: frameOneBytes.length,
      sha256: frameOneSha256
    },
    frameTwo: {
      sourcePath: parsed.frameTwoPath,
      byteCount: frameTwoBytes.length,
      sha256: frameTwoSha256
    },
    framesAreDistinct: frameOneSha256 !== frameTwoSha256
  };
  const receiptPath = path.join(parsed.outputDir, 'real-frame-attempt-producer-receipt.json');
  fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  return { ...receipt, receiptPath };
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }
    const receipt = runRealFrameAttemptProducer(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Materialized real-frame successor-shadow attempt at ${receipt.attemptOutputDirectory}\n`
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
  parseArgs,
  runRealFrameAttemptProducer
};
