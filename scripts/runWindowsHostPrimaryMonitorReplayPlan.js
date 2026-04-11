#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { loadSyntheticProofReceipt } = require('./runVirtualBoxVmReplayBridge.js');

const defaultOutputRoot = '/mnt/e/VI History Suite/vm-review-capture/windows-host-primary-monitor-replay-plans';
const defaultSinkId = 'windows-host-primary-monitor-plan-v1';
const planReceiptFileName = 'windows-host-primary-monitor-replay-plan-receipt.json';
const planFileName = 'windows-host-primary-monitor-replay-plan.json';
const actionLedgerFileName = 'windows-host-primary-monitor-replay-action-ledger.jsonl';

function usage() {
  return [
    'Usage:',
    '  node scripts/runWindowsHostPrimaryMonitorReplayPlan.js --synthetic-proof-receipt <path> [--output-dir <path>] [--primary-monitor-bounds-json <json>] [--json]',
    '',
    'Consume one retained synthetic VM replay proof receipt and retain one governed Windows host primary-monitor replay plan before real host input injection is trusted.'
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

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    syntheticProofReceiptPath: null,
    outputDir: null,
    primaryMonitorBoundsJson: null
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
    if (argument === '--output-dir') {
      parsed.outputDir = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--primary-monitor-bounds-json') {
      parsed.primaryMonitorBoundsJson = requireValue(argument, argv[++index]);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested && !parsed.syntheticProofReceiptPath) {
    throw new Error(`Windows host replay plan requires --synthetic-proof-receipt.\n\n${usage()}`);
  }

  return parsed;
}

function validatePrimaryMonitorBounds(bounds) {
  if (
    !bounds ||
    !Number.isFinite(bounds.x) ||
    !Number.isFinite(bounds.y) ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    bounds.width <= 0 ||
    bounds.height <= 0
  ) {
    throw new Error('Windows host replay plan requires finite primary monitor bounds with positive width and height.');
  }

  return {
    x: Number(bounds.x),
    y: Number(bounds.y),
    width: Number(bounds.width),
    height: Number(bounds.height)
  };
}

function parsePrimaryMonitorBoundsJson(text) {
  try {
    return validatePrimaryMonitorBounds(JSON.parse(String(text)));
  } catch (error) {
    throw new Error(
      `Windows host replay plan could not parse --primary-monitor-bounds-json: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function getPrimaryMonitorBounds(deps = {}) {
  if (deps.getPrimaryMonitorBoundsImpl) {
    return validatePrimaryMonitorBounds(deps.getPrimaryMonitorBoundsImpl());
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

  return validatePrimaryMonitorBounds(JSON.parse(String(result.stdout ?? '').trim()));
}

function resolveEffectiveOptions(parsed, proofReceipt, deps = {}) {
  const now = deps.now ?? new Date();
  const primaryMonitorBounds = parsed.primaryMonitorBoundsJson
    ? parsePrimaryMonitorBoundsJson(parsed.primaryMonitorBoundsJson)
    : getPrimaryMonitorBounds(deps);
  const sourceVmName = proofReceipt.vmName ?? 'windows-host-primary-monitor';
  const outputDir =
    parsed.outputDir ??
    path.join(defaultOutputRoot, `${sanitizePathSegment(sourceVmName)}-${formatUtcPathTimestamp(now)}`);

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    syntheticProofReceiptPath: parsed.syntheticProofReceiptPath,
    outputDir,
    primaryMonitorBounds,
    sinkId: defaultSinkId,
    targetSurfaceId: 'windows-host-primary-monitor',
    targetController: 'windows-host-primary-monitor-dry-run',
    replayCoordinateSpace: 'source-primary-monitor'
  };
}

function ensureFiniteCoordinate(value, label) {
  if (!Number.isFinite(value)) {
    throw new Error(`Windows host replay plan requires ${label} to remain finite.`);
  }
}

function ensureWithinPrimaryMonitorBounds(x, y, bounds, label) {
  if (x < bounds.x || y < bounds.y || x >= bounds.x + bounds.width || y >= bounds.y + bounds.height) {
    throw new Error(
      `Windows host replay plan requires ${label} (${x}, ${y}) to remain inside the governed primary monitor bounds (${bounds.x}, ${bounds.y}, ${bounds.width}, ${bounds.height}).`
    );
  }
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
        ensureWithinPrimaryMonitorBounds(
          action.sourceCursorX,
          action.sourceCursorY,
          options.primaryMonitorBounds,
          `${action.actionKind}.sourceCursor`
        );

        return {
          ...common,
          dispatchKind: resolveDispatchKind(action.actionKind),
          hostPrimaryMonitorX: action.sourceCursorX,
          hostPrimaryMonitorY: action.sourceCursorY
        };
      }
      case 'frame-end-reference': {
        if (Number.isFinite(action.latestSourceCursorX) && Number.isFinite(action.latestSourceCursorY)) {
          ensureWithinPrimaryMonitorBounds(
            action.latestSourceCursorX,
            action.latestSourceCursorY,
            options.primaryMonitorBounds,
            'frame-end-reference.latestSourceCursor'
          );
        }

        return {
          ...common,
          dispatchKind: resolveDispatchKind(action.actionKind),
          latestHostPrimaryMonitorX: action.latestSourceCursorX,
          latestHostPrimaryMonitorY: action.latestSourceCursorY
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
      primaryMonitorBounds: options.primaryMonitorBounds,
      primaryMonitorOnly: true,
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
      primaryMonitorOnly: true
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
    'Windows host primary-monitor replay plan ready',
    `Source proof VM: ${receipt.sourceVmName}`,
    `Actions: ${receipt.actionCount}`,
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
  defaultOutputRoot,
  defaultSinkId,
  parseArgs,
  resolveEffectiveOptions,
  getPrimaryMonitorBounds,
  materializeHostPlanActions,
  runWindowsHostPrimaryMonitorReplayPlan
};
