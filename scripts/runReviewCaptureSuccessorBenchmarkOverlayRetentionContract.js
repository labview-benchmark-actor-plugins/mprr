#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  loadSuccessorFeedbackBenchmarkOverlayRetentionProfile,
  defaultSuccessorFeedbackBenchmarkOverlayRetentionProfilePath
} = require('./loadSuccessorFeedbackBenchmarkOverlayRetentionProfile.js');

const expectedReceiptSchema =
  'mprr-successor-benchmark-overlay-retention-contract-receipt-v1';
const expectedBenchmarkContractSchema =
  'mprr-successor-benchmark-overlay-contract-v1';
const expectedRetentionContractSchema =
  'mprr-successor-retention-policy-contract-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('successor-benchmark-overlay-retention-contract');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorBenchmarkOverlayRetentionContract.js [--profile-path <path>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the governed successor benchmark-overlay and retention contract.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDir: null,
    profilePath: defaultSuccessorFeedbackBenchmarkOverlayRetentionProfilePath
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

function resolveOutputDirectory(parsed) {
  if (parsed.outputDir) {
    return parsed.outputDir;
  }

  return path.join(
    defaultOutputRoot,
    `successor-benchmark-overlay-retention-contract-${timestampForPath()}`
  );
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildBenchmarkContract(profile) {
  return {
    schemaVersion: expectedBenchmarkContractSchema,
    benchmarkOverlay: profile.benchmarkOverlay,
    invariants: [
      'benchmark overlay authority is limited to Windows host and governed active capture volume',
      'benchmark overlay samples at 1 Hz in the first slice',
      'fresh versus carried-forward state remains explicit'
    ]
  };
}

function buildRetentionContract(profile) {
  return {
    schemaVersion: expectedRetentionContractSchema,
    retentionPolicy: profile.retentionPolicy,
    invariants: [
      'continuous measurement segmentation remains time-based',
      'sealed segments are evicted by storage budget rather than RAM-only drop',
      'retention actions require explicit retained evidence'
    ]
  };
}

function buildContractReceipt(outputDirectory, profile) {
  const benchmarkContractPath = path.join(
    outputDirectory,
    'successor-benchmark-overlay.contract.json'
  );
  const retentionContractPath = path.join(
    outputDirectory,
    'successor-retention-policy.contract.json'
  );
  const retainedProfilePath = path.join(
    outputDirectory,
    'successor-feedback-benchmark-overlay-retention-profile.json'
  );
  const receiptPath = path.join(
    outputDirectory,
    'successor-benchmark-overlay-retention-contract-receipt.json'
  );

  writeJson(benchmarkContractPath, buildBenchmarkContract(profile));
  writeJson(retentionContractPath, buildRetentionContract(profile));
  writeJson(retainedProfilePath, profile);

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-158'],
    governingAdrs: ['ADR-0041'],
    retainedProfilePath,
    contractArtifacts: {
      benchmarkContractPath,
      retentionContractPath
    },
    benchmarkOverlay: {
      sampleCadenceHz: profile.benchmarkOverlay.sampleCadenceHz,
      authoritySources: profile.benchmarkOverlay.authoritySources,
      measuredState: profile.benchmarkOverlay.freshnessSemantics.measuredState,
      propagatedState: profile.benchmarkOverlay.freshnessSemantics.propagatedState
    },
    retentionPolicy: {
      segmentDurationSeconds: profile.retentionPolicy.segmentDurationSeconds,
      evictionMode: profile.retentionPolicy.evictionMode,
      storageBudgetScope: profile.retentionPolicy.storageBudgetScope,
      evictionPolicy: profile.retentionPolicy.evictionPolicy
    }
  };

  writeJson(receiptPath, receipt);
  return receipt;
}

function runSuccessorBenchmarkOverlayRetentionContract(parsed) {
  const profile = loadSuccessorFeedbackBenchmarkOverlayRetentionProfile(parsed.profilePath);
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });
  return buildContractReceipt(outputDirectory, profile);
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));

    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = runSuccessorBenchmarkOverlayRetentionContract(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor benchmark-overlay contract at ${receipt.outputDirectory}\n`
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
  expectedBenchmarkContractSchema,
  expectedRetentionContractSchema,
  runSuccessorBenchmarkOverlayRetentionContract,
  parseArgs
};
