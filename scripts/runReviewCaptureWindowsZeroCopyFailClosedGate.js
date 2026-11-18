#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const shortRing = require('./runReviewCaptureWindowsZeroCopyShortRing.js');
const pressureProfiles = require('./runReviewCaptureWindowsZeroCopyPressureProfiles.js');

const expectedReceiptSchema = 'mprr-windows-zero-copy-fail-closed-gate-receipt-v1';
const defaultProofRoot = shortRing.defaultOutputRoot;
const defaultPressureRoot = pressureProfiles.defaultOutputRoot;
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultGateOutputRoot =
  resolvePortableSelfTestSurfaceRoot('windows-zero-copy-fail-closed-gate');
const defaultMaxAgeHours = 24;

const requiredProofIds = [
  'windows-zero-copy-short-ring-receipt',
  'windows-zero-copy-pressure-receipt-set'
];

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureWindowsZeroCopyFailClosedGate.js [--proof-root <path>] [--pressure-root <path>] [--output-path <path>] [--max-age-hours <n>] [--json] [--help]',
    '',
    'Fail closed when the latest Windows zero-copy proof receipt or pressure receipt set is missing, stale, or non-authoritative.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    proofRoot: defaultProofRoot,
    pressureRoot: defaultPressureRoot,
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
    if (current === '--proof-root') {
      parsed.proofRoot = path.resolve(requireValue('--proof-root'));
      continue;
    }
    if (current === '--pressure-root') {
      parsed.pressureRoot = path.resolve(requireValue('--pressure-root'));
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

  return path.join(defaultGateOutputRoot, `windows-zero-copy-fail-closed-gate-${timestampForPath()}.json`);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function findCandidateFiles(rootDirectory, fileName) {
  if (!rootDirectory || !fs.existsSync(rootDirectory)) {
    return [];
  }

  const matches = [];
  const stack = [rootDirectory];
  while (stack.length > 0) {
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
      if (entry.isFile() && entry.name === fileName) {
        matches.push(absolutePath);
      }
    }
  }

  return matches;
}

function selectLatestFile(rootDirectory, fileName) {
  const candidates = findCandidateFiles(rootDirectory, fileName)
    .map((candidatePath) => ({
      path: candidatePath,
      modifiedAtMs: fs.statSync(candidatePath).mtimeMs
    }))
    .sort((left, right) => right.modifiedAtMs - left.modifiedAtMs);

  return candidates[0]?.path ?? null;
}

function parseGeneratedAtMilliseconds(value) {
  const parsed = Date.parse(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveAgeState(generatedAtUtc, maxAgeHours) {
  const generatedAtMs = parseGeneratedAtMilliseconds(generatedAtUtc);
  const maximumAllowedAgeMilliseconds = maxAgeHours * 60 * 60 * 1000;
  if (generatedAtMs === null) {
    return {
      stale: false,
      evidenceAgeMilliseconds: null,
      maximumAllowedAgeMilliseconds
    };
  }

  const evidenceAgeMilliseconds = Date.now() - generatedAtMs;
  return {
    stale: evidenceAgeMilliseconds > maximumAllowedAgeMilliseconds,
    evidenceAgeMilliseconds,
    maximumAllowedAgeMilliseconds
  };
}

function buildProofResult({
  proofId,
  status,
  blockingReason = null,
  evidencePath = null,
  sourceReceiptPath = null,
  generatedAtUtc = null,
  evidenceAgeMilliseconds = null,
  maximumAllowedAgeMilliseconds = null,
  details = {}
}) {
  return {
    proofId,
    status,
    blockingReason,
    evidencePath,
    sourceReceiptPath,
    generatedAtUtc,
    evidenceAgeMilliseconds,
    maximumAllowedAgeMilliseconds,
    ...details
  };
}

function evaluateShortRingReceipt(receiptPath, maxAgeHours) {
  if (!receiptPath) {
    return buildProofResult({
      proofId: 'windows-zero-copy-short-ring-receipt',
      status: 'missing',
      blockingReason: 'missing-windows-zero-copy-proof-receipt'
    });
  }

  const receipt = readJson(receiptPath);
  const blockingReasons = [];
  const ageState = resolveAgeState(receipt.GeneratedAtUtc, maxAgeHours);
  if (receipt.SchemaVersion !== 'mprr-windows-zero-copy-short-ring-proof-v1') {
    blockingReasons.push('unsupported-windows-zero-copy-proof-schema');
  }
  if (receipt.AuthoritativeOutcome !== 'authoritative') {
    blockingReasons.push('non-authoritative-windows-zero-copy-proof');
  }
  if (ageState.stale) {
    blockingReasons.push('stale-windows-zero-copy-proof');
  }

  const receiptDirectory = path.dirname(receiptPath);
  const requiredRelativePaths = [
    receipt.BlockJournalPath,
    receipt.EventWindowJournalPath,
    receipt.PersistenceJournalPath,
    receipt.ActionLogPath,
    receipt.PersistedRangeIndexPath,
    receipt.RecoveryClassificationPath,
    receipt.SourceShortPacketPath
  ]
    .filter((value) => typeof value === 'string' && value.length > 0);
  const missingArtifacts = requiredRelativePaths.filter(
    (relativePath) => !fs.existsSync(path.join(receiptDirectory, String(relativePath)))
  );
  if (missingArtifacts.length > 0) {
    blockingReasons.push('missing-windows-zero-copy-proof-artifacts');
  }

  const bridge = receipt.DualPacketBridgeSummary ?? {};
  const missingBridgeArtifacts = [
    bridge.ManifestPath,
    bridge.CorrelationReceiptPath,
    bridge.ShortPacketPath,
    bridge.LongPacketPath
  ].filter(
    (relativePath) =>
      typeof relativePath === 'string' &&
      relativePath.length > 0 &&
      !fs.existsSync(path.join(receiptDirectory, relativePath))
  );
  if (String(bridge.AuthoritativeOutcome ?? '') !== 'authoritative') {
    blockingReasons.push('non-authoritative-zero-copy-export-bridge');
  }
  if (missingBridgeArtifacts.length > 0) {
    blockingReasons.push('missing-zero-copy-export-artifacts');
  }

  return buildProofResult({
    proofId: 'windows-zero-copy-short-ring-receipt',
    status: blockingReasons.length === 0 ? 'authoritative' : 'blocked',
    blockingReason: blockingReasons[0] ?? null,
    evidencePath: receiptPath,
    sourceReceiptPath: receiptPath,
    generatedAtUtc: receipt.GeneratedAtUtc ?? null,
    evidenceAgeMilliseconds: ageState.evidenceAgeMilliseconds,
    maximumAllowedAgeMilliseconds: ageState.maximumAllowedAgeMilliseconds,
    details: {
      blockingReasons,
      missingArtifacts,
      missingBridgeArtifacts
    }
  });
}

function evaluatePressureReceiptSet(receiptPath, maxAgeHours) {
  if (!receiptPath) {
    return buildProofResult({
      proofId: 'windows-zero-copy-pressure-receipt-set',
      status: 'missing',
      blockingReason: 'missing-windows-zero-copy-pressure-evidence'
    });
  }

  const receipt = readJson(receiptPath);
  const blockingReasons = [];
  const ageState = resolveAgeState(receipt.generatedAtUtc, maxAgeHours);
  if (receipt.schemaVersion !== pressureProfiles.expectedReceiptSetSchema) {
    blockingReasons.push('unsupported-windows-zero-copy-pressure-schema');
  }
  if (receipt.authoritativeOutcome !== 'authoritative') {
    blockingReasons.push('non-authoritative-windows-zero-copy-pressure-evidence');
  }
  if (ageState.stale) {
    blockingReasons.push('stale-windows-zero-copy-pressure-evidence');
  }

  const profileResults = Array.isArray(receipt.profileResults) ? receipt.profileResults : [];
  const profileResultsByName = new Map(
    profileResults.map((profileResult) => [String(profileResult.profileName), profileResult])
  );
  const missingProfiles = [];
  const failedProfiles = [];
  for (const profileName of pressureProfiles.supportedProfiles) {
    const profileResult = profileResultsByName.get(profileName);
    if (!profileResult) {
      missingProfiles.push(profileName);
      continue;
    }
    if (profileResult.profileOutcome !== 'authoritative') {
      failedProfiles.push(profileName);
    }
  }
  if (missingProfiles.length > 0) {
    blockingReasons.push('missing-windows-zero-copy-pressure-profiles');
  }
  if (failedProfiles.length > 0) {
    blockingReasons.push('failed-windows-zero-copy-pressure-profiles');
  }

  return buildProofResult({
    proofId: 'windows-zero-copy-pressure-receipt-set',
    status: blockingReasons.length === 0 ? 'authoritative' : 'blocked',
    blockingReason: blockingReasons[0] ?? null,
    evidencePath: receiptPath,
    sourceReceiptPath: receiptPath,
    generatedAtUtc: receipt.generatedAtUtc ?? null,
    evidenceAgeMilliseconds: ageState.evidenceAgeMilliseconds,
    maximumAllowedAgeMilliseconds: ageState.maximumAllowedAgeMilliseconds,
    details: {
      blockingReasons,
      missingProfiles,
      failedProfiles
    }
  });
}

function runWindowsZeroCopyFailClosedGate(options) {
  const outputPath = resolveOutputPath(options);
  const shortRingReceiptPath = selectLatestFile(options.proofRoot, 'windows-zero-copy-short-ring-receipt.json');
  const pressureReceiptPath = selectLatestFile(options.pressureRoot, 'windows-zero-copy-pressure-receipt-set.json');

  const requiredProofSet = [
    evaluateShortRingReceipt(shortRingReceiptPath, options.maxAgeHours),
    evaluatePressureReceiptSet(pressureReceiptPath, options.maxAgeHours)
  ];
  const blockingReasons = requiredProofSet
    .flatMap((proof) => (Array.isArray(proof.blockingReasons) ? proof.blockingReasons : []))
    .filter((value, index, values) => values.indexOf(value) === index);
  const gateStatus = blockingReasons.length === 0 ? 'authoritative' : 'blocked';
  const receipt = {
    schemaVersion: expectedReceiptSchema,
    evaluatedAtUtc: new Date().toISOString(),
    proofRoot: options.proofRoot,
    pressureRoot: options.pressureRoot,
    maxAgeHours: options.maxAgeHours,
    gateStatus,
    nextAdvisedAction:
      gateStatus === 'authoritative'
        ? 'allow-downstream-promotion'
        : 'rerun-windows-zero-copy-proof-and-pressure-profiles',
    blockingReasons,
    requiredProofIds,
    requiredProofSet,
    outputPath
  };
  writeJson(outputPath, receipt);
  return receipt;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ?? parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const receipt = (deps.runWindowsZeroCopyFailClosedGateImpl ?? runWindowsZeroCopyFailClosedGate)(parsed);
  if (parsed.json) {
    (deps.stdout ?? process.stdout).write(`${JSON.stringify(receipt, null, 2)}\n`);
  } else {
    (deps.stdout ?? process.stdout).write(
      `[mprr-windows-zero-copy-fail-closed-gate] retained ${receipt.outputPath} with status ${receipt.gateStatus}.\n`
    );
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
  defaultPressureRoot,
  defaultProofRoot,
  expectedReceiptSchema,
  getUsage,
  main,
  parseArgs,
  requiredProofIds,
  runWindowsZeroCopyFailClosedGate
};
