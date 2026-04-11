#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const {
  translateLinuxPathToWindows
} = require('./captureWindowsPrimaryMonitorReferenceScreenshot.js');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const powershellScriptPath = path.join(repoRoot, 'scripts', 'recordWindowsHostOperatorEvents.ps1');
const defaultPollIntervalMs = 25;

function getUsage() {
  return [
    'Usage: node scripts/startVmAttemptOperatorEventRecorder.js --attempt-id <id> --output-directory <path> --capture-session-receipt-path <path> --source-monitor-bounds-json <json> [--session-receipt-path <path>] [--poll-interval-ms <n>] [--json] [--help]',
    '',
    'Launch one detached Windows host operator-event recorder for the canonical source monitor and retain one recorder session receipt under the same attempt output root.'
  ].join('\n');
}

function requireValue(argv, index, flag) {
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
  }

  return value;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    attemptId: null,
    outputDirectory: null,
    captureSessionReceiptPath: null,
    sessionReceiptPath: null,
    sourceMonitorBoundsJson: null,
    pollIntervalMs: defaultPollIntervalMs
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
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue(argv, index, '--attempt-id');
      index += 1;
      continue;
    }
    if (current === '--output-directory') {
      parsed.outputDirectory = path.resolve(requireValue(argv, index, '--output-directory'));
      index += 1;
      continue;
    }
    if (current === '--capture-session-receipt-path') {
      parsed.captureSessionReceiptPath = path.resolve(
        requireValue(argv, index, '--capture-session-receipt-path')
      );
      index += 1;
      continue;
    }
    if (current === '--session-receipt-path') {
      parsed.sessionReceiptPath = path.resolve(requireValue(argv, index, '--session-receipt-path'));
      index += 1;
      continue;
    }
    if (current === '--source-monitor-bounds-json') {
      parsed.sourceMonitorBoundsJson = requireValue(argv, index, '--source-monitor-bounds-json');
      index += 1;
      continue;
    }
    if (current === '--poll-interval-ms') {
      parsed.pollIntervalMs = Number.parseInt(requireValue(argv, index, '--poll-interval-ms'), 10);
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.helpRequested) {
    if (!parsed.attemptId) {
      throw new Error(`--attempt-id is required.\n\n${getUsage()}`);
    }
    if (!parsed.outputDirectory) {
      throw new Error(`--output-directory is required.\n\n${getUsage()}`);
    }
    if (!parsed.captureSessionReceiptPath) {
      throw new Error(`--capture-session-receipt-path is required.\n\n${getUsage()}`);
    }
    if (!parsed.sourceMonitorBoundsJson) {
      throw new Error(`--source-monitor-bounds-json is required.\n\n${getUsage()}`);
    }
    if (!Number.isInteger(parsed.pollIntervalMs) || parsed.pollIntervalMs < 5) {
      throw new Error(`Unsupported --poll-interval-ms value: ${String(parsed.pollIntervalMs)}.`);
    }
  }

  return parsed;
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildOperatorEventRecorderPaths(outputDirectory) {
  const recorderDirectory = path.join(path.resolve(outputDirectory), 'operator-event-recorder');
  return {
    recorderDirectory,
    rawEventLogPath: path.join(recorderDirectory, 'operator-events.jsonl'),
    summaryPath: path.join(recorderDirectory, 'operator-event-recorder-summary.json'),
    stopFilePath: path.join(recorderDirectory, 'operator-event-recorder-stop.json'),
    stdoutLogPath: path.join(recorderDirectory, 'operator-event-recorder.stdout.log'),
    stderrLogPath: path.join(recorderDirectory, 'operator-event-recorder.stderr.log'),
    finalReceiptPath: path.join(recorderDirectory, 'operator-event-recorder-final.json'),
    transportOutputDirectory: path.join(path.resolve(outputDirectory), 'operator-event-transport'),
    transportReceiptPath: path.join(
      path.resolve(outputDirectory),
      'operator-event-transport',
      'operator-event-transport-receipt.json'
    ),
    classifierReceiptPath: path.join(
      path.resolve(outputDirectory),
      'operator-event-transport',
      'event-window-classifier-receipt.json'
    ),
    eventWindowJournalPath: path.join(
      path.resolve(outputDirectory),
      'operator-event-transport',
      'event-window-journal.jsonl'
    ),
    actionLogPath: path.join(
      path.resolve(outputDirectory),
      'operator-event-transport',
      'action-log.jsonl'
    ),
    persistedRangeIntentsPath: path.join(
      path.resolve(outputDirectory),
      'operator-event-transport',
      'persisted-range-intents.json'
    ),
    fixtureManifestPath: path.join(
      path.resolve(outputDirectory),
      'operator-event-transport',
      'fixture-manifest.json'
    ),
    captureBusPath: path.join(
      path.resolve(outputDirectory),
      'operator-event-transport',
      'capture-bus.jsonl'
    )
  };
}

function startVmAttemptOperatorEventRecorder(options, deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawn;
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const translateLinuxPathToWindowsImpl =
    deps.translateLinuxPathToWindowsImpl ??
    ((candidatePath) => translateLinuxPathToWindows(candidatePath, spawnSyncImpl));
  const now = deps.now ?? new Date();

  const sourceMonitorBounds = JSON.parse(String(options.sourceMonitorBoundsJson));
  const paths = buildOperatorEventRecorderPaths(options.outputDirectory);
  const sessionReceiptPath =
    options.sessionReceiptPath ?? path.join(path.resolve(options.outputDirectory), 'operator-event-recorder-session.json');

  fs.mkdirSync(paths.recorderDirectory, { recursive: true });
  fs.rmSync(paths.stopFilePath, { force: true });

  const windowsScriptPath = translateLinuxPathToWindowsImpl(powershellScriptPath);
  const windowsRawEventLogPath = translateLinuxPathToWindowsImpl(paths.rawEventLogPath);
  const windowsSummaryPath = translateLinuxPathToWindowsImpl(paths.summaryPath);
  const windowsStopFilePath = translateLinuxPathToWindowsImpl(paths.stopFilePath);

  const stdoutFd = fs.openSync(paths.stdoutLogPath, 'w');
  const stderrFd = fs.openSync(paths.stderrLogPath, 'w');

  const child = spawnImpl(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      windowsScriptPath,
      '-EventLogPath',
      windowsRawEventLogPath,
      '-SummaryPath',
      windowsSummaryPath,
      '-StopFilePath',
      windowsStopFilePath,
      '-CaptureBoundsJson',
      JSON.stringify(sourceMonitorBounds),
      '-PollIntervalMilliseconds',
      String(options.pollIntervalMs ?? defaultPollIntervalMs)
    ],
    {
      cwd: '/mnt/c',
      detached: true,
      stdio: ['ignore', stdoutFd, stderrFd]
    }
  );

  fs.closeSync(stdoutFd);
  fs.closeSync(stderrFd);
  if (typeof child.unref === 'function') {
    child.unref();
  }

  const receipt = {
    schemaVersion: 'vm-attempt-operator-event-recorder-session-v1',
    attemptId: options.attemptId,
    startedAt: now.toISOString(),
    status: 'running',
    processId: child.pid,
    outputDirectory: path.resolve(options.outputDirectory),
    liveProgressStatePath: options.liveProgressStatePath
      ? path.resolve(options.liveProgressStatePath)
      : null,
    captureSessionReceiptPath: path.resolve(options.captureSessionReceiptPath),
    sourceMonitorBounds,
    pollIntervalMs: options.pollIntervalMs ?? defaultPollIntervalMs,
    rawEventLogPath: paths.rawEventLogPath,
    summaryPath: paths.summaryPath,
    stopFilePath: paths.stopFilePath,
    stdoutLogPath: paths.stdoutLogPath,
    stderrLogPath: paths.stderrLogPath,
    transportOutputDirectory: paths.transportOutputDirectory,
    expectedTransportReceiptPath: paths.transportReceiptPath,
    expectedClassifierReceiptPath: paths.classifierReceiptPath,
    expectedEventWindowJournalPath: paths.eventWindowJournalPath,
    expectedActionLogPath: paths.actionLogPath,
    expectedPersistedRangeIntentsPath: paths.persistedRangeIntentsPath,
    expectedFixtureManifestPath: paths.fixtureManifestPath,
    expectedCaptureBusPath: paths.captureBusPath,
    finalReceiptPath: paths.finalReceiptPath
  };

  writeJson(sessionReceiptPath, receipt);
  return {
    ...receipt,
    sessionReceiptPath
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;

  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const receipt = startVmAttemptOperatorEventRecorder(parsed, deps);
  if (parsed.json) {
    stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[operator-event-recorder-start] ${receipt.attemptId} -> ${receipt.outputDirectory} pid=${receipt.processId}\n`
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
  buildOperatorEventRecorderPaths,
  defaultPollIntervalMs,
  getUsage,
  main,
  parseArgs,
  startVmAttemptOperatorEventRecorder
};
