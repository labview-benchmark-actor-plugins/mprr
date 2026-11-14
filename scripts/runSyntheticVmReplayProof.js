#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { GovernedProfiles } = require('./runInstalledRuntimeVirtualBoxVmBootstrap.js');
const { loadFixtureProfile, summarizeFixtureProfile } = require('./loadFixtureProfile.js');

const repoRoot = path.resolve(__dirname, '..');
const defaultReaderProjectPath = path.join(
  repoRoot,
  'tools',
  'review-capture-transport-reader',
  'ReviewCaptureTransportReader.csproj'
);
const defaultVmProfile = 'ubuntu-24.04-lts-desktop-amd64';
const defaultSyntheticSinkId = 'virtualbox-vm-client-synthetic-proof-v1';
const proofReceiptFileName = 'synthetic-vm-replay-proof-receipt.json';
const actionLedgerFileName = 'synthetic-vm-replay-action-ledger.jsonl';

function usage() {
  return [
    'Usage:',
    '  node scripts/runSyntheticVmReplayProof.js (--fixture-manifest <path> | --segment <path>) [--fixture-profile <path>] [--output-dir <path>] [--vm-profile <id>] [--vm-name <name>] [--json]',
    '',
    'Project one governed normalized replay plan through the reader and retain one synthetic VirtualBox-target replay-proof action ledger plus one receipt before real VM replay is trusted.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'synthetic-proof')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'synthetic-proof';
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
    fixtureManifestPath: null,
    segmentPath: null,
    fixtureProfilePath: null,
    outputDir: null,
    vmProfile: defaultVmProfile,
    vmName: null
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
    if (argument === '--fixture-manifest') {
      parsed.fixtureManifestPath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--segment') {
      parsed.segmentPath = path.resolve(requireValue(argument, argv[++index]));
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
    if (argument === '--vm-profile') {
      parsed.vmProfile = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--vm-name') {
      parsed.vmName = requireValue(argument, argv[++index]);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (parsed.fixtureManifestPath && parsed.segmentPath) {
    throw new Error('--fixture-manifest and --segment cannot be used together.');
  }

  if (!parsed.helpRequested && !parsed.fixtureManifestPath && !parsed.segmentPath) {
    throw new Error(`Synthetic VM replay proof requires --fixture-manifest or --segment.\n\n${usage()}`);
  }

  return parsed;
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadFixtureProfileImpl = deps.loadFixtureProfileImpl ?? loadFixtureProfile;
  const fixtureProfile = loadFixtureProfileImpl(parsed.fixtureProfilePath, deps);
  const profile = GovernedProfiles[parsed.vmProfile];
  if (!profile) {
    throw new Error(`Unsupported vm profile: ${parsed.vmProfile}`);
  }

  const vmName = parsed.vmName ?? profile.vmName;
  const outputDir =
    parsed.outputDir ??
    path.join(
      fixtureProfile.replay.syntheticProofRoot,
      `${sanitizePathSegment(vmName)}-${formatUtcPathTimestamp(now)}`
    );

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    fixtureManifestPath: parsed.fixtureManifestPath,
    segmentPath: parsed.segmentPath,
    fixtureProfilePath: fixtureProfile.profilePath,
    fixtureProfile,
    outputDir,
    vmProfile: parsed.vmProfile,
    vmName,
    syntheticSinkId: defaultSyntheticSinkId
  };
}

function loadReplayPlan(options, deps = {}) {
  if (deps.projectReplayPlanImpl) {
    return deps.projectReplayPlanImpl(options);
  }

  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const readerProjectPath = deps.readerProjectPath ?? defaultReaderProjectPath;
  const args = ['run', '--project', readerProjectPath, '--'];
  if (options.fixtureManifestPath) {
    args.push('--fixture-manifest', options.fixtureManifestPath);
  } else {
    args.push('--segment', options.segmentPath);
  }
  args.push('--replay-plan', '--json');

  const result = spawnSyncImpl('dotnet', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  const stdout = String(result.stdout ?? '').trim();
  const stderr = String(result.stderr ?? '').trim();
  if ((result.status ?? 1) !== 0) {
    let failurePayload = null;
    if (stdout) {
      try {
        failurePayload = JSON.parse(stdout);
      } catch {
        failurePayload = null;
      }
    }

    const classification = failurePayload?.corruptionClass ? `${failurePayload.corruptionClass}: ` : '';
    throw new Error(
      `Synthetic VM replay proof could not project a replay plan: ${classification}${stderr || stdout || 'reader failed'}`.trim()
    );
  }

  const payload = JSON.parse(stdout || '{}');
  if (!payload.replayPlan) {
    throw new Error('Synthetic VM replay proof expected replayPlan JSON from the transport reader.');
  }

  return payload;
}

function normalizeActionForPortableDigest(action) {
  if (!action || typeof action.segmentPath !== 'string') {
    return action;
  }
  return { ...action, segmentPath: path.posix.basename(action.segmentPath.replace(/\\/g, '/')) };
}

function materializeSyntheticVmReplayActions(replayPlan, options) {
  if (!Array.isArray(replayPlan.timeline) || replayPlan.timeline.length === 0) {
    throw new Error('Synthetic VM replay proof requires one non-empty replay timeline.');
  }

  return replayPlan.timeline.map((entry, index) => {
    const common = {
      actionOrdinal: index + 1,
      sinkId: options.syntheticSinkId,
      vmProfileId: options.vmProfile,
      vmName: options.vmName,
      packetSequence: entry.packetSequence,
      logicalReplayTimestamp: entry.logicalReplayTimestamp,
      segmentIndex: entry.segmentIndex,
      segmentPath: entry.segmentPath,
      frameIndex: entry.frameIndex
    };

    switch (entry.kind) {
      case 'cursor-sample':
        ensureFiniteCoordinate(entry.cursorSample?.mappedVmClientX, 'cursorSample.mappedVmClientX');
        ensureFiniteCoordinate(entry.cursorSample?.mappedVmClientY, 'cursorSample.mappedVmClientY');
        return {
          ...common,
          actionKind: 'pointer-move',
          sourceCursorX: entry.cursorSample.sourceCursorX,
          sourceCursorY: entry.cursorSample.sourceCursorY,
          mappedVmClientX: entry.cursorSample.mappedVmClientX,
          mappedVmClientY: entry.cursorSample.mappedVmClientY,
          pointerStatusFlags: entry.cursorSample.pointerStatusFlags
        };
      case 'click':
        ensureFiniteCoordinate(entry.click?.mappedVmClientX, 'click.mappedVmClientX');
        ensureFiniteCoordinate(entry.click?.mappedVmClientY, 'click.mappedVmClientY');
        return {
          ...common,
          actionKind: 'pointer-click',
          sourceCursorX: entry.click.sourceCursorX,
          sourceCursorY: entry.click.sourceCursorY,
          mappedVmClientX: entry.click.mappedVmClientX,
          mappedVmClientY: entry.click.mappedVmClientY,
          buttonId: entry.click.buttonId,
          transitionId: entry.click.transitionId,
          modifierFlags: entry.click.modifierFlags,
          clickOrdinalWithinFrame: entry.click.clickOrdinalWithinFrame
        };
      case 'keyboard':
        return {
          ...common,
          actionKind: 'keyboard-input',
          keyTransitionId: entry.keyboard.keyTransitionId,
          keyboardDeviceClass: entry.keyboard.keyboardDeviceClass,
          modifierFlags: entry.keyboard.modifierFlags,
          keyCode: entry.keyboard.keyCode,
          unicodeScalar: entry.keyboard.unicodeScalar
        };
      case 'operator-annotation':
        return {
          ...common,
          actionKind: 'annotation-marker',
          recordId: entry.text.recordId,
          classificationCode: entry.text.classificationCode,
          relatedFrameIndex: entry.text.relatedFrameIndex,
          text: entry.text.text
        };
      case 'ungoverned-trigger':
        return {
          ...common,
          actionKind: 'ungoverned-trigger-marker',
          recordId: entry.text.recordId,
          classificationCode: entry.text.classificationCode,
          relatedFrameIndex: entry.text.relatedFrameIndex,
          text: entry.text.text
        };
      case 'governed-trigger':
        return {
          ...common,
          actionKind: 'governed-trigger-marker',
          recordId: entry.text.recordId,
          classificationCode: entry.text.classificationCode,
          relatedFrameIndex: entry.text.relatedFrameIndex,
          text: entry.text.text
        };
      case 'frame-image':
        return {
          ...common,
          actionKind: 'frame-image-reference',
          widthPixels: entry.frameImage.widthPixels,
          heightPixels: entry.frameImage.heightPixels,
          imageFormatCode: entry.frameImage.imageFormatCode,
          payloadEncodingCode: entry.frameImage.payloadEncodingCode,
          payloadBodyByteCount: entry.frameImage.payloadBodyByteCount
        };
      case 'frame-end':
        return {
          ...common,
          actionKind: 'frame-end-reference',
          frameFlags: entry.frameEnd.frameFlags,
          clickFlags: entry.frameEnd.clickFlags,
          keyFlags: entry.frameEnd.keyFlags,
          latestSourceCursorX: entry.frameEnd.latestSourceCursorX,
          latestSourceCursorY: entry.frameEnd.latestSourceCursorY,
          latestMappedVmClientX: entry.frameEnd.latestMappedVmClientX,
          latestMappedVmClientY: entry.frameEnd.latestMappedVmClientY,
          latestKeyCode: entry.frameEnd.latestKeyCode,
          latestUnicodeScalar: entry.frameEnd.latestUnicodeScalar
        };
      default:
        throw new Error(`Unsupported replay timeline kind for synthetic VM proof: ${entry.kind}`);
    }
  });
}

function ensureFiniteCoordinate(value, label) {
  if (!Number.isFinite(value)) {
    throw new Error(`Synthetic VM replay proof requires ${label} to remain finite.`);
  }
}

function executeSyntheticVmProof(actions, options, deps = {}) {
  const dispatchActionImpl = deps.dispatchSyntheticVmActionImpl ?? ((action) => action);
  let previousPacketSequence = 0;
  let previousLogicalReplayTimestamp = -1;
  const actionsByKind = {};

  for (const action of actions) {
    if (action.packetSequence <= previousPacketSequence) {
      throw new Error(
        `Synthetic VM replay proof requires strictly increasing packetSequence values, but ${action.packetSequence} followed ${previousPacketSequence}.`
      );
    }
    if (action.logicalReplayTimestamp < previousLogicalReplayTimestamp) {
      throw new Error(
        `Synthetic VM replay proof requires non-decreasing logicalReplayTimestamp values, but ${action.logicalReplayTimestamp} followed ${previousLogicalReplayTimestamp}.`
      );
    }

    dispatchActionImpl(action, options);
    previousPacketSequence = action.packetSequence;
    previousLogicalReplayTimestamp = action.logicalReplayTimestamp;
    actionsByKind[action.actionKind] = (actionsByKind[action.actionKind] ?? 0) + 1;
  }

  return {
    sinkId: options.syntheticSinkId,
    targetController: 'virtualbox-vm-client',
    replayCoordinateSpace: 'mapped-vm-client-primary',
    executedActionCount: actions.length,
    monotonicPacketSequence: true,
    monotonicLogicalTimeline: true,
    actionsByKind
  };
}

function runSyntheticVmReplayProof(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;

  const replayPayload = loadReplayPlan(options, deps);
  const replayPlan = replayPayload.replayPlan;
  const actions = materializeSyntheticVmReplayActions(replayPlan, options);
  const execution = executeSyntheticVmProof(actions, options, deps);

  mkdirSyncImpl(options.outputDir, { recursive: true });
  const actionLedgerPath = path.join(options.outputDir, actionLedgerFileName);
  const actionLedgerText = `${actions.map((action) => JSON.stringify(action)).join('\n')}\n`;
  writeFileSyncImpl(actionLedgerPath, actionLedgerText, 'utf8');
  const actionDigestSha256 = crypto.createHash('sha256').update(actionLedgerText).digest('hex');
  // Portable cross-plane digest: identical inputs replayed on different hosts embed a host-specific
  // ABSOLUTE segmentPath, so actionDigestSha256 is not comparable across machines. Normalizing
  // segmentPath to its basename yields an output-dir-independent key identical across planes.
  const portableActionLedgerText = `${actions
    .map((action) => JSON.stringify(normalizeActionForPortableDigest(action)))
    .join('\n')}\n`;
  const portableActionDigestSha256 = crypto
    .createHash('sha256')
    .update(portableActionLedgerText)
    .digest('hex');

  const receiptPath = path.join(options.outputDir, proofReceiptFileName);
  const receipt = {
    schemaVersion: 'synthetic-vm-replay-proof-v1',
    sinkId: options.syntheticSinkId,
    vmProfileId: options.vmProfile,
    vmName: options.vmName,
    fixture: summarizeFixtureProfile(options.fixtureProfile),
    replayPlanSource: {
      fixtureManifestPath: options.fixtureManifestPath,
      segmentPath: options.segmentPath
    },
    outputDirectory: options.outputDir,
    files: {
      actionLedgerPath,
      receiptPath
    },
    transportSchemaId: replayPlan.transportSchemaId,
    logicalTimelineKind: replayPlan.logicalTimelineKind,
    logicalTimelineSeamTick: replayPlan.logicalTimelineSeamTick,
    segmentCount: replayPlan.segmentCount,
    packetCount: replayPlan.packetCount,
    actionCount: actions.length,
    firstPacketSequence: replayPlan.firstPacketSequence,
    lastPacketSequence: replayPlan.lastPacketSequence,
    firstLogicalReplayTimestamp: replayPlan.timeline[0].logicalReplayTimestamp,
    lastLogicalReplayTimestamp: replayPlan.timeline[replayPlan.timeline.length - 1].logicalReplayTimestamp,
    replayViewCounts: {
      cursorPath: replayPlan.cursorPath.length,
      clicks: replayPlan.clicks.length,
      keyboardPath: replayPlan.keyboardPath.length,
      operatorAnnotations: replayPlan.operatorAnnotations.length,
      ungovernedTriggers: replayPlan.ungovernedTriggers.length,
      governedTriggers: replayPlan.governedTriggers.length,
      frameReferences: replayPlan.frameReferences.length
    },
    actionDigestSha256,
    portableActionDigestSha256,
    execution,
    fixtureManifestValidation: replayPayload.fixtureManifestValidation ?? null
  };

  writeFileSyncImpl(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  return receipt;
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }

  return [
    `Synthetic VM replay proof ready for ${receipt.vmName}`,
    `Profile: ${receipt.vmProfileId}`,
    `Actions: ${receipt.actionCount}`,
    `Segments: ${receipt.segmentCount}`,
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

  const receipt = runSyntheticVmReplayProof(parsed);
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
  defaultOutputRoot: loadFixtureProfile().replay.syntheticProofRoot,
  defaultSyntheticSinkId,
  parseArgs,
  resolveEffectiveOptions,
  loadReplayPlan,
  materializeSyntheticVmReplayActions,
  executeSyntheticVmProof,
  runSyntheticVmReplayProof
};
