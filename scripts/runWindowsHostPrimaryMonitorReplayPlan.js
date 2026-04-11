#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { loadSyntheticProofReceipt } = require('./runVirtualBoxVmReplayBridge.js');
const { loadFixtureProfile, summarizeFixtureProfile } = require('./loadFixtureProfile.js');

const defaultSinkId = 'windows-host-primary-monitor-plan-v1';
const planReceiptFileName = 'windows-host-primary-monitor-replay-plan-receipt.json';
const planFileName = 'windows-host-primary-monitor-replay-plan.json';
const actionLedgerFileName = 'windows-host-primary-monitor-replay-action-ledger.jsonl';

function usage() {
  return [
    'Usage:',
    '  node scripts/runWindowsHostPrimaryMonitorReplayPlan.js --synthetic-proof-receipt <path> [--fixture-profile <path>] [--output-dir <path>] [--primary-monitor-bounds-json <json>] [--source-monitor-bounds-json <json>] [--target-monitor-index <integer> | --target-monitor-bounds-json <json>] [--json]',
    '',
    'Consume one retained synthetic VM replay proof receipt and retain one governed Windows host replay plan for one explicit target monitor before real host input injection is trusted.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'windows-host-primary-monitor-plan')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'windows-host-primary-monitor-plan';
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
    syntheticProofReceiptPath: null,
    fixtureProfilePath: null,
    outputDir: null,
    primaryMonitorBoundsJson: null,
    sourceMonitorBoundsJson: null,
    targetMonitorBoundsJson: null,
    targetMonitorIndex: null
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
    if (argument === '--synthetic-proof-receipt') {
      parsed.syntheticProofReceiptPath = path.resolve(requireValue(argument, argv[++index]));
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
    if (argument === '--primary-monitor-bounds-json') {
      parsed.primaryMonitorBoundsJson = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--source-monitor-bounds-json') {
      parsed.sourceMonitorBoundsJson = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--target-monitor-bounds-json') {
      parsed.targetMonitorBoundsJson = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--target-monitor-index') {
      parsed.targetMonitorIndex = parseInteger(argument, argv[++index]);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested && !parsed.syntheticProofReceiptPath) {
    throw new Error(`Windows host replay plan requires --synthetic-proof-receipt.\n\n${usage()}`);
  }
  if (
    !parsed.helpRequested &&
    parsed.targetMonitorBoundsJson &&
    parsed.targetMonitorIndex != null
  ) {
    throw new Error('Windows host replay plan accepts only one explicit target selector: --target-monitor-index or --target-monitor-bounds-json.');
  }
  if (!parsed.helpRequested && parsed.targetMonitorIndex != null && parsed.targetMonitorIndex < 0) {
    throw new Error('Windows host replay plan requires --target-monitor-index >= 0.');
  }

  return parsed;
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
    throw new Error(`Windows host replay plan requires finite ${label} with positive width and height.`);
  }

  return {
    x: Number(bounds.x),
    y: Number(bounds.y),
    width: Number(bounds.width),
    height: Number(bounds.height)
  };
}

function parseMonitorBoundsJson(text, flag, label) {
  try {
    return validateMonitorBounds(JSON.parse(String(text)), label);
  } catch (error) {
    throw new Error(
      `Windows host replay plan could not parse ${flag}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function getPrimaryMonitorBounds(deps = {}) {
  if (deps.getPrimaryMonitorBoundsImpl) {
    return validateMonitorBounds(deps.getPrimaryMonitorBoundsImpl(), 'primary monitor bounds');
  }

  const command =
    "Add-Type -AssemblyName System.Windows.Forms; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; [pscustomobject]@{ x=$b.X; y=$b.Y; width=$b.Width; height=$b.Height } | ConvertTo-Json -Compress";
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const result = spawnSyncImpl('powershell.exe', ['-NoProfile', '-Command', command], {
    cwd: '/mnt/c',
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(
      `Windows host replay plan could not resolve the primary monitor bounds: ${stderr || stdout || 'unknown error'}`
    );
  }

  return validateMonitorBounds(JSON.parse(String(result.stdout ?? '').trim()), 'primary monitor bounds');
}

function normalizeDisplayTopology(payload) {
  const screens = Array.isArray(payload) ? payload : payload ? [payload] : [];
  if (screens.length === 0) {
    throw new Error('Windows host replay plan requires one non-empty Windows display topology.');
  }

  return screens.map((screen, index) => ({
    monitorIndex:
      Number.isInteger(screen.monitorIndex) && screen.monitorIndex >= 0
        ? Number(screen.monitorIndex)
        : index,
    deviceName: typeof screen.deviceName === 'string' && screen.deviceName.trim().length > 0
      ? screen.deviceName
      : `display-${index}`,
    isPrimary: screen.isPrimary === true,
    bounds: validateMonitorBounds(screen.bounds, `display topology bounds at index ${index}`)
  }));
}

function getWindowsDisplayTopology(deps = {}) {
  if (deps.getWindowsDisplayTopologyImpl) {
    return normalizeDisplayTopology(deps.getWindowsDisplayTopologyImpl());
  }

  const command = [
    'Add-Type -AssemblyName System.Windows.Forms;',
    '$screens=[System.Windows.Forms.Screen]::AllScreens;',
    '$payload=for($i=0;$i -lt $screens.Length;$i+=1){',
    '$screen=$screens[$i];',
    '$b=$screen.Bounds;',
    '[pscustomobject]@{',
    'monitorIndex=$i;',
    'deviceName=$screen.DeviceName;',
    'isPrimary=[bool]$screen.Primary;',
    'bounds=[pscustomobject]@{ x=$b.X; y=$b.Y; width=$b.Width; height=$b.Height }',
    '}',
    '};',
    '$payload | ConvertTo-Json -Compress'
  ].join(' ');
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const result = spawnSyncImpl('powershell.exe', ['-NoProfile', '-Command', command], {
    cwd: '/mnt/c',
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(
      `Windows host replay plan could not resolve the Windows display topology: ${stderr || stdout || 'unknown error'}`
    );
  }

  return normalizeDisplayTopology(JSON.parse(String(result.stdout ?? '').trim()));
}

function copyBounds(bounds) {
  return {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height
  };
}

function resolvePrimaryDisplay(displayTopology) {
  const primaryDisplay = displayTopology.find((entry) => entry.isPrimary);
  if (!primaryDisplay) {
    throw new Error('Windows host replay plan requires one primary display in the resolved Windows display topology.');
  }

  return primaryDisplay;
}

function resolveTargetMonitor(parsed, deps = {}) {
  const explicitTargetBounds = parsed.targetMonitorBoundsJson
    ? parseMonitorBoundsJson(parsed.targetMonitorBoundsJson, '--target-monitor-bounds-json', 'target monitor bounds')
    : null;
  const legacyPrimaryBounds = parsed.primaryMonitorBoundsJson
    ? parseMonitorBoundsJson(parsed.primaryMonitorBoundsJson, '--primary-monitor-bounds-json', 'primary monitor bounds')
    : null;

  if (explicitTargetBounds) {
    return {
      targetMonitor: {
        selection: 'explicit-target-bounds',
        monitorIndex: null,
        deviceName: null,
        isPrimary: false,
        bounds: explicitTargetBounds
      },
      primaryMonitorBounds: legacyPrimaryBounds
    };
  }

  if (parsed.targetMonitorIndex != null) {
    const displayTopology = getWindowsDisplayTopology(deps);
    const primaryDisplay = resolvePrimaryDisplay(displayTopology);
    const targetMonitor = displayTopology.find((entry) => entry.monitorIndex === parsed.targetMonitorIndex);
    if (!targetMonitor) {
      throw new Error(
        `Windows host replay plan could not find target monitor index ${parsed.targetMonitorIndex}.`
      );
    }

    return {
      targetMonitor: {
        selection: 'display-index',
        monitorIndex: targetMonitor.monitorIndex,
        deviceName: targetMonitor.deviceName,
        isPrimary: targetMonitor.isPrimary,
        bounds: copyBounds(targetMonitor.bounds)
      },
      primaryMonitorBounds: copyBounds(primaryDisplay.bounds)
    };
  }

  if (legacyPrimaryBounds) {
    return {
      targetMonitor: {
        selection: 'legacy-primary-bounds',
        monitorIndex: null,
        deviceName: null,
        isPrimary: true,
        bounds: legacyPrimaryBounds
      },
      primaryMonitorBounds: legacyPrimaryBounds
    };
  }

  const primaryMonitorBounds = getPrimaryMonitorBounds(deps);
  return {
    targetMonitor: {
      selection: 'resolved-primary-display',
      monitorIndex: null,
      deviceName: null,
      isPrimary: true,
      bounds: primaryMonitorBounds
    },
    primaryMonitorBounds
  };
}

function resolveSourceMonitorBounds(parsed, targetMonitor, primaryMonitorBounds) {
  if (parsed.sourceMonitorBoundsJson) {
    return parseMonitorBoundsJson(parsed.sourceMonitorBoundsJson, '--source-monitor-bounds-json', 'source monitor bounds');
  }

  if (parsed.primaryMonitorBoundsJson) {
    return parseMonitorBoundsJson(parsed.primaryMonitorBoundsJson, '--primary-monitor-bounds-json', 'primary monitor bounds');
  }

  if (targetMonitor.isPrimary && primaryMonitorBounds) {
    return copyBounds(primaryMonitorBounds);
  }

  throw new Error(
    'Windows host replay plan requires --source-monitor-bounds-json or legacy --primary-monitor-bounds-json when targeting a non-primary monitor.'
  );
}

function resolveEffectiveOptions(parsed, proofReceipt, deps = {}) {
  const now = deps.now ?? new Date();
  const loadFixtureProfileImpl = deps.loadFixtureProfileImpl ?? loadFixtureProfile;
  const fixtureProfile = loadFixtureProfileImpl(parsed.fixtureProfilePath, deps);
  if (proofReceipt.fixture?.fixtureId && proofReceipt.fixture.fixtureId !== fixtureProfile.fixtureId) {
    throw new Error(
      `Windows host replay plan fixture mismatch: proof receipt targets ${proofReceipt.fixture.fixtureId}, not ${fixtureProfile.fixtureId}.`
    );
  }
  const targetResolution = resolveTargetMonitor(parsed, deps);
  const sourceMonitorBounds = resolveSourceMonitorBounds(
    parsed,
    targetResolution.targetMonitor,
    targetResolution.primaryMonitorBounds
  );
  const sourceVmName = proofReceipt.vmName ?? 'windows-host-primary-monitor';
  const outputDir =
    parsed.outputDir ??
    path.join(
      fixtureProfile.replay.windowsHostReplayPlanRoot,
      `${sanitizePathSegment(sourceVmName)}-${formatUtcPathTimestamp(now)}`
    );
  const targetSurfaceId = targetResolution.targetMonitor.isPrimary
    ? 'windows-host-primary-monitor'
    : 'windows-host-monitor';
  const targetController = targetResolution.targetMonitor.isPrimary
    ? 'windows-host-primary-monitor-dry-run'
    : 'windows-host-monitor-dry-run';

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    syntheticProofReceiptPath: parsed.syntheticProofReceiptPath,
    fixtureProfilePath: fixtureProfile.profilePath,
    fixtureProfile,
    outputDir,
    primaryMonitorBounds: targetResolution.primaryMonitorBounds ? copyBounds(targetResolution.primaryMonitorBounds) : null,
    sourceMonitorBounds,
    targetMonitor: {
      ...targetResolution.targetMonitor,
      bounds: copyBounds(targetResolution.targetMonitor.bounds)
    },
    sinkId: defaultSinkId,
    targetSurfaceId,
    targetController,
    replayCoordinateSpace: 'source-primary-monitor'
  };
}

function ensureFiniteCoordinate(value, label) {
  if (!Number.isFinite(value)) {
    throw new Error(`Windows host replay plan requires ${label} to remain finite.`);
  }
}

function ensureWithinMonitorBounds(x, y, bounds, label, boundsLabel) {
  if (x < bounds.x || y < bounds.y || x >= bounds.x + bounds.width || y >= bounds.y + bounds.height) {
    throw new Error(
      `Windows host replay plan requires ${label} (${x}, ${y}) to remain inside the governed ${boundsLabel} (${bounds.x}, ${bounds.y}, ${bounds.width}, ${bounds.height}).`
    );
  }
}

function mapAxisToTarget(value, sourceStart, sourceExtent, targetStart, targetExtent) {
  const sourceSpan = Math.max(sourceExtent - 1, 1);
  const targetSpan = Math.max(targetExtent - 1, 1);
  const normalized = sourceSpan === 0 ? 0 : (value - sourceStart) / sourceSpan;
  const mapped = targetStart + Math.round(normalized * targetSpan);
  const minimum = targetStart;
  const maximum = targetStart + targetExtent - 1;
  return Math.min(maximum, Math.max(minimum, mapped));
}

function mapSourcePointToTarget(sourceX, sourceY, options, label) {
  ensureWithinMonitorBounds(
    sourceX,
    sourceY,
    options.sourceMonitorBounds,
    label,
    'source monitor bounds'
  );

  return {
    x: mapAxisToTarget(
      sourceX,
      options.sourceMonitorBounds.x,
      options.sourceMonitorBounds.width,
      options.targetMonitor.bounds.x,
      options.targetMonitor.bounds.width
    ),
    y: mapAxisToTarget(
      sourceY,
      options.sourceMonitorBounds.y,
      options.sourceMonitorBounds.height,
      options.targetMonitor.bounds.y,
      options.targetMonitor.bounds.height
    )
  };
}

function resolveDispatchKind(actionKind) {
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
      throw new Error(`Unsupported action kind for Windows host replay plan: ${actionKind}`);
  }
}

function materializeHostPlanActions(actions, options) {
  return actions.map((action, index) => {
    const common = {
      ...action,
      planOrdinal: index + 1,
      sinkId: options.sinkId,
      targetController: options.targetController,
      targetSurfaceId: options.targetSurfaceId,
      replayCoordinateSpace: options.replayCoordinateSpace
    };

    switch (action.actionKind) {
      case 'pointer-move':
      case 'pointer-click': {
        ensureFiniteCoordinate(action.sourceCursorX, `${action.actionKind}.sourceCursorX`);
        ensureFiniteCoordinate(action.sourceCursorY, `${action.actionKind}.sourceCursorY`);
        const mappedTargetPoint = mapSourcePointToTarget(
          action.sourceCursorX,
          action.sourceCursorY,
          options,
          `${action.actionKind}.sourceCursor`
        );

        return {
          ...common,
          dispatchKind: resolveDispatchKind(action.actionKind),
          hostPrimaryMonitorX: mappedTargetPoint.x,
          hostPrimaryMonitorY: mappedTargetPoint.y,
          hostTargetMonitorX: mappedTargetPoint.x,
          hostTargetMonitorY: mappedTargetPoint.y
        };
      }
      case 'frame-end-reference': {
        if (Number.isFinite(action.latestSourceCursorX) && Number.isFinite(action.latestSourceCursorY)) {
          const mappedTargetPoint = mapSourcePointToTarget(
            action.latestSourceCursorX,
            action.latestSourceCursorY,
            options,
            'frame-end-reference.latestSourceCursor'
          );

          return {
            ...common,
            dispatchKind: resolveDispatchKind(action.actionKind),
            latestHostPrimaryMonitorX: mappedTargetPoint.x,
            latestHostPrimaryMonitorY: mappedTargetPoint.y,
            latestHostTargetMonitorX: mappedTargetPoint.x,
            latestHostTargetMonitorY: mappedTargetPoint.y
          };
        }

        return {
          ...common,
          dispatchKind: resolveDispatchKind(action.actionKind)
        };
      }
      default:
        return {
          ...common,
          dispatchKind: resolveDispatchKind(action.actionKind)
        };
    }
  });
}

function summarizeCounts(actions, key) {
  const counts = {};
  for (const action of actions) {
    counts[action[key]] = (counts[action[key]] ?? 0) + 1;
  }
  return counts;
}

function writeTextFile(filePath, text, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, text, 'utf8');
}

function computeSha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function runWindowsHostPrimaryMonitorReplayPlan(parsedOptions, deps = {}) {
  const proof = loadSyntheticProofReceipt(parsedOptions.syntheticProofReceiptPath, deps);
  const options = resolveEffectiveOptions(parsedOptions, proof.proofReceipt, deps);
  const planActions = materializeHostPlanActions(proof.actions, options);
  const actionsByKind = summarizeCounts(planActions, 'actionKind');
  const actionsByDispatchKind = summarizeCounts(planActions, 'dispatchKind');

  const actionLedgerText = `${planActions.map((action) => JSON.stringify(action)).join('\n')}\n`;
  const actionDigestSha256 = computeSha256(actionLedgerText);
  const actionLedgerPath = path.join(options.outputDir, actionLedgerFileName);
  writeTextFile(actionLedgerPath, actionLedgerText, deps);

  const plan = {
    schemaVersion: 'windows-host-primary-monitor-replay-plan-v1',
    sinkId: options.sinkId,
    fixture: summarizeFixtureProfile(options.fixtureProfile),
    source: {
      syntheticProofReceiptPath: options.syntheticProofReceiptPath,
      syntheticActionLedgerPath: proof.proofReceipt.files.actionLedgerPath,
      syntheticActionDigestSha256: proof.validation.actionDigestSha256,
      syntheticVmProfileId: proof.proofReceipt.vmProfileId,
      syntheticVmName: proof.proofReceipt.vmName,
      transportSchemaId: proof.proofReceipt.transportSchemaId
    },
    delivery: {
      targetController: options.targetController,
      targetSurfaceId: options.targetSurfaceId,
      replayCoordinateSpace: options.replayCoordinateSpace,
      sourceMonitorBounds: options.sourceMonitorBounds,
      primaryMonitorBounds: options.primaryMonitorBounds,
      targetMonitorBounds: options.targetMonitor.bounds,
      targetMonitorIndex: options.targetMonitor.monitorIndex,
      targetMonitorDeviceName: options.targetMonitor.deviceName,
      targetMonitorIsPrimary: options.targetMonitor.isPrimary,
      targetMonitorSelection: options.targetMonitor.selection,
      primaryMonitorOnly: options.targetMonitor.isPrimary,
      singleMonitorTargetOnly: true,
      actualInputInjected: false
    },
    actionCount: planActions.length,
    actionsByKind,
    actionsByDispatchKind,
    firstPacketSequence: planActions[0]?.packetSequence ?? 0,
    lastPacketSequence: planActions[planActions.length - 1]?.packetSequence ?? 0,
    firstLogicalReplayTimestamp: planActions[0]?.logicalReplayTimestamp ?? 0,
    lastLogicalReplayTimestamp: planActions[planActions.length - 1]?.logicalReplayTimestamp ?? 0,
    actionDigestSha256
  };
  const planText = `${JSON.stringify(plan, null, 2)}\n`;
  const planDigestSha256 = computeSha256(planText);
  const planPath = path.join(options.outputDir, planFileName);
  writeTextFile(planPath, planText, deps);

  const receiptPath = path.join(options.outputDir, planReceiptFileName);
  const receipt = {
    schemaVersion: 'windows-host-primary-monitor-replay-plan-receipt-v1',
    sinkId: options.sinkId,
    sourceVmProfileId: proof.proofReceipt.vmProfileId,
    sourceVmName: proof.proofReceipt.vmName,
    transportSchemaId: proof.proofReceipt.transportSchemaId,
    logicalTimelineKind: proof.proofReceipt.logicalTimelineKind,
    segmentCount: proof.proofReceipt.segmentCount,
    actionCount: planActions.length,
    firstPacketSequence: plan.firstPacketSequence,
    lastPacketSequence: plan.lastPacketSequence,
    firstLogicalReplayTimestamp: plan.firstLogicalReplayTimestamp,
    lastLogicalReplayTimestamp: plan.lastLogicalReplayTimestamp,
    replayViewCounts: proof.proofReceipt.replayViewCounts,
    outputDirectory: options.outputDir,
    fixture: plan.fixture,
    files: {
      actionLedgerPath,
      planPath,
      receiptPath
    },
    source: plan.source,
    delivery: plan.delivery,
    safetyGate: {
      mode: 'dry-run-only',
      actualInputInjected: false,
      primaryMonitorOnly: options.targetMonitor.isPrimary,
      singleMonitorTargetOnly: true
    },
    actionDigestSha256,
    planDigestSha256,
    actionsByKind,
    actionsByDispatchKind
  };
  writeTextFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, deps);
  return receipt;
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }

  return [
    'Windows host replay plan ready',
    `Source proof VM: ${receipt.sourceVmName}`,
    `Actions: ${receipt.actionCount}`,
    `Target monitor: ${
      receipt.delivery.targetMonitorIndex === null || receipt.delivery.targetMonitorIndex === undefined
        ? receipt.delivery.targetMonitorSelection
        : `index ${receipt.delivery.targetMonitorIndex}`
    }`,
    `Plan: ${receipt.files.planPath}`,
    `Ledger: ${receipt.files.actionLedgerPath}`,
    `Receipt: ${receipt.files.receiptPath}`
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runWindowsHostPrimaryMonitorReplayPlan(parsed);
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
  defaultOutputRoot: loadFixtureProfile().replay.windowsHostReplayPlanRoot,
  defaultSinkId,
  parseArgs,
  resolveEffectiveOptions,
  getPrimaryMonitorBounds,
  getWindowsDisplayTopology,
  materializeHostPlanActions,
  runWindowsHostPrimaryMonitorReplayPlan
};
