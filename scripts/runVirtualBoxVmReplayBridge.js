#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const {
  GovernedProfiles,
  readVmSharedFolderHostPath,
  resolveVBoxManageCommand,
  translateWindowsPathToWsl
} = require('./runInstalledRuntimeVirtualBoxVmBootstrap.js');
const { defaultSyntheticSinkId } = require('./runSyntheticVmReplayProof.js');
const { loadFixtureProfile, summarizeFixtureProfile } = require('./loadFixtureProfile.js');

const defaultBridgeSinkId = 'virtualbox-shared-folder-replay-bridge-v1';
const defaultInboxSegments = ['mprr-replay-bridge', 'inbox'];
const bridgeReceiptFileName = 'virtualbox-vm-replay-bridge-receipt.json';
const bridgeEnvelopeFileName = 'virtualbox-vm-replay-bridge-envelope.json';
const bridgeActionLedgerFileName = 'virtualbox-vm-replay-bridge-action-ledger.jsonl';

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmReplayBridge.js --synthetic-proof-receipt <path> [--fixture-profile <path>] [--output-dir <path>] [--shared-folder-root <path>] [--vm-profile <id>] [--vm-name <name>] [--json]',
    '',
    'Consume one governed synthetic VM replay proof receipt, revalidate the retained action ledger, and stage one VirtualBox shared-folder replay bridge envelope plus action ledger for later guest-side replay.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'vm-replay-bridge')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'vm-replay-bridge';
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
    fixtureProfilePath: null,
    outputDir: null,
    sharedFolderRoot: null,
    vmProfile: null,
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
    if (argument === '--shared-folder-root') {
      parsed.sharedFolderRoot = path.resolve(requireValue(argument, argv[++index]));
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

  if (!parsed.helpRequested && !parsed.syntheticProofReceiptPath) {
    throw new Error(`VirtualBox replay bridge requires --synthetic-proof-receipt.\n\n${usage()}`);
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

function resolveEffectiveOptions(parsed, proofReceipt, deps = {}) {
  const now = deps.now ?? new Date();
  const loadFixtureProfileImpl = deps.loadFixtureProfileImpl ?? loadFixtureProfile;
  const fixtureProfile = loadFixtureProfileImpl(parsed.fixtureProfilePath, deps);
  if (proofReceipt.fixture?.fixtureId && proofReceipt.fixture.fixtureId !== fixtureProfile.fixtureId) {
    throw new Error(
      `VirtualBox replay bridge fixture mismatch: proof receipt targets ${proofReceipt.fixture.fixtureId}, not ${fixtureProfile.fixtureId}.`
    );
  }
  const vmProfile = parsed.vmProfile ?? proofReceipt.vmProfileId;
  if (parsed.vmProfile && parsed.vmProfile !== proofReceipt.vmProfileId) {
    throw new Error(
      `VirtualBox replay bridge vm profile mismatch: proof receipt targets ${proofReceipt.vmProfileId}, not ${parsed.vmProfile}.`
    );
  }

  const profile = GovernedProfiles[vmProfile];
  if (!profile) {
    throw new Error(`Unsupported vm profile: ${vmProfile}`);
  }

  const vmName = parsed.vmName ?? proofReceipt.vmName ?? profile.vmName;
  if (parsed.vmName && proofReceipt.vmName && parsed.vmName !== proofReceipt.vmName) {
    throw new Error(
      `VirtualBox replay bridge vm name mismatch: proof receipt targets ${proofReceipt.vmName}, not ${parsed.vmName}.`
    );
  }

  // The VM's own shared-folder mapping is the source of truth, not a re-derived default.
  const vboxManageCommand = (deps.resolveVBoxManageCommandImpl ?? resolveVBoxManageCommand)(deps);
  if (!vboxManageCommand) {
    throw new Error('VirtualBox replay bridge requires VBoxManage to read the VM shared-folder mapping.');
  }
  const governedSharedFolderWindowsPath = readVmSharedFolderHostPath(
    vboxManageCommand,
    vmName,
    profile.sharedFolderName,
    deps
  );
  if (!governedSharedFolderWindowsPath) {
    throw new Error(
      `VirtualBox replay bridge found no '${profile.sharedFolderName}' shared-folder mapping on VM ${vmName}.`
    );
  }
  const sharedFolderRoot =
    parsed.sharedFolderRoot ?? translateWindowsPathToWsl(governedSharedFolderWindowsPath);
  if (!sharedFolderRoot) {
    throw new Error(
      `VirtualBox replay bridge could not resolve a shared-folder root from ${governedSharedFolderWindowsPath}.`
    );
  }

  const stageId = `${sanitizePathSegment(vmName)}-${formatUtcPathTimestamp(now)}`;
  const outputDir =
    parsed.outputDir ??
    path.join(
      fixtureProfile.replay.virtualBoxSharedFolderBridgeRoot,
      `${sanitizePathSegment(vmName)}-${formatUtcPathTimestamp(now)}`
    );
  const inboxRelativePath = path.posix.join(...defaultInboxSegments, stageId);
  const inboxPath = path.join(sharedFolderRoot, ...defaultInboxSegments, stageId);

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    syntheticProofReceiptPath: parsed.syntheticProofReceiptPath,
    fixtureProfilePath: fixtureProfile.profilePath,
    fixtureProfile,
    outputDir,
    sharedFolderRoot,
    vmProfile,
    vmName,
    bridgeSinkId: defaultBridgeSinkId,
    sharedFolderName: profile.sharedFolderName,
    governedSharedFolderWindowsPath,
    governedSharedFolderInboxWindowsPath: path.win32.join(
      governedSharedFolderWindowsPath,
      ...defaultInboxSegments,
      stageId
    ),
    sharedFolderInboxRelativePath: inboxRelativePath,
    sharedFolderInboxPath: inboxPath
  };
}

function computeSha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function validateFiniteCoordinate(value, label) {
  if (!Number.isFinite(value)) {
    throw new Error(`VirtualBox replay bridge requires ${label} to remain finite.`);
  }
}

function summarizeActions(actions) {
  const actionsByKind = {};
  for (const action of actions) {
    actionsByKind[action.actionKind] = (actionsByKind[action.actionKind] ?? 0) + 1;
  }
  return actionsByKind;
}

function validateSyntheticProofReceipt(proofReceipt, actionLedgerText, actions) {
  if (proofReceipt.schemaVersion !== 'synthetic-vm-replay-proof-v1') {
    throw new Error(
      `VirtualBox replay bridge requires synthetic-vm-replay-proof-v1 receipts, got ${proofReceipt.schemaVersion ?? 'unknown'}.`
    );
  }

  if (!proofReceipt.files?.actionLedgerPath) {
    throw new Error('VirtualBox replay bridge proof receipt is missing files.actionLedgerPath.');
  }

  if (proofReceipt.sinkId !== defaultSyntheticSinkId) {
    throw new Error(
      `VirtualBox replay bridge requires sinkId ${defaultSyntheticSinkId}, got ${proofReceipt.sinkId ?? 'unknown'}.`
    );
  }

  if (proofReceipt.execution?.sinkId !== proofReceipt.sinkId) {
    throw new Error('VirtualBox replay bridge proof receipt sinkId does not match execution.sinkId.');
  }

  if (proofReceipt.execution?.targetController !== 'virtualbox-vm-client') {
    throw new Error(
      `VirtualBox replay bridge requires targetController virtualbox-vm-client, got ${proofReceipt.execution?.targetController ?? 'unknown'}.`
    );
  }

  if (proofReceipt.execution?.replayCoordinateSpace !== 'mapped-vm-client-primary') {
    throw new Error(
      `VirtualBox replay bridge requires replayCoordinateSpace mapped-vm-client-primary, got ${proofReceipt.execution?.replayCoordinateSpace ?? 'unknown'}.`
    );
  }

  if (!proofReceipt.execution?.monotonicPacketSequence || !proofReceipt.execution?.monotonicLogicalTimeline) {
    throw new Error('VirtualBox replay bridge requires a monotonic synthetic proof execution receipt.');
  }

  const computedDigest = computeSha256(actionLedgerText);
  if (proofReceipt.actionDigestSha256 !== computedDigest) {
    throw new Error(
      `VirtualBox replay bridge action ledger digest mismatch: expected ${proofReceipt.actionDigestSha256 ?? 'unknown'}, got ${computedDigest}.`
    );
  }

  if (proofReceipt.actionCount !== actions.length) {
    throw new Error(
      `VirtualBox replay bridge action count mismatch: receipt says ${proofReceipt.actionCount}, ledger has ${actions.length}.`
    );
  }

  if (proofReceipt.execution?.executedActionCount !== actions.length) {
    throw new Error(
      `VirtualBox replay bridge executed action count mismatch: execution says ${proofReceipt.execution?.executedActionCount}, ledger has ${actions.length}.`
    );
  }

  let previousPacketSequence = 0;
  let previousLogicalReplayTimestamp = -1;
  for (let index = 0; index < actions.length; index += 1) {
    const action = actions[index];
    const ordinal = index + 1;
    if (action.actionOrdinal !== ordinal) {
      throw new Error(
        `VirtualBox replay bridge requires contiguous action ordinals, but found ${action.actionOrdinal} at position ${ordinal}.`
      );
    }
    if (action.packetSequence <= previousPacketSequence) {
      throw new Error(
        `VirtualBox replay bridge requires strictly increasing packetSequence values, but ${action.packetSequence} followed ${previousPacketSequence}.`
      );
    }
    if (action.logicalReplayTimestamp < previousLogicalReplayTimestamp) {
      throw new Error(
        `VirtualBox replay bridge requires non-decreasing logicalReplayTimestamp values, but ${action.logicalReplayTimestamp} followed ${previousLogicalReplayTimestamp}.`
      );
    }
    if (action.vmProfileId !== proofReceipt.vmProfileId) {
      throw new Error(
        `VirtualBox replay bridge action ${ordinal} vmProfileId mismatch: ${action.vmProfileId} vs ${proofReceipt.vmProfileId}.`
      );
    }
    if (action.vmName !== proofReceipt.vmName) {
      throw new Error(
        `VirtualBox replay bridge action ${ordinal} vmName mismatch: ${action.vmName} vs ${proofReceipt.vmName}.`
      );
    }

    switch (action.actionKind) {
      case 'pointer-move':
      case 'pointer-click':
        validateFiniteCoordinate(action.mappedVmClientX, `${action.actionKind}.mappedVmClientX`);
        validateFiniteCoordinate(action.mappedVmClientY, `${action.actionKind}.mappedVmClientY`);
        break;
      case 'keyboard-input':
      case 'annotation-marker':
      case 'ungoverned-trigger-marker':
      case 'governed-trigger-marker':
      case 'frame-image-reference':
      case 'frame-end-reference':
        break;
      default:
        throw new Error(`Unsupported synthetic replay action kind for VirtualBox bridge: ${action.actionKind}`);
    }

    previousPacketSequence = action.packetSequence;
    previousLogicalReplayTimestamp = action.logicalReplayTimestamp;
  }

  return {
    actionDigestSha256: computedDigest,
    actionsByKind: summarizeActions(actions)
  };
}

function resolveDispatchKind(actionKind) {
  switch (actionKind) {
    case 'pointer-move':
      return 'guest-pointer-move';
    case 'pointer-click':
      return 'guest-pointer-click';
    case 'keyboard-input':
      return 'guest-keyboard-input';
    case 'annotation-marker':
      return 'guest-annotation-marker';
    case 'ungoverned-trigger-marker':
      return 'guest-ungoverned-trigger-marker';
    case 'governed-trigger-marker':
      return 'guest-governed-trigger-marker';
    case 'frame-image-reference':
      return 'guest-frame-image-reference';
    case 'frame-end-reference':
      return 'guest-frame-end-reference';
    default:
      throw new Error(`Unsupported action kind for VirtualBox bridge dispatch: ${actionKind}`);
  }
}

function materializeBridgeActions(actions, options) {
  return actions.map((action, index) => ({
    ...action,
    bridgeOrdinal: index + 1,
    bridgeSinkId: options.bridgeSinkId,
    bridgeKind: 'virtualbox-shared-folder-guest-adapter',
    bridgeDispatchKind: resolveDispatchKind(action.actionKind),
    sharedFolderName: options.sharedFolderName,
    sharedFolderInboxRelativePath: options.sharedFolderInboxRelativePath
  }));
}

function summarizeDispatchKinds(actions) {
  const actionsByDispatchKind = {};
  for (const action of actions) {
    actionsByDispatchKind[action.bridgeDispatchKind] =
      (actionsByDispatchKind[action.bridgeDispatchKind] ?? 0) + 1;
  }
  return actionsByDispatchKind;
}

function writeTextFile(filePath, text, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, text, 'utf8');
}

function loadSyntheticProofReceipt(proofReceiptPath, deps = {}) {
  const proofReceipt = readJsonFile(proofReceiptPath, deps);
  const actionLedger = readActionLedger(proofReceipt.files?.actionLedgerPath, deps);
  const validation = validateSyntheticProofReceipt(proofReceipt, actionLedger.text, actionLedger.actions);

  return {
    proofReceipt,
    actionLedgerText: actionLedger.text,
    actions: actionLedger.actions,
    validation
  };
}

function runVirtualBoxVmReplayBridge(parsedOptions, deps = {}) {
  const proof = loadSyntheticProofReceipt(parsedOptions.syntheticProofReceiptPath, deps);
  const options = resolveEffectiveOptions(parsedOptions, proof.proofReceipt, deps);
  const bridgeActions = materializeBridgeActions(proof.actions, options);
  const actionsByDispatchKind = summarizeDispatchKinds(bridgeActions);

  const bridgeActionLedgerText = `${bridgeActions.map((action) => JSON.stringify(action)).join('\n')}\n`;
  const bridgeActionDigestSha256 = computeSha256(bridgeActionLedgerText);

  const hostActionLedgerPath = path.join(options.outputDir, bridgeActionLedgerFileName);
  const hostEnvelopePath = path.join(options.outputDir, bridgeEnvelopeFileName);
  const receiptPath = path.join(options.outputDir, bridgeReceiptFileName);
  const stagedActionLedgerPath = path.join(options.sharedFolderInboxPath, bridgeActionLedgerFileName);
  const stagedEnvelopePath = path.join(options.sharedFolderInboxPath, bridgeEnvelopeFileName);

  writeTextFile(hostActionLedgerPath, bridgeActionLedgerText, deps);
  writeTextFile(stagedActionLedgerPath, bridgeActionLedgerText, deps);

  const envelope = {
    schemaVersion: 'virtualbox-vm-replay-bridge-envelope-v1',
    bridgeKind: 'virtualbox-shared-folder-guest-adapter',
    bridgeSinkId: options.bridgeSinkId,
    fixture: summarizeFixtureProfile(options.fixtureProfile),
    source: {
      syntheticProofReceiptPath: options.syntheticProofReceiptPath,
      syntheticActionLedgerPath: proof.proofReceipt.files.actionLedgerPath,
      syntheticActionDigestSha256: proof.validation.actionDigestSha256,
      syntheticProofSchemaVersion: proof.proofReceipt.schemaVersion,
      transportSchemaId: proof.proofReceipt.transportSchemaId
    },
    target: {
      vmProfileId: options.vmProfile,
      vmName: options.vmName,
      sharedFolderName: options.sharedFolderName,
      governedSharedFolderWindowsPath: options.governedSharedFolderWindowsPath,
      governedSharedFolderInboxWindowsPath: options.governedSharedFolderInboxWindowsPath,
      sharedFolderRoot: options.sharedFolderRoot,
      sharedFolderInboxPath: options.sharedFolderInboxPath,
      sharedFolderInboxRelativePath: options.sharedFolderInboxRelativePath,
      replayCoordinateSpace: 'mapped-vm-client-primary'
    },
    actionCount: bridgeActions.length,
    actionsByKind: proof.validation.actionsByKind,
    actionsByDispatchKind,
    firstPacketSequence: bridgeActions[0]?.packetSequence ?? 0,
    lastPacketSequence: bridgeActions[bridgeActions.length - 1]?.packetSequence ?? 0,
    firstLogicalReplayTimestamp: bridgeActions[0]?.logicalReplayTimestamp ?? 0,
    lastLogicalReplayTimestamp: bridgeActions[bridgeActions.length - 1]?.logicalReplayTimestamp ?? 0,
    actionDigestSha256: bridgeActionDigestSha256
  };
  const envelopeText = `${JSON.stringify(envelope, null, 2)}\n`;
  const envelopeDigestSha256 = computeSha256(envelopeText);

  writeTextFile(hostEnvelopePath, envelopeText, deps);
  writeTextFile(stagedEnvelopePath, envelopeText, deps);

  const receipt = {
    schemaVersion: 'virtualbox-vm-replay-bridge-v1',
    bridgeKind: 'virtualbox-shared-folder-guest-adapter',
    bridgeSinkId: options.bridgeSinkId,
    vmProfileId: options.vmProfile,
    vmName: options.vmName,
    transportSchemaId: proof.proofReceipt.transportSchemaId,
    logicalTimelineKind: proof.proofReceipt.logicalTimelineKind,
    segmentCount: proof.proofReceipt.segmentCount,
    actionCount: bridgeActions.length,
    firstPacketSequence: envelope.firstPacketSequence,
    lastPacketSequence: envelope.lastPacketSequence,
    firstLogicalReplayTimestamp: envelope.firstLogicalReplayTimestamp,
    lastLogicalReplayTimestamp: envelope.lastLogicalReplayTimestamp,
    replayViewCounts: proof.proofReceipt.replayViewCounts,
    outputDirectory: options.outputDir,
    fixture: summarizeFixtureProfile(options.fixtureProfile),
    files: {
      actionLedgerPath: hostActionLedgerPath,
      envelopePath: hostEnvelopePath,
      receiptPath,
      stagedActionLedgerPath,
      stagedEnvelopePath
    },
    source: {
      syntheticProofReceiptPath: options.syntheticProofReceiptPath,
      syntheticActionLedgerPath: proof.proofReceipt.files.actionLedgerPath,
      syntheticActionDigestSha256: proof.validation.actionDigestSha256
    },
    delivery: {
      targetController: 'virtualbox-shared-folder-guest-adapter',
      sharedFolderName: options.sharedFolderName,
      governedSharedFolderWindowsPath: options.governedSharedFolderWindowsPath,
      governedSharedFolderInboxWindowsPath: options.governedSharedFolderInboxWindowsPath,
      sharedFolderRoot: options.sharedFolderRoot,
      sharedFolderInboxPath: options.sharedFolderInboxPath,
      sharedFolderInboxRelativePath: options.sharedFolderInboxRelativePath,
      replayCoordinateSpace: 'mapped-vm-client-primary',
      stagedActionCount: bridgeActions.length,
      stagedMarkerCount:
        (proof.validation.actionsByKind['annotation-marker'] ?? 0) +
        (proof.validation.actionsByKind['ungoverned-trigger-marker'] ?? 0) +
        (proof.validation.actionsByKind['governed-trigger-marker'] ?? 0) +
        (proof.validation.actionsByKind['frame-image-reference'] ?? 0) +
        (proof.validation.actionsByKind['frame-end-reference'] ?? 0)
    },
    bridgeActionDigestSha256,
    bridgeEnvelopeDigestSha256: envelopeDigestSha256,
    actionsByKind: proof.validation.actionsByKind,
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
    `VirtualBox replay bridge ready for ${receipt.vmName}`,
    `Profile: ${receipt.vmProfileId}`,
    `Actions: ${receipt.actionCount}`,
    `Shared folder: ${receipt.delivery.governedSharedFolderWindowsPath}`,
    `Host envelope: ${receipt.files.envelopePath}`,
    `Staged envelope: ${receipt.files.stagedEnvelopePath}`
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runVirtualBoxVmReplayBridge(parsed);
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
  defaultOutputRoot: loadFixtureProfile().replay.virtualBoxSharedFolderBridgeRoot,
  defaultBridgeSinkId,
  parseArgs,
  readActionLedger,
  resolveEffectiveOptions,
  loadSyntheticProofReceipt,
  validateSyntheticProofReceipt,
  materializeBridgeActions,
  runVirtualBoxVmReplayBridge
};
