#!/usr/bin/env node

const path = require('node:path');

const {
  loadSuccessorFixtureShadowContractProfile,
  defaultSuccessorFixtureShadowContractProfilePath
} = require('./loadSuccessorFixtureShadowContractProfile.js');
const {
  expectedShadowActivationContractSchema,
  expectedAuthorityFloorContractSchema,
  expectedAttemptRootBoundaryContractSchema,
  expectedShadowContractReceiptSchema,
  initializeVmSuccessorShadowContract
} = require('./vmSuccessorShadowState.js');

const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot('successor-fixture-shadow-contract');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorFixtureShadowContract.js [--profile-path <path>] [--attempt-root <path>] [--output-root <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Retain the explicit-opt-in successor shadow contract beneath one real-attempt-root-shaped boundary for the public VM guest-ready-from-zero lane.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorFixtureShadowContractProfilePath,
    attemptRoot: null,
    outputRoot: null,
    attemptId: null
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
    if (current === '--attempt-root') {
      parsed.attemptRoot = path.resolve(requireValue('--attempt-root'));
      continue;
    }
    if (current === '--output-root') {
      parsed.outputRoot = path.resolve(requireValue('--output-root'));
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue('--attempt-id');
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

  return `${profile.fixtureLaneBoundary.laneId}-shadow-contract-${timestampForPath(date)}`;
}

function resolveAttemptRoot(parsed, attemptId) {
  if (parsed.attemptRoot) {
    return parsed.attemptRoot;
  }

  return path.join(parsed.outputRoot ?? defaultOutputRoot, attemptId);
}

function runSuccessorFixtureShadowContract(parsed) {
  const profile = loadSuccessorFixtureShadowContractProfile(parsed.profilePath);
  const attemptId = resolveAttemptId(parsed, profile);
  const attemptRoot = resolveAttemptRoot(parsed, attemptId);
  const contract = initializeVmSuccessorShadowContract(profile, {
    attemptId,
    attemptRoot
  });
  return contract.receipt;
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = runSuccessorFixtureShadowContract(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor fixture shadow contract at ${receipt.shadowDirectory}\n`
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
  expectedShadowActivationContractSchema,
  expectedAuthorityFloorContractSchema,
  expectedAttemptRootBoundaryContractSchema,
  expectedShadowContractReceiptSchema,
  runSuccessorFixtureShadowContract,
  parseArgs
};
