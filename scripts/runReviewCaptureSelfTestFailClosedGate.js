#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const stressProfilesModulePath = path.join(repoRoot, 'scripts', 'runReviewCaptureSelfTestStressProfiles.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const stressProfiles = require(stressProfilesModulePath);

const expectedReceiptSchema = 'mprr-self-test-fail-closed-gate-receipt-v1';
const defaultStressEvidenceRoot = stressProfiles.defaultStressProfileRoot;
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultGateOutputRoot = resolvePortableSelfTestSurfaceRoot('fail-closed-gate');
const defaultMaxAgeHours = 24;

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSelfTestFailClosedGate.js [--stress-receipt-path <path>] [--stress-evidence-root <path>] [--output-path <path>] [--max-age-hours <n>] [--json] [--help]',
    '',
    'Fail closed when the latest governed MPRR self-test stress evidence is missing, stale, or non-authoritative.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    stressReceiptPath: null,
    stressEvidenceRoot: defaultStressEvidenceRoot,
    outputPath: null,
    maxAgeHours: defaultMaxAgeHours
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
    if (current === '--stress-receipt-path') {
      parsed.stressReceiptPath = path.resolve(requireValue('--stress-receipt-path'));
      continue;
    }
    if (current === '--stress-evidence-root') {
      parsed.stressEvidenceRoot = path.resolve(requireValue('--stress-evidence-root'));
      continue;
    }
    if (current === '--output-path') {
      parsed.outputPath = path.resolve(requireValue('--output-path'));
      continue;
    }
    if (current === '--max-age-hours') {
      const parsedHours = Number(requireValue('--max-age-hours'));
      if (!Number.isFinite(parsedHours) || parsedHours <= 0) {
        throw new Error(`Unsupported --max-age-hours value: ${parsedHours}.\n\n${getUsage()}`);
      }
      parsed.maxAgeHours = parsedHours;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function resolveOutputPath(parsed) {
  if (parsed.outputPath) {
    return parsed.outputPath;
  }

  return path.join(defaultGateOutputRoot, `self-test-fail-closed-gate-${timestampForPath()}.json`);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function findCandidateStressReceipts(rootDirectory) {
  if (!fs.existsSync(rootDirectory)) {
    return [];
  }

  const matches = [];
  const stack = [rootDirectory];
  while (stack.length) {
    const current = stack.pop();
    if (!current) {
      continue;
    }

    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const absolutePath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(absolutePath);
        continue;
      }
      if (entry.isFile() && entry.name === 'self-test-stress-profiles-receipt.json') {
        matches.push(absolutePath);
      }
    }
  }

  return matches;
}

function selectLatestStressReceiptPath(parsed) {
  if (parsed.stressReceiptPath) {
    return parsed.stressReceiptPath;
  }

  const candidates = findCandidateStressReceipts(parsed.stressEvidenceRoot)
    .map((candidatePath) => ({
      path: candidatePath,
      modifiedAtMs: fs.statSync(candidatePath).mtimeMs
    }))
    .sort((left, right) => right.modifiedAtMs - left.modifiedAtMs);

  return candidates[0]?.path ?? null;
}

function evaluateStressReceipt(stressReceipt, stressReceiptPath, maxAgeHours) {
  const blockingReasons = [];
  const missingProfiles = [];
  const failedProfiles = [];

  if (stressReceipt.schemaVersion !== stressProfiles.expectedReceiptSchema) {
    blockingReasons.push('unsupported-self-test-receipt-schema');
  }

  if (stressReceipt.authoritativeOutcome !== 'authoritative') {
    blockingReasons.push('non-authoritative-self-test-evidence');
  }

  const generatedAtUtc = stressReceipt.generatedAtUtc ? new Date(stressReceipt.generatedAtUtc) : null;
  if (!generatedAtUtc || Number.isNaN(generatedAtUtc.getTime())) {
    blockingReasons.push('missing-generated-at-utc');
  }

  const maximumAllowedAgeMilliseconds = maxAgeHours * 60 * 60 * 1000;
  const evidenceAgeMilliseconds = generatedAtUtc ? Date.now() - generatedAtUtc.getTime() : null;
  if (evidenceAgeMilliseconds !== null && evidenceAgeMilliseconds > maximumAllowedAgeMilliseconds) {
    blockingReasons.push('stale-self-test-evidence');
  }

  const profileResults = Array.isArray(stressReceipt.profileResults)
    ? stressReceipt.profileResults
    : [];
  const profileResultsByName = new Map(
    profileResults.map((profileResult) => [String(profileResult.profile), profileResult])
  );
  for (const profileName of stressProfiles.supportedProfiles) {
    const profileResult = profileResultsByName.get(profileName);
    if (!profileResult) {
      missingProfiles.push(profileName);
      continue;
    }
    if (!profileResult.profileExpectationSatisfied) {
      failedProfiles.push(profileName);
    }
  }

  if (missingProfiles.length > 0) {
    blockingReasons.push('missing-required-self-test-profiles');
  }
  if (failedProfiles.length > 0) {
    blockingReasons.push('failed-self-test-profiles');
  }

  const gateStatus = blockingReasons.length === 0 ? 'authoritative' : 'blocked';
  return {
    gateStatus,
    nextAdvisedAction:
      gateStatus === 'authoritative'
        ? 'allow-downstream-promotion'
        : 'rerun-review-capture-self-test-stress-profiles',
    blockingReasons,
    evaluatedStressReceiptPath: stressReceiptPath,
    evidenceAgeMilliseconds,
    maximumAllowedAgeMilliseconds,
    missingProfiles,
    failedProfiles,
    executedProfileCount: Number(stressReceipt.executedProfileCount ?? profileResults.length),
    profilesExecuted: Array.isArray(stressReceipt.profilesExecuted)
      ? stressReceipt.profilesExecuted
      : profileResults.map((profileResult) => profileResult.profile)
  };
}

function runFailClosedGate(options) {
  const outputPath = resolveOutputPath(options);
  const stressReceiptPath = selectLatestStressReceiptPath(options);

  let evaluation;
  if (!stressReceiptPath) {
    evaluation = {
      gateStatus: 'blocked',
      nextAdvisedAction: 'rerun-review-capture-self-test-stress-profiles',
      blockingReasons: ['missing-self-test-evidence'],
      evaluatedStressReceiptPath: null,
      evidenceAgeMilliseconds: null,
      maximumAllowedAgeMilliseconds: options.maxAgeHours * 60 * 60 * 1000,
      missingProfiles: [...stressProfiles.supportedProfiles],
      failedProfiles: [],
      executedProfileCount: 0,
      profilesExecuted: []
    };
  } else {
    evaluation = evaluateStressReceipt(readJson(stressReceiptPath), stressReceiptPath, options.maxAgeHours);
  }

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    evaluatedAtUtc: new Date().toISOString(),
    stressEvidenceRoot: options.stressEvidenceRoot,
    maxAgeHours: options.maxAgeHours,
    ...evaluation
  };
  writeJson(outputPath, receipt);
  receipt.outputPath = outputPath;
  return receipt;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ?? parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const receipt = (deps.runFailClosedGateImpl ?? runFailClosedGate)(parsed);
  if (parsed.json) {
    (deps.stdout ?? process.stdout).write(`${JSON.stringify(receipt, null, 2)}\n`);
  } else {
    (deps.stdout ?? process.stdout).write(
      `[mprr-self-test-fail-closed-gate] retained ${receipt.outputPath} with status ${receipt.gateStatus}.\n`
    );
  }

  if (receipt.gateStatus !== 'authoritative') {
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
  defaultGateOutputRoot,
  defaultMaxAgeHours,
  defaultStressEvidenceRoot,
  evaluateStressReceipt,
  expectedReceiptSchema,
  findCandidateStressReceipts,
  getUsage,
  main,
  parseArgs,
  resolveOutputPath,
  runFailClosedGate,
  selectLatestStressReceiptPath
};
