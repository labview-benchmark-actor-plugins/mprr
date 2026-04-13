#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  buildVmOperatorControlPaths,
  readJsonIfExists,
  terminalControlSessionStates,
  writeOperatorControlRequest
} = require('./vmOperatorControlState.js');

const validRequestTypes = new Set(['start', 'stop', 'abort']);

function usage() {
  return [
    'Usage:',
    '  node scripts/requestVmAttemptOperatorControlAction.js --request-type <start|stop|abort> (--output-directory <path> | --state-path <path>) [--source-control-id <id>] [--detail <text>] [--wait-for-prompt-eligible] [--wait-timeout-ms <integer>] [--poll-interval-ms <integer>] [--json]',
    '',
    'Retain one governed operator-control request file for the existing attempt-scoped VM operator-control session.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.\n\n${usage()}`);
  }

  return value;
}

function parseInteger(flag, value, minimum = 1) {
  const numeric = Number.parseInt(requireValue(flag, value), 10);
  if (!Number.isInteger(numeric) || numeric < minimum) {
    throw new Error(`${flag} requires one integer >= ${minimum}.\n\n${usage()}`);
  }

  return numeric;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    requestType: null,
    outputDirectory: null,
    statePath: null,
    sourceControlId: null,
    detail: null,
    waitForPromptEligible: false,
    waitTimeoutMs: 30000,
    pollIntervalMs: 250
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (argument === '--json') {
      parsed.json = true;
      continue;
    }
    if (argument === '--request-type') {
      parsed.requestType = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--output-directory') {
      parsed.outputDirectory = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--state-path') {
      parsed.statePath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--source-control-id') {
      parsed.sourceControlId = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--detail') {
      parsed.detail = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--wait-for-prompt-eligible') {
      parsed.waitForPromptEligible = true;
      continue;
    }
    if (argument === '--wait-timeout-ms') {
      parsed.waitTimeoutMs = parseInteger(argument, argv[++index], 1);
      continue;
    }
    if (argument === '--poll-interval-ms') {
      parsed.pollIntervalMs = parseInteger(argument, argv[++index], 1);
      continue;
    }

    throw new Error(`Unknown argument: ${argument}\n\n${usage()}`);
  }

  if (parsed.helpRequested) {
    return parsed;
  }

  if (!parsed.requestType || !validRequestTypes.has(parsed.requestType)) {
    throw new Error(`--request-type must be one of start, stop, abort.\n\n${usage()}`);
  }
  if (!parsed.outputDirectory && !parsed.statePath) {
    throw new Error(`--output-directory or --state-path is required.\n\n${usage()}`);
  }
  if (parsed.outputDirectory && parsed.statePath) {
    throw new Error(`Provide only one of --output-directory or --state-path.\n\n${usage()}`);
  }
  if (parsed.waitForPromptEligible && parsed.requestType !== 'start') {
    throw new Error(`--wait-for-prompt-eligible is only valid for --request-type start.\n\n${usage()}`);
  }

  return parsed;
}

function sleepMs(milliseconds) {
  if (milliseconds <= 0) {
    return;
  }

  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function summarizeState(state) {
  return {
    controlSessionState: state?.controlSessionState ?? null,
    authoritativeOutcome: state?.authoritativeOutcome ?? null,
    operatorPromptEligible: Boolean(state?.operatorPromptEligible),
    surfaceStatus: state?.surfaceStatus ?? null,
    surfaceReadyAtUtc: state?.surfaceReadyAtUtc ?? null,
    surfaceLastSeenAliveAtUtc: state?.surfaceLastSeenAliveAtUtc ?? null,
    windowTitle: state?.windowTitle ?? null
  };
}

function isTerminalState(state) {
  return terminalControlSessionStates.has(String(state?.controlSessionState ?? ''));
}

function isPromptEligible(state) {
  return (
    state?.controlSessionState === 'armed' &&
    state?.surfaceStatus === 'ready' &&
    Boolean(state?.operatorPromptEligible)
  );
}

function resolveRequestPaths(options) {
  const outputDirectory = options.outputDirectory
    ? path.resolve(options.outputDirectory)
    : path.dirname(path.dirname(path.resolve(options.statePath)));
  const paths = buildVmOperatorControlPaths(outputDirectory);
  return {
    outputDirectory,
    statePath: options.statePath ? path.resolve(options.statePath) : paths.statePath,
    requestPath:
      options.requestType === 'start'
        ? paths.startRequestPath
        : options.requestType === 'stop'
          ? paths.stopRequestPath
          : paths.abortRequestPath
  };
}

function waitForPromptEligibleState(statePath, options, deps = {}) {
  const readJsonIfExistsImpl = deps.readJsonIfExistsImpl ?? readJsonIfExists;
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const deadline = nowMsImpl() + options.waitTimeoutMs;

  while (nowMsImpl() <= deadline) {
    const state = readJsonIfExistsImpl(statePath, deps);
    if (isTerminalState(state)) {
      throw new Error(
        `operator-control-session-terminal-before-start: ${state?.controlSessionState ?? 'unknown'}`
      );
    }
    if (isPromptEligible(state)) {
      return state;
    }
    sleepImpl(options.pollIntervalMs);
  }

  throw new Error('operator-control-start-not-prompt-eligible-before-timeout');
}

function requestVmAttemptOperatorControlAction(options, deps = {}) {
  const readJsonIfExistsImpl = deps.readJsonIfExistsImpl ?? readJsonIfExists;
  const writeOperatorControlRequestImpl =
    deps.writeOperatorControlRequestImpl ?? writeOperatorControlRequest;
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const resolved = resolveRequestPaths(options);
  const sourceControlId =
    options.sourceControlId ?? `codex-cli-${options.requestType}-control`;

  let state = readJsonIfExistsImpl(resolved.statePath, deps);
  if (options.requestType === 'start') {
    state = options.waitForPromptEligible
      ? waitForPromptEligibleState(resolved.statePath, options, deps)
      : state;

    if (isTerminalState(state)) {
      throw new Error(
        `operator-control-session-terminal-before-start: ${state?.controlSessionState ?? 'unknown'}`
      );
    }
    if (!isPromptEligible(state)) {
      throw new Error('operator-control-start-not-prompt-eligible');
    }
  }

  if (existsSyncImpl(resolved.requestPath)) {
    throw new Error(`operator-control-${options.requestType}-request-already-pending`);
  }

  const request = writeOperatorControlRequestImpl(
    resolved.requestPath,
    options.requestType,
    sourceControlId,
    options.detail ?? null,
    {
      ...deps,
      now: new Date(nowMsImpl())
    }
  );

  return {
    schemaVersion: 'vm-operator-control-cli-request-receipt-v1',
    status: 'requested',
    requestType: options.requestType,
    sourceControlId,
    detail: options.detail ?? null,
    outputDirectory: resolved.outputDirectory,
    statePath: resolved.statePath,
    requestPath: resolved.requestPath,
    waitedForPromptEligible: Boolean(options.waitForPromptEligible),
    waitTimeoutMs: options.requestType === 'start' ? options.waitTimeoutMs ?? null : null,
    pollIntervalMs: options.requestType === 'start' ? options.pollIntervalMs ?? null : null,
    requestedAtUtc: request.requestedAtUtc ?? null,
    observedState: summarizeState(state)
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;
  if (parsed.helpRequested) {
    stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = requestVmAttemptOperatorControlAction(parsed, deps);
  stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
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
  main,
  parseArgs,
  requestVmAttemptOperatorControlAction,
  resolveRequestPaths,
  summarizeState,
  usage
};
