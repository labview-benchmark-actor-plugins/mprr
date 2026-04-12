#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  capturePrimaryMonitorScreenshot,
  moveWindowToPrimary,
  sendHostKeys
} = require('./virtualBoxHostInterop.js');

const receiptFileName = 'guest-preparation-desktop-fallback-receipt.json';
const actionLedgerFileName = 'guest-preparation-desktop-fallback-action-ledger.jsonl';
const defaultShortcutKeys = '^%t';

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmGuestPreparationDesktopFallbackActuator.js --vm-name <name> --output-directory <path> [--shortcut-keys <sendkeys>] [--json]',
    '',
    'Normalize the governed VirtualBox VM window onto the primary monitor, retain one host-visible fallback proof package, and send one governed desktop shortcut into the visible VM surface.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    vmName: null,
    outputDirectory: null,
    shortcutKeys: defaultShortcutKeys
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
    if (argument === '--vm-name') {
      parsed.vmName = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--output-directory') {
      parsed.outputDirectory = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--shortcut-keys') {
      parsed.shortcutKeys = requireValue(argument, argv[++index]);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested && !parsed.vmName) {
    throw new Error(`Desktop fallback actuator requires --vm-name.\n\n${usage()}`);
  }
  if (!parsed.helpRequested && !parsed.outputDirectory) {
    throw new Error(`Desktop fallback actuator requires --output-directory.\n\n${usage()}`);
  }

  return parsed;
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function writeActionLedger(filePath, actions, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  const text = actions.map((action) => JSON.stringify(action)).join('\n');
  writeFileSyncImpl(filePath, text ? `${text}\n` : '', 'utf8');
}

function sleepMs(milliseconds) {
  if (milliseconds <= 0) {
    return;
  }

  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function isOperatorInterruptionReason(reason) {
  return (
    typeof reason === 'string' &&
    (reason.startsWith('operator-control-stop-requested') ||
      reason.startsWith('operator-control-abort-requested'))
  );
}

function buildAction(stepId, actionKind, capturedAt, details = {}) {
  return {
    stepId,
    actionKind,
    actorPath: 'desktop-replay',
    status: 'running',
    startedAt: capturedAt,
    ...details
  };
}

function buildFiles(outputDirectory) {
  return {
    receiptPath: path.join(outputDirectory, receiptFileName),
    actionLedgerPath: path.join(outputDirectory, actionLedgerFileName),
    preScreenshotPath: path.join(outputDirectory, 'guest-preparation-desktop-fallback-pre.png'),
    postScreenshotPath: path.join(outputDirectory, 'guest-preparation-desktop-fallback-post.png')
  };
}

function runVirtualBoxVmGuestPreparationDesktopFallbackActuator(options, deps = {}) {
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const captureTimestampImpl =
    deps.captureTimestampImpl ?? (() => new Date(nowMsImpl()).toISOString());
  const moveWindowToPrimaryImpl = deps.moveWindowToPrimaryImpl ?? moveWindowToPrimary;
  const capturePrimaryMonitorScreenshotImpl =
    deps.capturePrimaryMonitorScreenshotImpl ?? capturePrimaryMonitorScreenshot;
  const sendHostKeysImpl = deps.sendHostKeysImpl ?? sendHostKeys;
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const files = buildFiles(path.resolve(options.outputDirectory));
  const receipt = {
    schemaVersion: 'virtualbox-vm-guest-preparation-desktop-fallback-receipt-v1',
    startedAt: captureTimestampImpl(),
    completedAt: null,
    status: 'running',
    actorPath: 'desktop-replay',
    vmName: options.vmName,
    outputDirectory: path.resolve(options.outputDirectory),
    triggerCondition: options.triggerCondition ?? 'vm-running-guest-control-unavailable',
    shortcutKeys: options.shortcutKeys ?? defaultShortcutKeys,
    files,
    actions: [],
    windowMove: null,
    preScreenshot: null,
    postScreenshot: null,
    failureReason: null
  };

  function persist() {
    writeActionLedger(files.actionLedgerPath, receipt.actions, deps);
    writeJson(files.receiptPath, receipt, deps);
  }

  function assertContinue() {
    if (typeof options.assertContinueImpl === 'function') {
      options.assertContinueImpl();
    }
  }

  try {
    assertContinue();

    const moveAction = buildAction('normalize-window-to-primary', 'window-normalization', captureTimestampImpl());
    receipt.actions.push(moveAction);
    persist();
    receipt.windowMove = moveWindowToPrimaryImpl(options.vmName, deps);
    moveAction.status = 'completed';
    moveAction.completedAt = captureTimestampImpl();
    moveAction.result = receipt.windowMove;
    persist();

    assertContinue();

    const preScreenshotAction = buildAction(
      'capture-pre-fallback-screenshot',
      'screenshot-capture',
      captureTimestampImpl(),
      {
        outputPath: files.preScreenshotPath
      }
    );
    receipt.actions.push(preScreenshotAction);
    persist();
    receipt.preScreenshot = capturePrimaryMonitorScreenshotImpl(options.vmName, files.preScreenshotPath, deps);
    preScreenshotAction.status = 'completed';
    preScreenshotAction.completedAt = captureTimestampImpl();
    preScreenshotAction.result = receipt.preScreenshot;
    persist();

    if (Number.isFinite(options.preShortcutSettleMs) && options.preShortcutSettleMs > 0) {
      sleepImpl(options.preShortcutSettleMs);
    }

    assertContinue();

    const shortcutAction = buildAction(
      'open-terminal-shortcut',
      'keyboard-shortcut',
      captureTimestampImpl(),
      {
        shortcutKeys: receipt.shortcutKeys
      }
    );
    receipt.actions.push(shortcutAction);
    persist();
    shortcutAction.result = sendHostKeysImpl(options.vmName, receipt.shortcutKeys, deps);
    shortcutAction.status = 'completed';
    shortcutAction.completedAt = captureTimestampImpl();
    persist();

    if (Number.isFinite(options.postShortcutSettleMs) && options.postShortcutSettleMs > 0) {
      sleepImpl(options.postShortcutSettleMs);
    }

    assertContinue();

    const postScreenshotAction = buildAction(
      'capture-post-fallback-screenshot',
      'screenshot-capture',
      captureTimestampImpl(),
      {
        outputPath: files.postScreenshotPath
      }
    );
    receipt.actions.push(postScreenshotAction);
    persist();
    receipt.postScreenshot = capturePrimaryMonitorScreenshotImpl(options.vmName, files.postScreenshotPath, deps);
    postScreenshotAction.status = 'completed';
    postScreenshotAction.completedAt = captureTimestampImpl();
    postScreenshotAction.result = receipt.postScreenshot;

    receipt.status = 'completed';
    receipt.completedAt = captureTimestampImpl();
    persist();
    return receipt;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    receipt.status = isOperatorInterruptionReason(reason) ? 'interrupted' : 'failed';
    receipt.failureReason = reason;
    receipt.completedAt = captureTimestampImpl();
    persist();
    throw error;
  }
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runVirtualBoxVmGuestPreparationDesktopFallbackActuator(parsed);
  process.stdout.write(`${parsed.json ? JSON.stringify(receipt, null, 2) : JSON.stringify(receipt, null, 2)}\n`);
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
  actionLedgerFileName,
  buildFiles,
  parseArgs,
  receiptFileName,
  runVirtualBoxVmGuestPreparationDesktopFallbackActuator,
  usage
};
