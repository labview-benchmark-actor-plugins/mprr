#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const {
  parseArgs: parseProcedureArgs,
  resolveEffectiveOptions
} = require('./runVirtualBoxVmGuestReadyFromZeroProcedureLane.js');
const {
  requestVmAttemptOperatorControlAction
} = require('./requestVmAttemptOperatorControlAction.js');
const {
  cleanupReviewCaptureHostSurfaceWindows
} = require('./cleanupReviewCaptureHostSurfaceWindows.js');
const { stopVmAttemptReviewCapture } = require('./stopVmAttemptReviewCapture.js');
const {
  stopVmAttemptOperatorEventRecorder
} = require('./stopVmAttemptOperatorEventRecorder.js');

const defaultAutoStartWaitTimeoutMs = 30000;
const defaultAutoStartPollIntervalMs = 250;
const defaultStopReceiptWaitTimeoutMs = 180000;
const defaultStopReceiptPollIntervalMs = 1000;
const procedureLaneScriptPath = path.join(
  __dirname,
  'runVirtualBoxVmGuestReadyFromZeroProcedureLane.js'
);

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmGuestReadyFromZeroAutonomousDriver.js --procedure-profile <path> [--attempt-id <id>] [--output-root <path>] [--target-fps <integer>] [--guest-password-file <path>] [--seed-port <integer>] [--wait-timeout-ms <integer>] [--poll-interval-ms <integer>] [--install-timeout-ms <integer>] [--successor-shadow-profile <path>] [--successor-shadow-reader-profile <path>] [--json]',
    '',
    'Run one autonomous VM guest ready-from-zero lane from a single terminal-owned driver. The driver launches the governed lane, requests the operator start gate itself, and on signal or abnormal exit requests one governed stop plus host-surface cleanup before returning.'
  ].join('\n');
}

function sleepMs(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, milliseconds)));
}

async function waitForFile(filePath, timeoutMs, pollIntervalMs, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    if (existsSyncImpl(filePath)) {
      return true;
    }
    await sleepImpl(pollIntervalMs);
  }
  return existsSyncImpl(filePath);
}

function parseJsonIfPossible(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) {
    return null;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function readJsonIfExists(filePath, deps = {}) {
  if (!filePath) {
    return null;
  }

  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  if (!existsSyncImpl(filePath)) {
    return null;
  }

  return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')));
}

function getProcessCmdline(processId, deps = {}) {
  if (!Number.isInteger(processId) || processId <= 0) {
    return null;
  }

  const procRoot = deps.procRoot ?? '/proc';
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  const cmdlinePath = path.join(procRoot, String(processId), 'cmdline');
  if (!existsSyncImpl(cmdlinePath)) {
    return null;
  }

  const raw = String(readFileSyncImpl(cmdlinePath, 'utf8'));
  return raw.replace(/\u0000/g, ' ').trim() || null;
}

function findSeedServerProcessIdsByReceiptPath(receiptPath, deps = {}) {
  if (!receiptPath) {
    return [];
  }

  const procRoot = deps.procRoot ?? '/proc';
  const readdirSyncImpl = deps.readdirSyncImpl ?? fs.readdirSync;
  return readdirSyncImpl(procRoot, { withFileTypes: true })
    .filter((entry) => {
      const name = typeof entry === 'string' ? entry : entry.name;
      const isDirectory = typeof entry === 'string' ? true : entry.isDirectory();
      return isDirectory && /^\d+$/.test(name);
    })
    .map((entry) => Number.parseInt(typeof entry === 'string' ? entry : entry.name, 10))
    .filter((pid) => {
      const cmdline = getProcessCmdline(pid, deps);
      return (
        cmdline
        && cmdline.includes('runInstalledRuntimeUbuntuAutoinstallSeedServer.js')
        && cmdline.includes(receiptPath)
      );
    });
}

function terminateProcess(processId, signal = 'SIGTERM', deps = {}) {
  if (!Number.isInteger(processId) || processId <= 0) {
    return {
      attempted: false,
      status: 'skipped',
      reason: 'missing-process-id',
      processId: processId ?? null
    };
  }

  const killImpl = deps.killImpl ?? process.kill;
  try {
    killImpl(processId, signal);
    return {
      attempted: true,
      status: 'terminated',
      signal,
      processId
    };
  } catch (error) {
    return {
      attempted: true,
      status: 'failed',
      signal,
      processId,
      reason: error instanceof Error ? error.message : String(error)
    };
  }
}

function findOperatorEventRecorderSessionPath(attemptRoot, deps = {}) {
  const readdirSyncImpl = deps.readdirSyncImpl ?? fs.readdirSync;
  for (const entry of readdirSyncImpl(attemptRoot, { withFileTypes: true })) {
    const name = typeof entry === 'string' ? entry : entry.name;
    const isDirectory = typeof entry === 'string' ? true : entry.isDirectory();
    if (!isDirectory) {
      continue;
    }

    const candidate = path.join(attemptRoot, name, 'operator-event-recorder-session.json');
    if ((deps.existsSyncImpl ?? fs.existsSync)(candidate)) {
      return candidate;
    }
  }

  return null;
}

function cleanupPriorVmGuestReadyAttemptRuntimes(options, deps = {}) {
  const kickoffAttemptRoot = options.kickoffAttemptRoot;
  if (!kickoffAttemptRoot) {
    return {
      schemaVersion: 'vm-guest-ready-prior-runtime-cleanup-v1',
      cleanedAt: (deps.now ?? new Date()).toISOString(),
      attempts: [],
      skippedReason: 'missing-kickoff-attempt-root'
    };
  }

  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readdirSyncImpl = deps.readdirSyncImpl ?? fs.readdirSync;
  const stopVmAttemptReviewCaptureImpl =
    deps.stopVmAttemptReviewCaptureImpl ?? stopVmAttemptReviewCapture;
  const stopVmAttemptOperatorEventRecorderImpl =
    deps.stopVmAttemptOperatorEventRecorderImpl ?? stopVmAttemptOperatorEventRecorder;
  const reason = options.reason ?? 'autonomous-driver-startup-prior-runtime-cleanup';
  const waitMs = options.waitMs ?? defaultStopReceiptWaitTimeoutMs;

  if (!existsSyncImpl(kickoffAttemptRoot)) {
    return {
      schemaVersion: 'vm-guest-ready-prior-runtime-cleanup-v1',
      cleanedAt: (deps.now ?? new Date()).toISOString(),
      attempts: [],
      kickoffAttemptRoot,
      excludeAttemptId: options.excludeAttemptId ?? null,
      skippedReason: 'kickoff-attempt-root-missing'
    };
  }

  const attempts = [];
  const entries = readdirSyncImpl(kickoffAttemptRoot, { withFileTypes: true })
    .filter((entry) => (typeof entry === 'string' ? true : entry.isDirectory()))
    .map((entry) => (typeof entry === 'string' ? entry : entry.name))
    .sort();

  for (const attemptId of entries) {
    if (attemptId === options.excludeAttemptId) {
      continue;
    }

    const attemptRoot = path.join(kickoffAttemptRoot, attemptId);
    const reviewCaptureSessionPath = path.join(attemptRoot, 'kickoff', 'review-capture-session.json');
    const reviewCaptureSession = readJsonIfExists(reviewCaptureSessionPath, deps);
    const operatorEventRecorderSessionPath = findOperatorEventRecorderSessionPath(attemptRoot, deps);
    const operatorEventRecorderSession = readJsonIfExists(operatorEventRecorderSessionPath, deps);
    const seedServerReceiptPath = path.join(attemptRoot, 'kickoff', 'autoinstall-seed-server-receipt.json');
    const seedServerProcessIds = existsSyncImpl(seedServerReceiptPath)
      ? findSeedServerProcessIdsByReceiptPath(seedServerReceiptPath, deps)
      : [];

    const reviewCaptureCmdline = getProcessCmdline(reviewCaptureSession?.processId ?? null, deps);
    const operatorEventRecorderCmdline = getProcessCmdline(
      operatorEventRecorderSession?.processId ?? null,
      deps
    );
    const reviewCaptureOwned = Boolean(reviewCaptureCmdline?.includes(attemptId));
    const operatorEventRecorderOwned = Boolean(operatorEventRecorderCmdline?.includes(attemptId));
    const reviewCaptureFinalReceiptExists = Boolean(
      reviewCaptureSession?.finalReceiptPath && existsSyncImpl(reviewCaptureSession.finalReceiptPath)
    );
    const operatorEventRecorderFinalReceiptExists = Boolean(
      operatorEventRecorderSession?.finalReceiptPath
      && existsSyncImpl(operatorEventRecorderSession.finalReceiptPath)
    );

    if (!reviewCaptureOwned && !operatorEventRecorderOwned && seedServerProcessIds.length === 0) {
      continue;
    }

    const cleanupReceipt = {
      attemptId,
      attemptRoot,
      reviewCaptureSessionPath: reviewCaptureSessionPath,
      operatorEventRecorderSessionPath,
      seedServerReceiptPath: existsSyncImpl(seedServerReceiptPath) ? seedServerReceiptPath : null,
      reviewCaptureStop: null,
      reviewCaptureTermination: null,
      operatorEventRecorderStop: null,
      operatorEventRecorderTermination: null,
      seedServerTermination: []
    };

    if (reviewCaptureOwned && reviewCaptureSessionPath && !reviewCaptureFinalReceiptExists) {
      try {
        cleanupReceipt.reviewCaptureStop = stopVmAttemptReviewCaptureImpl(
          {
            sessionReceiptPath: reviewCaptureSessionPath,
            reason,
            waitMs
          },
          deps
        );
      } catch (error) {
        cleanupReceipt.reviewCaptureStop = {
          authorityStatus: 'non-authoritative',
          status: 'failed',
          reason: error instanceof Error ? error.message : String(error)
        };
      }
    }

    const captureFinalReceiptPath =
      cleanupReceipt.reviewCaptureStop?.finalReceiptPath
      ?? reviewCaptureSession?.finalReceiptPath
      ?? null;
    const remainingReviewCaptureOwned = Boolean(
      getProcessCmdline(reviewCaptureSession?.processId ?? null, deps)?.includes(attemptId)
    );
    if (remainingReviewCaptureOwned) {
      cleanupReceipt.reviewCaptureTermination = terminateProcess(
        reviewCaptureSession?.processId ?? null,
        'SIGTERM',
        deps
      );
    }

    if (
      operatorEventRecorderOwned
      && operatorEventRecorderSessionPath
      && !operatorEventRecorderFinalReceiptExists
    ) {
      if (captureFinalReceiptPath && existsSyncImpl(captureFinalReceiptPath)) {
        try {
          cleanupReceipt.operatorEventRecorderStop = stopVmAttemptOperatorEventRecorderImpl(
            {
              sessionReceiptPath: operatorEventRecorderSessionPath,
              captureSessionReceiptPath:
                operatorEventRecorderSession?.captureSessionReceiptPath ?? reviewCaptureSessionPath,
              captureFinalReceiptPath,
              reason,
              waitMs
            },
            deps
          );
        } catch (error) {
          cleanupReceipt.operatorEventRecorderStop = {
            authorityStatus: 'non-authoritative',
            status: 'failed',
            reason: error instanceof Error ? error.message : String(error)
          };
        }
      } else {
        cleanupReceipt.operatorEventRecorderStop = terminateProcess(
          operatorEventRecorderSession?.processId ?? null,
          'SIGTERM',
          deps
        );
        cleanupReceipt.operatorEventRecorderStop.reason =
          cleanupReceipt.operatorEventRecorderStop.reason ?? 'capture-final-receipt-unavailable';
      }

      const remainingOperatorEventRecorderOwned = Boolean(
        getProcessCmdline(operatorEventRecorderSession?.processId ?? null, deps)?.includes(attemptId)
      );
      if (remainingOperatorEventRecorderOwned) {
        cleanupReceipt.operatorEventRecorderTermination = terminateProcess(
          operatorEventRecorderSession?.processId ?? null,
          'SIGTERM',
          deps
        );
      }
    }

    cleanupReceipt.seedServerTermination = seedServerProcessIds.map((processId) =>
      terminateProcess(processId, 'SIGTERM', deps)
    );
    attempts.push(cleanupReceipt);
  }

  return {
    schemaVersion: 'vm-guest-ready-prior-runtime-cleanup-v1',
    cleanedAt: (deps.now ?? new Date()).toISOString(),
    kickoffAttemptRoot,
    excludeAttemptId: options.excludeAttemptId ?? null,
    attempts
  };
}

function collectChildExit(child) {
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      resolve({
        code: Number.isInteger(code) ? code : null,
        signal: signal ?? null
      });
    });
  });
}

async function runVirtualBoxVmGuestReadyFromZeroAutonomousDriver(
  argv = process.argv.slice(2),
  deps = {}
) {
  const stdout = deps.stdout ?? process.stdout;
  const stderr = deps.stderr ?? process.stderr;
  const signalEmitter = deps.signalEmitter ?? process;
  const parseProcedureArgsImpl = deps.parseProcedureArgsImpl ?? parseProcedureArgs;
  const resolveEffectiveOptionsImpl = deps.resolveEffectiveOptionsImpl ?? resolveEffectiveOptions;
  const requestVmAttemptOperatorControlActionImpl =
    deps.requestVmAttemptOperatorControlActionImpl ?? requestVmAttemptOperatorControlAction;
  const cleanupReviewCaptureHostSurfaceWindowsImpl =
    deps.cleanupReviewCaptureHostSurfaceWindowsImpl ?? cleanupReviewCaptureHostSurfaceWindows;
  const waitForFileImpl = deps.waitForFileImpl ?? waitForFile;
  const spawnImpl = deps.spawnImpl ?? spawn;
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const cleanupPriorVmGuestReadyAttemptRuntimesImpl =
    deps.cleanupPriorVmGuestReadyAttemptRuntimesImpl ?? cleanupPriorVmGuestReadyAttemptRuntimes;
  const nodeExecutable = deps.nodeExecutable ?? process.execPath;
  const procedureScriptPath = deps.procedureScriptPath ?? procedureLaneScriptPath;

  const parsed = parseProcedureArgsImpl(argv);
  if (parsed.helpRequested) {
    stdout.write(`${usage()}\n`);
    return {
      status: 'help',
      usage: usage()
    };
  }

  const options = resolveEffectiveOptionsImpl(parsed, deps);
  const driverReceipt = {
    schemaVersion: 'virtualbox-vm-guest-ready-from-zero-autonomous-driver-receipt-v1',
    attemptId: options.attemptId,
    outputDirectory: options.outputDirectory,
    receiptPath: options.files.receiptPath,
    startedAt: (deps.now ?? new Date()).toISOString(),
    completedAt: null,
    status: 'running',
    childExit: null,
    startRequest: null,
    stopRequest: null,
    finalReceiptObserved: false,
    finalLaneReceipt: null,
    startupPriorRuntimeCleanup: null,
    startupCleanup: null,
    shutdownCleanup: null,
    interruptionReason: null
  };

  driverReceipt.startupPriorRuntimeCleanup = cleanupPriorVmGuestReadyAttemptRuntimesImpl(
    {
      kickoffAttemptRoot: options.procedureProfile.fixtureArtifactRoots.vmGuestKickoffAttemptRoot,
      excludeAttemptId: options.attemptId
    },
    deps
  );
  driverReceipt.startupCleanup = cleanupReviewCaptureHostSurfaceWindowsImpl(deps);

  const childArgv = Array.from(argv);
  if (!childArgv.includes('--attempt-id')) {
    childArgv.push('--attempt-id', options.attemptId);
  }

  const child = spawnImpl(nodeExecutable, [procedureScriptPath, ...childArgv], {
    cwd: deps.childCwd ?? process.cwd(),
    env: deps.childEnv ?? process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false
  });

  let childStdout = '';
  let childStderr = '';
  child.stdout?.on('data', (chunk) => {
    childStdout += String(chunk);
  });
  child.stderr?.on('data', (chunk) => {
    const text = String(chunk);
    childStderr += text;
    stderr.write(text);
  });

  const childExitPromise = collectChildExit(child);

  let shutdownPromise = null;
  const requestStopAndCleanup = async (reason) => {
    if (shutdownPromise) {
      return shutdownPromise;
    }

    shutdownPromise = (async () => {
      driverReceipt.interruptionReason = driverReceipt.interruptionReason ?? reason;
      if (!existsSyncImpl(options.files.receiptPath)) {
        try {
          driverReceipt.stopRequest = requestVmAttemptOperatorControlActionImpl(
            {
              requestType: 'stop',
              outputDirectory: options.outputDirectory,
              detail: `autonomous-driver-stop:${reason}`
            },
            deps
          );
        } catch (error) {
          driverReceipt.stopRequest = {
            status: 'failed',
            reason: error instanceof Error ? error.message : String(error)
          };
        }

        driverReceipt.finalReceiptObserved = await waitForFileImpl(
          options.files.receiptPath,
          defaultStopReceiptWaitTimeoutMs,
          defaultStopReceiptPollIntervalMs,
          deps
        );
      }

      driverReceipt.shutdownCleanup = cleanupReviewCaptureHostSurfaceWindowsImpl(deps);
      return driverReceipt;
    })();

    return shutdownPromise;
  };

  const signalHandlers = [];
  for (const signal of ['SIGINT', 'SIGTERM']) {
    const handler = () => {
      if (!driverReceipt.interruptionReason) {
        stderr.write(`[autonomous-driver] ${signal} received for ${options.attemptId}; requesting governed stop and cleanup.\n`);
      }
      void requestStopAndCleanup(`signal-${signal.toLowerCase()}`);
    };
    signalEmitter.on(signal, handler);
    signalHandlers.push([signal, handler]);
  }

  try {
    driverReceipt.startRequest = requestVmAttemptOperatorControlActionImpl(
      {
        requestType: 'start',
        outputDirectory: options.outputDirectory,
        waitForPromptEligible: true,
        waitTimeoutMs: defaultAutoStartWaitTimeoutMs,
        pollIntervalMs: defaultAutoStartPollIntervalMs,
        detail: 'autonomous-driver-start'
      },
      deps
    );

    driverReceipt.childExit = await childExitPromise;
    driverReceipt.finalReceiptObserved =
      driverReceipt.finalReceiptObserved || existsSyncImpl(options.files.receiptPath);
  } catch (error) {
    driverReceipt.status = 'failed';
    driverReceipt.childExit = driverReceipt.childExit ?? {
      code: null,
      signal: null,
      error: error instanceof Error ? error.message : String(error)
    };
    await requestStopAndCleanup('driver-exception');
  } finally {
    for (const [signal, handler] of signalHandlers) {
      signalEmitter.off(signal, handler);
    }
  }

  if (shutdownPromise) {
    await shutdownPromise;
  } else {
    driverReceipt.shutdownCleanup = cleanupReviewCaptureHostSurfaceWindowsImpl(deps);
  }

  if (existsSyncImpl(options.files.receiptPath)) {
    try {
      driverReceipt.finalLaneReceipt = parseJsonIfPossible(
        (deps.readFileSyncImpl ?? fs.readFileSync)(options.files.receiptPath, 'utf8')
      );
      driverReceipt.finalReceiptObserved = true;
    } catch {}
  } else {
    driverReceipt.finalLaneReceipt = parseJsonIfPossible(childStdout);
  }

  driverReceipt.completedAt = (deps.now ?? new Date()).toISOString();
  if (
    driverReceipt.status !== 'failed' &&
    driverReceipt.childExit?.code === 0 &&
    !driverReceipt.interruptionReason
  ) {
    driverReceipt.status = 'completed';
  } else if (driverReceipt.status !== 'failed') {
    driverReceipt.status = 'interrupted';
  }
  driverReceipt.childStdoutTail = childStdout.trim().split(/\r?\n/).slice(-20);
  driverReceipt.childStderrTail = childStderr.trim().split(/\r?\n/).slice(-20);

  stdout.write(`${JSON.stringify(driverReceipt, null, 2)}\n`);
  return driverReceipt;
}

async function main(argv = process.argv.slice(2), deps = {}) {
  await runVirtualBoxVmGuestReadyFromZeroAutonomousDriver(argv, deps);
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  cleanupPriorVmGuestReadyAttemptRuntimes,
  findSeedServerProcessIdsByReceiptPath,
  findOperatorEventRecorderSessionPath,
  getProcessCmdline,
  main,
  parseJsonIfPossible,
  readJsonIfExists,
  runVirtualBoxVmGuestReadyFromZeroAutonomousDriver,
  terminateProcess,
  usage,
  waitForFile
};
