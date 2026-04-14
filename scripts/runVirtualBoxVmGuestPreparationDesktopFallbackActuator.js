#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  capturePrimaryMonitorScreenshot,
  enforceVmWindowToPrimaryFullscreen,
  moveCursorToVmClientCenter,
  moveWindowToPrimary,
  sendHostKeys
} = require('./virtualBoxHostInterop.js');
const { readWindowsImageOcr } = require('./readWindowsImageOcr.js');

const receiptFileName = 'guest-preparation-desktop-fallback-receipt.json';
const actionLedgerFileName = 'guest-preparation-desktop-fallback-action-ledger.jsonl';
const defaultShortcutKeys = '^%t';
const defaultAllowDisplayParameterRemediation = false;
const defaultFullscreenViewMenuKeys = '%v';
const defaultFullscreenToggleKeys = 'f';
const defaultDismissHostShellKeys = '{ESC}';
const defaultViewMenuSettleMs = 250;
const defaultFullscreenSettleMs = 1500;
const defaultWindowCoverageSettleMs = 750;
const defaultDismissHostShellSettleMs = 250;
const defaultCursorRecenterSettleMs = 1500;
const notificationPanelCrop = {
  left: 0.82,
  top: 0,
  width: 0.18,
  height: 0.25
};
const bottomTaskbarCrop = {
  left: 0,
  top: 0.88,
  width: 1,
  height: 0.12
};
const supplementalOcrScale = 2;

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

function normalizeOcrText(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function compactOcrText(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9/.:;=>-]+/g, '')
    .trim();
}

function countRegexMatches(text, pattern) {
  return (String(text ?? '').match(pattern) ?? []).length;
}

function buildSupplementalSurfaceOcr(imagePath, readWindowsImageOcrImpl, deps) {
  return {
    notificationPanel: readWindowsImageOcrImpl(
      imagePath,
      {
        cropRelativeJson: notificationPanelCrop,
        scale: supplementalOcrScale
      },
      deps
    ),
    bottomTaskbar: readWindowsImageOcrImpl(
      imagePath,
      {
        cropRelativeJson: bottomTaskbarCrop,
        scale: supplementalOcrScale
      },
      deps
    )
  };
}

function classifyDesktopFallbackSurfaceReadiness(ocrResult, supplementalOcr = {}) {
  const rawText = String(ocrResult?.text ?? '');
  const normalizedText = normalizeOcrText(rawText);
  const compactText = compactOcrText(rawText);
  const notificationPanelText = String(supplementalOcr?.notificationPanel?.text ?? '');
  const normalizedNotificationPanelText = normalizeOcrText(notificationPanelText);
  const compactNotificationPanelText = compactOcrText(notificationPanelText);
  const bottomTaskbarText = String(supplementalOcr?.bottomTaskbar?.text ?? '');
  const normalizedBottomTaskbarText = normalizeOcrText(bottomTaskbarText);
  const compactBottomTaskbarText = compactOcrText(bottomTaskbarText);
  const unreadable = normalizedText.length < 8;
  const grubVisible =
    normalizedText.includes('try or install ubuntu') ||
    normalizedText.includes('ubuntu (safe graphics)') ||
    normalizedText.includes('test memory') ||
    normalizedText.includes('minimal bash') ||
    normalizedText.includes('line editing is supported') ||
    compactText.includes('grub>');
  const bootConsoleSignals = [
    'loading essential drivers',
    'attached scsi',
    'write cache',
    'logical blocks',
    'direct-access',
    'sata link',
    'cd-rom',
    'renamed from eth',
    'preferred minimum i/o size'
  ];
  const bootConsoleMatchCount = bootConsoleSignals.reduce(
    (count, signal) => count + (normalizedText.includes(signal) ? 1 : 0),
    0
  );
  const mountUnitOccurrences = countRegexMatches(normalizedText, /\bmount unit\b/g);
  const systemdTokenOccurrences = countRegexMatches(compactText, /\.(?:mount|target|socket)\b/g);
  const systemdBootSignals = [
    'journal catalog',
    'network time synchronization',
    'network name resolution',
    'out-of-memory killer',
    'preparation for network',
    'mounted snaps',
    'local file systems'
  ];
  const systemdBootMatchCount = systemdBootSignals.reduce(
    (count, signal) => count + (normalizedText.includes(signal) ? 1 : 0),
    0
  );
  const bootConsoleVisible =
    bootConsoleMatchCount >= 2 ||
    systemdBootMatchCount >= 2 ||
    mountUnitOccurrences >= 3 ||
    systemdTokenOccurrences >= 3;
  const installerOnboardingSignals = [
    'welcome to ubuntu',
    'choose your language',
    'keyboard layout',
    'connect to the internet',
    'select your timezone',
    'who are you?'
  ];
  const installerOnboardingMatchCount = installerOnboardingSignals.reduce(
    (count, signal) => count + (normalizedText.includes(signal) ? 1 : 0),
    0
  );
  const installerOnboardingVisible = installerOnboardingMatchCount >= 1;
  const displayFailureVisible =
    normalizedText.includes('display failure') ||
    compactText.includes('displayfailure') ||
    normalizedNotificationPanelText.includes('display failure') ||
    compactNotificationPanelText.includes('displayfailure');
  const windowsClockVisible =
    /\b\d{1,2}:\d{2}\s?(?:am|pm)\b/.test(normalizedBottomTaskbarText) ||
    /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/.test(normalizedBottomTaskbarText);
  const windowsTaskbarVisible =
    normalizedText.includes('q search') ||
    compactText.includes('qsearch') ||
    compactText.includes('searchdisplayfailure') ||
    normalizedBottomTaskbarText.includes('q search') ||
    normalizedBottomTaskbarText === 'search' ||
    compactBottomTaskbarText.includes('qsearch') ||
    windowsClockVisible;
  const hostShellVisible = windowsTaskbarVisible;
  const vmDisplayFailureVisible = displayFailureVisible && !windowsTaskbarVisible;
  const outcome =
    unreadable ||
    grubVisible ||
    bootConsoleVisible ||
    installerOnboardingVisible ||
    hostShellVisible ||
    vmDisplayFailureVisible
      ? 'blocked'
      : 'success';
  const stage = unreadable
    ? 'blank-or-unreadable'
    : hostShellVisible
      ? 'host-shell-leakage'
    : vmDisplayFailureVisible
      ? 'vm-display-failure-overlay'
    : installerOnboardingVisible
      ? 'installer-onboarding'
    : grubVisible
      ? 'grub-or-installer-menu'
      : bootConsoleVisible
        ? 'boot-console'
        : 'desktop-surface';

  return {
    outcome,
    stage,
    rawText,
    normalizedText,
    compactText,
    bootConsoleVisible,
    bootConsoleMatchCount,
    mountUnitOccurrences,
    systemdTokenOccurrences,
    systemdBootMatchCount,
    installerOnboardingVisible,
    installerOnboardingMatchCount,
    grubVisible,
    notificationPanelText,
    bottomTaskbarText,
    displayFailureVisible,
    vmDisplayFailureVisible,
    windowsTaskbarVisible,
    hostShellVisible,
    unreadable,
    width: Number.isFinite(ocrResult?.width) ? ocrResult.width : null,
    height: Number.isFinite(ocrResult?.height) ? ocrResult.height : null,
    lines: Array.isArray(ocrResult?.lines) ? ocrResult.lines : [],
    summary:
      outcome === 'success'
        ? 'The host-visible VM surface is now a terminal-eligible Ubuntu desktop, so the governed desktop fallback is eligible.'
        : hostShellVisible
          ? 'The host-visible VM surface still shows Windows taskbar or host-shell leakage, so the governed desktop fallback must stay blocked.'
          : vmDisplayFailureVisible
            ? 'The VM surface itself is reporting one display failure overlay, so the governed desktop fallback must stay blocked until that VM-side regression clears.'
          : installerOnboardingVisible
            ? 'The host-visible VM surface is still in Ubuntu installer onboarding, so the governed desktop fallback must stay blocked until the desktop is truly ready.'
          : 'The host-visible VM surface is not ready for the governed desktop fallback yet.'
  };
}

function buildFiles(outputDirectory) {
  return {
    receiptPath: path.join(outputDirectory, receiptFileName),
    actionLedgerPath: path.join(outputDirectory, actionLedgerFileName),
    preScreenshotPath: path.join(outputDirectory, 'guest-preparation-desktop-fallback-pre.png'),
    remediationScreenshotPath: path.join(
      outputDirectory,
      'guest-preparation-desktop-fallback-remediation.png'
    ),
    postScreenshotPath: path.join(outputDirectory, 'guest-preparation-desktop-fallback-post.png')
  };
}

function runVirtualBoxVmGuestPreparationDesktopFallbackActuator(options, deps = {}) {
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const captureTimestampImpl =
    deps.captureTimestampImpl ?? (() => new Date(nowMsImpl()).toISOString());
  const moveWindowToPrimaryImpl = deps.moveWindowToPrimaryImpl ?? moveWindowToPrimary;
  const enforceVmWindowToPrimaryFullscreenImpl =
    deps.enforceVmWindowToPrimaryFullscreenImpl ?? enforceVmWindowToPrimaryFullscreen;
  const moveCursorToVmClientCenterImpl =
    deps.moveCursorToVmClientCenterImpl ?? moveCursorToVmClientCenter;
  const capturePrimaryMonitorScreenshotImpl =
    deps.capturePrimaryMonitorScreenshotImpl ?? capturePrimaryMonitorScreenshot;
  const sendHostKeysImpl = deps.sendHostKeysImpl ?? sendHostKeys;
  const readWindowsImageOcrImpl = deps.readWindowsImageOcrImpl ?? readWindowsImageOcr;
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
    allowDisplayParameterRemediation:
      options.allowDisplayParameterRemediation ?? defaultAllowDisplayParameterRemediation,
    files,
    actions: [],
    windowMove: null,
    preScreenshot: null,
    preScreenshotOcr: null,
    preSurfaceClassification: null,
    remediationScreenshot: null,
    remediationScreenshotOcr: null,
    remediationSurfaceClassification: null,
    postScreenshot: null,
    postScreenshotOcr: null,
    postSurfaceClassification: null,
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

    receipt.preScreenshotOcr = readWindowsImageOcrImpl(files.preScreenshotPath, {}, deps);
    receipt.preSurfaceClassification = classifyDesktopFallbackSurfaceReadiness(
      receipt.preScreenshotOcr,
      buildSupplementalSurfaceOcr(files.preScreenshotPath, readWindowsImageOcrImpl, deps)
    );
    persist();

    let effectiveSurfaceClassification = receipt.preSurfaceClassification;

    if (receipt.preSurfaceClassification.hostShellVisible) {
      assertContinue();

      const remediationDetails = receipt.allowDisplayParameterRemediation
        ? {
            viewMenuKeys: defaultFullscreenViewMenuKeys,
            fullscreenToggleKeys: defaultFullscreenToggleKeys
          }
        : {};
      const remediationAction = buildAction(
        'remediate-host-shell-window-coverage',
        'window-coverage-remediation',
        captureTimestampImpl(),
        remediationDetails
      );
      receipt.actions.push(remediationAction);
      persist();
      remediationAction.result = {
        displayParameterRemediationAttempted: receipt.allowDisplayParameterRemediation
      };
      if (receipt.allowDisplayParameterRemediation) {
        remediationAction.result.viewMenu = sendHostKeysImpl(
          options.vmName,
          defaultFullscreenViewMenuKeys,
          deps
        );
        if (defaultViewMenuSettleMs > 0) {
          sleepImpl(defaultViewMenuSettleMs);
        }
        remediationAction.result.fullscreenToggle = sendHostKeysImpl(
          options.vmName,
          defaultFullscreenToggleKeys,
          deps
        );
        if (defaultFullscreenSettleMs > 0) {
          sleepImpl(defaultFullscreenSettleMs);
        }
      }
      if (receipt.allowDisplayParameterRemediation) {
        remediationAction.result.enforcedFullscreen = enforceVmWindowToPrimaryFullscreenImpl(
          options.vmName,
          deps
        );
      } else {
        remediationAction.result.windowCoverageNormalization = moveWindowToPrimaryImpl(
          options.vmName,
          deps
        );
      }
      if (defaultWindowCoverageSettleMs > 0) {
        sleepImpl(defaultWindowCoverageSettleMs);
      }
      if (receipt.allowDisplayParameterRemediation) {
        remediationAction.result.dismissHostShell = sendHostKeysImpl(
          options.vmName,
          defaultDismissHostShellKeys,
          deps
        );
        if (defaultDismissHostShellSettleMs > 0) {
          sleepImpl(defaultDismissHostShellSettleMs);
        }
      }
      remediationAction.result.recenterCursor = moveCursorToVmClientCenterImpl(options.vmName, deps);
      if (defaultCursorRecenterSettleMs > 0) {
        sleepImpl(defaultCursorRecenterSettleMs);
      }
      remediationAction.status = 'completed';
      remediationAction.completedAt = captureTimestampImpl();
      persist();

      assertContinue();

      const remediationScreenshotAction = buildAction(
        'capture-remediation-screenshot',
        'screenshot-capture',
        captureTimestampImpl(),
        {
          outputPath: files.remediationScreenshotPath
        }
      );
      receipt.actions.push(remediationScreenshotAction);
      persist();
      receipt.remediationScreenshot = capturePrimaryMonitorScreenshotImpl(
        options.vmName,
        files.remediationScreenshotPath,
        deps
      );
      remediationScreenshotAction.status = 'completed';
      remediationScreenshotAction.completedAt = captureTimestampImpl();
      remediationScreenshotAction.result = receipt.remediationScreenshot;
      persist();

      receipt.remediationScreenshotOcr = readWindowsImageOcrImpl(
        files.remediationScreenshotPath,
        {},
        deps
      );
      receipt.remediationSurfaceClassification = classifyDesktopFallbackSurfaceReadiness(
        receipt.remediationScreenshotOcr,
        buildSupplementalSurfaceOcr(
          files.remediationScreenshotPath,
          readWindowsImageOcrImpl,
          deps
        )
      );
      effectiveSurfaceClassification = receipt.remediationSurfaceClassification;
      persist();
    }

    if (effectiveSurfaceClassification.outcome !== 'success') {
      receipt.status = 'blocked';
      receipt.failureReason = 'desktop-surface-not-ready';
      receipt.completedAt = captureTimestampImpl();
      persist();
      return receipt;
    }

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
    receipt.postScreenshotOcr = readWindowsImageOcrImpl(files.postScreenshotPath, {}, deps);
    receipt.postSurfaceClassification = classifyDesktopFallbackSurfaceReadiness(
      receipt.postScreenshotOcr,
      buildSupplementalSurfaceOcr(files.postScreenshotPath, readWindowsImageOcrImpl, deps)
    );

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
  classifyDesktopFallbackSurfaceReadiness,
  parseArgs,
  receiptFileName,
  runVirtualBoxVmGuestPreparationDesktopFallbackActuator,
  usage
};
