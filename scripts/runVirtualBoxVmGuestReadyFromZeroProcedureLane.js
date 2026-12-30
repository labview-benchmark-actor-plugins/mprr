#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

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
const { requireGuestPasswordFile } = require('./resolvePortableGuestPasswordFile.js');
const {
  stopVmAttemptOperatorEventRecorder
} = require('./stopVmAttemptOperatorEventRecorder.js');
const {
  runReviewCaptureRealAttemptDualPacketExport
} = require('./runReviewCaptureRealAttemptDualPacketExport.js');
const {
  buildDeferredPortabilityResult,
  runReviewCaptureRealAttemptStreamingConsolidation
} = require('./runReviewCaptureRealAttemptStreamingConsolidation.js');
const {
  buildInitialVmLiveProgressState,
  pushLiveProgressEvent,
  setCurrentPhase,
  setOperatorAction,
  updateVmLiveProgressState,
  upsertStage
} = require('./vmLiveProgressState.js');
const {
  buildVmOperatorControlPaths,
  consumeOperatorControlRequest,
  readJsonIfExists: readVmOperatorControlJsonIfExists,
  setVmOperatorControlSessionState,
  updateVmOperatorControlState
} = require('./vmOperatorControlState.js');
const {
  blockVmLiveSelfTestGate,
  buildVmLiveSelfTestPaths,
  defaultCalibrationMetadataPath,
  defaultStopwatchMetadataPath,
  evaluateVmLiveSelfTestGate,
  initializeVmLiveSelfTestContract,
  markLiveSelfTestGateStep,
  markLiveSelfTestSurfaceCompleted,
  primeStopwatchTimingValidationContract,
  summarizeVmLiveSelfTestContract,
  waitForSurfaceMetadata
} = require('./vmLiveSelfTestState.js');
const {
  startReviewCaptureWindowsHostCalibrationSurface
} = require('./startReviewCaptureWindowsHostCalibrationSurface.js');
const {
  startReviewCaptureWindowsHostStopwatchSurface
} = require('./startReviewCaptureWindowsHostStopwatchSurface.js');
const {
  startVmAttemptOperatorControlSurface
} = require('./startVmAttemptOperatorControlSurface.js');
const {
  retainVmLiveStopwatchTimingValidation
} = require('./vmLiveStopwatchTimingValidation.js');
const {
  assertLiveProgressSurfaceHealthy
} = require('./startVmAttemptLiveProgressSurface.js');
const {
  runSuccessorFixtureShadowSegmentEmission
} = require('./runReviewCaptureSuccessorFixtureShadowSegmentEmission.js');
const {
  runSuccessorFixtureShadowAgentFeedbackReader
} = require('./runReviewCaptureSuccessorFixtureShadowAgentFeedbackReader.js');
const {
  buildSuccessorFixtureShadowAuthorityFloorGateReceipt
} = require('./runReviewCaptureSuccessorFixtureShadowAuthorityFloorGate.js');
const {
  classifyZeroLineagePoisonedReceipt
} = require('./zeroLineagePoisonedReceiptClassifier.js');

const receiptFileName = 'virtualbox-vm-guest-ready-from-zero-receipt.json';

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js --procedure-profile <path> [--attempt-id <id>] [--output-root <path>] [--target-fps <integer>] [--guest-password-file <path>] [--seed-port <integer>] [--wait-timeout-ms <integer>] [--poll-interval-ms <integer>] [--install-timeout-ms <integer>] [--successor-shadow-profile <path>] [--successor-shadow-reader-profile <path>] [--json]',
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
    installTimeoutMs: null,
    successorShadowProfile: null,
    successorShadowReaderProfile: null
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
    if (argument === '--successor-shadow-profile') {
      parsed.successorShadowProfile = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--successor-shadow-reader-profile') {
      parsed.successorShadowReaderProfile = path.resolve(
        requireValue(argument, argv[++index])
      );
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

function sleepMs(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function stopWindowsProcess(processId, deps = {}) {
  if (!processId || typeof processId !== 'number') {
    return {
      attempted: false,
      status: 'skipped',
      reason: 'process-id-missing'
    };
  }

  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const result = spawnSyncImpl(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `if (Get-Process -Id ${processId} -ErrorAction SilentlyContinue) { Stop-Process -Id ${processId} -Force }`
    ],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    return {
      attempted: true,
      status: 'error',
      reason: String(result.stderr ?? result.stdout ?? '').trim() || 'failed-to-stop-windows-process',
      processId
    };
  }

  return {
    attempted: true,
    status: 'terminated',
    processId
  };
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
  const successorShadowProfilePath =
    parsed.successorShadowProfile
    ?? (
      process.env.MPRR_SUCCESSOR_SHADOW_PROFILE
        ? path.resolve(process.env.MPRR_SUCCESSOR_SHADOW_PROFILE)
        : null
    );
  const successorShadowReaderProfilePath =
    parsed.successorShadowReaderProfile
    ?? (
      process.env.MPRR_SUCCESSOR_SHADOW_READER_PROFILE
        ? path.resolve(process.env.MPRR_SUCCESSOR_SHADOW_READER_PROFILE)
        : null
    );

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
    guestPasswordFilePath: requireGuestPasswordFile(
      parsed.guestPasswordFile ?? procedureProfile.defaults.guestPasswordFile
    ),
    seedPort: parsed.seedPort ?? procedureProfile.defaults.seedPort,
    waitTimeoutMs: parsed.waitTimeoutMs ?? procedureProfile.defaults.waitTimeoutMs,
    pollIntervalMs: parsed.pollIntervalMs ?? procedureProfile.defaults.pollIntervalMs,
    installTimeoutMs: parsed.installTimeoutMs ?? procedureProfile.defaults.installTimeoutMs,
    successorShadowProfilePath,
    successorShadowReaderProfilePath,
    operatorControlPaths:
      procedureProfile.operatorWorkflow.operatorControl?.requireStartGateBeforeKickoff
        ? buildVmOperatorControlPaths(outputDirectory)
        : null,
    liveSelfTestPaths:
      procedureProfile.operatorWorkflow.operatorControl?.requireStartGateBeforeKickoff
        ? buildVmLiveSelfTestPaths(outputDirectory)
        : null,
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

function findOperatorControlDispositionReason(candidates = []) {
  const values = Array.isArray(candidates) ? candidates : [candidates];
  return values.find(
    (value) =>
      typeof value === 'string'
      && (
        value.startsWith('operator-control-stop-requested')
        || value.startsWith('operator-control-abort-requested')
      )
  ) ?? null;
}

function isOperatorControlStopReason(reason) {
  return typeof reason === 'string' && reason.startsWith('operator-control-stop-requested');
}

function isOperatorControlAbortReason(reason) {
  return typeof reason === 'string' && reason.startsWith('operator-control-abort-requested');
}

function summarizeOperatorControlSession(sessionReceipt, deps = {}) {
  if (!sessionReceipt) {
    return null;
  }

  const state = readVmOperatorControlJsonIfExists(sessionReceipt.statePath, deps);
  const readyReceipt = readVmOperatorControlJsonIfExists(sessionReceipt.readyReceiptPath, deps);
  const heartbeatReceipt = readVmOperatorControlJsonIfExists(sessionReceipt.heartbeatPath, deps);
  const crashReceipt = readVmOperatorControlJsonIfExists(sessionReceipt.crashReceiptPath, deps);
  return {
    sessionReceiptPath: sessionReceipt.sessionReceiptPath ?? null,
    statePath: sessionReceipt.statePath ?? null,
    actionJournalPath: state?.files?.actionJournalPath ?? null,
    readyReceiptPath: sessionReceipt.readyReceiptPath ?? null,
    heartbeatPath: sessionReceipt.heartbeatPath ?? null,
    crashReceiptPath: sessionReceipt.crashReceiptPath ?? null,
    startRequestPath: sessionReceipt.startRequestPath ?? null,
    stopRequestPath: sessionReceipt.stopRequestPath ?? null,
    abortRequestPath: sessionReceipt.abortRequestPath ?? null,
    processId: sessionReceipt.processId ?? null,
    surfaceStatus: state?.surfaceStatus ?? sessionReceipt.status ?? null,
    surfaceReadyAtUtc: state?.surfaceReadyAtUtc ?? readyReceipt?.readyAtUtc ?? null,
    surfaceLastSeenAliveAtUtc:
      state?.surfaceLastSeenAliveAtUtc ?? heartbeatReceipt?.lastSeenAliveAtUtc ?? null,
    surfaceCrashAtUtc: state?.surfaceCrashAtUtc ?? crashReceipt?.crashedAtUtc ?? null,
    operatorPromptEligible: state?.operatorPromptEligible ?? false,
    countdownSeconds: sessionReceipt.countdownSeconds ?? null,
    controlSessionState: state?.controlSessionState ?? null,
    finalStopDisposition: state?.finalStopDisposition ?? null,
    authoritativeOutcome: state?.authoritativeOutcome ?? null,
    preKickoffSequence: state?.preKickoffSequence ?? [],
    lowerLayerLiveSelfTest: state?.lowerLayerLiveSelfTest ?? null
  };
}

function retainPreKickoffSequenceInOperatorControlState(statePath, liveSelfTestSummary, deps = {}) {
  if (!statePath) {
    return null;
  }

  return updateVmOperatorControlState(
    statePath,
    (state) => {
      state.preKickoffSequence = liveSelfTestSummary?.preKickoffSequence ?? [];
      state.lowerLayerLiveSelfTest = liveSelfTestSummary ?? null;
      return state;
    },
    {},
    deps
  );
}

function isWindowsProcessAlive(processId, deps = {}) {
  if (!processId || typeof processId !== 'number') {
    return false;
  }

  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const result = spawnSyncImpl(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `if (Get-Process -Id ${processId} -ErrorAction SilentlyContinue) { 'alive' } else { 'dead' }`
    ],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    return false;
  }

  return String(result.stdout ?? '').trim() === 'alive';
}

function applyOperatorControlSurfaceEvidence(
  state,
  sessionReceipt,
  readyReceipt,
  heartbeatReceipt,
  crashReceipt,
  options = {}
) {
  const processAlive =
    Object.prototype.hasOwnProperty.call(options, 'processAlive') ? options.processAlive : null;
  state.surfaceProcessId = sessionReceipt?.processId ?? state.surfaceProcessId ?? null;
  state.surfaceReadyAtUtc = readyReceipt?.readyAtUtc ?? state.surfaceReadyAtUtc ?? null;
  state.surfaceLastSeenAliveAtUtc =
    heartbeatReceipt?.lastSeenAliveAtUtc ?? state.surfaceLastSeenAliveAtUtc ?? null;
  state.surfaceCrashAtUtc = crashReceipt?.crashedAtUtc ?? state.surfaceCrashAtUtc ?? null;
  state.surfaceStatus =
    crashReceipt
      ? 'crashed'
      : readyReceipt
        ? heartbeatReceipt
          ? 'running'
          : 'ready'
        : sessionReceipt?.processId
          ? processAlive === false
            ? 'exited'
            : 'launching'
          : 'missing';
  state.operatorPromptEligible = Boolean(
    readyReceipt && heartbeatReceipt && !crashReceipt && processAlive !== false
  );
  return state;
}

function failClosedVmOperatorControlSurface(statePath, sessionReceipt, reason, summary, instruction, deps = {}) {
  return updateVmOperatorControlState(
    statePath,
    (state) => {
      const readyReceipt = readVmOperatorControlJsonIfExists(sessionReceipt?.readyReceiptPath, deps);
      const heartbeatReceipt = readVmOperatorControlJsonIfExists(sessionReceipt?.heartbeatPath, deps);
      const crashReceipt = readVmOperatorControlJsonIfExists(sessionReceipt?.crashReceiptPath, deps);
      applyOperatorControlSurfaceEvidence(
        state,
        sessionReceipt,
        readyReceipt,
        heartbeatReceipt,
        crashReceipt,
        {
          processAlive: sessionReceipt?.processId
            ? (deps.isWindowsProcessAliveImpl ?? isWindowsProcessAlive)(sessionReceipt.processId, deps)
            : null
        }
      );
      setVmOperatorControlSessionState(
        state,
        'failed-closed',
        {
          actor: 'system',
          detail: reason,
          summary,
          operatorInstruction: instruction,
          finalStopDisposition: 'failed-closed',
          authoritativeOutcome: 'non-authoritative'
        }
      );
      state.operatorPromptEligible = false;
      return state;
    },
    {},
    deps
  );
}

function waitForVmOperatorControlSurfaceReady(sessionReceipt, options, deps = {}) {
  const operatorControl = options.procedureProfile.operatorWorkflow.operatorControl;
  const operatorControlPaths = options.operatorControlPaths;
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const isWindowsProcessAliveImpl = deps.isWindowsProcessAliveImpl ?? isWindowsProcessAlive;
  const readyTimeoutMs = operatorControl.surfaceReadyTimeoutMs ?? 15000;
  const heartbeatStaleAfterMs = operatorControl.heartbeatStaleAfterMs ?? 5000;
  const deadline = nowMsImpl() + readyTimeoutMs;

  updateVmOperatorControlState(
    operatorControlPaths.statePath,
    (state) => {
      applyOperatorControlSurfaceEvidence(state, sessionReceipt, null, null, null);
      state.summary = 'Launching MPRR operator control surface before the zero-lineage VM kickoff begins.';
      state.operatorInstruction =
        'Wait while MPRR proves that the operator-control surface is ready before you press Start.';
      return state;
    },
    {},
    deps
  );

  while (nowMsImpl() <= deadline) {
    const readyReceipt = readVmOperatorControlJsonIfExists(sessionReceipt.readyReceiptPath, deps);
    const heartbeatReceipt = readVmOperatorControlJsonIfExists(sessionReceipt.heartbeatPath, deps);
    const crashReceipt = readVmOperatorControlJsonIfExists(sessionReceipt.crashReceiptPath, deps);
    const processAlive = isWindowsProcessAliveImpl(sessionReceipt.processId, deps);

    if (crashReceipt) {
      failClosedVmOperatorControlSurface(
        operatorControlPaths.statePath,
        sessionReceipt,
        'operator-control-surface-crashed-before-ready',
        'MPRR operator control failed before the start gate became ready.',
        'Start a fresh attempt after the operator-control surface crash is corrected.',
        deps
      );
      throw new Error(
        `operator-control-surface-crashed-before-ready: ${crashReceipt.message ?? crashReceipt.failureClass ?? 'unknown'}`
      );
    }

    if (!processAlive) {
      failClosedVmOperatorControlSurface(
        operatorControlPaths.statePath,
        sessionReceipt,
        'operator-control-surface-exited-before-ready',
        'MPRR operator control exited before the start gate became ready.',
        'Start a fresh attempt after the operator-control surface exit is corrected.',
        deps
      );
      throw new Error('operator-control-surface-exited-before-ready');
    }

    if (readyReceipt && heartbeatReceipt) {
      const lastSeenMs = Date.parse(String(heartbeatReceipt.lastSeenAliveAtUtc ?? ''));
      if (Number.isFinite(lastSeenMs) && nowMsImpl() - lastSeenMs <= heartbeatStaleAfterMs) {
        return updateVmOperatorControlState(
          operatorControlPaths.statePath,
          (state) => {
            applyOperatorControlSurfaceEvidence(
              state,
              sessionReceipt,
              readyReceipt,
              heartbeatReceipt,
              null,
              {
                processAlive
              }
            );
            state.summary = 'MPRR operator control is armed. Waiting for operator start acceptance.';
            state.operatorInstruction =
              'Press Start on the laptop screen when you want MPRR to begin the zero-lineage VM procedure.';
            return state;
          },
          {},
          deps
        );
      }
    }

    sleepImpl(250);
  }

  failClosedVmOperatorControlSurface(
    operatorControlPaths.statePath,
    sessionReceipt,
    'operator-control-surface-ready-timeout',
    'MPRR operator control did not become ready before the governed timeout expired.',
    'Start a fresh attempt after the operator-control surface readiness defect is corrected.',
    deps
  );
  throw new Error('operator-control-surface-ready-timeout');
}

function assertVmOperatorControlSurfaceLiveness(sessionReceipt, options, phase, deps = {}) {
  const operatorControl = options.procedureProfile.operatorWorkflow.operatorControl;
  const operatorControlPaths = options.operatorControlPaths;
  const isWindowsProcessAliveImpl = deps.isWindowsProcessAliveImpl ?? isWindowsProcessAlive;
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const heartbeatStaleAfterMs = operatorControl.heartbeatStaleAfterMs ?? 5000;
  const readyReceipt = readVmOperatorControlJsonIfExists(sessionReceipt.readyReceiptPath, deps);
  const heartbeatReceipt = readVmOperatorControlJsonIfExists(sessionReceipt.heartbeatPath, deps);
  const crashReceipt = readVmOperatorControlJsonIfExists(sessionReceipt.crashReceiptPath, deps);
  const processAlive = isWindowsProcessAliveImpl(sessionReceipt.processId, deps);

  if (crashReceipt) {
    failClosedVmOperatorControlSurface(
      operatorControlPaths.statePath,
      sessionReceipt,
      `operator-control-surface-crashed-during-${phase}`,
      'MPRR operator control crashed before kickoff was authorized.',
      'Start a fresh attempt after the operator-control surface crash is corrected.',
      deps
    );
    throw new Error(
      `operator-control-surface-crashed-during-${phase}: ${crashReceipt.message ?? crashReceipt.failureClass ?? 'unknown'}`
    );
  }

  if (!readyReceipt) {
    failClosedVmOperatorControlSurface(
      operatorControlPaths.statePath,
      sessionReceipt,
      `operator-control-surface-not-ready-during-${phase}`,
      'MPRR operator control lost its ready proof before kickoff was authorized.',
      'Start a fresh attempt after the operator-control ready proof is corrected.',
      deps
    );
    throw new Error(`operator-control-surface-not-ready-during-${phase}`);
  }

  if (!processAlive) {
    failClosedVmOperatorControlSurface(
      operatorControlPaths.statePath,
      sessionReceipt,
      `operator-control-surface-exited-during-${phase}`,
      'MPRR operator control exited before kickoff was authorized.',
      'Start a fresh attempt after the operator-control surface exit is corrected.',
      deps
    );
    throw new Error(`operator-control-surface-exited-during-${phase}`);
  }

  const lastSeenMs = Date.parse(String(heartbeatReceipt?.lastSeenAliveAtUtc ?? ''));
  if (!heartbeatReceipt || !Number.isFinite(lastSeenMs) || nowMsImpl() - lastSeenMs > heartbeatStaleAfterMs) {
    failClosedVmOperatorControlSurface(
      operatorControlPaths.statePath,
      sessionReceipt,
      `operator-control-heartbeat-stale-during-${phase}`,
      'MPRR operator control stopped proving current liveness before kickoff was authorized.',
      'Start a fresh attempt after the operator-control heartbeat defect is corrected.',
      deps
    );
    throw new Error(`operator-control-heartbeat-stale-during-${phase}`);
  }

  return updateVmOperatorControlState(
    operatorControlPaths.statePath,
    (state) => {
      applyOperatorControlSurfaceEvidence(
        state,
        sessionReceipt,
        readyReceipt,
        heartbeatReceipt,
        null,
        {
          processAlive
        }
      );
      return state;
    },
    {},
    deps
  );
}

function waitForVmOperatorStartAcceptance(options, deps = {}) {
  const operatorControl = options.procedureProfile.operatorWorkflow.operatorControl;
  const operatorControlPaths = options.operatorControlPaths;
  const operatorControlSession = deps.operatorControlSession ?? null;
  const detailSuffix =
    'MPRR will only continue after the live operator-control surface remains ready and healthy.';
  if (!operatorControl || !operatorControlPaths) {
    return null;
  }

  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const sleepImpl = deps.sleepImpl ?? sleepMs;

  const deadline = nowMsImpl() + operatorControl.startAcceptanceTimeoutMs;
  while (nowMsImpl() <= deadline) {
    if (operatorControlSession) {
      assertVmOperatorControlSurfaceLiveness(operatorControlSession, options, 'armed', deps);
    }

    const abortRequest = consumeOperatorControlRequest(operatorControlPaths.abortRequestPath, deps);
    if (abortRequest) {
      updateVmOperatorControlState(
        operatorControlPaths.statePath,
        (state) => {
          setVmOperatorControlSessionState(
            state,
            'cancelled-before-start',
            {
              actor: 'operator',
              detail: 'Operator abort request arrived before the zero-lineage kickoff began.',
              summary: 'Operator abort accepted before kickoff. MPRR will not begin the VM attempt.',
              operatorInstruction: 'The attempt was aborted before kickoff.',
              finalStopDisposition: 'abort-requested',
              authoritativeOutcome: 'non-authoritative'
            }
          );
          return state;
        },
        {},
        deps
      );
      throw new Error('operator-control-abort-requested-before-kickoff');
    }

    const stopRequest = consumeOperatorControlRequest(operatorControlPaths.stopRequestPath, deps);
    if (stopRequest) {
      updateVmOperatorControlState(
        operatorControlPaths.statePath,
        (state) => {
          setVmOperatorControlSessionState(
            state,
            'cancelled-before-start',
            {
              actor: 'operator',
              detail: 'Operator stop request arrived before the zero-lineage kickoff began.',
              summary: 'Operator stop accepted before kickoff. MPRR will not begin the VM attempt.',
              operatorInstruction: 'The attempt was cancelled before kickoff.',
              finalStopDisposition: 'operator-stop-requested',
              authoritativeOutcome: 'non-authoritative'
            }
          );
          return state;
        },
        {},
        deps
      );
      throw new Error('operator-control-stop-requested-before-kickoff');
    }

    const startRequest = consumeOperatorControlRequest(operatorControlPaths.startRequestPath, deps);
    if (!startRequest) {
      sleepImpl(250);
      continue;
    }

    const countdownStartedAtMs = nowMsImpl();
    const countdownEndsAtMs = countdownStartedAtMs + operatorControl.countdownSeconds * 1000;
    updateVmOperatorControlState(
      operatorControlPaths.statePath,
      (state) => {
        setVmOperatorControlSessionState(
          state,
          'countdown-running',
          {
            actor: 'operator',
            detail: `Start accepted. Running the governed ${operatorControl.countdownSeconds}-second countdown before kickoff.`,
            summary: `Operator start accepted. Countdown running before kickoff begins. ${detailSuffix}`,
            operatorInstruction:
              'Countdown running. Keep the laptop screen clear while MPRR prepares to begin the zero-lineage kickoff.',
            countdownRemainingSeconds: operatorControl.countdownSeconds,
            countdownEndsAtUtc: new Date(countdownEndsAtMs).toISOString()
          }
        );
        return state;
      },
      {},
      deps
    );

    for (let remaining = operatorControl.countdownSeconds; remaining > 0; remaining -= 1) {
      updateVmOperatorControlState(
        operatorControlPaths.statePath,
        (state) => {
          state.summary = `Operator start accepted. Countdown running before kickoff begins. ${detailSuffix}`;
          state.operatorInstruction =
            'Countdown running. Keep the laptop screen clear while MPRR prepares to begin the zero-lineage kickoff.';
          state.countdownRemainingSeconds = remaining;
          state.countdownEndsAtUtc = new Date(countdownEndsAtMs).toISOString();
          return state;
        },
        {},
        deps
      );

      const stepDeadline = nowMsImpl() + 1000;
      while (nowMsImpl() < stepDeadline) {
        if (operatorControlSession) {
          assertVmOperatorControlSurfaceLiveness(
            operatorControlSession,
            options,
            'countdown-running',
            deps
          );
        }

        const midAbortRequest = consumeOperatorControlRequest(operatorControlPaths.abortRequestPath, deps);
        if (midAbortRequest) {
          updateVmOperatorControlState(
            operatorControlPaths.statePath,
            (state) => {
              setVmOperatorControlSessionState(
                state,
                'cancelled-before-start',
                {
                  actor: 'operator',
                  detail: 'Operator abort request arrived during the governed start countdown.',
                  summary: 'Operator abort accepted during countdown. MPRR will not begin the VM attempt.',
                  operatorInstruction: 'The attempt was aborted before kickoff.',
                  finalStopDisposition: 'abort-requested',
                  authoritativeOutcome: 'non-authoritative'
                }
              );
              return state;
            },
            {},
            deps
          );
          throw new Error('operator-control-abort-requested-during-countdown');
        }

        const midStopRequest = consumeOperatorControlRequest(operatorControlPaths.stopRequestPath, deps);
        if (midStopRequest) {
          updateVmOperatorControlState(
            operatorControlPaths.statePath,
            (state) => {
              setVmOperatorControlSessionState(
                state,
                'cancelled-before-start',
                {
                  actor: 'operator',
                  detail: 'Operator stop request arrived during the governed start countdown.',
                  summary: 'Operator stop accepted during countdown. MPRR will not begin the VM attempt.',
                  operatorInstruction: 'The attempt was cancelled before kickoff.',
                  finalStopDisposition: 'operator-stop-requested',
                  authoritativeOutcome: 'non-authoritative'
                }
              );
              return state;
            },
            {},
            deps
          );
          throw new Error('operator-control-stop-requested-during-countdown');
        }

        sleepImpl(Math.min(250, Math.max(1, stepDeadline - nowMsImpl())));
      }
    }

    return updateVmOperatorControlState(
      operatorControlPaths.statePath,
      (state) => {
        setVmOperatorControlSessionState(
          state,
          'start-accepted',
          {
            actor: 'operator',
            detail: 'The governed start countdown completed. MPRR can now authorize the zero-lineage kickoff.',
            summary: 'Operator start accepted. MPRR can now authorize the zero-lineage kickoff.',
            operatorInstruction:
              'Wait while MPRR evaluates the lower-layer gate and authorizes the zero-lineage VM kickoff.'
          }
        );
        return state;
      },
      {},
      deps
    );
  }

  updateVmOperatorControlState(
    operatorControlPaths.statePath,
    (state) => {
      setVmOperatorControlSessionState(
        state,
        'failed-closed',
        {
          actor: 'system',
          detail: 'The operator did not accept the governed start gate before the retained timeout expired.',
          summary: 'Operator start acceptance timed out before kickoff.',
          operatorInstruction: 'Start a fresh attempt when you are ready to authorize kickoff.',
          finalStopDisposition: 'failed-closed',
          authoritativeOutcome: 'non-authoritative'
        }
      );
      return state;
    },
    {},
    deps
  );
  throw new Error('operator-control-start-timeout-before-kickoff');
}

function finalizeVmOperatorControlSession(operatorControlSummary, nextState, options = {}, deps = {}) {
  const statePath = operatorControlSummary?.statePath ?? null;
  if (!statePath) {
    return null;
  }

  return updateVmOperatorControlState(
    statePath,
    (state) => {
      setVmOperatorControlSessionState(
        state,
        nextState,
        {
          actor: options.actor ?? 'system',
          detail: options.detail ?? null,
          summary: options.summary ?? state.summary,
          operatorInstruction: options.operatorInstruction ?? state.operatorInstruction,
          finalStopDisposition: options.finalStopDisposition ?? null,
          authoritativeOutcome: options.authoritativeOutcome ?? null
        }
      );
      return state;
    },
    {},
    deps
  );
}

function runVmLiveSelfTestSequence(options, receipt, deps = {}) {
  if (!options.liveSelfTestPaths) {
    return null;
  }

  const startCalibrationSurfaceImpl =
    deps.startReviewCaptureWindowsHostCalibrationSurfaceImpl ??
    startReviewCaptureWindowsHostCalibrationSurface;
  const startStopwatchSurfaceImpl =
    deps.startReviewCaptureWindowsHostStopwatchSurfaceImpl ??
    startReviewCaptureWindowsHostStopwatchSurface;
  const retainVmLiveStopwatchTimingValidationImpl =
    deps.retainVmLiveStopwatchTimingValidationImpl ?? retainVmLiveStopwatchTimingValidation;
  const waitForSurfaceMetadataImpl = deps.waitForSurfaceMetadataImpl ?? waitForSurfaceMetadata;
  const stopWindowsProcessImpl = deps.stopWindowsProcessImpl ?? stopWindowsProcess;
  const nowIso = (deps.now ?? new Date()).toISOString();

  const fiducialSession = startCalibrationSurfaceImpl(deps);
  const fiducialMetadata = waitForSurfaceMetadataImpl(
    fiducialSession.metadataPath ?? defaultCalibrationMetadataPath,
    fiducialSession,
    15000,
    deps
  );
  markLiveSelfTestSurfaceCompleted(
    options.liveSelfTestPaths.liveFiducialReceiptPath,
    fiducialSession,
    fiducialMetadata,
    deps
  );
  markLiveSelfTestGateStep(
    options.liveSelfTestPaths,
    'live-fiducial',
    'completed',
    fiducialMetadata.payload?.updatedAtUtc ?? nowIso,
    {
      evidencePath: options.liveSelfTestPaths.liveFiducialReceiptPath
    },
    deps
  );
  stopWindowsProcessImpl(fiducialSession.processId, deps);

  const stopwatchSession = startStopwatchSurfaceImpl(deps);
  const stopwatchMetadata = waitForSurfaceMetadataImpl(
    stopwatchSession.metadataPath ?? defaultStopwatchMetadataPath,
    stopwatchSession,
    15000,
    deps
  );
  markLiveSelfTestSurfaceCompleted(
    options.liveSelfTestPaths.liveStopwatchReceiptPath,
    stopwatchSession,
    stopwatchMetadata,
    deps
  );
  primeStopwatchTimingValidationContract(
    options.liveSelfTestPaths,
    stopwatchSession,
    stopwatchMetadata,
    deps
  );
  const timingValidationReceipt = retainVmLiveStopwatchTimingValidationImpl(
    {
      attemptId: options.attemptId,
      paths: options.liveSelfTestPaths,
      stopwatchSession,
      stopwatchMetadata,
      targetMonitor: options.procedureProfile.operatorWorkflow.canonicalLiveTarget
    },
    deps
  );
  markLiveSelfTestGateStep(
    options.liveSelfTestPaths,
    'live-stopwatch',
    'completed',
    timingValidationReceipt?.timingWindowClosedAtUtc ?? stopwatchMetadata.payload?.updatedAtUtc ?? nowIso,
    {
      evidencePath: options.liveSelfTestPaths.liveStopwatchReceiptPath
    },
    deps
  );
  stopWindowsProcessImpl(stopwatchSession.processId, deps);

  return summarizeVmLiveSelfTestContract(options.liveSelfTestPaths, deps);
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
  const runReviewCaptureRealAttemptDualPacketExportImpl =
    deps.runReviewCaptureRealAttemptDualPacketExportImpl ?? runReviewCaptureRealAttemptDualPacketExport;
  const runReviewCaptureRealAttemptStreamingConsolidationImpl =
    deps.runReviewCaptureRealAttemptStreamingConsolidationImpl
      ?? runReviewCaptureRealAttemptStreamingConsolidation;
  const buildDeferredPortabilityResultImpl =
    deps.buildDeferredPortabilityResultImpl ?? buildDeferredPortabilityResult;
  const progressOutput = deps.progressOutput ?? null;
  const progressStatePath = kickoffReceipt?.progressSurface?.statePath ?? null;
  if (progressStatePath) {
    updateReadyFromZeroLiveProgress(
      progressStatePath,
      kickoffReceipt?.progressSurface ?? null,
      kickoffReceipt?.attemptId ?? 'guest-ready',
      'VirtualBox VM guest ready from zero',
      kickoffReceipt?.outputDirectory ?? process.cwd(),
      (state) => {
        state.summary = 'Sealing kickoff support runtime after the guest-ready control plane finished.';
        setCurrentPhase(state, {
          id: 'cleanup',
          label: 'Cleanup',
          status: 'running',
          detail: 'Stopping review capture, sealing operator-event transport, exporting dual-packet replay artifacts, and terminating the seed server.',
          progressPercent: 92
        });
        upsertStage(state, 'cleanup', {
          label: 'Cleanup',
          status: 'running',
          detail: 'Stopping review capture, sealing operator-event transport, exporting dual-packet replay artifacts, and terminating the seed server.',
          progressPercent: 92
        });
        setOperatorAction(
          state,
          'wait',
          'Wait while the supporting kickoff runtime seals retained evidence, exports replay artifacts, and terminates cleanly.'
        );
        pushLiveProgressEvent(state, `Supporting kickoff runtime cleanup started: ${reason}`);
        return state;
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
  const dualPacketExport = operatorEventRecorderStop?.files?.finalReceiptPath
    && reviewCaptureStop?.outputDirectory
    ? (() => {
        try {
          return runReviewCaptureRealAttemptDualPacketExportImpl(
            {
              reviewCaptureFinalReceiptPath: path.join(
                reviewCaptureStop.outputDirectory,
                'review-capture-final.json'
              ),
              operatorEventFinalReceiptPath: operatorEventRecorderStop.files.finalReceiptPath,
              outputDirectory: reviewCaptureStop.outputDirectory,
              statePath: progressStatePath
            },
            deps
          );
        } catch (error) {
          return {
            attempted: true,
            status: 'error',
            authoritativeOutcome: 'non-authoritative',
            reason: error instanceof Error ? error.message : String(error)
          };
        }
      })()
    : {
        attempted: false,
        status: 'skipped',
        reason: 'dual-packet-export-prerequisites-unavailable'
      };
  const postSealConsolidation = dualPacketExport?.authoritativeOutcome === 'authoritative'
    && reviewCaptureStop?.outputDirectory
    ? (() => {
        try {
          return runReviewCaptureRealAttemptStreamingConsolidationImpl(
            {
              inputDirectory: reviewCaptureStop.outputDirectory,
              outputDirectory: reviewCaptureStop.outputDirectory,
              attemptId: kickoffReceipt?.attemptId ?? null,
              statePath: progressStatePath
            },
            deps
          );
        } catch (error) {
          return {
            attempted: true,
            status: 'error',
            attemptId: kickoffReceipt?.attemptId ?? null,
            inputDirectory: reviewCaptureStop.outputDirectory,
            outputDirectory: reviewCaptureStop.outputDirectory,
            statePath: progressStatePath,
            portabilityOutcome: 'failed',
            reason: error instanceof Error ? error.message : String(error),
            mergeAuthorityClass: 'failed-merge',
            verificationOutcome: 'failed',
            consolidatedArtifactPath: null,
            consolidationReceiptPath: null,
            verificationReceiptPath: null
          };
        }
      })()
    : buildDeferredPortabilityResultImpl(
        {
          attemptId: kickoffReceipt?.attemptId ?? null,
          inputDirectory: reviewCaptureStop?.outputDirectory ?? kickoffReceipt?.outputDirectory ?? process.cwd(),
          outputDirectory: reviewCaptureStop?.outputDirectory ?? kickoffReceipt?.outputDirectory ?? process.cwd(),
          statePath: progressStatePath
        },
        dualPacketExport
          ? 'raw-replay-boundary-non-authoritative'
          : 'raw-replay-boundary-unavailable',
        deps
      );

  return {
    seedServerTermination: kickoffReceipt?.autoinstallSeed?.serverPid
      ? terminateProcess(kickoffReceipt.autoinstallSeed.serverPid, deps)
      : {
          attempted: false,
          status: 'skipped',
          reason: 'seed-server-not-started'
    },
    reviewCaptureStop,
    operatorEventRecorderStop,
    dualPacketExport,
    postSealConsolidation
  };
}

function buildPortableReplaySummary(cleanup = null) {
  const outcome = cleanup?.postSealConsolidation?.portabilityOutcome ?? 'deferred';
  switch (outcome) {
    case 'authoritative':
      return 'portable replay completed authoritatively';
    case 'non-authoritative':
      return 'portable replay completed as non-authoritative';
    case 'failed':
      return `portable replay failed: ${cleanup?.postSealConsolidation?.reason ?? 'unknown'}`;
    default:
      return `portable replay was deferred: ${cleanup?.postSealConsolidation?.reason ?? 'unknown'}`;
  }
}

function updateReadyFromZeroLiveProgress(
  progressStatePath,
  progressSurfaceSession,
  attemptId,
  procedureLabel,
  outputDirectory,
  updater,
  deps = {},
  eventMessage = null,
  level = 'info'
) {
  if (!progressStatePath) {
    return null;
  }

  if (progressSurfaceSession) {
    assertLiveProgressSurfaceHealthy(progressSurfaceSession, deps);
  }

  return updateVmLiveProgressState(
    progressStatePath,
    (state) => {
      const nextState = updater(state) ?? state;
      if (eventMessage) {
        pushLiveProgressEvent(nextState, eventMessage, level);
      }
      return nextState;
    },
    {
      initialState: buildInitialVmLiveProgressState({
        attemptId,
        laneId: 'virtualbox-vm-guest-ready-from-zero',
        procedureLabel,
        windowTitle: `MPRR Live Progress · ${attemptId}`,
        outputDirectory
      })
    },
    deps
  );
}

function retainStopSealLiveProgressCompletion(
  progressStatePath,
  progressSurfaceSession,
  attemptId,
  procedureLabel,
  outputDirectory,
  cleanupSummary,
  deps = {}
) {
  if (!progressStatePath) {
    return null;
  }

  return updateReadyFromZeroLiveProgress(
    progressStatePath,
    progressSurfaceSession,
    attemptId,
    procedureLabel,
    outputDirectory,
    (state) => {
      state.overallStatus = 'stopped';
      state.summary =
        'Operator stop acknowledged. Review-capture sealing, operator-event transport sealing, and cleanup completed.';
      setCurrentPhase(state, {
        id: 'stop-seal-complete',
        label: 'Stop and cleanup complete',
        status: 'completed',
        detail: cleanupSummary,
        progressPercent: 100
      });
      upsertStage(state, 'cleanup', {
        label: 'Cleanup',
        status: 'completed',
        detail: cleanupSummary,
        progressPercent: 100
      });
      setOperatorAction(
        state,
        'complete',
        'Stop handling is complete. Start a fresh zero-lineage attempt when ready.'
      );
      pushLiveProgressEvent(
        state,
        'Operator stop acknowledged. Sealing and cleanup completed.',
        'info'
      );
      return state;
    },
    deps
  );
}

async function runVirtualBoxVmGuestReadyFromZeroProcedureLane(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const runKickoffImpl =
    deps.runVirtualBoxVmGuestKickoffProcedureLaneImpl ?? runVirtualBoxVmGuestKickoffProcedureLane;
  const runPreparationImpl =
    deps.runVirtualBoxVmGuestPreparationProcedureLaneImpl ?? runVirtualBoxVmGuestPreparationProcedureLane;
  const runSuccessorFixtureShadowSegmentEmissionImpl =
    deps.runReviewCaptureSuccessorFixtureShadowSegmentEmissionImpl
    ?? runSuccessorFixtureShadowSegmentEmission;
  const runSuccessorFixtureShadowAgentFeedbackReaderImpl =
    deps.runReviewCaptureSuccessorFixtureShadowAgentFeedbackReaderImpl
    ?? runSuccessorFixtureShadowAgentFeedbackReader;
  const buildSuccessorFixtureShadowAuthorityFloorGateReceiptImpl =
    deps.buildReviewCaptureSuccessorFixtureShadowAuthorityFloorGateReceiptImpl
    ?? buildSuccessorFixtureShadowAuthorityFloorGateReceipt;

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
    operatorControl: null,
    lowerLayerLiveSelfTest: null,
    successorShadow: null,
    successorShadowAgentFeedback: null,
    successorShadowAuthorityFloor: null,
    kickoff: null,
    preparation: null,
    guestReadyReceipt: null,
    supportingRuntimeCleanup: null,
    nonAuthoritativeReasons: [],
    poisonedAttemptClassification: null
  };

  let kickoffReceipt = null;
  let operatorControlSession = null;
  try {
    if (options.operatorControlPaths) {
      const startVmAttemptOperatorControlSurfaceImpl =
        deps.startVmAttemptOperatorControlSurfaceImpl ?? startVmAttemptOperatorControlSurface;
      const waitForVmOperatorControlSurfaceReadyImpl =
        deps.waitForVmOperatorControlSurfaceReadyImpl ?? waitForVmOperatorControlSurfaceReady;
      operatorControlSession = startVmAttemptOperatorControlSurfaceImpl(
        {
          attemptId: options.attemptId,
          statePath: options.operatorControlPaths.statePath,
          startRequestPath: options.operatorControlPaths.startRequestPath,
          stopRequestPath: options.operatorControlPaths.stopRequestPath,
          abortRequestPath: options.operatorControlPaths.abortRequestPath,
          sessionReceiptPath: options.operatorControlPaths.surfaceSessionReceiptPath,
          countdownSeconds: options.procedureProfile.operatorWorkflow.operatorControl.countdownSeconds
        },
        deps
      );
      receipt.operatorControl = summarizeOperatorControlSession(operatorControlSession, deps);
      waitForVmOperatorControlSurfaceReadyImpl(operatorControlSession, options, deps);
      receipt.operatorControl = summarizeOperatorControlSession(operatorControlSession, deps);
      const waitForVmOperatorStartAcceptanceImpl =
        deps.waitForVmOperatorStartAcceptanceImpl ?? waitForVmOperatorStartAcceptance;
      waitForVmOperatorStartAcceptanceImpl(options, {
        ...deps,
        operatorControlSession
      });
      const initializeVmLiveSelfTestContractImpl =
        deps.initializeVmLiveSelfTestContractImpl ?? initializeVmLiveSelfTestContract;
      const operatorControlState = readVmOperatorControlJsonIfExists(
        options.operatorControlPaths.statePath,
        deps
      );
      const liveSelfTestContract = initializeVmLiveSelfTestContractImpl(
        {
          attemptId: options.attemptId,
          outputDirectory: options.outputDirectory,
          paths: options.liveSelfTestPaths,
          canonicalLiveTarget: options.procedureProfile.operatorWorkflow.canonicalLiveTarget,
          operatorControlStatePath: options.operatorControlPaths.statePath,
          operatorControlSessionReceiptPath: options.operatorControlPaths.surfaceSessionReceiptPath,
          startAcceptedAtUtc: operatorControlState?.startAcceptedAtUtc ?? (deps.now ?? new Date()).toISOString()
        },
        deps
      );
      receipt.lowerLayerLiveSelfTest = summarizeVmLiveSelfTestContract(liveSelfTestContract, deps);
      retainPreKickoffSequenceInOperatorControlState(
        options.operatorControlPaths.statePath,
        receipt.lowerLayerLiveSelfTest,
        deps
      );
      const runVmLiveSelfTestSequenceImpl =
        deps.runVmLiveSelfTestSequenceImpl ?? runVmLiveSelfTestSequence;
      const evaluateVmLiveSelfTestGateImpl =
        deps.evaluateVmLiveSelfTestGateImpl ?? evaluateVmLiveSelfTestGate;
      const blockVmLiveSelfTestGateImpl =
        deps.blockVmLiveSelfTestGateImpl ?? blockVmLiveSelfTestGate;
      try {
        receipt.lowerLayerLiveSelfTest = runVmLiveSelfTestSequenceImpl(options, receipt, deps);
        const operatorControlState = readVmOperatorControlJsonIfExists(
          options.operatorControlPaths.statePath,
          deps
        );
        const liveSelfTestGateReceipt = evaluateVmLiveSelfTestGateImpl(
          options.liveSelfTestPaths,
          {
            startAcceptedAtUtc: operatorControlState?.startAcceptedAtUtc ?? null
          },
          deps
        );
        receipt.lowerLayerLiveSelfTest = summarizeVmLiveSelfTestContract(options.liveSelfTestPaths, deps);
        retainPreKickoffSequenceInOperatorControlState(
          options.operatorControlPaths.statePath,
          receipt.lowerLayerLiveSelfTest,
          deps
        );
        if (liveSelfTestGateReceipt.gateStatus !== 'authoritative') {
          throw new Error(
            `live-self-test-gate-blocked: ${(liveSelfTestGateReceipt.blockingReasons ?? []).join('; ') || 'unknown'}`
          );
        }
      } catch (error) {
        blockVmLiveSelfTestGateImpl(
          options.liveSelfTestPaths,
          error instanceof Error ? error.message : String(error),
          deps
        );
        receipt.lowerLayerLiveSelfTest = summarizeVmLiveSelfTestContract(options.liveSelfTestPaths, deps);
        retainPreKickoffSequenceInOperatorControlState(
          options.operatorControlPaths.statePath,
          receipt.lowerLayerLiveSelfTest,
          deps
        );
        throw error;
      }
      updateVmOperatorControlState(
        options.operatorControlPaths.statePath,
        (state) => {
          setVmOperatorControlSessionState(
            state,
            'trigger-issued',
            {
              actor: 'system',
              detail: 'MPRR accepted the start gate, completed the live fiducial, retained one authoritative live stopwatch timing-validation receipt, and is preparing kickoff.',
              summary:
                'Operator start accepted. MPRR completed the live fiducial and one authoritative stopwatch timing-validation gate before kickoff.',
              operatorInstruction:
                'Wait while MPRR hands off from the live fiducial and stopwatch timing-validation gate into kickoff.'
            }
          );
          return state;
        },
        {},
        deps
      );
      receipt.operatorControl = summarizeOperatorControlSession(operatorControlSession, deps);
    }

    kickoffReceipt = await runKickoffImpl(
      {
        procedureProfilePath: options.procedureProfile.zeroLineageReady.kickoffProcedureProfilePath,
        attemptId: options.attemptId,
        targetFps: options.targetFps,
        guestPasswordFile: options.guestPasswordFilePath,
        seedPort: options.seedPort,
        operatorControl: receipt.operatorControl,
        preKickoffLiveSelfTest: receipt.lowerLayerLiveSelfTest
      },
      deps
    );
    receipt.kickoff = summarizeKickoffReceipt(kickoffReceipt);
    receipt.operatorControl = receipt.operatorControl ?? kickoffReceipt.operatorControl ?? null;
    if (kickoffReceipt.authorityStatus !== 'authoritative') {
      const operatorDisposition = findOperatorControlDispositionReason(
        kickoffReceipt.nonAuthoritativeReasons ?? []
      );
      if (operatorDisposition) {
        throw new Error(operatorDisposition);
      }
      throw new Error(
        `kickoff-not-authoritative: ${(kickoffReceipt.nonAuthoritativeReasons ?? []).join('; ') || 'unknown'}`
      );
    }

    if (options.successorShadowProfilePath) {
      try {
        const shadowAttemptRoot =
          kickoffReceipt.reviewCapture?.outputDirectory
          ?? kickoffReceipt.outputDirectory
          ?? null;
        if (!shadowAttemptRoot) {
          throw new Error('successor-shadow-attempt-root-missing-after-capture-live');
        }
        receipt.successorShadow = runSuccessorFixtureShadowSegmentEmissionImpl(
          {
            attemptId: options.attemptId,
            attemptRoot: shadowAttemptRoot,
            profilePath: options.successorShadowProfilePath
          },
          deps
        );
      } catch (shadowError) {
        receipt.successorShadow = {
          schemaVersion: 'mprr-successor-fixture-shadow-segment-emission-receipt-v1',
          generatedAtUtc: (deps.now ?? new Date()).toISOString(),
          authoritativeOutcome: 'non-authoritative',
          attemptId: options.attemptId,
          attemptRoot:
            kickoffReceipt.reviewCapture?.outputDirectory ?? kickoffReceipt.outputDirectory ?? null,
          shadowDirectory: null,
          governingRequirements: ['MPRR-REQ-168'],
          governingAdrs: ['ADR-0043'],
          fixtureLaneBoundary: {
            laneId: 'virtualbox-vm-guest-ready-from-zero',
            procedureKind: 'virtualbox-vm-guest-ready-from-zero',
            shadowActivationMode: 'explicit-opt-in-only',
            captureActivationPhase: 'capture-live'
          },
          reason: shadowError instanceof Error ? shadowError.message : String(shadowError)
        };
      }
    }

    if (
      receipt.successorShadow?.authoritativeOutcome === 'authoritative'
      && options.successorShadowReaderProfilePath
    ) {
      try {
        receipt.successorShadowAgentFeedback =
          runSuccessorFixtureShadowAgentFeedbackReaderImpl(
            {
              attemptId: options.attemptId,
              attemptRoot: receipt.successorShadow.attemptRoot,
              profilePath: options.successorShadowReaderProfilePath,
              shadowReceipt: receipt.successorShadow
            },
            deps
          );
      } catch (shadowReaderError) {
        receipt.successorShadowAgentFeedback = {
          schemaVersion:
            'mprr-successor-fixture-shadow-agent-feedback-reader-receipt-v1',
          generatedAtUtc: (deps.now ?? new Date()).toISOString(),
          authoritativeOutcome: 'non-authoritative',
          attemptId: options.attemptId,
          attemptRoot: receipt.successorShadow.attemptRoot ?? null,
          shadowDirectory: receipt.successorShadow.shadowDirectory ?? null,
          governingRequirements: ['MPRR-REQ-169'],
          governingAdrs: ['ADR-0043'],
          feedbackClassification: {
            classification: 'advisory-agent-feedback',
            advisorySurface: 'agent-or-operator-assistance',
            authoritativeCaptureTruth: false,
            preserveAuthorityFloor: true
          },
          reason:
            shadowReaderError instanceof Error
              ? shadowReaderError.message
              : String(shadowReaderError)
        };
      }
    }

    try {
      receipt.successorShadowAuthorityFloor =
        buildSuccessorFixtureShadowAuthorityFloorGateReceiptImpl(
          {
            attemptId: options.attemptId,
            attemptRoot:
              kickoffReceipt.reviewCapture?.outputDirectory
              ?? kickoffReceipt.outputDirectory
              ?? options.outputDirectory,
            shadowReceipt: receipt.successorShadow,
            agentFeedbackReceipt: receipt.successorShadowAgentFeedback
          },
          deps
        );
    } catch (shadowAuthorityFloorError) {
      receipt.successorShadowAuthorityFloor = {
        schemaVersion:
          'mprr-successor-fixture-shadow-authority-floor-gate-receipt-v1',
        generatedAtUtc: (deps.now ?? new Date()).toISOString(),
        authoritativeOutcome: 'non-authoritative',
        attemptId: options.attemptId,
        governingRequirements: ['MPRR-REQ-170'],
        governingAdrs: ['ADR-0043'],
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        shadowPromotionAllowed: false,
        shadowOutcomeRetainedExplicitly: true,
        reason:
          shadowAuthorityFloorError instanceof Error
            ? shadowAuthorityFloorError.message
            : String(shadowAuthorityFloorError)
      };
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
      const operatorDisposition = findOperatorControlDispositionReason(
        preparationReceipt.nonAuthoritativeReasons ?? []
      );
      if (operatorDisposition) {
        throw new Error(operatorDisposition);
      }
      throw new Error(
        `preparation-not-authoritative: ${(preparationReceipt.nonAuthoritativeReasons ?? []).join('; ') || 'unknown'}`
      );
    }
    receipt.supportingRuntimeCleanup = cleanupKickoffSupportingRuntime(
      kickoffReceipt,
      'guest-ready-from-zero-complete',
      deps
    );
    if (receipt.supportingRuntimeCleanup?.dualPacketExport?.authoritativeOutcome !== 'authoritative') {
      throw new Error(
        `supporting-runtime-cleanup-not-authoritative: ${receipt.supportingRuntimeCleanup?.dualPacketExport?.reason ?? 'dual-packet-export-not-authoritative'}`
      );
    }
    if (kickoffReceipt?.progressSurface?.statePath) {
      updateReadyFromZeroLiveProgress(
        kickoffReceipt.progressSurface.statePath,
        kickoffReceipt.progressSurface,
        options.attemptId,
        options.procedureProfile.procedureLabel,
        options.outputDirectory,
        (state) => {
          state.overallStatus = 'ready';
          state.summary = `Zero-lineage guest-ready control plane completed and the supporting kickoff runtime sealed the raw replay export cleanly while ${buildPortableReplaySummary(receipt.supportingRuntimeCleanup)}.`;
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
            detail: `Supporting kickoff runtime sealed review capture, operator-event transport, and the raw replay export cleanly, and ${buildPortableReplaySummary(receipt.supportingRuntimeCleanup)}.`,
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
        deps
      );
    }

    receipt.authorityStatus = 'authoritative';
    receipt.readyStatus = 'ready';
    receipt.completedAt = (deps.now ?? new Date()).toISOString();
    if (receipt.operatorControl?.statePath) {
      finalizeVmOperatorControlSession(
        receipt.operatorControl,
        'sealed',
        {
          detail: 'Zero-lineage guest-ready control plane completed successfully.',
          summary: 'MPRR completed the zero-lineage guest-ready procedure.',
          operatorInstruction: 'The VM operator-control session is complete.',
          finalStopDisposition: 'sealed',
          authoritativeOutcome: 'authoritative'
        },
        deps
      );
      receipt.operatorControl = summarizeOperatorControlSession(receipt.operatorControl, deps);
    }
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
    const reason = error instanceof Error ? error.message : String(error);
    receipt.nonAuthoritativeReasons.push(reason);
    if (receipt.operatorControl?.statePath) {
      if (isOperatorControlStopReason(reason)) {
        finalizeVmOperatorControlSession(
          receipt.operatorControl,
          'sealed',
          {
            actor: 'system',
            detail: 'Operator stop request acknowledged. The zero-lineage VM procedure was sealed and cleaned up.',
            summary: 'Operator stop acknowledged. MPRR cleaned up the zero-lineage VM procedure.',
            operatorInstruction: 'The attempt stopped at operator request.',
            finalStopDisposition: 'operator-stop-requested',
            authoritativeOutcome: 'non-authoritative'
          },
          deps
        );
      } else if (isOperatorControlAbortReason(reason)) {
        finalizeVmOperatorControlSession(
          receipt.operatorControl,
          'aborted',
          {
            actor: 'system',
            detail: 'Operator abort request acknowledged. The zero-lineage VM procedure was aborted and cleaned up.',
            summary: 'Operator abort acknowledged. MPRR aborted the zero-lineage VM procedure.',
            operatorInstruction: 'The attempt aborted at operator request.',
            finalStopDisposition: 'abort-requested',
            authoritativeOutcome: 'non-authoritative'
          },
          deps
        );
      } else if (!reason.startsWith('operator-control-stop-requested-before-kickoff')
        && !reason.startsWith('operator-control-abort-requested-before-kickoff')
        && !reason.startsWith('operator-control-start-timeout-before-kickoff')) {
        finalizeVmOperatorControlSession(
          receipt.operatorControl,
          'failed-closed',
          {
            actor: 'system',
            detail: `Zero-lineage VM procedure failed closed: ${reason}`,
            summary: `MPRR failed closed: ${reason}`,
            operatorInstruction: 'Start a fresh zero-lineage attempt instead of reusing this lineage.',
            finalStopDisposition: 'failed-closed',
            authoritativeOutcome: 'non-authoritative'
          },
          deps
        );
      }
      receipt.operatorControl = summarizeOperatorControlSession(receipt.operatorControl, deps);
    }
    if (kickoffReceipt?.progressSurface?.statePath) {
      if (isOperatorControlStopReason(reason)) {
        const cleanupSummary = receipt.supportingRuntimeCleanup
          ? `Review-capture sealing, operator-event transport sealing, dual-packet export, ${buildPortableReplaySummary(receipt.supportingRuntimeCleanup)}, and supporting runtime cleanup finished after operator stop.`
          : 'Operator stop was acknowledged before supporting runtime cleanup was needed.';
        retainStopSealLiveProgressCompletion(
          kickoffReceipt.progressSurface.statePath,
          kickoffReceipt.progressSurface,
          options.attemptId,
          options.procedureProfile.procedureLabel,
          options.outputDirectory,
          cleanupSummary,
          deps
        );
      } else {
        updateReadyFromZeroLiveProgress(
          kickoffReceipt.progressSurface.statePath,
          kickoffReceipt.progressSurface,
          options.attemptId,
          options.procedureProfile.procedureLabel,
          options.outputDirectory,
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
                ? `Supporting kickoff runtime cleanup finished, and ${buildPortableReplaySummary(receipt.supportingRuntimeCleanup)}.`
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
          deps
        );
      }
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
