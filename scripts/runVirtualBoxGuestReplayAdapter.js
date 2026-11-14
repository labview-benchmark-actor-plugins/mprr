#!/usr/bin/env node

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadFixtureProfile, summarizeFixtureProfile } = require('./loadFixtureProfile.js');

const defaultToolCommand = 'xdotool';
const adapterReceiptFileName = 'virtualbox-guest-replay-adapter-receipt.json';
const dispatchLedgerFileName = 'virtualbox-guest-replay-dispatch-ledger.jsonl';
const expectedEnvelopeSchemaVersion = 'virtualbox-vm-replay-bridge-envelope-v1';

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxGuestReplayAdapter.js --bridge-envelope <path> [--fixture-profile <path>] [--output-dir <path>] [--mode <dry-run|execute>] [--tool-command <command>] [--json]',
    '',
    'Consume one staged VirtualBox replay bridge envelope plus action ledger, validate the governed bridge facts, and adapt replay actions into guest-side actuation commands.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'vm-guest-replay')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'vm-guest-replay';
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
    bridgeEnvelopePath: null,
    fixtureProfilePath: null,
    outputDir: null,
    mode: 'dry-run',
    toolCommand: defaultToolCommand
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
    if (argument === '--bridge-envelope') {
      parsed.bridgeEnvelopePath = path.resolve(requireValue(argument, argv[++index]));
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
    if (argument === '--tool-command') {
      parsed.toolCommand = requireValue(argument, argv[++index]);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested && !parsed.bridgeEnvelopePath) {
    throw new Error(`VirtualBox guest replay adapter requires --bridge-envelope.\n\n${usage()}`);
  }
  if (!parsed.helpRequested && parsed.mode !== 'dry-run' && parsed.mode !== 'execute') {
    throw new Error(`Unsupported --mode value: ${parsed.mode}. Expected dry-run or execute.`);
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

function resolveEffectiveOptions(parsed, envelope, deps = {}) {
  const now = deps.now ?? new Date();
  const loadFixtureProfileImpl = deps.loadFixtureProfileImpl ?? loadFixtureProfile;
  const fixtureProfile = loadFixtureProfileImpl(parsed.fixtureProfilePath, deps);
  if (envelope.fixture?.fixtureId && envelope.fixture.fixtureId !== fixtureProfile.fixtureId) {
    throw new Error(
      `VirtualBox guest replay adapter fixture mismatch: bridge envelope targets ${envelope.fixture.fixtureId}, not ${fixtureProfile.fixtureId}.`
    );
  }
  const outputDir =
    parsed.outputDir ??
    path.join(
      fixtureProfile.replay.virtualBoxGuestReplayRoot,
      `${sanitizePathSegment(envelope.target?.vmName ?? 'vm-guest-replay')}-${formatUtcPathTimestamp(now)}`
    );

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    bridgeEnvelopePath: parsed.bridgeEnvelopePath,
    fixtureProfilePath: fixtureProfile.profilePath,
    fixtureProfile,
    outputDir,
    mode: parsed.mode ?? 'dry-run',
    toolCommand: parsed.toolCommand ?? defaultToolCommand
  };
}

function ensureFiniteCoordinate(value, label) {
  if (!Number.isFinite(value)) {
    throw new Error(`VirtualBox guest replay adapter requires ${label} to remain finite.`);
  }
}

function validateBridgeEnvelope(envelope, actionLedgerText, actions, bridgeEnvelopePath) {
  if (envelope.schemaVersion !== expectedEnvelopeSchemaVersion) {
    throw new Error(
      `VirtualBox guest replay adapter requires ${expectedEnvelopeSchemaVersion}, got ${envelope.schemaVersion ?? 'unknown'}.`
    );
  }
  if (envelope.bridgeKind !== 'virtualbox-shared-folder-guest-adapter') {
    throw new Error(
      `VirtualBox guest replay adapter requires bridgeKind virtualbox-shared-folder-guest-adapter, got ${envelope.bridgeKind ?? 'unknown'}.`
    );
  }
  if (envelope.target?.replayCoordinateSpace !== 'mapped-vm-client-primary') {
    throw new Error(
      `VirtualBox guest replay adapter requires replayCoordinateSpace mapped-vm-client-primary, got ${envelope.target?.replayCoordinateSpace ?? 'unknown'}.`
    );
  }
  if (!envelope.target?.sharedFolderInboxPath && !envelope.target?.sharedFolderInboxRelativePath) {
    throw new Error('VirtualBox guest replay adapter envelope is missing the shared-folder inbox target.');
  }

  const computedDigest = computeSha256(actionLedgerText);
  if (envelope.actionDigestSha256 !== computedDigest) {
    throw new Error(
      `VirtualBox guest replay adapter action ledger digest mismatch: expected ${envelope.actionDigestSha256 ?? 'unknown'}, got ${computedDigest}.`
    );
  }

  if (envelope.actionCount !== actions.length) {
    throw new Error(
      `VirtualBox guest replay adapter action count mismatch: envelope says ${envelope.actionCount}, ledger has ${actions.length}.`
    );
  }

  let previousPacketSequence = 0;
  let previousLogicalReplayTimestamp = -1;
  for (let index = 0; index < actions.length; index += 1) {
    const action = actions[index];
    const ordinal = index + 1;
    if (action.bridgeOrdinal !== ordinal) {
      throw new Error(
        `VirtualBox guest replay adapter requires contiguous bridge ordinals, but found ${action.bridgeOrdinal} at position ${ordinal}.`
      );
    }
    if (action.packetSequence <= previousPacketSequence) {
      throw new Error(
        `VirtualBox guest replay adapter requires strictly increasing packetSequence values, but ${action.packetSequence} followed ${previousPacketSequence}.`
      );
    }
    if (action.logicalReplayTimestamp < previousLogicalReplayTimestamp) {
      throw new Error(
        `VirtualBox guest replay adapter requires non-decreasing logicalReplayTimestamp values, but ${action.logicalReplayTimestamp} followed ${previousLogicalReplayTimestamp}.`
      );
    }
    if (action.bridgeKind !== envelope.bridgeKind) {
      throw new Error(
        `VirtualBox guest replay adapter action ${ordinal} bridge kind mismatch: ${action.bridgeKind} vs ${envelope.bridgeKind}.`
      );
    }

    switch (action.actionKind) {
      case 'pointer-move':
      case 'pointer-click':
        ensureFiniteCoordinate(action.mappedVmClientX, `${action.actionKind}.mappedVmClientX`);
        ensureFiniteCoordinate(action.mappedVmClientY, `${action.actionKind}.mappedVmClientY`);
        break;
      case 'keyboard-input':
      case 'annotation-marker':
      case 'ungoverned-trigger-marker':
      case 'governed-trigger-marker':
      case 'frame-image-reference':
      case 'frame-end-reference':
        break;
      default:
        throw new Error(`Unsupported bridge action kind for guest replay: ${action.actionKind}`);
    }

    previousPacketSequence = action.packetSequence;
    previousLogicalReplayTimestamp = action.logicalReplayTimestamp;
  }

  return {
    bridgeEnvelopePath,
    actionDigestSha256: computedDigest
  };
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

function mapButtonIdToXdotool(buttonId) {
  switch (buttonId) {
    case 1:
    case 2:
    case 3:
      return buttonId;
    default:
      throw new Error(`Unsupported pointer button id for guest replay: ${buttonId}`);
  }
}

function materializeGuestDispatchEntries(actions, options) {
  return actions.map((action, index) => {
    const common = {
      dispatchOrdinal: index + 1,
      bridgeOrdinal: action.bridgeOrdinal,
      packetSequence: action.packetSequence,
      logicalReplayTimestamp: action.logicalReplayTimestamp,
      actionKind: action.actionKind,
      bridgeDispatchKind: action.bridgeDispatchKind,
      vmProfileId: action.vmProfileId,
      vmName: action.vmName,
      mode: options.mode
    };

    switch (action.actionKind) {
      case 'pointer-move':
        return {
          ...common,
          dispatchKind: 'guest-pointer-move',
          command: options.toolCommand,
          args: ['mousemove', '--sync', String(action.mappedVmClientX), String(action.mappedVmClientY)],
          targetX: action.mappedVmClientX,
          targetY: action.mappedVmClientY
        };
      case 'pointer-click': {
        const button = mapButtonIdToXdotool(action.buttonId);
        if (action.transitionId !== 1) {
          throw new Error(`Unsupported pointer click transition for guest replay: ${action.transitionId}`);
        }

        return {
          ...common,
          dispatchKind: 'guest-pointer-click',
          command: options.toolCommand,
          args: [
            'mousemove',
            '--sync',
            String(action.mappedVmClientX),
            String(action.mappedVmClientY),
            'click',
            '--repeat',
            '1',
            '--delay',
            '0',
            String(button)
          ],
          targetX: action.mappedVmClientX,
          targetY: action.mappedVmClientY,
          buttonId: button
        };
      }
      case 'keyboard-input': {
        const printable = printableAsciiFromUnicodeScalar(action.unicodeScalar);
        if (!printable) {
          throw new Error(
            `Unsupported keyboard unicode scalar for guest replay: ${action.unicodeScalar}`
          );
        }

        if (printable === 'Tab' || printable === 'Return') {
          return {
            ...common,
            dispatchKind: 'guest-keyboard-input',
            command: options.toolCommand,
            args: ['key', '--delay', '0', printable],
            unicodeScalar: action.unicodeScalar
          };
        }

        return {
          ...common,
          dispatchKind: 'guest-keyboard-input',
          command: options.toolCommand,
          args: ['type', '--delay', '0', '--clearmodifiers', printable],
          unicodeScalar: action.unicodeScalar
        };
      }
      case 'annotation-marker':
      case 'ungoverned-trigger-marker':
      case 'governed-trigger-marker':
      case 'frame-image-reference':
      case 'frame-end-reference':
        return {
          ...common,
          dispatchKind: action.bridgeDispatchKind,
          command: null,
          args: [],
          markerOnly: true
        };
      default:
        throw new Error(`Unsupported bridge action kind for guest dispatch: ${action.actionKind}`);
    }
  });
}

function resolveToolCommand(options, deps = {}) {
  if (options.mode !== 'execute') {
    return options.toolCommand;
  }

  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const probe = spawnSyncImpl(options.toolCommand, ['--version'], {
    encoding: 'utf8',
    shell: false
  });
  if ((probe.status ?? 1) !== 0) {
    const stderr = String(probe.stderr ?? '').trim();
    const stdout = String(probe.stdout ?? '').trim();
    throw new Error(
      `VirtualBox guest replay adapter could not resolve ${options.toolCommand}: ${stderr || stdout || 'unknown error'}`
    );
  }

  return options.toolCommand;
}

function executeDispatchEntries(entries, options, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const toolCommand = resolveToolCommand(options, deps);
  const executionLedger = [];

  for (const entry of entries) {
    if (entry.markerOnly || options.mode === 'dry-run') {
      executionLedger.push({
        ...entry,
        executed: false,
        exitCode: 0,
        stdout: '',
        stderr: ''
      });
      continue;
    }

    const result = spawnSyncImpl(toolCommand, entry.args, {
      encoding: 'utf8',
      shell: false
    });
    const status = result.status ?? 1;
    const stdout = String(result.stdout ?? '').trim();
    const stderr = String(result.stderr ?? '').trim();
    if (status !== 0) {
      throw new Error(
        `VirtualBox guest replay adapter dispatch failed for packet ${entry.packetSequence}: ${stderr || stdout || 'unknown error'}`
      );
    }

    executionLedger.push({
      ...entry,
      executed: true,
      exitCode: status,
      stdout,
      stderr
    });
  }

  return {
    toolCommand,
    executionLedger
  };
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

function runVirtualBoxGuestReplayAdapter(parsedOptions, deps = {}) {
  const envelope = readJsonFile(parsedOptions.bridgeEnvelopePath, deps);
  const actionLedgerPath = path.join(path.dirname(parsedOptions.bridgeEnvelopePath), 'virtualbox-vm-replay-bridge-action-ledger.jsonl');
  const actionLedger = readActionLedger(actionLedgerPath, deps);
  const envelopeValidation = validateBridgeEnvelope(
    envelope,
    actionLedger.text,
    actionLedger.actions,
    parsedOptions.bridgeEnvelopePath
  );
  const options = resolveEffectiveOptions(parsedOptions, envelope, deps);
  const dispatchEntries = materializeGuestDispatchEntries(actionLedger.actions, options);
  const execution = executeDispatchEntries(dispatchEntries, options, deps);

  const dispatchLedgerPath = path.join(options.outputDir, dispatchLedgerFileName);
  const dispatchLedgerText = `${execution.executionLedger.map((entry) => JSON.stringify(entry)).join('\n')}\n`;
  writeTextFile(dispatchLedgerPath, dispatchLedgerText, deps);
  const dispatchLedgerDigestSha256 = computeSha256(dispatchLedgerText);

  const receiptPath = path.join(options.outputDir, adapterReceiptFileName);
  const receipt = {
    schemaVersion: 'virtualbox-guest-replay-adapter-v1',
    bridgeKind: envelope.bridgeKind,
    vmProfileId: envelope.target?.vmProfileId ?? null,
    vmName: envelope.target?.vmName ?? null,
    transportSchemaId: envelope.source?.transportSchemaId ?? null,
    mode: options.mode,
    actionCount: dispatchEntries.length,
    firstPacketSequence: envelope.firstPacketSequence,
    lastPacketSequence: envelope.lastPacketSequence,
    firstLogicalReplayTimestamp: envelope.firstLogicalReplayTimestamp,
    lastLogicalReplayTimestamp: envelope.lastLogicalReplayTimestamp,
    outputDirectory: options.outputDir,
    fixture: summarizeFixtureProfile(options.fixtureProfile),
    files: {
      bridgeEnvelopePath: parsedOptions.bridgeEnvelopePath,
      bridgeActionLedgerPath: actionLedgerPath,
      dispatchLedgerPath,
      receiptPath
    },
    source: {
      actionDigestSha256: envelopeValidation.actionDigestSha256,
      bridgeActionDigestSha256: envelope.actionDigestSha256,
      replayCoordinateSpace: envelope.target?.replayCoordinateSpace ?? null
    },
    execution: {
      mode: options.mode,
      toolCommand: execution.toolCommand,
      actualInputInjected: options.mode === 'execute',
      actionsByKind: summarizeCounts(dispatchEntries, 'actionKind'),
      actionsByDispatchKind: summarizeCounts(dispatchEntries, 'dispatchKind'),
      markerOnlyActionCount: execution.executionLedger.filter((entry) => entry.markerOnly).length,
      executedActuationCount: execution.executionLedger.filter((entry) => entry.executed).length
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
    `VirtualBox guest replay adapter ready for ${receipt.vmName}`,
    `Mode: ${receipt.mode}`,
    `Actions: ${receipt.actionCount}`,
    `Dispatch ledger: ${receipt.files.dispatchLedgerPath}`,
    `Receipt: ${receipt.files.receiptPath}`
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runVirtualBoxGuestReplayAdapter(parsed);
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
  defaultOutputRoot: loadFixtureProfile().replay.virtualBoxGuestReplayRoot,
  parseArgs,
  resolveEffectiveOptions,
  materializeGuestDispatchEntries,
  runVirtualBoxGuestReplayAdapter
};
