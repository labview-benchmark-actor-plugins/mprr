#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
  loadProcedureProfile,
  summarizeProcedureProfile
} = require('./loadProcedureProfile.js');
const {
  runVirtualBoxVmGuestKickoffProcedureLane
} = require('./runVirtualBoxVmGuestKickoffProcedureLane.js');
const {
  runVirtualBoxVmGuestPreparationProcedureLane
} = require('./runVirtualBoxVmGuestPreparationProcedureLane.js');
const { stopVmAttemptReviewCapture } = require('./stopVmAttemptReviewCapture.js');
const {
  stopVmAttemptOperatorEventRecorder
} = require('./stopVmAttemptOperatorEventRecorder.js');
const {
  buildInitialVmLiveProgressState,
  pushLiveProgressEvent,
  setCurrentPhase,
  setOperatorAction,
  updateVmLiveProgressState,
  upsertStage
} = require('./vmLiveProgressState.js');
const {
  classifyZeroLineagePoisonedReceipt
} = require('./zeroLineagePoisonedReceiptClassifier.js');

const receiptFileName = 'virtualbox-vm-guest-ready-from-zero-receipt.json';

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js --procedure-profile <path> [--attempt-id <id>] [--output-root <path>] [--target-fps <integer>] [--guest-password-file <path>] [--seed-port <integer>] [--wait-timeout-ms <integer>] [--poll-interval-ms <integer>] [--install-timeout-ms <integer>] [--json]',
    '',
    'Run one zero-lineage VirtualBox VM guest ready lane that creates a fresh governed VM shell, prepares the guest with VS Code plus the published Marketplace extension, and retains one combined authoritative guest-ready receipt or one poisoned receipt with cleanup lineage.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'virtualbox-vm-guest-ready-from-zero')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'virtualbox-vm-guest-ready-from-zero';
}

function formatUtcPathTimestamp(now) {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'z')
    .replace('T', '-');
}

function parseInteger(flag, value, minimum = 0) {
  const numeric = Number.parseInt(requireValue(flag, value), 10);
  if (!Number.isInteger(numeric) || numeric < minimum) {
    throw new Error(`${flag} requires one integer >= ${minimum}.`);
  }

  return numeric;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    procedureProfilePath: null,
    attemptId: null,
    outputRoot: null,
    targetFps: null,
    guestPasswordFile: null,
    seedPort: null,
    waitTimeoutMs: null,
    pollIntervalMs: null,
    installTimeoutMs: null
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
    if (argument === '--procedure-profile') {
      parsed.procedureProfilePath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--attempt-id') {
      parsed.attemptId = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--output-root') {
      parsed.outputRoot = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--target-fps') {
      parsed.targetFps = parseInteger(argument, argv[++index], 1);
      continue;
    }
    if (argument === '--guest-password-file') {
      parsed.guestPasswordFile = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--seed-port') {
      parsed.seedPort = parseInteger(argument, argv[++index], 1);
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
    if (argument === '--install-timeout-ms') {
      parsed.installTimeoutMs = parseInteger(argument, argv[++index], 1);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested && !parsed.procedureProfilePath) {
    throw new Error(`VirtualBox VM guest ready-from-zero lane requires --procedure-profile.\n\n${usage()}`);
  }

  return parsed;
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadProcedureProfileImpl = deps.loadProcedureProfileImpl ?? loadProcedureProfile;
  const procedureProfile = loadProcedureProfileImpl(
    parsed.procedureProfilePath ?? defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
    deps
  );

  if (procedureProfile.procedureKind !== 'virtualbox-vm-guest-ready-from-zero') {
    throw new Error(`Unsupported procedure kind: ${procedureProfile.procedureKind}.`);
  }

  const attemptId =
    parsed.attemptId ??
    `${procedureProfile.attemptIdPrefix}-${formatUtcPathTimestamp(now)}`;
  const outputRoot = parsed.outputRoot ?? procedureProfile.fixtureArtifactRoots.vmGuestReadyReceiptRoot;
  const outputDirectory = path.join(outputRoot, sanitizePathSegment(attemptId));

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    now,
    attemptId,
    outputRoot,
    outputDirectory,
    procedureProfile,
    procedureProfilePath: procedureProfile.profilePath,
    targetFps: parsed.targetFps ?? procedureProfile.defaults.targetFps,
    guestPasswordFilePath:
      parsed.guestPasswordFile ?? procedureProfile.defaults.guestPasswordFile,
    seedPort: parsed.seedPort ?? procedureProfile.defaults.seedPort,
    waitTimeoutMs: parsed.waitTimeoutMs ?? procedureProfile.defaults.waitTimeoutMs,
    pollIntervalMs: parsed.pollIntervalMs ?? procedureProfile.defaults.pollIntervalMs,
    installTimeoutMs: parsed.installTimeoutMs ?? procedureProfile.defaults.installTimeoutMs,
    files: {
      receiptPath: path.join(outputDirectory, receiptFileName)
    }
  };
}

function summarizeKickoffReceipt(receipt) {
  if (!receipt) {
    return null;
  }

  return {
    receiptPath: receipt.files?.receiptPath ?? null,
    authorityStatus: receipt.authorityStatus ?? null,
    kickoffStatus: receipt.kickoffStatus ?? null,
    attemptId: receipt.attemptId ?? null,
    vmProfileId: receipt.vmProfileId ?? null,
    vmName: receipt.vmName ?? null,
    outputDirectory: receipt.outputDirectory ?? null,
    kickoffDirectory: receipt.kickoffDirectory ?? null,
    progressSurface: receipt.progressSurface ?? null,
    startupWatchdog: receipt.startupWatchdog ?? null,
    poisonedAttemptClassification: receipt.poisonedAttemptClassification ?? null,
    operatorEventRecorder: receipt.operatorEventRecorder ?? null
  };
}

function summarizePreparationReceipt(receipt) {
  if (!receipt) {
    return null;
  }

  return {
    receiptPath: receipt.files?.receiptPath ?? null,
    authorityStatus: receipt.authorityStatus ?? null,
    preparationStatus: receipt.preparationStatus ?? null,
    vmProfileId: receipt.vmProfileId ?? null,
    vmName: receipt.vmName ?? null,
    outputDirectory: receipt.outputDirectory ?? null,
    guestReadyReceipt: receipt.guestReadyReceipt ?? null
  };
}

function terminateProcess(processId, deps = {}) {
  if (!processId || typeof processId !== 'number') {
    return {
      attempted: false,
      status: 'skipped',
      reason: 'process-id-missing'
    };
  }

  const killImpl = deps.killImpl ?? process.kill;
  try {
    killImpl(processId, 'SIGTERM');
    return {
      attempted: true,
      status: 'terminated',
      reason: 'sigterm-requested',
      processId
    };
  } catch (error) {
    return {
      attempted: true,
      status: 'error',
      reason: error instanceof Error ? error.message : String(error),
      processId
    };
  }
}

function cleanupKickoffSupportingRuntime(kickoffReceipt, reason, deps = {}) {
  const stopVmAttemptReviewCaptureImpl =
    deps.stopVmAttemptReviewCaptureImpl ?? stopVmAttemptReviewCapture;
  const stopVmAttemptOperatorEventRecorderImpl =
    deps.stopVmAttemptOperatorEventRecorderImpl ?? stopVmAttemptOperatorEventRecorder;
  const progressOutput = deps.progressOutput ?? null;
  const progressStatePath = kickoffReceipt?.progressSurface?.statePath ?? null;
  if (progressStatePath) {
    updateVmLiveProgressState(
      progressStatePath,
      (state) => {
        state.summary = 'Sealing kickoff support runtime after the guest-ready control plane finished.';
        setCurrentPhase(state, {
          id: 'cleanup',
          label: 'Cleanup',
          status: 'running',
          detail: 'Stopping review capture, sealing operator-event transport, and terminating the seed server.',
          progressPercent: 92
        });
        upsertStage(state, 'cleanup', {
          label: 'Cleanup',
          status: 'running',
          detail: 'Stopping review capture, sealing operator-event transport, and terminating the seed server.',
          progressPercent: 92
        });
        setOperatorAction(
          state,
          'wait',
          'Wait while the supporting kickoff runtime seals retained evidence and terminates cleanly.'
        );
        pushLiveProgressEvent(state, `Supporting kickoff runtime cleanup started: ${reason}`);
        return state;
      },
      {
        initialState: buildInitialVmLiveProgressState({
          attemptId: kickoffReceipt?.attemptId ?? null,
          laneId: 'virtualbox-vm-guest-ready-from-zero',
          procedureLabel: 'VirtualBox VM guest ready from zero',
          windowTitle: `MPRR Live Progress · ${kickoffReceipt?.attemptId ?? 'guest-ready'}`,
          outputDirectory: kickoffReceipt?.outputDirectory ?? process.cwd()
        })
      },
      deps
    );
  }
  const reviewCaptureStop = kickoffReceipt?.reviewCapture?.sessionReceiptPath
    ? (() => {
        try {
          return stopVmAttemptReviewCaptureImpl(
            {
              sessionReceiptPath: kickoffReceipt.reviewCapture.sessionReceiptPath,
              reason,
              waitMs: 300000,
              progressOutput,
              progressStatePath
            },
            deps
          );
        } catch (error) {
          return {
            attempted: true,
            status: 'error',
            reason: error instanceof Error ? error.message : String(error)
          };
        }
      })()
    : {
        attempted: false,
        status: 'skipped',
        reason: 'review-capture-not-started'
      };
  const operatorEventRecorderStop = kickoffReceipt?.operatorEventRecorder?.sessionReceiptPath
    ? (() => {
        const captureFinalReceiptPath =
          kickoffReceipt?.reviewCapture?.finalReceiptPath ??
          (reviewCaptureStop?.outputDirectory
            ? path.join(reviewCaptureStop.outputDirectory, 'review-capture-final.json')
            : null);
        if (!captureFinalReceiptPath || !fs.existsSync(captureFinalReceiptPath)) {
          return {
            attempted: false,
            status: 'skipped',
            reason: 'review-capture-final-receipt-unavailable'
          };
        }
        try {
          return stopVmAttemptOperatorEventRecorderImpl(
            {
              sessionReceiptPath: kickoffReceipt.operatorEventRecorder.sessionReceiptPath,
              captureSessionReceiptPath: kickoffReceipt.reviewCapture?.sessionReceiptPath ?? null,
              captureFinalReceiptPath,
              reason,
              waitMs: 300000,
              progressStatePath
            },
            deps
          );
        } catch (error) {
          return {
            attempted: true,
            status: 'error',
            reason: error instanceof Error ? error.message : String(error)
          };
        }
      })()
    : {
        attempted: false,
        status: 'skipped',
        reason: 'operator-event-recorder-not-started'
      };

  return {
    seedServerTermination: kickoffReceipt?.autoinstallSeed?.serverPid
      ? terminateProcess(kickoffReceipt.autoinstallSeed.serverPid, deps)
      : {
          attempted: false,
          status: 'skipped',
          reason: 'seed-server-not-started'
        },
    reviewCaptureStop,
    operatorEventRecorderStop
  };
}

async function runVirtualBoxVmGuestReadyFromZeroProcedureLane(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const runKickoffImpl =
    deps.runVirtualBoxVmGuestKickoffProcedureLaneImpl ?? runVirtualBoxVmGuestKickoffProcedureLane;
  const runPreparationImpl =
    deps.runVirtualBoxVmGuestPreparationProcedureLaneImpl ?? runVirtualBoxVmGuestPreparationProcedureLane;

  const receipt = {
    schemaVersion: 'virtualbox-vm-guest-ready-from-zero-procedure-lane-v1',
    startedAt: options.now.toISOString(),
    completedAt: null,
    attemptId: options.attemptId,
    authorityStatus: 'unknown',
    readyStatus: 'started',
    procedure: summarizeProcedureProfile(options.procedureProfile),
    description: options.procedureProfile.description,
    files: {
      receiptPath: options.files.receiptPath,
      procedureProfilePath: options.procedureProfile.profilePath,
      fixtureProfilePath: options.procedureProfile.fixtureProfilePath
    },
    fixture: options.procedureProfile.fixture,
    operatorWorkflow: options.procedureProfile.operatorWorkflow,
    vmProfileId: options.procedureProfile.defaults.vmProfileId,
    vmName: options.procedureProfile.defaults.vmName,
    outputDirectory: options.outputDirectory,
    kickoff: null,
    preparation: null,
    guestReadyReceipt: null,
    supportingRuntimeCleanup: null,
    nonAuthoritativeReasons: [],
    poisonedAttemptClassification: null
  };

  let kickoffReceipt = null;
  try {
    kickoffReceipt = await runKickoffImpl(
      {
        procedureProfilePath: options.procedureProfile.zeroLineageReady.kickoffProcedureProfilePath,
        attemptId: options.attemptId,
        targetFps: options.targetFps,
        guestPasswordFile: options.guestPasswordFilePath,
        seedPort: options.seedPort
      },
      deps
    );
    receipt.kickoff = summarizeKickoffReceipt(kickoffReceipt);
    if (kickoffReceipt.authorityStatus !== 'authoritative') {
      throw new Error(
        `kickoff-not-authoritative: ${(kickoffReceipt.nonAuthoritativeReasons ?? []).join('; ') || 'unknown'}`
      );
    }

    const preparationReceipt = runPreparationImpl(
      {
        procedureProfilePath: options.procedureProfile.zeroLineageReady.preparationProcedureProfilePath,
        guestPasswordFile: options.guestPasswordFilePath,
        waitTimeoutMs: options.waitTimeoutMs,
        pollIntervalMs: options.pollIntervalMs,
        installTimeoutMs: options.installTimeoutMs,
        kickoffReceiptPath: kickoffReceipt.files.receiptPath
      },
      deps
    );
    receipt.preparation = summarizePreparationReceipt(preparationReceipt);
    receipt.guestReadyReceipt = preparationReceipt.guestReadyReceipt ?? null;
    if (preparationReceipt.authorityStatus !== 'authoritative') {
      throw new Error(
        `preparation-not-authoritative: ${(preparationReceipt.nonAuthoritativeReasons ?? []).join('; ') || 'unknown'}`
      );
    }
    receipt.supportingRuntimeCleanup = cleanupKickoffSupportingRuntime(
      kickoffReceipt,
      'guest-ready-from-zero-complete',
      deps
    );
    if (kickoffReceipt?.progressSurface?.statePath) {
      updateVmLiveProgressState(
        kickoffReceipt.progressSurface.statePath,
        (state) => {
          state.overallStatus = 'ready';
          state.summary = 'Zero-lineage guest-ready control plane completed and the supporting kickoff runtime sealed cleanly.';
          setCurrentPhase(state, {
            id: 'guest-ready-complete',
            label: 'Guest-ready complete',
            status: 'completed',
            detail: 'Zero-lineage guest-ready control plane completed successfully.',
            progressPercent: 100
          });
          upsertStage(state, 'cleanup', {
            label: 'Cleanup',
            status: 'completed',
            detail: 'Supporting kickoff runtime sealed cleanly.',
            progressPercent: 100
          });
          setOperatorAction(
            state,
            'complete',
            'Zero-lineage guest-ready proof is complete. The explicit VirtualBox VM guest capture lane can begin.'
          );
          pushLiveProgressEvent(state, 'Zero-lineage guest-ready control plane completed.');
          return state;
        },
        {
          initialState: buildInitialVmLiveProgressState({
            attemptId: options.attemptId,
            laneId: 'virtualbox-vm-guest-ready-from-zero',
            procedureLabel: options.procedureProfile.procedureLabel,
            windowTitle: `MPRR Live Progress · ${options.attemptId}`,
            outputDirectory: options.outputDirectory
          })
        },
        deps
      );
    }

    receipt.authorityStatus = 'authoritative';
    receipt.readyStatus = 'ready';
    receipt.completedAt = (deps.now ?? new Date()).toISOString();
    writeJson(options.files.receiptPath, receipt, deps);
    return receipt;
  } catch (error) {
    if (kickoffReceipt?.authorityStatus === 'authoritative') {
      receipt.supportingRuntimeCleanup = cleanupKickoffSupportingRuntime(
        kickoffReceipt,
        'guest-ready-from-zero-failed',
        deps
      );
    }
    receipt.authorityStatus = 'non-authoritative';
    receipt.readyStatus = 'poisoned';
    receipt.nonAuthoritativeReasons.push(error instanceof Error ? error.message : String(error));
    if (kickoffReceipt?.progressSurface?.statePath) {
      const reason = error instanceof Error ? error.message : String(error);
      updateVmLiveProgressState(
        kickoffReceipt.progressSurface.statePath,
        (state) => {
          state.overallStatus = 'poisoned';
          state.summary = `Zero-lineage guest-ready control plane poisoned: ${reason}`;
          setCurrentPhase(state, {
            id: 'guest-ready-failed',
            label: 'Guest-ready failed',
            status: 'failed',
            detail: reason,
            progressPercent: 100
          });
          upsertStage(state, 'cleanup', {
            label: 'Cleanup',
            status: receipt.supportingRuntimeCleanup ? 'completed' : 'pending',
            detail: receipt.supportingRuntimeCleanup
              ? 'Supporting kickoff runtime cleanup finished.'
              : 'Cleanup was not needed because kickoff never became authoritative.',
            progressPercent: receipt.supportingRuntimeCleanup ? 100 : 0
          });
          setOperatorAction(
            state,
            'blocked',
            'The zero-lineage guest-ready control plane poisoned. Start a fresh attempt instead of reusing this lineage.'
          );
          pushLiveProgressEvent(state, `Zero-lineage guest-ready control plane poisoned: ${reason}`, 'error');
          return state;
        },
        {
          initialState: buildInitialVmLiveProgressState({
            attemptId: options.attemptId,
            laneId: 'virtualbox-vm-guest-ready-from-zero',
            procedureLabel: options.procedureProfile.procedureLabel,
            windowTitle: `MPRR Live Progress · ${options.attemptId}`,
            outputDirectory: options.outputDirectory
          })
        },
        deps
      );
    }
    receipt.poisonedAttemptClassification = classifyZeroLineagePoisonedReceipt(
      {
        lane: 'ready-from-zero',
        progressStatePath: kickoffReceipt?.progressSurface?.statePath ?? null,
        startupWatchdogReceipt: kickoffReceipt?.startupWatchdog ?? null,
        cleanup: receipt.supportingRuntimeCleanup,
        fallbackClassification: kickoffReceipt?.poisonedAttemptClassification ?? null
      },
      deps
    );
    receipt.completedAt = (deps.now ?? new Date()).toISOString();
    writeJson(options.files.receiptPath, receipt, deps);
    return receipt;
  }
}

async function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;
  const stderr = deps.stderr ?? process.stderr;
  if (parsed.helpRequested) {
    stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(parsed, {
    ...deps,
    progressOutput: deps.progressOutput ?? stderr
  });
  stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  parseArgs,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestReadyFromZeroProcedureLane,
  usage
};
