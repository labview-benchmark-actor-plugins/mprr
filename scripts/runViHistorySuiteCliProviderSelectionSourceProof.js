#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const receiptSchemaVersion = 'vi-history-suite-cli-provider-selection-source-proof-v1';
const defaultSourceRoot = '/mnt/c/home/sveld/code/standards/vi-history-suite';

function getUsage() {
  return [
    'Usage: node scripts/runViHistorySuiteCliProviderSelectionSourceProof.js [--source-root <path>] [--output-path <path>] [--json] [--help]',
    '',
    'Fail-closed source-proof gate for vi-history-suite CLI provider selection (docker vs host).'
  ].join('\n');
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
    sourceRoot: path.resolve(process.env.MPRR_VIHS_SOURCE_ROOT || defaultSourceRoot),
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
    if (current === '--output-path') {
      parsed.outputPath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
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
    const content = normalizeForRegex(fs.readFileSync(filePath, 'utf8'));
    const hasProviderToken =
      /--provider\b/i.test(content)
      || /\bprovider(-|_)?(selection|mode|kind|id)?\b/i.test(content);
    const hasDockerToken = /\bdocker\b/i.test(content);
    const hasHostToken = /\bhost\b/i.test(content);

    if (!(hasProviderToken && hasDockerToken && hasHostToken)) {
      continue;
    }

    const relativePath = path.relative(sourceRoot, filePath).replaceAll(path.sep, '/');
    contractFiles.push(relativePath);

    const isTestPath = /(^|\/)(test|tests|__tests__)\b/i.test(relativePath) || /\.test\./i.test(relativePath);
    if (isTestPath) {
      proofFiles.push(relativePath);
    }
  }

  return {
    scannedFileCount: files.length,
    contractFiles,
    proofFiles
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
    evidence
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
  defaultSourceRoot,
  findProviderSelectionEvidence,
  getUsage,
  parseArgs,
  runViHistorySuiteCliProviderSelectionSourceProof
};

if (require.main === module) {
  process.exitCode = main();
}
