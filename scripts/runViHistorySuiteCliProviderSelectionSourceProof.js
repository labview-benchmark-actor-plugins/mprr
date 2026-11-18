#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { resolveWindowsUserProfile } = require('./resolveWindowsUserProfile.js');

const receiptSchemaVersion = 'vi-history-suite-cli-provider-selection-source-proof-v1';
const sourceRootEnvKey = 'MPRR_VIHS_SOURCE_ROOT';
const localProofReceiptEnvKey = 'MPRR_VIHS_LOCAL_PROVIDER_PROOF_RECEIPT';
const localProofReceiptProfileSegments = [
  'AppData',
  'Local',
  'VI History Suite',
  'acceptance',
  'runtime-provider-cli-proof',
  'latest.json'
];

function getUsage() {
  return [
    'Usage: node scripts/runViHistorySuiteCliProviderSelectionSourceProof.js [--source-root <path>] [--require-local-proof] [--local-proof-receipt <path>] [--output-path <path>] [--json] [--help]',
    '',
    'Fail-closed source-proof gate for vi-history-suite CLI provider selection (docker vs host).',
    `The source root is --source-root, else ${sourceRootEnvKey}; there is no default.`,
    `The local proof receipt is --local-proof-receipt, else ${localProofReceiptEnvKey}, else`,
    `${localProofReceiptProfileSegments.join('/')} under the current Windows user's profile.`
  ].join('\n');
}

function readEnvPath(env, key) {
  const value = env[key];
  return typeof value === 'string' && value.trim().length > 0 ? path.resolve(value.trim()) : null;
}

function requireSourceRoot(sourceRoot) {
  if (sourceRoot) {
    return sourceRoot;
  }

  throw new Error(
    `No vi-history-suite source root: pass --source-root or set ${sourceRootEnvKey}.\n\n${getUsage()}`
  );
}

/**
 * Resolve the default local provider-switch proof receipt path:
 *   1. MPRR_VIHS_LOCAL_PROVIDER_PROOF_RECEIPT when set.
 *   2. Else AppData/Local/VI History Suite/acceptance/runtime-provider-cli-proof/latest.json
 *      under the current Windows user's profile, derived at run time.
 * Throws when neither is available. `flag` names the explicit option in that error.
 */
function resolveDefaultLocalProofReceiptPath(options = {}) {
  const override = readEnvPath(options.env ?? process.env, localProofReceiptEnvKey);
  if (override) {
    return override;
  }

  const resolveWindowsUserProfileImpl =
    options.resolveWindowsUserProfileImpl ?? resolveWindowsUserProfile;
  const { profilePath, failure } = resolveWindowsUserProfileImpl(options);
  if (!profilePath) {
    throw new Error(
      `No local provider-proof receipt path: pass ${options.flag ?? '--local-proof-receipt'} or set ` +
        `${localProofReceiptEnvKey}. mprr could not derive it from the current Windows user's profile` +
        `${failure ? ` (${failure})` : ''}.`
    );
  }

  return path.join(profilePath, ...localProofReceiptProfileSegments);
}

function requireValue(flag, value) {
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
  }
  return value;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    sourceRoot: readEnvPath(process.env, sourceRootEnvKey),
    requireLocalProof: false,
    localProofReceiptPath: readEnvPath(process.env, localProofReceiptEnvKey),
    outputPath: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--source-root') {
      parsed.sourceRoot = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--require-local-proof') {
      parsed.requireLocalProof = true;
      continue;
    }
    if (current === '--local-proof-receipt') {
      parsed.localProofReceiptPath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--output-path') {
      parsed.outputPath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested) {
    parsed.sourceRoot = requireSourceRoot(parsed.sourceRoot);
    if (parsed.requireLocalProof && !parsed.localProofReceiptPath) {
      parsed.localProofReceiptPath = resolveDefaultLocalProofReceiptPath();
    }
  }

  return parsed;
}

function listTextFiles(rootDirectory) {
  const allowedExtensions = new Set(['.ts', '.tsx', '.js', '.cjs', '.mjs', '.json', '.md', '.yml', '.yaml']);
  const ignoredDirectoryNames = new Set(['.git', 'node_modules', 'dist', 'out', '.vscode-test', '.next']);
  const files = [];
  const queue = [rootDirectory];

  while (queue.length > 0) {
    const current = queue.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (!ignoredDirectoryNames.has(entry.name)) {
          queue.push(fullPath);
        }
        continue;
      }
      if (!entry.isFile()) {
        continue;
      }
      if (!allowedExtensions.has(path.extname(entry.name).toLowerCase())) {
        continue;
      }
      files.push(fullPath);
    }
  }

  return files;
}

function normalizeForRegex(value) {
  return String(value ?? '').replace(/\r\n/g, '\n');
}

function findProviderSelectionEvidence(sourceRoot) {
  const files = listTextFiles(sourceRoot);
  const contractFiles = [];
  const proofFiles = [];

  for (const filePath of files) {
    const relativePath = path.relative(sourceRoot, filePath).replaceAll(path.sep, '/');
    const isSourcePath = relativePath.startsWith('src/');
    const isProofPath =
      relativePath.startsWith('tests/unit/') || relativePath.startsWith('tests/integration/');
    if (!isSourcePath && !isProofPath) {
      continue;
    }

    const content = normalizeForRegex(fs.readFileSync(filePath, 'utf8'));
    const hasProviderToken =
      /--provider\b/i.test(content)
      || /\bprovider(-|_)?(selection|mode|kind|id)?\b/i.test(content);
    const hasDockerToken = /\bdocker\b/i.test(content);
    const hasHostToken = /\bhost\b/i.test(content);

    if (!(hasProviderToken && hasDockerToken && hasHostToken)) {
      continue;
    }

    if (isSourcePath) {
      contractFiles.push(relativePath);
    }

    if (isProofPath) {
      proofFiles.push(relativePath);
    }
  }

  return {
    scannedFileCount: files.length,
    contractFiles,
    proofFiles
  };
}

function summarizeLocalProofReceipt(receiptPath) {
  const exists = fs.existsSync(receiptPath);
  if (!exists) {
    return {
      required: true,
      path: receiptPath,
      exists: false,
      status: 'missing'
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
  } catch (error) {
    return {
      required: true,
      path: receiptPath,
      exists: true,
      status: 'invalid-json',
      error: error instanceof Error ? error.message : String(error)
    };
  }

  const hostStatus =
    parsed?.hostProvider?.status
    ?? parsed?.providers?.host?.status
    ?? parsed?.host?.status
    ?? null;
  const dockerStatus =
    parsed?.dockerProvider?.status
    ?? parsed?.providers?.docker?.status
    ?? parsed?.docker?.status
    ?? null;
  const hostPassed = hostStatus === 'passed';
  const dockerPassed = dockerStatus === 'passed';

  return {
    required: true,
    path: receiptPath,
    exists: true,
    status: hostPassed && dockerPassed ? 'passed' : 'incomplete',
    hostStatus,
    dockerStatus
  };
}

function classifySourceProof(parsed, now = new Date()) {
  const sourceRootExists = fs.existsSync(parsed.sourceRoot);
  const sourceRootIsDirectory = sourceRootExists && fs.statSync(parsed.sourceRoot).isDirectory();
  const gitMarkerPath = path.join(parsed.sourceRoot, '.git');
  const sourceRootIsGit = sourceRootIsDirectory && fs.existsSync(gitMarkerPath);

  let classification = 'provider-selection-proven';
  let status = 'passed';
  let evidence = {
    scannedFileCount: 0,
    contractFiles: [],
    proofFiles: []
  };
  let localProof = {
    required: Boolean(parsed.requireLocalProof),
    path: parsed.localProofReceiptPath,
    status: 'not-required'
  };

  if (!sourceRootExists || !sourceRootIsDirectory) {
    classification = 'source-root-missing';
    status = 'failed';
  } else if (!sourceRootIsGit) {
    classification = 'source-root-not-git';
    status = 'failed';
  } else {
    evidence = findProviderSelectionEvidence(parsed.sourceRoot);
    if (evidence.contractFiles.length === 0) {
      classification = 'provider-selection-contract-missing';
      status = 'failed';
    } else if (evidence.proofFiles.length === 0) {
      classification = 'provider-selection-proof-missing';
      status = 'failed';
    } else if (parsed.requireLocalProof) {
      localProof = summarizeLocalProofReceipt(parsed.localProofReceiptPath);
      if (localProof.status === 'missing') {
        classification = 'provider-selection-local-proof-missing';
        status = 'failed';
      } else if (localProof.status === 'invalid-json') {
        classification = 'provider-selection-local-proof-invalid';
        status = 'failed';
      } else if (localProof.status !== 'passed') {
        classification = 'provider-selection-local-proof-incomplete';
        status = 'failed';
      }
    }
  }

  return {
    schemaVersion: receiptSchemaVersion,
    capturedAtUtc: now.toISOString(),
    status,
    classification,
    sourceRoot: parsed.sourceRoot,
    sourceRootExists,
    sourceRootIsDirectory,
    sourceRootIsGit,
    evidence,
    localProof
  };
}

function runViHistorySuiteCliProviderSelectionSourceProof(parsed, deps = {}) {
  const receipt = classifySourceProof(parsed, deps.now ?? new Date());
  if (parsed.outputPath) {
    fs.mkdirSync(path.dirname(parsed.outputPath), { recursive: true });
    fs.writeFileSync(parsed.outputPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  }
  return receipt;
}

function formatSummary(receipt) {
  const detail = [];
  detail.push(`status=${receipt.status}`);
  detail.push(`classification=${receipt.classification}`);
  detail.push(`sourceRoot=${receipt.sourceRoot}`);
  detail.push(`scannedFiles=${receipt.evidence.scannedFileCount}`);
  detail.push(`contractMatches=${receipt.evidence.contractFiles.length}`);
  detail.push(`proofMatches=${receipt.evidence.proofFiles.length}`);
  return detail.join('\n');
}

function main(argv = process.argv.slice(2)) {
  try {
    const parsed = parseArgs(argv);
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      return 0;
    }

    const receipt = runViHistorySuiteCliProviderSelectionSourceProof(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(`${formatSummary(receipt)}\n`);
    }

    return receipt.status === 'passed' ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 1;
  }
}

module.exports = {
  classifySourceProof,
  findProviderSelectionEvidence,
  getUsage,
  localProofReceiptEnvKey,
  localProofReceiptProfileSegments,
  parseArgs,
  readEnvPath,
  resolveDefaultLocalProofReceiptPath,
  runViHistorySuiteCliProviderSelectionSourceProof,
  sourceRootEnvKey
};

if (require.main === module) {
  process.exitCode = main();
}
