#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  captureWindowsPrimaryMonitorReferenceScreenshot,
  translateLinuxPathToWindows
} = require('./captureWindowsPrimaryMonitorReferenceScreenshot.js');
const { loadFixtureProfile, summarizeFixtureProfile } = require('./loadFixtureProfile.js');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const powershellActionScriptPath = path.join(
  repoRoot,
  'scripts',
  'invokeWindowsHostPrimaryMonitorReplayAction.ps1'
);

const defaultMode = 'dry-run';
const defaultCountdownSeconds = 5;
const actuatorReceiptFileName = 'windows-host-primary-monitor-replay-actuator-receipt.json';
const dispatchLedgerFileName = 'windows-host-primary-monitor-replay-dispatch-ledger.jsonl';
const expectedPlanReceiptSchemaVersion = 'windows-host-primary-monitor-replay-plan-receipt-v1';
const expectedPlanSchemaVersion = 'windows-host-primary-monitor-replay-plan-v1';
const stopFileOutcome = 'stopped-by-stop-file';

function usage() {
  return [
    'Usage:',
    '  node scripts/runWindowsHostPrimaryMonitorReplayActuator.js --plan-receipt <path> [--fixture-profile <path>] [--output-dir <path>] [--mode <dry-run|execute>] [--countdown-seconds <integer>] [--stop-file <path>] [--json]',
    '',
    'Consume one retained Windows host replay plan, enforce explicit safety gates, and optionally actuate ordered host replay actions on the governed selected monitor.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'windows-host-primary-monitor-actuator')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'windows-host-primary-monitor-actuator';
}

function formatUtcPathTimestamp(now) {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'z')
    .replace('T', '-');
}

function parseInteger(flag, value) {
  const numeric = Number.parseInt(requireValue(flag, value), 10);
  if (!Number.isInteger(numeric)) {
    throw new Error(`${flag} requires one integer value.`);
  }

  return numeric;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    planReceiptPath: null,
    fixtureProfilePath: null,
    outputDir: null,
    mode: defaultMode,
    countdownSeconds: defaultCountdownSeconds,
    stopFilePath: null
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
    if (argument === '--plan-receipt') {
      parsed.planReceiptPath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--fixture-profile') {
      parsed.fixtureProfilePath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--output-dir') {
      parsed.outputDir = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--mode') {
      parsed.mode = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--countdown-seconds') {
      parsed.countdownSeconds = parseInteger(argument, argv[++index]);
      continue;
    }
    if (argument === '--stop-file') {
      parsed.stopFilePath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested && !parsed.planReceiptPath) {
    throw new Error(`Windows host replay actuator requires --plan-receipt.\n\n${usage()}`);
  }
  if (!parsed.helpRequested && parsed.mode !== 'dry-run' && parsed.mode !== 'execute') {
    throw new Error(`Unsupported --mode value: ${parsed.mode}. Expected dry-run or execute.`);
  }
  if (!parsed.helpRequested && parsed.mode === 'execute' && !parsed.stopFilePath) {
    throw new Error('Windows host replay actuator requires --stop-file when --mode execute is used.');
  }
  if (!parsed.helpRequested && parsed.mode === 'execute' && parsed.countdownSeconds < 3) {
    throw new Error('Windows host replay actuator requires --countdown-seconds >= 3 in execute mode.');
  }

  return parsed;
}

function readJsonFile(filePath, deps = {}) {
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')));
}

function readActionLedger(filePath, deps = {}) {
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  const text = String(readFileSyncImpl(filePath, 'utf8'));
  const actions = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));

  return {
    text: text.endsWith('\n') ? text : `${text}\n`,
    actions
  };
}

function computeSha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function validateMonitorBounds(bounds, label = 'monitor bounds') {
  if (
    !bounds ||
    !Number.isFinite(bounds.x) ||
    !Number.isFinite(bounds.y) ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    bounds.width <= 0 ||
    bounds.height <= 0
  ) {
    throw new Error(`Windows host replay actuator requires finite ${label} with positive width and height.`);
  }

  return {
    x: Number(bounds.x),
    y: Number(bounds.y),
    width: Number(bounds.width),
    height: Number(bounds.height)
  };
}

function resolveEffectiveOptions(parsed, planReceipt, deps = {}) {
  const now = deps.now ?? new Date();
  const loadFixtureProfileImpl = deps.loadFixtureProfileImpl ?? loadFixtureProfile;
  const fixtureProfile = loadFixtureProfileImpl(parsed.fixtureProfilePath, deps);
  if (planReceipt.fixture?.fixtureId && planReceipt.fixture.fixtureId !== fixtureProfile.fixtureId) {
    throw new Error(
      `Windows host replay actuator fixture mismatch: replay plan targets ${planReceipt.fixture.fixtureId}, not ${fixtureProfile.fixtureId}.`
    );
  }
  const sourceVmName = planReceipt.sourceVmName ?? planReceipt.source?.syntheticVmName ?? 'windows-host-primary-monitor';
  const outputDir =
    parsed.outputDir ??
    path.join(
      fixtureProfile.replay.windowsHostReplayRunRoot,
      `${sanitizePathSegment(sourceVmName)}-${formatUtcPathTimestamp(now)}`
    );

  const mode = parsed.mode ?? defaultMode;
  const countdownSeconds = parsed.countdownSeconds ?? defaultCountdownSeconds;
  if (mode !== 'dry-run' && mode !== 'execute') {
    throw new Error(`Unsupported --mode value: ${mode}. Expected dry-run or execute.`);
  }
  if (mode === 'execute' && !parsed.stopFilePath) {
    throw new Error('Windows host replay actuator requires --stop-file when --mode execute is used.');
  }
  if (mode === 'execute' && countdownSeconds < 3) {
    throw new Error('Windows host replay actuator requires --countdown-seconds >= 3 in execute mode.');
  }

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    planReceiptPath: parsed.planReceiptPath,
    fixtureProfilePath: fixtureProfile.profilePath,
    fixtureProfile,
    outputDir,
    mode,
    countdownSeconds,
    stopFilePath: parsed.stopFilePath,
    targetSurfaceId: planReceipt.delivery?.targetSurfaceId ?? 'windows-host-primary-monitor',
    targetMonitorBounds: validateMonitorBounds(
      planReceipt.delivery?.targetMonitorBounds ?? planReceipt.delivery?.primaryMonitorBounds,
      'target monitor bounds'
    ),
    primaryMonitorBounds: planReceipt.delivery?.primaryMonitorBounds
      ? validateMonitorBounds(planReceipt.delivery.primaryMonitorBounds, 'primary monitor bounds')
      : null,
    targetMonitorIndex:
      Number.isInteger(planReceipt.delivery?.targetMonitorIndex) && planReceipt.delivery.targetMonitorIndex >= 0
        ? Number(planReceipt.delivery.targetMonitorIndex)
        : null,
    targetMonitorIsPrimary: planReceipt.delivery?.targetMonitorIsPrimary !== false,
    targetMonitorSelection: planReceipt.delivery?.targetMonitorSelection ?? 'legacy-primary-monitor'
  };
}

function ensureFiniteCoordinate(value, label) {
  if (!Number.isFinite(value)) {
    throw new Error(`Windows host replay actuator requires ${label} to remain finite.`);
  }
}

function ensureWithinMonitorBounds(x, y, bounds, label, boundsLabel) {
  if (x < bounds.x || y < bounds.y || x >= bounds.x + bounds.width || y >= bounds.y + bounds.height) {
    throw new Error(
      `Windows host replay actuator requires ${label} (${x}, ${y}) to remain inside the governed ${boundsLabel} (${bounds.x}, ${bounds.y}, ${bounds.width}, ${bounds.height}).`
    );
  }
}

function printableAsciiFromUnicodeScalar(unicodeScalar) {
  if (!Number.isInteger(unicodeScalar)) {
    return null;
  }
  if (unicodeScalar >= 32 && unicodeScalar <= 126) {
    return String.fromCodePoint(unicodeScalar);
  }
  if (unicodeScalar === 9) {
    return 'Tab';
  }
  if (unicodeScalar === 13) {
    return 'Return';
  }
  return null;
}

function resolveExpectedDispatchKind(actionKind) {
  switch (actionKind) {
    case 'pointer-move':
      return 'host-pointer-move';
    case 'pointer-click':
      return 'host-pointer-click';
    case 'keyboard-input':
      return 'host-keyboard-input';
    case 'annotation-marker':
      return 'host-annotation-marker';
    case 'ungoverned-trigger-marker':
      return 'host-ungoverned-trigger-marker';
    case 'governed-trigger-marker':
      return 'host-governed-trigger-marker';
    case 'frame-image-reference':
      return 'host-frame-image-reference';
    case 'frame-end-reference':
      return 'host-frame-end-reference';
    default:
      throw new Error(`Unsupported action kind for Windows host replay actuator: ${actionKind}`);
  }
}

function validatePlanArtifacts(planReceipt, plan, actionLedgerText, actions, planReceiptPath) {
  if (planReceipt.schemaVersion !== expectedPlanReceiptSchemaVersion) {
    throw new Error(
      `Windows host replay actuator requires ${expectedPlanReceiptSchemaVersion}, got ${planReceipt.schemaVersion ?? 'unknown'}.`
    );
  }
  if (plan.schemaVersion !== expectedPlanSchemaVersion) {
    throw new Error(
      `Windows host replay actuator requires ${expectedPlanSchemaVersion}, got ${plan.schemaVersion ?? 'unknown'}.`
    );
  }

  if (
    planReceipt.delivery?.targetSurfaceId !== 'windows-host-primary-monitor' &&
    planReceipt.delivery?.targetSurfaceId !== 'windows-host-monitor'
  ) {
    throw new Error(
      `Windows host replay actuator requires one Windows host monitor plan target surface, got ${planReceipt.delivery?.targetSurfaceId ?? 'unknown'}.`
    );
  }
  if (planReceipt.delivery?.replayCoordinateSpace !== 'source-primary-monitor') {
    throw new Error(
      `Windows host replay actuator requires replayCoordinateSpace source-primary-monitor, got ${planReceipt.delivery?.replayCoordinateSpace ?? 'unknown'}.`
    );
  }
  if (planReceipt.safetyGate?.mode !== 'dry-run-only' || planReceipt.safetyGate?.actualInputInjected !== false) {
    throw new Error('Windows host replay actuator requires one dry-run planning receipt as its governed source.');
  }
  const singleMonitorTargetOnly =
    planReceipt.safetyGate?.singleMonitorTargetOnly ??
    plan.delivery?.singleMonitorTargetOnly ??
    planReceipt.safetyGate?.primaryMonitorOnly ??
    plan.delivery?.primaryMonitorOnly;
  if (singleMonitorTargetOnly !== true) {
    throw new Error('Windows host replay actuator requires one single-monitor-target replay plan.');
  }

  const computedPlanDigest = computeSha256(`${JSON.stringify(plan, null, 2)}\n`);
  if (planReceipt.planDigestSha256 !== computedPlanDigest) {
    throw new Error(
      `Windows host replay actuator plan digest mismatch: expected ${planReceipt.planDigestSha256 ?? 'unknown'}, got ${computedPlanDigest}.`
    );
  }

  const computedActionDigest = computeSha256(actionLedgerText);
  if (planReceipt.actionDigestSha256 !== computedActionDigest) {
    throw new Error(
      `Windows host replay actuator action ledger digest mismatch: expected ${planReceipt.actionDigestSha256 ?? 'unknown'}, got ${computedActionDigest}.`
    );
  }
  if (plan.actionDigestSha256 !== computedActionDigest) {
    throw new Error(
      `Windows host replay actuator plan action digest mismatch: expected ${plan.actionDigestSha256 ?? 'unknown'}, got ${computedActionDigest}.`
    );
  }

  if (plan.actionCount !== actions.length || planReceipt.actionCount !== actions.length) {
    throw new Error(
      `Windows host replay actuator action count mismatch: plan=${plan.actionCount}, receipt=${planReceipt.actionCount}, ledger=${actions.length}.`
    );
  }

  const targetMonitorBounds = validateMonitorBounds(
    plan.delivery.targetMonitorBounds ?? plan.delivery.primaryMonitorBounds,
    'target monitor bounds'
  );
  const primaryMonitorBounds = plan.delivery.primaryMonitorBounds
    ? validateMonitorBounds(plan.delivery.primaryMonitorBounds, 'primary monitor bounds')
    : null;
  let previousPacketSequence = 0;
  let previousLogicalReplayTimestamp = -1;

  for (let index = 0; index < actions.length; index += 1) {
    const action = actions[index];
    const ordinal = index + 1;
    if (action.planOrdinal !== ordinal) {
      throw new Error(
        `Windows host replay actuator requires contiguous plan ordinals, but found ${action.planOrdinal} at position ${ordinal}.`
      );
    }
    if (action.packetSequence <= previousPacketSequence) {
      throw new Error(
        `Windows host replay actuator requires strictly increasing packetSequence values, but ${action.packetSequence} followed ${previousPacketSequence}.`
      );
    }
    if (action.logicalReplayTimestamp < previousLogicalReplayTimestamp) {
      throw new Error(
        `Windows host replay actuator requires non-decreasing logicalReplayTimestamp values, but ${action.logicalReplayTimestamp} followed ${previousLogicalReplayTimestamp}.`
      );
    }

    const expectedDispatchKind = resolveExpectedDispatchKind(action.actionKind);
    if (action.dispatchKind !== expectedDispatchKind) {
      throw new Error(
        `Windows host replay actuator action ${ordinal} dispatch kind mismatch: expected ${expectedDispatchKind}, got ${action.dispatchKind ?? 'unknown'}.`
      );
    }

    switch (action.actionKind) {
      case 'pointer-move':
      case 'pointer-click':
        ensureFiniteCoordinate(
          action.hostTargetMonitorX ?? action.hostPrimaryMonitorX,
          `${action.actionKind}.hostTargetMonitorX`
        );
        ensureFiniteCoordinate(
          action.hostTargetMonitorY ?? action.hostPrimaryMonitorY,
          `${action.actionKind}.hostTargetMonitorY`
        );
        ensureWithinMonitorBounds(
          action.hostTargetMonitorX ?? action.hostPrimaryMonitorX,
          action.hostTargetMonitorY ?? action.hostPrimaryMonitorY,
          targetMonitorBounds,
          `${action.actionKind}.hostTargetMonitor`,
          'target monitor bounds'
        );
        break;
      case 'frame-end-reference':
        if (
          Number.isFinite(action.latestHostTargetMonitorX ?? action.latestHostPrimaryMonitorX) &&
          Number.isFinite(action.latestHostTargetMonitorY ?? action.latestHostPrimaryMonitorY)
        ) {
          ensureWithinMonitorBounds(
            action.latestHostTargetMonitorX ?? action.latestHostPrimaryMonitorX,
            action.latestHostTargetMonitorY ?? action.latestHostPrimaryMonitorY,
            targetMonitorBounds,
            'frame-end-reference.latestHostTargetMonitor',
            'target monitor bounds'
          );
        }
        break;
      case 'keyboard-input':
      case 'annotation-marker':
      case 'ungoverned-trigger-marker':
      case 'governed-trigger-marker':
      case 'frame-image-reference':
        break;
      default:
        throw new Error(`Unsupported plan action kind for Windows host replay actuator: ${action.actionKind}`);
    }

    previousPacketSequence = action.packetSequence;
    previousLogicalReplayTimestamp = action.logicalReplayTimestamp;
  }

  return {
    bridgePlanReceiptPath: planReceiptPath,
    planDigestSha256: computedPlanDigest,
    actionDigestSha256: computedActionDigest,
    primaryMonitorBounds,
    targetMonitorBounds,
    targetSurfaceId: planReceipt.delivery?.targetSurfaceId ?? 'windows-host-primary-monitor',
    targetMonitorIndex:
      Number.isInteger(plan.delivery?.targetMonitorIndex) && plan.delivery.targetMonitorIndex >= 0
        ? Number(plan.delivery.targetMonitorIndex)
        : null,
    targetMonitorIsPrimary: plan.delivery?.targetMonitorIsPrimary !== false
  };
}

function materializeHostExecutionEntries(actions, options, planReceipt) {
  return actions.map((action, index) => {
    const targetMonitorX = action.hostTargetMonitorX ?? action.hostPrimaryMonitorX;
    const targetMonitorY = action.hostTargetMonitorY ?? action.hostPrimaryMonitorY;
    const common = {
      dispatchOrdinal: index + 1,
      planOrdinal: action.planOrdinal,
      packetSequence: action.packetSequence,
      logicalReplayTimestamp: action.logicalReplayTimestamp,
      actionKind: action.actionKind,
      dispatchKind: action.dispatchKind,
      sinkId: action.sinkId,
      targetSurfaceId: action.targetSurfaceId,
      mode: options.mode
    };

    switch (action.actionKind) {
      case 'pointer-move':
        return {
          ...common,
          markerOnly: false,
          hostPrimaryMonitorX: targetMonitorX,
          hostPrimaryMonitorY: targetMonitorY,
          hostTargetMonitorX: targetMonitorX,
          hostTargetMonitorY: targetMonitorY
        };
      case 'pointer-click':
        if (action.transitionId !== 1) {
          throw new Error(`Unsupported pointer click transition for Windows host replay actuator: ${action.transitionId}`);
        }
        if (action.buttonId !== 1 && action.buttonId !== 2 && action.buttonId !== 3) {
          throw new Error(`Unsupported pointer button id for Windows host replay actuator: ${action.buttonId}`);
        }
        return {
          ...common,
          markerOnly: false,
          hostPrimaryMonitorX: targetMonitorX,
          hostPrimaryMonitorY: targetMonitorY,
          hostTargetMonitorX: targetMonitorX,
          hostTargetMonitorY: targetMonitorY,
          buttonId: action.buttonId,
          transitionId: action.transitionId
        };
      case 'keyboard-input': {
        const printable = printableAsciiFromUnicodeScalar(action.unicodeScalar);
        if (!printable) {
          throw new Error(
            `Unsupported keyboard unicode scalar for Windows host replay actuator: ${action.unicodeScalar}`
          );
        }

        return {
          ...common,
          markerOnly: false,
          unicodeScalar: action.unicodeScalar,
          printableKey: printable,
          modifierFlags: action.modifierFlags ?? 0,
          keyCode: action.keyCode ?? 0
        };
      }
      case 'annotation-marker':
      case 'ungoverned-trigger-marker':
      case 'governed-trigger-marker':
      case 'frame-image-reference':
      case 'frame-end-reference':
        return {
          ...common,
          markerOnly: true
        };
      default:
        throw new Error(`Unsupported plan action kind for Windows host dispatch: ${action.actionKind}`);
    }
  });
}

function summarizeCounts(entries, key) {
  const counts = {};
  for (const entry of entries) {
    counts[entry[key]] = (counts[entry[key]] ?? 0) + 1;
  }
  return counts;
}

function writeTextFile(filePath, text, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, text, 'utf8');
}

function sleepMilliseconds(milliseconds, deps = {}) {
  if (milliseconds <= 0) {
    return;
  }

  if (deps.sleepImpl) {
    deps.sleepImpl(milliseconds);
    return;
  }

  const array = deps.sleepArray ?? new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(array, 0, 0, milliseconds);
}

function captureSafetyScreenshot(stage, options, deps = {}) {
  const captureImpl =
    deps.captureWindowsPrimaryMonitorReferenceScreenshotImpl ?? captureWindowsPrimaryMonitorReferenceScreenshot;
  const targetLabel = options.targetMonitorIsPrimary
    ? 'primary-monitor'
    : options.targetMonitorIndex === null
    ? 'selected-monitor'
    : `monitor-${options.targetMonitorIndex}`;
  const outputPath = path.join(options.outputDir, 'safety-screenshots', `${stage}-${targetLabel}.png`);
  const receiptPath = `${outputPath}.json`;

  return captureImpl(
    {
      outputPath,
      receiptPath,
      screenBoundsJson: JSON.stringify(options.targetMonitorBounds)
    },
    {
      spawnImpl: deps.screenshotSpawnImpl,
      translateLinuxPathToWindowsImpl: deps.translateLinuxPathToWindowsImpl
    }
  );
}

function resolveWindowsPowershellScriptPath(deps = {}) {
  const translateImpl =
    deps.translateLinuxPathToWindowsImpl ??
    ((value) => translateLinuxPathToWindows(value, deps.pathSpawnSyncImpl ?? spawnSync));
  return translateImpl(powershellActionScriptPath);
}

function buildPowershellActionArgs(windowsScriptPath, entry) {
  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    windowsScriptPath,
    '-DispatchKind',
    entry.dispatchKind
  ];

  switch (entry.actionKind) {
    case 'pointer-move':
      args.push(
        '-HostPrimaryMonitorX',
        String(entry.hostTargetMonitorX ?? entry.hostPrimaryMonitorX),
        '-HostPrimaryMonitorY',
        String(entry.hostTargetMonitorY ?? entry.hostPrimaryMonitorY)
      );
      break;
    case 'pointer-click':
      args.push(
        '-HostPrimaryMonitorX',
        String(entry.hostTargetMonitorX ?? entry.hostPrimaryMonitorX),
        '-HostPrimaryMonitorY',
        String(entry.hostTargetMonitorY ?? entry.hostPrimaryMonitorY),
        '-ButtonId',
        String(entry.buttonId)
      );
      break;
    case 'keyboard-input':
      args.push('-UnicodeScalar', String(entry.unicodeScalar));
      break;
    default:
      throw new Error(`Unsupported Windows host PowerShell action kind: ${entry.actionKind}`);
  }

  return args;
}

function executeDispatchEntries(entries, options, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const executionLedger = [];
  let preSafetyScreenshot = null;
  let postSafetyScreenshot = null;
  let postSafetyScreenshotError = null;
  let stopFileObserved = false;
  let outcome = options.mode === 'execute' ? 'completed' : 'dry-run';

  if (options.mode === 'dry-run') {
    return {
      outcome,
      stopFileObserved,
      preSafetyScreenshot,
      postSafetyScreenshot,
      postSafetyScreenshotError,
      powershellScriptWindowsPath: null,
      executionLedger: entries.map((entry) => ({
        ...entry,
        executed: false,
        exitCode: 0,
        stdout: '',
        stderr: ''
      }))
    };
  }

  if (existsSyncImpl(options.stopFilePath)) {
    return {
      outcome: stopFileOutcome,
      stopFileObserved: true,
      preSafetyScreenshot,
      postSafetyScreenshot,
      postSafetyScreenshotError,
      powershellScriptWindowsPath: null,
      executionLedger
    };
  }

  for (let remaining = options.countdownSeconds; remaining > 0; remaining -= 1) {
    if (existsSyncImpl(options.stopFilePath)) {
      return {
        outcome: stopFileOutcome,
        stopFileObserved: true,
        preSafetyScreenshot,
        postSafetyScreenshot,
        postSafetyScreenshotError,
        powershellScriptWindowsPath: null,
        executionLedger
      };
    }

    if (deps.onCountdownTick) {
      deps.onCountdownTick(remaining);
    }
    sleepMilliseconds(1000, deps);
  }

  preSafetyScreenshot = captureSafetyScreenshot('pre-actuation', options, deps);
  const windowsScriptPath = resolveWindowsPowershellScriptPath(deps);

  for (const entry of entries) {
    if (existsSyncImpl(options.stopFilePath)) {
      outcome = stopFileOutcome;
      stopFileObserved = true;
      break;
    }

    if (entry.markerOnly) {
      executionLedger.push({
        ...entry,
        executed: false,
        exitCode: 0,
        stdout: '',
        stderr: ''
      });
      continue;
    }

    const result = spawnSyncImpl('powershell.exe', buildPowershellActionArgs(windowsScriptPath, entry), {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    });
    const status = result.status ?? 1;
    const stdout = String(result.stdout ?? '').trim();
    const stderr = String(result.stderr ?? '').trim();
    if (status !== 0) {
      throw new Error(
        `Windows host replay actuator dispatch failed for packet ${entry.packetSequence}: ${stderr || stdout || 'unknown error'}`
      );
    }

    const actionResult = stdout ? JSON.parse(stdout) : null;
    executionLedger.push({
      ...entry,
      executed: true,
      exitCode: status,
      stdout,
      stderr,
      actionResult
    });
  }

  try {
    postSafetyScreenshot = captureSafetyScreenshot('post-actuation', options, deps);
  } catch (error) {
    postSafetyScreenshotError = error instanceof Error ? error.message : String(error);
  }

  return {
    outcome,
    stopFileObserved,
    preSafetyScreenshot,
    postSafetyScreenshot,
    postSafetyScreenshotError,
    powershellScriptWindowsPath: windowsScriptPath,
    executionLedger
  };
}

function runWindowsHostPrimaryMonitorReplayActuator(parsedOptions, deps = {}) {
  const planReceipt = readJsonFile(parsedOptions.planReceiptPath, deps);
  const planPath = planReceipt.files?.planPath;
  const actionLedgerPath = planReceipt.files?.actionLedgerPath;
  if (!planPath || !actionLedgerPath) {
    throw new Error('Windows host replay actuator requires one plan receipt that retains both planPath and actionLedgerPath.');
  }

  const plan = readJsonFile(planPath, deps);
  const actionLedger = readActionLedger(actionLedgerPath, deps);
  const validation = validatePlanArtifacts(
    planReceipt,
    plan,
    actionLedger.text,
    actionLedger.actions,
    parsedOptions.planReceiptPath
  );
  const options = resolveEffectiveOptions(parsedOptions, planReceipt, deps);
  const dispatchEntries = materializeHostExecutionEntries(actionLedger.actions, options, planReceipt);
  const execution = executeDispatchEntries(dispatchEntries, options, deps);

  const dispatchLedgerPath = path.join(options.outputDir, dispatchLedgerFileName);
  const dispatchLedgerText = `${execution.executionLedger.map((entry) => JSON.stringify(entry)).join('\n')}\n`;
  writeTextFile(dispatchLedgerPath, dispatchLedgerText, deps);
  const dispatchLedgerDigestSha256 = computeSha256(dispatchLedgerText);

  const receiptPath = path.join(options.outputDir, actuatorReceiptFileName);
  const actionsByKind = summarizeCounts(dispatchEntries, 'actionKind');
  const actionsByDispatchKind = summarizeCounts(dispatchEntries, 'dispatchKind');
  const executedActuationCount = execution.executionLedger.filter((entry) => entry.executed).length;
  const markerOnlyActionCount = dispatchEntries.filter((entry) => entry.markerOnly).length;
  const processedActionCount = execution.executionLedger.length;
  const remainingActionCount = dispatchEntries.length - processedActionCount;
  const actualInputInjected = executedActuationCount > 0;
  const targetControllerDryRun = validation.targetSurfaceId === 'windows-host-primary-monitor'
    ? 'windows-host-primary-monitor-actuator-dry-run'
    : 'windows-host-monitor-actuator-dry-run';
  const targetControllerExecute = validation.targetSurfaceId === 'windows-host-primary-monitor'
    ? 'windows-host-primary-monitor-sendinput'
    : 'windows-host-monitor-sendinput';
  const delivery = {
    targetController:
      options.mode === 'execute'
        ? targetControllerExecute
        : targetControllerDryRun,
    targetSurfaceId: validation.targetSurfaceId,
    replayCoordinateSpace: 'source-primary-monitor',
    primaryMonitorBounds: validation.primaryMonitorBounds,
    targetMonitorBounds: validation.targetMonitorBounds,
    targetMonitorIndex: validation.targetMonitorIndex,
    targetMonitorIsPrimary: validation.targetMonitorIsPrimary,
    primaryMonitorOnly: validation.targetMonitorIsPrimary,
    singleMonitorTargetOnly: true,
    actualInputInjected
  };
  const receipt = {
    schemaVersion: 'windows-host-primary-monitor-replay-actuator-v1',
    sinkId: planReceipt.sinkId,
    mode: options.mode,
    sourceVmProfileId: planReceipt.sourceVmProfileId,
    sourceVmName: planReceipt.sourceVmName,
    transportSchemaId: planReceipt.transportSchemaId,
    logicalTimelineKind: planReceipt.logicalTimelineKind,
    segmentCount: planReceipt.segmentCount,
    actionCount: dispatchEntries.length,
    plannedActionCount: dispatchEntries.length,
    processedActionCount,
    remainingActionCount,
    firstPacketSequence: planReceipt.firstPacketSequence,
    lastPacketSequence: planReceipt.lastPacketSequence,
    firstLogicalReplayTimestamp: planReceipt.firstLogicalReplayTimestamp,
    lastLogicalReplayTimestamp: planReceipt.lastLogicalReplayTimestamp,
    replayViewCounts: planReceipt.replayViewCounts,
    outputDirectory: options.outputDir,
    fixture: summarizeFixtureProfile(options.fixtureProfile),
    files: {
      planReceiptPath: parsedOptions.planReceiptPath,
      planPath,
      planActionLedgerPath: actionLedgerPath,
      dispatchLedgerPath,
      receiptPath
    },
    source: {
      syntheticProofReceiptPath: planReceipt.source?.syntheticProofReceiptPath ?? null,
      syntheticActionLedgerPath: planReceipt.source?.syntheticActionLedgerPath ?? null,
      syntheticActionDigestSha256: planReceipt.source?.syntheticActionDigestSha256 ?? null,
      planDigestSha256: validation.planDigestSha256,
      actionDigestSha256: validation.actionDigestSha256
    },
    delivery,
    safetyGate: {
      mode:
        options.mode === 'execute'
          ? 'countdown-stop-file-sendinput'
          : 'dry-run-only',
      countdownSeconds: options.mode === 'execute' ? options.countdownSeconds : 0,
      stopFilePath: options.mode === 'execute' ? options.stopFilePath : null,
      stopFileObserved: execution.stopFileObserved,
      primaryMonitorOnly: validation.targetMonitorIsPrimary,
      singleMonitorTargetOnly: true,
      actualInputInjected,
      preSafetyScreenshotReceiptPath: execution.preSafetyScreenshot?.receiptPath ?? null,
      postSafetyScreenshotReceiptPath: execution.postSafetyScreenshot?.receiptPath ?? null,
      postSafetyScreenshotStatus:
        options.mode !== 'execute'
          ? 'skipped'
          : execution.postSafetyScreenshot
          ? 'captured'
          : execution.postSafetyScreenshotError
          ? 'failed'
          : 'skipped',
      postSafetyScreenshotError: execution.postSafetyScreenshotError
    },
    execution: {
      outcome: execution.outcome,
      powershellScriptWindowsPath: execution.powershellScriptWindowsPath,
      actionsByKind,
      actionsByDispatchKind,
      markerOnlyActionCount,
      executedActuationCount
    },
    dispatchLedgerDigestSha256
  };
  writeTextFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, deps);
  return receipt;
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }

  return [
    `Windows host replay actuator ready for ${receipt.sourceVmName}`,
    `Mode: ${receipt.mode}`,
    `Outcome: ${receipt.execution.outcome}`,
    `Planned actions: ${receipt.plannedActionCount}`,
    `Processed actions: ${receipt.processedActionCount}`,
    `Receipt: ${receipt.files.receiptPath}`
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runWindowsHostPrimaryMonitorReplayActuator(parsed);
  process.stdout.write(`${renderResult(receipt, parsed.json)}\n`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}

module.exports = {
  defaultOutputRoot: loadFixtureProfile().replay.windowsHostReplayRunRoot,
  parseArgs,
  resolveEffectiveOptions,
  materializeHostExecutionEntries,
  printableAsciiFromUnicodeScalar,
  runWindowsHostPrimaryMonitorReplayActuator
};
