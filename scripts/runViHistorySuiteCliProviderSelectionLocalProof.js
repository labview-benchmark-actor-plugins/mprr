#!/usr/bin/env node

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  localProofReceiptEnvKey,
  localProofReceiptProfileSegments,
  readEnvPath,
  resolveDefaultLocalProofReceiptPath,
  sourceRootEnvKey
} = require('./runViHistorySuiteCliProviderSelectionSourceProof.js');

const receiptSchemaVersion = 'vi-history-suite-runtime-provider-cli-local-proof-v1';

function getUsage() {
  return [
    'Usage: node scripts/runViHistorySuiteCliProviderSelectionLocalProof.js [--source-root <path>] [--output-path <path>] [--settings-file <path>] [--skip-compile] [--skip-npm-ci] [--json] [--help]',
    '',
    'Retain one local host+docker provider-switch proof receipt by executing the vi-history-suite runtime-settings CLI.',
    `The source root is --source-root, else ${sourceRootEnvKey}; there is no default.`,
    `The receipt is written to --output-path, else ${localProofReceiptEnvKey}, else`,
    `${localProofReceiptProfileSegments.join('/')} under the current Windows user's profile.`
  ].join('\n');
}

function requireSourceRoot(sourceRoot) {
  if (sourceRoot) {
    return sourceRoot;
  }

  throw new Error(
    `No vi-history-suite source root: pass --source-root or set ${sourceRootEnvKey}.\n\n${getUsage()}`
  );
}

function resolveOutputPath(parsed, deps = {}) {
  return (
    parsed.outputPath ??
    resolveDefaultLocalProofReceiptPath({
      flag: '--output-path',
      resolveWindowsUserProfileImpl: deps.resolveWindowsUserProfileImpl
    })
  );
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
    outputPath: readEnvPath(process.env, localProofReceiptEnvKey),
    settingsFilePath: null,
    skipCompile: false,
    skipNpmCi: false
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
    if (current === '--settings-file') {
      parsed.settingsFilePath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--skip-compile') {
      parsed.skipCompile = true;
      continue;
    }
    if (current === '--skip-npm-ci') {
      parsed.skipNpmCi = true;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested) {
    parsed.sourceRoot = requireSourceRoot(parsed.sourceRoot);
  }

  return parsed;
}

function runCommand(cwd, command, args, spawnSyncImpl = spawnSync) {
  const result = spawnSyncImpl(command, args, {
    cwd,
    encoding: 'utf8',
    shell: false
  });
  return {
    command,
    args,
    cwd,
    status: result.status ?? 1,
    stdout: String(result.stdout ?? ''),
    stderr: String(result.stderr ?? '')
  };
}

function parseKeyValueLines(value) {
  const result = {};
  for (const line of String(value ?? '').split(/\r?\n/)) {
    const match = /^([A-Za-z0-9._-]+)=(.*)$/.exec(line.trim());
    if (!match) {
      continue;
    }
    result[match[1]] = match[2];
  }
  return result;
}

function evaluateProviderRun(provider, updateCommand, validateCommand) {
  const validateFacts = parseKeyValueLines(validateCommand.stdout);
  const persistedProvider = validateFacts['viHistorySuite.runtimeProvider'] ?? null;
  const runtimeValidationOutcome = validateFacts.runtimeValidationOutcome ?? null;
  const runtimeProvider = validateFacts.runtimeProvider ?? null;
  const runtimeEngine = validateFacts.runtimeEngine ?? null;
  const runtimeBlockedReason = validateFacts.runtimeBlockedReason ?? null;

  const checks = {
    updateExitZero: updateCommand.status === 0,
    validateExitZero: validateCommand.status === 0,
    providerPersisted: persistedProvider === provider,
    validateOutcomePresent: runtimeValidationOutcome === 'ready' || runtimeValidationOutcome === 'blocked'
  };
  const failedChecks = Object.entries(checks)
    .filter(([, passed]) => !passed)
    .map(([name]) => name);

  return {
    provider,
    status: failedChecks.length === 0 ? 'passed' : 'failed',
    failedChecks,
    persistedProvider,
    runtimeValidationOutcome,
    runtimeProvider,
    runtimeEngine,
    runtimeBlockedReason,
    commands: {
      update: updateCommand,
      validate: validateCommand
    }
  };
}

function assertGitWorkingTree(sourceRoot) {
  const gitPath = path.join(sourceRoot, '.git');
  if (!fs.existsSync(sourceRoot) || !fs.statSync(sourceRoot).isDirectory()) {
    throw new Error(`Source root does not exist or is not a directory: ${sourceRoot}`);
  }
  if (!fs.existsSync(gitPath)) {
    throw new Error(`Source root is not a git working tree: ${sourceRoot}`);
  }
}

function buildLocalProofReceipt(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const runCommandImpl = deps.runCommandImpl ?? runCommand;

  assertGitWorkingTree(parsed.sourceRoot);

  const nodeModulesPath = path.join(parsed.sourceRoot, 'node_modules');
  const commandLog = [];

  if (!parsed.skipNpmCi && !fs.existsSync(nodeModulesPath)) {
    const installCommand = runCommandImpl(parsed.sourceRoot, 'npm', ['ci', '--prefer-offline', '--silent']);
    commandLog.push(installCommand);
    if (installCommand.status !== 0) {
      return {
        schemaVersion: receiptSchemaVersion,
        capturedAtUtc: now.toISOString(),
        status: 'failed',
        classification: 'npm-ci-failed',
        sourceRoot: parsed.sourceRoot,
        commandLog
      };
    }
  }

  if (!parsed.skipCompile) {
    const compileCommand = runCommandImpl(parsed.sourceRoot, 'npm', ['run', 'compile', '--silent']);
    commandLog.push(compileCommand);
    if (compileCommand.status !== 0) {
      return {
        schemaVersion: receiptSchemaVersion,
        capturedAtUtc: now.toISOString(),
        status: 'failed',
        classification: 'compile-failed',
        sourceRoot: parsed.sourceRoot,
        commandLog
      };
    }
  }

  const settingsFilePath =
    parsed.settingsFilePath
    ?? path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-runtime-settings-proof-')), 'settings.json');
  fs.mkdirSync(path.dirname(settingsFilePath), { recursive: true });
  if (!fs.existsSync(settingsFilePath)) {
    fs.writeFileSync(settingsFilePath, '{}\n', 'utf8');
  }

  const cliEntrypoint = path.join(parsed.sourceRoot, 'out', 'tooling', 'localRuntimeSettingsCli.js');
  if (!fs.existsSync(cliEntrypoint)) {
    return {
      schemaVersion: receiptSchemaVersion,
      capturedAtUtc: now.toISOString(),
      status: 'failed',
      classification: 'cli-entrypoint-missing',
      sourceRoot: parsed.sourceRoot,
      settingsFilePath,
      cliEntrypoint,
      commandLog
    };
  }

  const hostUpdate = runCommandImpl(parsed.sourceRoot, 'node', [
    cliEntrypoint,
    '--provider',
    'host',
    '--labview-version',
    '2026',
    '--labview-bitness',
    'x64',
    '--settings-file',
    settingsFilePath
  ]);
  const hostValidate = runCommandImpl(parsed.sourceRoot, 'node', [
    cliEntrypoint,
    '--validate',
    '--settings-file',
    settingsFilePath
  ]);
  commandLog.push(hostUpdate, hostValidate);

  const dockerUpdate = runCommandImpl(parsed.sourceRoot, 'node', [
    cliEntrypoint,
    '--provider',
    'docker',
    '--labview-version',
    '2026',
    '--labview-bitness',
    'x64',
    '--settings-file',
    settingsFilePath
  ]);
  const dockerValidate = runCommandImpl(parsed.sourceRoot, 'node', [
    cliEntrypoint,
    '--validate',
    '--settings-file',
    settingsFilePath
  ]);
  commandLog.push(dockerUpdate, dockerValidate);

  const hostProvider = evaluateProviderRun('host', hostUpdate, hostValidate);
  const dockerProvider = evaluateProviderRun('docker', dockerUpdate, dockerValidate);
  const status =
    hostProvider.status === 'passed' && dockerProvider.status === 'passed' ? 'passed' : 'failed';

  return {
    schemaVersion: receiptSchemaVersion,
    capturedAtUtc: now.toISOString(),
    status,
    classification: status === 'passed' ? 'host-and-docker-provider-switch-proven' : 'provider-switch-check-failed',
    sourceRoot: parsed.sourceRoot,
    settingsFilePath,
    cliEntrypoint,
    hostProvider,
    dockerProvider,
    commandLog
  };
}

function runViHistorySuiteCliProviderSelectionLocalProof(parsed, deps = {}) {
  // Resolve the receipt path first, so a host without one fails closed before any command runs.
  const outputPath = resolveOutputPath(parsed, deps);
  const receipt = buildLocalProofReceipt(parsed, deps);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  return receipt;
}

function formatSummary(receipt, outputPath) {
  return [
    `status=${receipt.status}`,
    `classification=${receipt.classification}`,
    `sourceRoot=${receipt.sourceRoot}`,
    `hostStatus=${receipt.hostProvider?.status ?? '<none>'}`,
    `dockerStatus=${receipt.dockerProvider?.status ?? '<none>'}`,
    `outputPath=${outputPath}`
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  try {
    const parsed = parseArgs(argv);
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      return 0;
    }

    const outputPath = resolveOutputPath(parsed);
    const receipt = runViHistorySuiteCliProviderSelectionLocalProof({ ...parsed, outputPath });
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(`${formatSummary(receipt, outputPath)}\n`);
    }
    return receipt.status === 'passed' ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 1;
  }
}

module.exports = {
  buildLocalProofReceipt,
  evaluateProviderRun,
  getUsage,
  parseArgs,
  parseKeyValueLines,
  resolveOutputPath,
  runViHistorySuiteCliProviderSelectionLocalProof
};

if (require.main === module) {
  process.exitCode = main();
}
