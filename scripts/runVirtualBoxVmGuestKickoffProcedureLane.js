#!/usr/bin/env node

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const {
  defaultViHistorySuiteVirtualBoxVmGuestKickoffProcedureProfilePath,
  loadProcedureProfile,
  summarizeProcedureProfile
} = require('./loadProcedureProfile.js');
const {
  GovernedProfiles,
  parseMachineReadableOutput,
  resolveVBoxManageCommand,
  translateAnyPathToWindows,
  runBootstrap
} = require('./runInstalledRuntimeVirtualBoxVmBootstrap.js');
const {
  DEFAULT_GUEST_HOST,
  DEFAULT_PORT,
  generateAutoinstallSeed
} = require('./runInstalledRuntimeUbuntuAutoinstallSeed.js');
const { requireGuestPasswordFile } = require('./resolvePortableGuestPasswordFile.js');
const { startVmAttemptReviewCapture } = require('./startVmAttemptReviewCapture.js');
const { stopVmAttemptReviewCapture } = require('./stopVmAttemptReviewCapture.js');
const {
  startVmAttemptOperatorEventRecorder
} = require('./startVmAttemptOperatorEventRecorder.js');
const {
  stopVmAttemptOperatorEventRecorder
} = require('./stopVmAttemptOperatorEventRecorder.js');
const {
  buildInitialVmLiveProgressState,
  buildVmLiveProgressPaths,
  pushLiveProgressEvent,
  setCurrentPhase,
  setOperatorAction,
  updateVmLiveProgressState,
  upsertStage
} = require('./vmLiveProgressState.js');
const {
  consumeOperatorControlRequest,
  setVmOperatorControlSessionState,
  updateVmOperatorControlState
} = require('./vmOperatorControlState.js');
const {
  assertLiveProgressSurfaceHealthy,
  startVmAttemptLiveProgressSurface
} = require('./startVmAttemptLiveProgressSurface.js');
const {
  buildZeroLineageStartupWatchdogPaths,
  startZeroLineageStartupWatchdog,
  stopZeroLineageStartupWatchdog
} = require('./runZeroLineageStartupWatchdog.js');
const {
  classifyZeroLineagePoisonedReceipt
} = require('./zeroLineagePoisonedReceiptClassifier.js');
const {
  enforceFixtureSelfTestGate,
  summarizeFixtureSelfTestGate
} = require('./enforceFixtureSelfTestGate.js');
const {
  cleanupStaleVirtualBoxVmHelpWindows,
  capturePrimaryMonitorScreenshot,
  moveWindowToPrimary,
  readHostWindowInfo,
  sendHostKeys
} = require('./virtualBoxHostInterop.js');
const { readWindowsImageOcr } = require('./readWindowsImageOcr.js');

const repoRoot = path.resolve(__dirname, '..');
const autoinstallSeedServerScriptPath = path.join(
  repoRoot,
  'scripts',
  'runInstalledRuntimeUbuntuAutoinstallSeedServer.js'
);

const receiptFileName = 'virtualbox-vm-guest-kickoff-receipt.json';
const defaultWindowAppearTimeoutMs = 30000;
const defaultHostReviewSurfaceTimeoutMs = 120000;
const defaultCommandPromptReadyTimeoutMs = 20000;
const defaultLinuxCommandRenderTimeoutMs = 20000;
const defaultPostRouteOutcomeTimeoutMs = 30000;
const defaultPollIntervalMs = 1000;
const defaultInterChunkWaitMs = 75;
const defaultCommandApplyWaitMs = 250;
const defaultInitialMenuWaitMs = 1000;
const defaultSeedServerReadyTimeoutMs = 20000;

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmGuestKickoffProcedureLane.js --procedure-profile <path> [--attempt-id <id>] [--output-root <path>] [--target-fps <integer>] [--guest-password-file <path>] [--seed-port <integer>] [--json]',
    '',
    'Run one zero-lineage VirtualBox VM guest kickoff attempt that creates a fresh governed VM shell, starts governed autoinstall seed delivery, starts host-visible review capture before GUI launch, records host-visible window and GRUB proof boundaries, submits the GRUB autoinstall route, and destroys the VM lineage automatically when the kickoff is non-authoritative.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'virtualbox-vm-guest-kickoff')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'virtualbox-vm-guest-kickoff';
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
    seedPort: null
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
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested && !parsed.procedureProfilePath) {
    throw new Error(`VirtualBox VM guest kickoff requires --procedure-profile.\n\n${usage()}`);
  }

  return parsed;
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function writeText(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, String(value ?? ''), 'utf8');
}

function readJson(filePath, deps = {}) {
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')));
}

function sleepMs(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function currentTimeMs(deps = {}) {
  if (typeof deps.nowMsImpl === 'function') {
    const value = Number(deps.nowMsImpl());
    if (Number.isFinite(value)) {
      return value;
    }
  }

  return Date.now();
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
    .replace(/[“”"']/g, '')
    .replace(/[—–]/g, '-')
    .replace(/[^a-z0-9/.:;=>-]+/g, '')
    .trim();
}

function toFiniteNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function approximatelyEquals(left, right, tolerance = 4) {
  return left !== null && right !== null && Math.abs(left - right) <= tolerance;
}

function mergeOcrResults(primaryOcr, secondaryOcr) {
  if (!secondaryOcr) {
    return primaryOcr;
  }

  return {
    ...(primaryOcr ?? {}),
    text: [String(primaryOcr?.text ?? '').trim(), String(secondaryOcr?.text ?? '').trim()]
      .filter(Boolean)
      .join(' '),
    lines: [
      ...(Array.isArray(primaryOcr?.lines) ? primaryOcr.lines : []),
      ...(Array.isArray(secondaryOcr?.lines) ? secondaryOcr.lines : [])
    ],
    focusedOcr: secondaryOcr
  };
}

function readFocusedGrubPromptOcr(imagePath, deps = {}) {
  return readWindowsImageOcr(
    imagePath,
    {
      cropRelativeJson: {
        left: 0.2,
        top: 0.55,
        width: 0.7,
        height: 0.18
      },
      scale: 3
    },
    deps
  );
}

function readFocusedRenderedGrubLinuxCommandOcr(imagePath, deps = {}) {
  return readWindowsImageOcr(
    imagePath,
    {
      cropRelativeJson: {
        left: 0.12,
        top: 0.56,
        width: 0.86,
        height: 0.22
      },
      scale: 4
    },
    deps
  );
}

function classifyPrimaryMonitorCoverage(windowInfo, ocrResult) {
  const positionTolerancePx = 4;
  const windowLeft = toFiniteNumber(windowInfo?.WindowLeft);
  const windowTop = toFiniteNumber(windowInfo?.WindowTop);
  const windowRight = toFiniteNumber(windowInfo?.WindowRight);
  const windowBottom = toFiniteNumber(windowInfo?.WindowBottom);
  const inferredScreenWidth =
    windowLeft !== null && windowRight !== null ? Math.max(0, windowRight - windowLeft) : null;
  const inferredScreenHeight =
    windowTop !== null && windowBottom !== null ? Math.max(0, windowBottom - windowTop) : null;
  const screenX = toFiniteNumber(windowInfo?.ScreenX ?? windowLeft);
  const screenY = toFiniteNumber(windowInfo?.ScreenY ?? windowTop);
  const screenWidth = toFiniteNumber(windowInfo?.ScreenWidth ?? inferredScreenWidth);
  const screenHeight = toFiniteNumber(windowInfo?.ScreenHeight ?? inferredScreenHeight);
  const screenPrimary = windowInfo?.ScreenPrimary !== false;
  const captureWidth = toFiniteNumber(ocrResult?.width ?? screenWidth);
  const captureHeight = toFiniteNumber(ocrResult?.height ?? screenHeight);
  const clientLeftOnScreen = toFiniteNumber(windowInfo?.ClientLeftOnScreen);
  const clientTopOnScreen = toFiniteNumber(windowInfo?.ClientTopOnScreen);
  const clientWidth = toFiniteNumber(windowInfo?.ClientWidth);
  const clientHeight = toFiniteNumber(windowInfo?.ClientHeight);
  const geometryKnown =
    screenX !== null &&
    screenY !== null &&
    screenWidth !== null &&
    screenHeight !== null &&
    clientLeftOnScreen !== null &&
    clientTopOnScreen !== null &&
    clientWidth !== null &&
    clientHeight !== null;
  const captureMatchesPrimaryMonitorExtent =
    captureWidth !== null && captureHeight !== null && screenWidth !== null && screenHeight !== null
      ? captureWidth === screenWidth && captureHeight === screenHeight
      : false;
  const windowCoversPrimaryMonitor =
    screenX !== null &&
    screenY !== null &&
    screenWidth !== null &&
    screenHeight !== null &&
    windowLeft !== null &&
    windowTop !== null &&
    windowRight !== null &&
    windowBottom !== null
      ? windowLeft === screenX &&
        windowTop === screenY &&
        windowRight === screenX + screenWidth &&
        windowBottom === screenY + screenHeight
      : false;
  const clientCoversPrimaryMonitor = geometryKnown
    ? clientLeftOnScreen === screenX &&
      clientTopOnScreen === screenY &&
      clientWidth === screenWidth &&
      clientHeight === screenHeight
    : false;
  const clientFullyVisibleWithinPrimaryMonitor = geometryKnown
    ? clientLeftOnScreen >= screenX - positionTolerancePx &&
      clientTopOnScreen >= screenY - positionTolerancePx &&
      clientLeftOnScreen + clientWidth <= screenX + screenWidth + positionTolerancePx &&
      clientTopOnScreen + clientHeight <= screenY + screenHeight + positionTolerancePx
    : false;
  const clientSpansPrimaryMonitorWidth = geometryKnown
    ? approximatelyEquals(clientLeftOnScreen, screenX, positionTolerancePx) &&
      approximatelyEquals(clientWidth, screenWidth, positionTolerancePx)
    : false;
  const clientTallEnoughForPrimaryMonitorProof =
    geometryKnown && screenHeight !== null ? clientHeight >= Math.floor(screenHeight * 0.85) : false;
  const authorityFailureReasons = [];
  if (!geometryKnown) {
    authorityFailureReasons.push('primary-monitor-geometry-unavailable');
  }
  if (!screenPrimary) {
    authorityFailureReasons.push('virtualbox-window-not-on-primary-monitor');
  }
  if (!captureMatchesPrimaryMonitorExtent) {
    authorityFailureReasons.push('primary-monitor-capture-extent-mismatch');
  }
  if (!clientCoversPrimaryMonitor) {
    authorityFailureReasons.push('visible-vm-review-surface-clipped-within-primary-monitor');
  }
  const primaryMonitorClientAuthorityFailureReasons = [];
  if (!geometryKnown) {
    primaryMonitorClientAuthorityFailureReasons.push('primary-monitor-geometry-unavailable');
  }
  if (!screenPrimary) {
    primaryMonitorClientAuthorityFailureReasons.push('virtualbox-window-not-on-primary-monitor');
  }
  if (!captureMatchesPrimaryMonitorExtent) {
    primaryMonitorClientAuthorityFailureReasons.push('primary-monitor-capture-extent-mismatch');
  }
  if (!clientFullyVisibleWithinPrimaryMonitor) {
    primaryMonitorClientAuthorityFailureReasons.push(
      'visible-vm-review-surface-not-fully-contained-within-primary-monitor'
    );
  }
  if (!clientSpansPrimaryMonitorWidth) {
    primaryMonitorClientAuthorityFailureReasons.push(
      'visible-vm-review-surface-not-spanning-primary-monitor-width'
    );
  }
  if (!clientTallEnoughForPrimaryMonitorProof) {
    primaryMonitorClientAuthorityFailureReasons.push(
      'visible-vm-review-surface-not-tall-enough-for-primary-monitor-proof'
    );
  }
  return {
    screenPrimary,
    screenX,
    screenY,
    screenWidth,
    screenHeight,
    captureWidth,
    captureHeight,
    windowCoversPrimaryMonitor,
    clientCoversPrimaryMonitor,
    clientFullyVisibleWithinPrimaryMonitor,
    clientSpansPrimaryMonitorWidth,
    clientTallEnoughForPrimaryMonitorProof,
    captureMatchesPrimaryMonitorExtent,
    fullExtentPrimaryMonitorAuthoritative:
      authorityFailureReasons.length === 0 && windowCoversPrimaryMonitor,
    primaryMonitorClientAuthoritative: primaryMonitorClientAuthorityFailureReasons.length === 0,
    authorityFailureReasons,
    authorityFailureSummary: authorityFailureReasons.length > 0 ? authorityFailureReasons.join(', ') : null,
    primaryMonitorClientAuthorityFailureReasons,
    primaryMonitorClientAuthorityFailureSummary:
      primaryMonitorClientAuthorityFailureReasons.length > 0
        ? primaryMonitorClientAuthorityFailureReasons.join(', ')
        : null
  };
}

function classifyHostReviewSurfaceTransition(windowInfo, ocrResult) {
  const title = String(windowInfo?.Title ?? windowInfo?.title ?? '');
  const normalizedTitle = normalizeOcrText(title);
  const normalizedText = normalizeOcrText(ocrResult?.text);
  const primaryMonitorCoverage = classifyPrimaryMonitorCoverage(windowInfo, ocrResult);
  const startingVmVisible =
    normalizedTitle.includes('starting vm') || normalizedText.includes('starting vm');
  const grubSurfaceVisible =
    normalizedText.includes('gnu grub') ||
    normalizedText.includes('try or install ubuntu') ||
    normalizedText.includes('ubuntu (safe graphics)') ||
    /grub\s*>/.test(normalizedText);
  const installerOnboardingVisible =
    normalizedText.includes('welcome to ubuntu') ||
    normalizedText.includes('choose your language') ||
    normalizedText.includes('keyboard layout') ||
    normalizedText.includes('try ubuntu') ||
    normalizedText.includes('install ubuntu');
  const virtualBoxLogoVisible =
    normalizedText.includes('virtualb') || normalizedText.includes('oracle');
  const stage = startingVmVisible
    ? 'starting-vm-shell'
    : grubSurfaceVisible
      ? 'real-vm-ready'
      : installerOnboardingVisible
        ? 'installer-onboarding'
      : virtualBoxLogoVisible
        ? 'virtualbox-logo'
        : normalizedText
          ? 'other-visible-surface'
          : 'blank-or-unreadable';
  return {
    outcome: 'observed',
    stage,
    title,
    normalizedTitle,
    normalizedText,
    rawText: String(ocrResult?.text ?? ''),
    selectionMode: windowInfo?.SelectionMode ?? null,
    startingVmVisible,
    grubSurfaceVisible,
    installerOnboardingVisible,
    virtualBoxLogoVisible,
    ...primaryMonitorCoverage,
    lines: Array.isArray(ocrResult?.lines) ? ocrResult.lines : [],
    width: Number.isFinite(ocrResult?.width) ? ocrResult.width : null,
    height: Number.isFinite(ocrResult?.height) ? ocrResult.height : null,
    summary: startingVmVisible
      ? 'Retained host-visible review-surface transition observation still shows the transient VirtualBox Starting VM shell.'
      : grubSurfaceVisible
        ? 'Retained host-visible review-surface transition observation already shows the real VM review surface.'
        : installerOnboardingVisible
          ? 'Retained host-visible review-surface transition observation already advanced into the Ubuntu installer onboarding surface.'
        : 'Retained host-visible review-surface transition observation is still between the transient shell and the real VM review surface.'
  };
}

function classifyHostReviewSurfaceReady(windowInfo, ocrResult) {
  const transition = classifyHostReviewSurfaceTransition(windowInfo, ocrResult);
  const primaryMonitorReadyAuthoritative =
    transition.fullExtentPrimaryMonitorAuthoritative || transition.primaryMonitorClientAuthoritative;
  const outcome =
    transition.grubSurfaceVisible && primaryMonitorReadyAuthoritative ? 'success' : 'failure';
  return {
    ...transition,
    primaryMonitorReadyAuthoritative,
    outcome,
    summary:
      outcome === 'success'
        ? transition.fullExtentPrimaryMonitorAuthoritative
          ? 'Retained host-visible ready proof shows the real VM review surface before GRUB entry.'
          : 'Retained host-visible ready proof shows the real VM review surface with the full VM client visibly contained on the primary monitor before GRUB entry.'
        : transition.installerOnboardingVisible
          ? 'Retained host-visible ready proof already shows Ubuntu installer onboarding, which means the governed GRUB route window has already been missed.'
        : transition.grubSurfaceVisible
          ? `Retained host-visible ready proof shows the real VM review surface, but it remains non-authoritative because ${transition.primaryMonitorClientAuthorityFailureSummary ?? transition.authorityFailureSummary ?? 'the primary-monitor coverage proof is incomplete'}.`
          : 'Retained host-visible ready proof does not yet show the real VM review surface before GRUB entry.'
  };
}

function classifyGrubConsolePromptReadiness(ocrResult) {
  const normalizedText = normalizeOcrText(ocrResult?.text);
  const compactText = compactOcrText(ocrResult?.text);
  const grubPromptVisible = /grub\s*>/.test(normalizedText) || compactText.includes('grub>');
  const consoleBannerVisible =
    normalizedText.includes('minimal bash') ||
    normalizedText.includes('line editing is supported') ||
    compactText.includes('minimalbash') ||
    compactText.includes('lineeditingissupported');
  const menuVisible =
    normalizedText.includes('try or install ubuntu') ||
    normalizedText.includes('ubuntu (safe graphics)') ||
    normalizedText.includes('test memory');
  const grubConsoleVisible = grubPromptVisible || (consoleBannerVisible && !menuVisible);
  return {
    outcome: grubConsoleVisible ? 'success' : 'failure',
    normalizedText,
    compactText,
    rawText: String(ocrResult?.text ?? ''),
    grubPromptVisible,
    consoleBannerVisible,
    menuVisible,
    grubConsoleVisible,
    lines: Array.isArray(ocrResult?.lines) ? ocrResult.lines : [],
    width: Number.isFinite(ocrResult?.width) ? ocrResult.width : null,
    height: Number.isFinite(ocrResult?.height) ? ocrResult.height : null,
    summary: grubConsoleVisible
      ? 'Retained GRUB console proof shows the live GRUB command-line surface before command typing.'
      : 'Retained GRUB console proof does not yet show the live GRUB command-line surface before command typing.'
  };
}

function classifyRenderedGrubLinuxCommand(ocrResult) {
  const normalizedText = normalizeOcrText(ocrResult?.text);
  const compactText = compactOcrText(ocrResult?.text);
  const grubPromptVisible = /grub\s*>/.test(normalizedText) || compactText.includes('grub>');
  const linuxTokenVisible =
    /\blinux\b/.test(normalizedText) ||
    /\b[il]inux\b/.test(normalizedText) ||
    compactText.includes('linux') ||
    compactText.includes('iinux');
  const casperKernelVisible =
    /casper\s*\/\s*vmlinuz/.test(normalizedText) ||
    /casper vmlinuz/.test(normalizedText) ||
    /casper[^a-z0-9]{0,4}v+[^a-z0-9]{0,4}m[^a-z0-9]{0,4}l[^a-z0-9]{0,4}i?[^a-z0-9]{0,4}nuz/.test(
      normalizedText
    ) ||
    compactText.includes('/casper/vmlinuz') ||
    compactText.includes('casper/vmlinuz') ||
    compactText.includes('caspervmlinuz') ||
    compactText.includes('caspervvmlinuz') ||
    /casper[a-z0-9]{0,4}v+[a-z0-9]{0,4}m[a-z0-9]{0,4}l[a-z0-9]{0,4}i?[a-z0-9]{0,4}nuz/.test(
      compactText
    );
  const autoinstallTokenVisible =
    /\bautoinstall\b/.test(normalizedText) ||
    /auto\s+install/.test(normalizedText) ||
    compactText.includes('autoinstall');
  const outcome = linuxTokenVisible && casperKernelVisible && autoinstallTokenVisible ? 'success' : 'failure';
  return {
    outcome,
    normalizedText,
    compactText,
    rawText: String(ocrResult?.text ?? ''),
    grubPromptVisible,
    linuxTokenVisible,
    casperKernelVisible,
    autoinstallTokenVisible,
    lines: Array.isArray(ocrResult?.lines) ? ocrResult.lines : [],
    width: Number.isFinite(ocrResult?.width) ? ocrResult.width : null,
    height: Number.isFinite(ocrResult?.height) ? ocrResult.height : null,
    summary:
      outcome === 'success'
        ? 'Retained GRUB linux command proof shows the linux token, casper kernel path, and autoinstall token before submit.'
        : 'Retained GRUB linux command proof does not yet show the full grub linux command before submit.'
  };
}

function classifyPostRouteGrubOutcome(ocrResult) {
  const normalizedText = normalizeOcrText(ocrResult?.text);
  const grubPromptVisible = /grub\s*>/.test(normalizedText);
  const grubErrorVisible = /error\s*:/.test(normalizedText);
  const outcome = grubPromptVisible || grubErrorVisible ? 'failure' : 'success';
  return {
    outcome,
    normalizedText,
    rawText: String(ocrResult?.text ?? ''),
    grubPromptVisible,
    grubErrorVisible,
    lines: Array.isArray(ocrResult?.lines) ? ocrResult.lines : [],
    width: Number.isFinite(ocrResult?.width) ? ocrResult.width : null,
    height: Number.isFinite(ocrResult?.height) ? ocrResult.height : null,
    summary:
      outcome === 'failure'
        ? 'Retained post-route GRUB proof still shows one GRUB prompt or GRUB error line.'
        : 'Retained post-route GRUB proof no longer shows one GRUB prompt or GRUB error line.'
  };
}

function httpGetBuffer(url, deps = {}) {
  const httpModule = deps.httpModule ?? http;
  return new Promise((resolve, reject) => {
    httpModule
      .get(url, (response) => {
        const chunks = [];
        response.on('data', (chunk) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        response.on('end', () => {
          resolve({
            statusCode: response.statusCode ?? null,
            headers: response.headers,
            body: Buffer.concat(chunks)
          });
        });
      })
      .on('error', reject);
  });
}

function checkStatus(passed) {
  return passed ? 'passed' : 'failed';
}

function summarizeVBoxResult(result) {
  if (!result) {
    return null;
  }

  return {
    command: result.command ?? null,
    args: Array.isArray(result.args) ? result.args : [],
    status: result.status ?? null,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? ''
  };
}

function runVBoxManageCommand(vboxManageCommand, args, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const result = spawnSyncImpl(vboxManageCommand, args, {
    encoding: 'utf8',
    shell: false
  });

  return {
    command: vboxManageCommand,
    args,
    status: result.status ?? 1,
    stdout: String(result.stdout ?? ''),
    stderr: String(result.stderr ?? '')
  };
}

function runVBoxCommandOrThrow(vboxManageCommand, args, label, deps = {}) {
  const result = runVBoxManageCommand(vboxManageCommand, args, deps);
  if (result.status !== 0) {
    throw new Error(
      `${label} failed: ${String(result.stderr || result.stdout || 'unknown VBoxManage error').trim()}`
    );
  }

  return summarizeVBoxResult(result);
}

function waitForHostWindowTransition(vmName, timeoutMs, launchStartedAt, before, deps = {}) {
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const deadline = currentTimeMs(deps) + timeoutMs;
  while (currentTimeMs(deps) <= deadline) {
    deps.beforePollImpl?.();
    sleepImpl(defaultPollIntervalMs);
    deps.beforePollImpl?.();
    const after = readHostWindowInfo(vmName, deps);
    if (after.Found) {
      const detectedAt = new Date(currentTimeMs(deps));
      return {
        launchStartedAt: launchStartedAt.toISOString(),
        detectedAt: detectedAt.toISOString(),
        elapsedSinceVmLaunchMs: detectedAt.getTime() - launchStartedAt.getTime(),
        before,
        after
      };
    }
  }

  throw new Error(`VirtualBox window for ${vmName} never appeared within ${timeoutMs} ms after launch.`);
}

function captureAndClassifyPrimaryMonitor(outputDirectory, vmName, imageFileName, jsonFileName, classifyImpl, deps = {}) {
  const imagePath = path.join(outputDirectory, imageFileName);
  const screenshotCapture = capturePrimaryMonitorScreenshot(vmName, imagePath, deps);
  let ocr = readWindowsImageOcr(imagePath, {}, deps);
  if (imageFileName.includes('grub-console-ready') || imageFileName.includes('grub-post-route-outcome')) {
    ocr = mergeOcrResults(ocr, readFocusedGrubPromptOcr(imagePath, deps));
  }
  if (imageFileName.includes('grub-linux-command-rendered')) {
    ocr = mergeOcrResults(ocr, readFocusedGrubPromptOcr(imagePath, deps));
    ocr = mergeOcrResults(ocr, readFocusedRenderedGrubLinuxCommandOcr(imagePath, deps));
  }
  const classification = classifyImpl(ocr, screenshotCapture);
  const artifactPath = path.join(outputDirectory, jsonFileName);
  writeJson(
    artifactPath,
    {
      schemaVersion: 1,
      screenshotPath: imagePath,
      screenshotCapture,
      ocr,
      classification
    },
    deps
  );
  return {
    imagePath,
    artifactPath,
    screenshotCapture,
    ocr,
    classification
  };
}

function waitForPrimaryMonitorClassification(outputDirectory, vmName, options, deps = {}) {
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const pollIntervalMs = Number.isFinite(options.pollIntervalMs) ? options.pollIntervalMs : defaultPollIntervalMs;
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : pollIntervalMs;
  const maxAttempts = Math.max(1, Math.floor(timeoutMs / pollIntervalMs) + 1);
  let lastObservation = null;
  const transientCaptureErrors = [];
  for (let index = 0; index < maxAttempts; index += 1) {
    deps.beforePollImpl?.();
    try {
      lastObservation = captureAndClassifyPrimaryMonitor(
        outputDirectory,
        vmName,
        options.imageFileName,
        options.jsonFileName,
        options.classifyImpl,
        deps
      );
    } catch (error) {
      if (
        !options.tolerateTransientCaptureErrors ||
        !isTransientHostReviewSurfaceCaptureError(error)
      ) {
        throw error;
      }
      transientCaptureErrors.push({
        observedAt: new Date().toISOString(),
        reason: String(error instanceof Error ? error.message : error ?? '')
      });
      if (index < maxAttempts - 1) {
        deps.beforePollImpl?.();
        sleepImpl(pollIntervalMs);
        continue;
      }
      break;
    }
    const satisfied =
      typeof options.isSatisfied === 'function'
        ? Boolean(options.isSatisfied(lastObservation))
        : lastObservation.classification.outcome === 'success';
    if (satisfied) {
      return {
        ...lastObservation,
        transientCaptureErrors
      };
    }
    if (index < maxAttempts - 1) {
      deps.beforePollImpl?.();
      sleepImpl(pollIntervalMs);
    }
  }

  const lastTransientCaptureError =
    transientCaptureErrors.length > 0 ? transientCaptureErrors[transientCaptureErrors.length - 1] : null;
  const error = new Error(
    `${options.label} did not reach the required host-visible proof within ${timeoutMs} ms. Last artifact: ${lastObservation?.artifactPath ?? 'unavailable'}. Last summary: ${lastObservation?.classification?.summary ?? 'unknown'}.${lastTransientCaptureError ? ` Last transient capture error: ${lastTransientCaptureError.reason}.` : ''}`
  );
  error.lastObservation = lastObservation;
  error.lastTransientCaptureError = lastTransientCaptureError;
  error.transientCaptureErrors = transientCaptureErrors;
  throw error;
}

function isTransientHostReviewSurfaceCaptureError(error) {
  const message = String(error instanceof Error ? error.message : error ?? '');
  return (
    message.includes('host-capture-primary-monitor-screenshot failed: VirtualBoxVM window not found') ||
    message.includes('host-capture-primary-monitor-screenshot failed: VirtualBoxVM window is not on the primary monitor')
  );
}

function waitForHostReviewSurfaceReady(outputDirectory, vmName, initialWindowInfo, timeoutMs, deps = {}) {
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const deadline = currentTimeMs(deps) + timeoutMs;
  let lastObservation = null;
  let lastWindowInfo = initialWindowInfo ?? null;
  const transientCaptureErrors = [];
  while (currentTimeMs(deps) <= deadline) {
    deps.beforePollImpl?.();
    const hostWindowInfo = readHostWindowInfo(vmName, deps);
    if (hostWindowInfo?.Found) {
      lastWindowInfo = hostWindowInfo;
    }
    try {
      lastObservation = captureAndClassifyPrimaryMonitor(
        outputDirectory,
        vmName,
        'host-review-surface-ready.png',
        'host-review-surface-ready.json',
        (ocr) => classifyHostReviewSurfaceReady(lastWindowInfo ?? hostWindowInfo, ocr),
        deps
      );
      if (lastObservation.classification.outcome === 'success') {
        return {
          ...lastObservation,
          transientCaptureErrors
        };
      }
    } catch (error) {
      if (!isTransientHostReviewSurfaceCaptureError(error)) {
        throw error;
      }
      transientCaptureErrors.push({
        observedAt: new Date(currentTimeMs(deps)).toISOString(),
        reason: String(error instanceof Error ? error.message : error ?? ''),
        lastWindowInfo
      });
    }
    deps.beforePollImpl?.();
    sleepImpl(defaultPollIntervalMs);
  }

  const lastTransientCaptureError =
    transientCaptureErrors.length > 0 ? transientCaptureErrors[transientCaptureErrors.length - 1] : null;
  const error = new Error(
    `Host-visible real VM review-surface ready proof did not reach success within ${timeoutMs} ms. Last artifact: ${lastObservation?.artifactPath ?? 'unavailable'}. Last summary: ${lastObservation?.classification?.summary ?? 'unknown'}.${lastTransientCaptureError ? ` Last transient capture error: ${lastTransientCaptureError.reason}.` : ''}`
  );
  error.lastObservation = lastObservation;
  error.lastTransientCaptureError = lastTransientCaptureError;
  error.transientCaptureErrors = transientCaptureErrors;
  throw error;
}

function waitForReceiptFile(filePath, timeoutMs, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const deadline = currentTimeMs(deps) + timeoutMs;
  while (currentTimeMs(deps) <= deadline) {
    deps.beforePollImpl?.();
    if (existsSyncImpl(filePath)) {
      return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')));
    }
    deps.beforePollImpl?.();
    sleepImpl(250);
  }

  throw new Error(`Timed out waiting for receipt file: ${filePath}`);
}

async function startDetachedAutoinstallSeedServer(options, deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawn;
  const translateAnyPathToWindowsImpl = deps.translateAnyPathToWindowsImpl ?? translateAnyPathToWindows;
  const windowsScriptPath =
    translateAnyPathToWindowsImpl(autoinstallSeedServerScriptPath, deps) ?? autoinstallSeedServerScriptPath;
  const stdoutLogPath = path.join(options.kickoffDirectory, 'autoinstall-seed-server.stdout.log');
  const stderrLogPath = path.join(options.kickoffDirectory, 'autoinstall-seed-server.stderr.log');
  const serverReceiptPath = path.join(options.kickoffDirectory, 'autoinstall-seed-server-receipt.json');
  const localVerificationPath = path.join(options.kickoffDirectory, 'autoinstall-seed-delivery-verification.json');

  fs.rmSync(serverReceiptPath, { force: true });
  const stdoutFd = fs.openSync(stdoutLogPath, 'w');
  const stderrFd = fs.openSync(stderrLogPath, 'w');
  const child = spawnImpl(
    process.execPath,
    [
      autoinstallSeedServerScriptPath,
      '--seed-id',
      options.seedId,
      '--seed-root',
      options.seedRoot,
      '--host-bind',
      '127.0.0.1',
      '--port',
      String(options.seedPort),
      '--guest-host',
      options.guestHost,
      '--receipt-path',
      serverReceiptPath,
      '--json'
    ],
    {
      cwd: repoRoot,
      detached: true,
      stdio: ['ignore', stdoutFd, stderrFd]
    }
  );
  fs.closeSync(stdoutFd);
  fs.closeSync(stderrFd);
  if (typeof child.unref === 'function') {
    child.unref();
  }

  const serverReceipt = await waitForReceiptFile(
    serverReceiptPath,
    defaultSeedServerReadyTimeoutMs,
    deps
  );
  const localBaseUrl = `http://127.0.0.1:${serverReceipt.port}/${options.seedId}`;
  const [healthz, seedIndex, userData, autoinstallYaml, metaData] = await Promise.all([
    httpGetBuffer(`http://127.0.0.1:${serverReceipt.port}/healthz`, deps),
    httpGetBuffer(`${localBaseUrl}/`, deps),
    httpGetBuffer(`${localBaseUrl}/user-data`, deps),
    httpGetBuffer(`${localBaseUrl}/autoinstall.yaml`, deps),
    httpGetBuffer(`${localBaseUrl}/meta-data`, deps)
  ]);

  const verificationReceipt = {
    schemaVersion: 1,
    verifiedAt: (deps.now ?? new Date()).toISOString(),
    localVerificationBaseUrl: localBaseUrl,
    guestSeedUrl: serverReceipt.guestSeedUrl,
    desktopImportUrl: serverReceipt.desktopImportUrl,
    kernelAppend: serverReceipt.kernelAppend,
    probes: {
      healthz: {
        statusCode: healthz.statusCode,
        body: healthz.body.toString('utf8')
      },
      seedIndex: {
        statusCode: seedIndex.statusCode,
        body: seedIndex.body.toString('utf8')
      },
      userData: {
        statusCode: userData.statusCode,
        startsWith: userData.body.toString('utf8').slice(0, 32)
      },
      autoinstallYaml: {
        statusCode: autoinstallYaml.statusCode,
        startsWith: autoinstallYaml.body.toString('utf8').slice(0, 32)
      },
      metaData: {
        statusCode: metaData.statusCode,
        body: metaData.body.toString('utf8')
      }
    },
    serverReceiptPath
  };
  writeJson(localVerificationPath, verificationReceipt, deps);

  return {
    pid: child.pid ?? null,
    stdoutLogPath,
    stderrLogPath,
    serverReceiptPath,
    localVerificationPath,
    serverReceipt,
    verificationReceipt
  };
}

function terminateProcess(processId, deps = {}) {
  if (!processId || typeof processId !== 'number') {
    return {
      attempted: false,
      status: 'skipped',
      reason: 'missing-process-id'
    };
  }

  const killImpl = deps.killImpl ?? process.kill;
  try {
    killImpl(processId, 'SIGTERM');
    return {
      attempted: true,
      status: 'signaled',
      signal: 'SIGTERM'
    };
  } catch (error) {
    return {
      attempted: true,
      status: 'error',
      reason: error instanceof Error ? error.message : String(error)
    };
  }
}

function destroyVmLineage(vmName, vboxManageCommand, vmState, deps = {}) {
  if (!vboxManageCommand) {
    return {
      attempted: false,
      status: 'skipped',
      reason: 'vboxmanage-unavailable',
      poweroff: null,
      unregister: null
    };
  }

  let poweroffResult = null;
  if (vmState === 'running' || vmState === 'paused' || vmState === 'stuck') {
    poweroffResult = runVBoxManageCommand(vboxManageCommand, ['controlvm', vmName, 'poweroff'], deps);
  }
  const unregisterResult = runVBoxManageCommand(
    vboxManageCommand,
    ['unregistervm', vmName, '--delete'],
    deps
  );
  return {
    attempted: true,
    status: unregisterResult.status === 0 ? 'destroyed' : 'error',
    reason:
      unregisterResult.status === 0
        ? 'unregistervm-delete-succeeded'
        : unregisterResult.stderr?.trim() || unregisterResult.stdout?.trim() || 'unregistervm-delete-failed',
    poweroff: summarizeVBoxResult(poweroffResult),
    unregister: summarizeVBoxResult(unregisterResult)
  };
}

function buildGrubCommandPlan(guestSeedUrl) {
  const linuxCommandChunks = [
    'linux ',
    '/casper/vmlinuz ',
    'autoinstall ',
    `ds=nocloud-net;s=${guestSeedUrl} `,
    '--- quiet splash'
  ];
  const initrdCommandChunks = ['initrd ', '/casper/initrd'];
  const bootCommandChunks = ['boot'];
  return {
    openConsoleKey: 'c',
    linuxCommandChunks,
    linuxCommand: linuxCommandChunks.join(''),
    initrdCommandChunks,
    initrdCommand: initrdCommandChunks.join(''),
    bootCommandChunks,
    bootCommand: bootCommandChunks.join('')
  };
}

function sendKeyboardChunks(vboxManageCommand, vmName, chunks, label, deps = {}) {
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const results = [];
  for (const chunk of chunks) {
    results.push(
      runVBoxCommandOrThrow(
        vboxManageCommand,
        ['controlvm', vmName, 'keyboardputstring', chunk],
        `${label}: ${chunk}`,
        deps
      )
    );
    sleepImpl(defaultInterChunkWaitMs);
  }
  return results;
}

function summarizeProcedureFailure(error) {
  return error instanceof Error ? error.message : String(error);
}

function updateKickoffLiveProgress(options, updater, deps = {}, eventMessage = null, level = 'info') {
  if (options.liveProgressSurfaceSession && options.enforceProgressSurfaceHealth !== false) {
    assertLiveProgressSurfaceHealthy(options.liveProgressSurfaceSession, deps);
  }

  return updateVmLiveProgressState(
    options.files.progressStatePath,
    (state) => {
      const nextState = updater(state) ?? state;
      if (eventMessage) {
        pushLiveProgressEvent(nextState, eventMessage, level);
      }
      return nextState;
    },
    {
      initialState: buildInitialVmLiveProgressState({
        attemptId: options.attemptId,
        laneId: 'virtualbox-vm-guest-kickoff',
        procedureLabel: options.procedureProfile.procedureLabel,
        windowTitle: `MPRR Live Progress · ${options.attemptId}`,
        outputDirectory: options.attemptOutputDirectory,
        statePath: options.files.progressStatePath,
        surfaceSessionReceiptPath: options.files.progressSurfaceSessionPath,
        surfaceReadyReceiptPath: options.files.progressSurfaceReadyPath,
        surfaceHeartbeatPath: options.files.progressSurfaceHeartbeatPath,
        surfaceCrashReceiptPath: options.files.progressSurfaceCrashPath,
        surfaceFailureReceiptPath: options.files.progressSurfaceFailurePath,
        surfaceLaunchBoundaryReceiptPath: options.files.progressSurfaceLaunchBoundaryPath,
        operatorMessage:
          'Wait while the fresh VM kickoff starts the governed capture and VM launch surfaces.'
      })
    },
    deps
  );
}

function buildLowerLayerGateOperatorSummary(fixtureSelfTestGateReceipt) {
  const gateStatus = fixtureSelfTestGateReceipt?.gateStatus ?? 'unknown';
  const gateReceiptPath = fixtureSelfTestGateReceipt?.outputPath ?? null;
  const dualPacketStatus = fixtureSelfTestGateReceipt?.dualPacketGate?.gateStatus ?? 'unknown';
  const windowsZeroCopyStatus =
    fixtureSelfTestGateReceipt?.windowsZeroCopyGate?.gateStatus ?? 'unknown';

  return {
    gateStatus,
    gateReceiptPath,
    summary:
      gateStatus === 'authoritative'
        ? 'MPRR lower-layer self-test gate passed before downstream VI History Suite promotion.'
        : 'MPRR lower-layer self-test gate did not pass before downstream promotion.',
    detail:
      gateStatus === 'authoritative'
        ? `Dual-packet gate=${dualPacketStatus}; windows-zero-copy gate=${windowsZeroCopyStatus}; receipt=${gateReceiptPath ?? 'unknown'}.`
        : `Gate status=${gateStatus}; receipt=${gateReceiptPath ?? 'unknown'}.`,
    operatorMessage:
      gateStatus === 'authoritative'
        ? 'MPRR lower-layer self-test gate is authoritative. Wait while the fresh VM kickoff starts the governed capture, recorder, and VM launch surfaces.'
        : 'MPRR lower-layer self-test gate is not authoritative. Downstream promotion must not continue.'
  };
}

function isOperatorControlStopReason(reason) {
  return typeof reason === 'string' && reason.startsWith('operator-control-stop-requested');
}

function summarizeOperatorControlSession(operatorControl, deps = {}) {
  if (!operatorControl?.statePath) {
    return null;
  }

  const state = deps.readJsonIfExistsImpl
    ? deps.readJsonIfExistsImpl(operatorControl.statePath)
    : JSON.parse(fs.readFileSync(operatorControl.statePath, 'utf8'));
  return {
    statePath: operatorControl.statePath,
    sessionReceiptPath: operatorControl.sessionReceiptPath ?? null,
    actionJournalPath: state?.files?.actionJournalPath ?? null,
    startRequestPath: operatorControl.startRequestPath ?? null,
    stopRequestPath: operatorControl.stopRequestPath ?? null,
    abortRequestPath: operatorControl.abortRequestPath ?? null,
    processId: operatorControl.processId ?? null,
    countdownSeconds: operatorControl.countdownSeconds ?? null,
    controlSessionState: state?.controlSessionState ?? null,
    finalStopDisposition: state?.finalStopDisposition ?? null,
    authoritativeOutcome: state?.authoritativeOutcome ?? null,
    preKickoffSequence: state?.preKickoffSequence ?? [],
    lowerLayerLiveSelfTest: state?.lowerLayerLiveSelfTest ?? null
  };
}

function retainStopSealLiveProgressCompletion(options, cleanup, deps = {}) {
  return updateKickoffLiveProgress(
    options,
    (state) => {
      state.overallStatus = 'stopped';
      state.summary =
        'Operator stop acknowledged. Review-capture sealing, operator-event transport sealing, and cleanup completed.';
      setCurrentPhase(state, {
        id: 'stop-seal-complete',
        label: 'Stop and cleanup complete',
        status: 'completed',
        detail:
          'Review-capture sealing, operator-event transport sealing, and poisoned-lineage cleanup completed after operator stop.',
        progressPercent: 100
      });
      upsertStage(state, 'cleanup', {
        label: 'Cleanup',
        status: 'completed',
        detail: `Cleanup finished with VM lineage status ${cleanup.destroyVmLineage?.status ?? 'unknown'}.`,
        progressPercent: 100
      });
      upsertStage(state, 'kickoff', {
        label: 'Kickoff',
        status: 'completed',
        detail: 'Operator stop requested during kickoff. The attempt was sealed and cleaned up.',
        progressPercent: 100
      });
      setOperatorAction(
        state,
        'complete',
        'Stop handling is complete. Start a fresh zero-lineage attempt when ready.'
      );
      return state;
    },
    deps,
    'Operator stop acknowledged. Sealing and cleanup completed.'
  );
}

function updateOperatorControlState(operatorControl, updater, deps = {}) {
  if (!operatorControl?.statePath) {
    return null;
  }

  return updateVmOperatorControlState(
    operatorControl.statePath,
    updater,
    {},
    deps
  );
}

function throwIfOperatorControlInterrupted(operatorControl, deps = {}, location = 'kickoff') {
  if (!operatorControl?.statePath) {
    return null;
  }

  const abortRequest = consumeOperatorControlRequest(operatorControl.abortRequestPath, deps);
  if (abortRequest) {
    updateOperatorControlState(
      operatorControl,
      (state) => {
        setVmOperatorControlSessionState(
          state,
          'abort-requested',
          {
            actor: 'operator',
            detail: `Operator abort requested while ${location} was active.`,
            summary: 'Operator abort requested. MPRR is stopping the zero-lineage VM attempt.',
            operatorInstruction: 'Wait while MPRR aborts the VM attempt and cleans up the active lineage.'
          }
        );
        return state;
      },
      deps
    );
    throw new Error(`operator-control-abort-requested-during-${location}`);
  }

  const stopRequest = consumeOperatorControlRequest(operatorControl.stopRequestPath, deps);
  if (stopRequest) {
    updateOperatorControlState(
      operatorControl,
      (state) => {
        setVmOperatorControlSessionState(
          state,
          'stop-requested',
          {
            actor: 'operator',
            detail: `Operator stop requested while ${location} was active.`,
            summary: 'Operator stop requested. MPRR is sealing and stopping the zero-lineage VM attempt.',
            operatorInstruction: 'Wait while MPRR stops the VM attempt and cleans up the active lineage.'
          }
        );
        return state;
      },
      deps
    );
    throw new Error(`operator-control-stop-requested-during-${location}`);
  }

  return null;
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadProcedureProfileImpl = deps.loadProcedureProfileImpl ?? loadProcedureProfile;
  const procedureProfile = loadProcedureProfileImpl(
    parsed.procedureProfilePath ?? defaultViHistorySuiteVirtualBoxVmGuestKickoffProcedureProfilePath,
    deps
  );

  if (procedureProfile.procedureKind !== 'virtualbox-vm-guest-kickoff') {
    throw new Error(`Unsupported procedure kind: ${procedureProfile.procedureKind}.`);
  }

  const vmProfileId = procedureProfile.defaults.vmProfileId;
  const governedProfile = GovernedProfiles[vmProfileId];
  if (!governedProfile) {
    throw new Error(`Unsupported governed VM profile id for guest kickoff: ${vmProfileId}.`);
  }

  const attemptId =
    parsed.attemptId ??
    `${sanitizePathSegment(procedureProfile.attemptIdPrefix)}-${formatUtcPathTimestamp(now)}`;
  const outputRoot =
    parsed.outputRoot ?? procedureProfile.fixtureArtifactRoots.vmGuestKickoffAttemptRoot;
  const attemptOutputDirectory = path.join(outputRoot, attemptId);
  const kickoffDirectory = path.join(attemptOutputDirectory, 'kickoff');
  const liveProgressPaths = buildVmLiveProgressPaths(attemptOutputDirectory);
  const startupWatchdogPaths = buildZeroLineageStartupWatchdogPaths(attemptOutputDirectory);
  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    procedureProfilePath: procedureProfile.profilePath,
    procedureProfile,
    governedProfile,
    vmProfileId,
    vmName: procedureProfile.defaults.vmName,
    outputRoot,
    attemptId,
    attemptOutputDirectory,
    kickoffDirectory,
    targetFps: parsed.targetFps ?? procedureProfile.defaults.targetFps,
    guestPasswordFile: requireGuestPasswordFile(
      parsed.guestPasswordFile ?? procedureProfile.defaults.guestPasswordFile
    ),
    seedRoot: procedureProfile.fixtureArtifactRoots.vmAutoinstallSeedRoot,
    seedPort: parsed.seedPort ?? procedureProfile.defaults.seedPort ?? DEFAULT_PORT,
    guestHost: procedureProfile.defaults.guestHost ?? DEFAULT_GUEST_HOST,
    operatorControl: parsed.operatorControl ?? null,
    preKickoffLiveSelfTest: parsed.preKickoffLiveSelfTest ?? null,
    files: {
      receiptPath: path.join(kickoffDirectory, receiptFileName),
      reviewCaptureSessionPath: path.join(kickoffDirectory, 'review-capture-session.json'),
      hostWindowTransitionPath: path.join(kickoffDirectory, 'host-window-transition.json'),
      hostWindowNormalizedPath: path.join(kickoffDirectory, 'host-window-normalized.json'),
      progressStatePath: liveProgressPaths.statePath,
      progressSurfaceSessionPath: liveProgressPaths.surfaceSessionReceiptPath,
      progressSurfaceReadyPath: liveProgressPaths.surfaceReadyReceiptPath,
      progressSurfaceHeartbeatPath: liveProgressPaths.surfaceHeartbeatPath,
      progressSurfaceCrashPath: liveProgressPaths.surfaceCrashReceiptPath,
      progressSurfaceFailurePath: liveProgressPaths.surfaceFailureReceiptPath,
      progressSurfaceLaunchBoundaryPath: liveProgressPaths.surfaceLaunchBoundaryReceiptPath,
      startupWatchdogReceiptPath: startupWatchdogPaths.receiptPath,
      startupWatchdogStopFilePath: startupWatchdogPaths.stopFilePath
    }
  };
}

async function runVirtualBoxVmGuestKickoffProcedureLane(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  if (existsSyncImpl(options.attemptOutputDirectory)) {
    throw new Error(
      `Kickoff attempt output already exists and would violate zero-lineage attempt reuse: ${options.attemptOutputDirectory}`
    );
  }

  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  mkdirSyncImpl(options.kickoffDirectory, { recursive: true });

  const interruptAwareDeps = options.operatorControl
    ? {
        ...deps,
        beforePollImpl: () =>
          throwIfOperatorControlInterrupted(options.operatorControl, deps, 'kickoff')
      }
    : deps;

  const now = deps.now ?? new Date();
  const enforceFixtureSelfTestGateImpl =
    deps.enforceFixtureSelfTestGateImpl ?? enforceFixtureSelfTestGate;
  const fixtureSelfTestGateReceipt = enforceFixtureSelfTestGateImpl(
    options.procedureProfile,
    {
      attemptId: options.attemptId,
      now
    }
  );
  const lowerLayerGateOperatorSummary =
    buildLowerLayerGateOperatorSummary(fixtureSelfTestGateReceipt);
  const runBootstrapImpl = deps.runBootstrapImpl ?? runBootstrap;
  const generateAutoinstallSeedImpl = deps.generateAutoinstallSeedImpl ?? generateAutoinstallSeed;
  const startVmAttemptReviewCaptureImpl =
    deps.startVmAttemptReviewCaptureImpl ?? startVmAttemptReviewCapture;
  const stopVmAttemptReviewCaptureImpl =
    deps.stopVmAttemptReviewCaptureImpl ?? stopVmAttemptReviewCapture;
  const startVmAttemptOperatorEventRecorderImpl =
    deps.startVmAttemptOperatorEventRecorderImpl ?? startVmAttemptOperatorEventRecorder;
  const stopVmAttemptOperatorEventRecorderImpl =
    deps.stopVmAttemptOperatorEventRecorderImpl ?? stopVmAttemptOperatorEventRecorder;
  const startVmAttemptLiveProgressSurfaceImpl =
    deps.startVmAttemptLiveProgressSurfaceImpl ?? startVmAttemptLiveProgressSurface;
  const startZeroLineageStartupWatchdogImpl =
    deps.startZeroLineageStartupWatchdogImpl ?? startZeroLineageStartupWatchdog;
  const stopZeroLineageStartupWatchdogImpl =
    deps.stopZeroLineageStartupWatchdogImpl ?? stopZeroLineageStartupWatchdog;
  const cleanupStaleVirtualBoxVmHelpWindowsImpl =
    deps.cleanupStaleVirtualBoxVmHelpWindowsImpl
    ?? (typeof deps.readHostWindowInfoImpl === 'function'
      ? (() => ({
          CleanedCount: 0,
          ExaminedCount: 0,
          Results: []
        }))
      : cleanupStaleVirtualBoxVmHelpWindows);
  const resolveVBoxManageCommandImpl =
    deps.resolveVBoxManageCommandImpl ?? resolveVBoxManageCommand;
  const startDetachedAutoinstallSeedServerImpl =
    deps.startDetachedAutoinstallSeedServerImpl ?? startDetachedAutoinstallSeedServer;
  const sleepImpl = deps.sleepImpl ?? sleepMs;

  const proofBoundaries = {};
  const receipt = {
    schemaVersion: 'virtualbox-vm-guest-kickoff-procedure-lane-v1',
    startedAt: now.toISOString(),
    completedAt: null,
    attemptId: options.attemptId,
    authorityStatus: 'unknown',
    kickoffStatus: 'started',
    procedure: summarizeProcedureProfile(options.procedureProfile),
    description: options.procedureProfile.description,
    files: {
      receiptPath: options.files.receiptPath,
      procedureProfilePath: options.procedureProfile.profilePath,
      fixtureProfilePath: options.procedureProfile.fixtureProfilePath
    },
    fixture: options.procedureProfile.fixture,
    lowerLayerSelfTestGate: summarizeFixtureSelfTestGate(fixtureSelfTestGateReceipt),
    preKickoffLiveSelfTest: options.preKickoffLiveSelfTest ?? null,
    operatorControl: summarizeOperatorControlSession(options.operatorControl, deps),
    operatorWorkflow: options.procedureProfile.operatorWorkflow,
    vmProfileId: options.vmProfileId,
    vmName: options.vmName,
    targetFps: options.targetFps,
    outputDirectory: options.attemptOutputDirectory,
    kickoffDirectory: options.kickoffDirectory,
    progressSurface: null,
    startupWatchdog: null,
    proofBoundaries,
    nonAuthoritativeReasons: [],
    cleanup: null,
    poisonedAttemptClassification: null
  };

  let reviewCaptureSession = null;
  let operatorEventRecorderSession = null;
  let progressSurfaceSession = null;
  let startupWatchdogSession = null;
  let startupWatchdogFinalReceipt = null;
  let seedServerSession = null;
  let vboxManageCommand = null;
  let currentVmState = null;

  function retainBoundary(id, value) {
    proofBoundaries[id] = value;
  }

  throwIfOperatorControlInterrupted(options.operatorControl, deps, 'kickoff');

  updateKickoffLiveProgress(
    options,
    (state) => {
      state.summary = `${lowerLayerGateOperatorSummary.summary} Starting zero-lineage VirtualBox VM kickoff.`;
      state.lowerLayerSelfTestGate = summarizeFixtureSelfTestGate(fixtureSelfTestGateReceipt);
      state.preKickoffLiveSelfTest = options.preKickoffLiveSelfTest ?? null;
      state.preKickoffSequence = options.preKickoffLiveSelfTest?.preKickoffSequence ?? [];
      state.overallStatus = 'running';
      setCurrentPhase(state, {
        id: 'kickoff',
        label: 'Kickoff',
        status: 'running',
        detail: `${lowerLayerGateOperatorSummary.summary} Creating the fresh VM shell and starting the governed supporting runtime.`,
        progressPercent: 5
      });
      setOperatorAction(
        state,
        'wait',
        lowerLayerGateOperatorSummary.operatorMessage
      );
      upsertStage(state, 'lower-layer-gate', {
        label: 'MPRR lower-layer gate',
        status: 'completed',
        detail: lowerLayerGateOperatorSummary.detail,
        progressPercent: 100,
        startedAt: fixtureSelfTestGateReceipt?.evaluatedAtUtc ?? null,
        lastAdvancedAt: fixtureSelfTestGateReceipt?.evaluatedAtUtc ?? null
      });
      upsertStage(state, 'progress-surface', {
        label: 'Live progress surface',
        status: 'running',
        detail: 'Launching operator-visible progress surface.',
        progressPercent: 10
      });
      upsertStage(state, 'kickoff', {
        label: 'Kickoff',
        status: 'running',
        detail: 'Fresh attempt directory created and kickoff runtime is starting.',
        progressPercent: 5
      });
      upsertStage(state, 'preparation', {
        label: 'Preparation',
        status: 'pending',
        detail: 'Waiting for authoritative kickoff handoff.'
      });
      upsertStage(state, 'guest-ready', {
        label: 'Guest-ready proof',
        status: 'pending',
        detail: 'Waiting for preparation handoff.'
      });
      return state;
    },
    deps,
    'MPRR lower-layer self-test gate passed and downstream promotion is allowed.'
  );

  try {
    progressSurfaceSession = startVmAttemptLiveProgressSurfaceImpl(
      {
        attemptId: options.attemptId,
        statePath: options.files.progressStatePath,
        sessionReceiptPath: options.files.progressSurfaceSessionPath,
        readyReceiptPath: options.files.progressSurfaceReadyPath,
        heartbeatPath: options.files.progressSurfaceHeartbeatPath,
        failureReceiptPath: options.files.progressSurfaceFailurePath,
        launchBoundaryReceiptPath: options.files.progressSurfaceLaunchBoundaryPath,
        windowTitle: `MPRR Live Progress · ${options.attemptId}`
      },
      interruptAwareDeps
    );
    options.liveProgressSurfaceSession = progressSurfaceSession;
    receipt.progressSurface = progressSurfaceSession;
    retainBoundary('live-progress-surface-started', {
      outcome: 'succeeded',
      sessionReceiptPath: progressSurfaceSession.sessionReceiptPath,
      readyReceiptPath: progressSurfaceSession.readyReceiptPath,
      heartbeatPath: progressSurfaceSession.heartbeatPath,
      failureReceiptPath: progressSurfaceSession.failureReceiptPath,
      launchBoundaryReceiptPath: progressSurfaceSession.launchBoundaryReceiptPath,
      statePath: progressSurfaceSession.statePath,
      processId: progressSurfaceSession.processId
    });
    updateKickoffLiveProgress(
      options,
      (state) => {
        state.progressSurface = progressSurfaceSession;
        upsertStage(state, 'progress-surface', {
          label: 'Live progress surface',
          status: 'completed',
          detail: `Operator-visible progress surface became ready with pid=${progressSurfaceSession.processId}.`,
          progressPercent: 100
        });
        return state;
      },
      interruptAwareDeps,
      'Live progress surface became ready.'
    );
    startupWatchdogSession = startZeroLineageStartupWatchdogImpl(
      {
        attemptId: options.attemptId,
        statePath: options.files.progressStatePath,
        receiptPath: options.files.startupWatchdogReceiptPath,
        stopFilePath: options.files.startupWatchdogStopFilePath,
        supervisedProcessId: process.pid
      },
      interruptAwareDeps
    );
    receipt.startupWatchdog = startupWatchdogSession;
    retainBoundary('startup-watchdog-started', {
      outcome: 'succeeded',
      receiptPath: startupWatchdogSession.receiptPath,
      stopFilePath: startupWatchdogSession.stopFilePath,
      processId: startupWatchdogSession.processId
    });
    updateKickoffLiveProgress(
      options,
      (state) => {
        upsertStage(state, 'bootstrap-shell', {
          label: 'VM shell bootstrap',
          status: 'running',
          detail: 'Creating the fresh VM shell through governed VirtualBox bootstrap.',
          progressPercent: 0,
          startedAt: startupWatchdogSession.startedAt ?? null,
          deadlineAt: startupWatchdogSession.deadlineAt ?? null,
          stalledAfterMilliseconds: null,
          failureClass: null
        });
        return state;
      },
      interruptAwareDeps,
      'Zero-lineage startup watchdog is supervising bootstrap-shell completion.'
    );

    throwIfOperatorControlInterrupted(options.operatorControl, deps, 'kickoff');
    vboxManageCommand = resolveVBoxManageCommandImpl(deps);
    if (!vboxManageCommand) {
      throw new Error('VBoxManage is unavailable on this host.');
    }

    const staleVmLookup = runVBoxManageCommand(
      vboxManageCommand,
      ['showvminfo', options.vmName, '--machinereadable'],
      interruptAwareDeps
    );
    if (staleVmLookup.status === 0) {
      const staleVmInfo = parseMachineReadableOutput(staleVmLookup.stdout);
      currentVmState = staleVmInfo.VMState ?? null;
      retainBoundary('preexisting-lineage-detected', {
        outcome: 'detected',
        vmState: currentVmState,
        vmInfoPath: path.join(options.kickoffDirectory, 'preexisting-vm-showvminfo.txt')
      });
      writeText(
        path.join(options.kickoffDirectory, 'preexisting-vm-showvminfo.txt'),
        staleVmLookup.stdout,
        deps
      );
      const preemptiveDestroy = destroyVmLineage(options.vmName, vboxManageCommand, currentVmState, deps);
      retainBoundary('preexisting-lineage-destroyed', preemptiveDestroy);
      if (preemptiveDestroy.status !== 'destroyed') {
        throw new Error(
          `Failed to destroy stale VM lineage before kickoff: ${preemptiveDestroy.reason}`
        );
      }
    }

    const bootstrapResult = await runBootstrapImpl(
      {
        profile: options.vmProfileId,
        vmName: options.vmName,
        startVm: 'none',
        installAdditions: true,
        unattendedMode: 'none',
        userPasswordFile: options.guestPasswordFile,
        json: false,
        helpRequested: false
      },
      interruptAwareDeps
    );
    currentVmState = bootstrapResult?.result?.finalVmInfo?.VMState ?? 'poweroff';
    retainBoundary('bootstrap-shell-succeeded', {
      outcome: 'succeeded',
      basefolder: bootstrapResult?.result?.basefolder ?? null,
      vmDirectory: bootstrapResult?.result?.vmPaths?.vmDirectory ?? null,
      diskPath: bootstrapResult?.result?.vmPaths?.diskPath ?? null,
      isoPath: bootstrapResult?.result?.isoSurface?.expectedWindowsPath ?? null
    });
    startupWatchdogFinalReceipt = stopZeroLineageStartupWatchdogImpl(
      {
        receiptPath: options.files.startupWatchdogReceiptPath,
        stopFilePath: options.files.startupWatchdogStopFilePath,
        reason: 'bootstrap-shell-succeeded'
      },
      deps
    );
    receipt.startupWatchdog = startupWatchdogFinalReceipt;
    retainBoundary('startup-watchdog-stopped', {
      outcome: 'completed',
      receiptPath: startupWatchdogFinalReceipt.receiptPath ?? options.files.startupWatchdogReceiptPath,
      supervisionStatus: startupWatchdogFinalReceipt.supervisionStatus ?? 'unknown'
    });
    updateKickoffLiveProgress(
      options,
      (state) => {
        upsertStage(state, 'bootstrap-shell', {
          label: 'VM shell bootstrap',
          status: 'completed',
          detail: 'Fresh VM shell created from the zero-lineage bootstrap path.',
          progressPercent: 100,
          deadlineAt:
            startupWatchdogFinalReceipt?.deadlineAt ??
            startupWatchdogSession?.deadlineAt ??
            null,
          stalledAfterMilliseconds: null,
          failureClass: null
        });
        upsertStage(state, 'kickoff', {
          label: 'Kickoff',
          status: 'running',
          detail: 'Fresh VM shell created. Preparing autoinstall seed delivery and capture surfaces.',
          progressPercent: 15
        });
        return state;
      },
      interruptAwareDeps,
      'Fresh VM shell created.'
    );

    const seedId = `${sanitizePathSegment(options.attemptId)}-seed`;
    const seedResult = generateAutoinstallSeedImpl(
      {
        helpRequested: false,
        json: false,
        outputRoot: options.seedRoot,
        seedId,
        guestHost: options.guestHost,
        port: options.seedPort,
        hostname: options.governedProfile.hostname,
        user: options.governedProfile.user,
        realName: options.governedProfile.fullUserName,
        passwordFile: options.guestPasswordFile,
        password: null,
        passwordHash: null,
        locale: 'en_US.UTF-8',
        keyboardLayout: 'us',
        timeZone: options.governedProfile.timeZone,
        sourceId: 'ubuntu-desktop',
        updates: 'security',
        shutdown: 'poweroff'
      },
      interruptAwareDeps
    );
    retainBoundary('autoinstall-seed-prepared', {
      outcome: 'succeeded',
      seedId,
      seedReceiptPath: seedResult.receipt.files.receiptPath,
      guestSeedUrl: seedResult.receipt.guestSeedUrl,
      kernelAppend: seedResult.receipt.kernelAppend
    });
    updateKickoffLiveProgress(
      options,
      (state) => {
        upsertStage(state, 'kickoff', {
          label: 'Kickoff',
          status: 'running',
          detail: 'Autoinstall seed prepared. Starting governed seed server.',
          progressPercent: 20
        });
        return state;
      },
      interruptAwareDeps,
      'Autoinstall seed prepared.'
    );

    seedServerSession = await startDetachedAutoinstallSeedServerImpl(
      {
        seedId,
        seedRoot: options.seedRoot,
        seedPort: options.seedPort,
        guestHost: options.guestHost,
        kickoffDirectory: options.kickoffDirectory
      },
      interruptAwareDeps
    );
    retainBoundary('autoinstall-seed-server-started', {
      outcome: 'succeeded',
      pid: seedServerSession.pid,
      serverReceiptPath: seedServerSession.serverReceiptPath,
      verificationReceiptPath: seedServerSession.localVerificationPath,
      guestSeedUrl: seedServerSession.serverReceipt.guestSeedUrl,
      healthzStatusCode:
        seedServerSession.verificationReceipt?.probes?.healthz?.statusCode ?? null
    });
    updateKickoffLiveProgress(
      options,
      (state) => {
        upsertStage(state, 'seed-server', {
          label: 'Autoinstall seed server',
          status: 'completed',
          detail: `Seed server is healthy on port ${seedServerSession.serverReceipt.port}.`,
          progressPercent: 100
        });
        upsertStage(state, 'kickoff', {
          label: 'Kickoff',
          status: 'running',
          detail: 'Seed server is healthy. Starting review capture and operator-event recorder.',
          progressPercent: 28
        });
        return state;
      },
      interruptAwareDeps,
      'Autoinstall seed server is healthy.'
    );

    reviewCaptureSession = startVmAttemptReviewCaptureImpl(
      {
        attemptId: options.attemptId,
        sessionReceiptPath: options.files.reviewCaptureSessionPath,
        outputRoot: options.outputRoot,
        targetFps: options.targetFps,
        liveProgressStatePath: options.files.progressStatePath
      },
      interruptAwareDeps
    );
    retainBoundary('review-capture-session-started', {
      outcome: 'succeeded',
      sessionReceiptPath: reviewCaptureSession.sessionReceiptPath,
      outputDirectory: reviewCaptureSession.outputDirectory,
      expectedVideoPath: reviewCaptureSession.expectedVideoPath,
      targetFps: reviewCaptureSession.targetFps
    });
    updateKickoffLiveProgress(
      options,
      (state) => {
        upsertStage(state, 'review-capture', {
          label: 'Review capture',
          status: 'completed',
          detail: `Review capture engine running at ${reviewCaptureSession.targetFps} fps.`,
          progressPercent: 100
        });
        return state;
      },
      interruptAwareDeps,
      'Review capture engine started.'
    );
    operatorEventRecorderSession = startVmAttemptOperatorEventRecorderImpl(
      {
        attemptId: reviewCaptureSession.attemptId,
        outputDirectory: reviewCaptureSession.outputDirectory,
        captureSessionReceiptPath: reviewCaptureSession.sessionReceiptPath,
        sourceMonitorBoundsJson: JSON.stringify(reviewCaptureSession.primaryMonitorBounds ?? {}),
        liveProgressStatePath: options.files.progressStatePath
      },
      interruptAwareDeps
    );
    const linkedCaptureSessionReceipt = {
      ...(fs.existsSync(options.files.reviewCaptureSessionPath)
        ? readJson(options.files.reviewCaptureSessionPath, deps)
        : reviewCaptureSession),
      operatorEventRecorder: {
        sessionReceiptPath: operatorEventRecorderSession.sessionReceiptPath,
        finalReceiptPath: operatorEventRecorderSession.finalReceiptPath,
        transportOutputDirectory: operatorEventRecorderSession.transportOutputDirectory,
        expectedTransportReceiptPath: operatorEventRecorderSession.expectedTransportReceiptPath,
        expectedFixtureManifestPath: operatorEventRecorderSession.expectedFixtureManifestPath,
        expectedCaptureBusPath: operatorEventRecorderSession.expectedCaptureBusPath
      }
    };
    writeJson(options.files.reviewCaptureSessionPath, linkedCaptureSessionReceipt, deps);
    retainBoundary('operator-event-recorder-started', {
      outcome: 'succeeded',
      sessionReceiptPath: operatorEventRecorderSession.sessionReceiptPath,
      transportOutputDirectory: operatorEventRecorderSession.transportOutputDirectory,
      expectedTransportReceiptPath: operatorEventRecorderSession.expectedTransportReceiptPath
    });
    updateKickoffLiveProgress(
      options,
      (state) => {
        upsertStage(state, 'operator-event-recorder', {
          label: 'Operator-event recorder',
          status: 'completed',
          detail: `Detached recorder running with pid=${operatorEventRecorderSession.processId}.`,
          progressPercent: 100
        });
        upsertStage(state, 'kickoff', {
          label: 'Kickoff',
          status: 'running',
          detail: 'Capture runtime is up. Launching the VM frontend on the laptop screen.',
          progressPercent: 38
        });
        return state;
      },
      interruptAwareDeps,
      'Operator-event recorder started.'
    );
    updateOperatorControlState(
      options.operatorControl,
      (state) => {
        setVmOperatorControlSessionState(
          state,
          'capture-live',
          {
            actor: 'system',
            detail: 'Kickoff review capture and operator-event recording are live.',
            summary: 'MPRR kickoff runtime is live and the VM frontend is being launched.',
            operatorInstruction:
              'Wait while MPRR launches the VM on the laptop screen and routes the governed GRUB autoinstall sequence.'
          }
        );
        return state;
      },
      deps
    );

    throwIfOperatorControlInterrupted(options.operatorControl, deps, 'kickoff');
    const staleVirtualBoxHelpCleanup = cleanupStaleVirtualBoxVmHelpWindowsImpl(deps);
    retainBoundary('stale-vbox-help-window-cleanup', {
      outcome: 'succeeded',
      cleanedCount: staleVirtualBoxHelpCleanup?.CleanedCount ?? 0,
      examinedCount: staleVirtualBoxHelpCleanup?.ExaminedCount ?? 0,
      results: Array.isArray(staleVirtualBoxHelpCleanup?.Results)
        ? staleVirtualBoxHelpCleanup.Results
        : []
    });
    if ((staleVirtualBoxHelpCleanup?.CleanedCount ?? 0) > 0) {
      sleepImpl(1000);
    }
    const hostWindowBeforeLaunch = readHostWindowInfo(options.vmName, deps);
    if (hostWindowBeforeLaunch.Found) {
      throw new Error(
        `VirtualBox window for ${options.vmName} already existed before launch; refusing to treat this as a fresh visibility transition.`
      );
    }

    const launchStartedAt = new Date();
    const startVmResult = runVBoxManageCommand(
      vboxManageCommand,
      ['startvm', options.vmName, '--type', 'gui'],
      interruptAwareDeps
    );
    if (startVmResult.status !== 0) {
      throw new Error(
        `vm-frontend-launch-failed: ${startVmResult.stderr.trim() || startVmResult.stdout.trim() || 'unknown error'}`
      );
    }
    const frontendLaunch = summarizeVBoxResult(startVmResult);
    retainBoundary('vm-frontend-launch-returned', {
      outcome: 'succeeded',
      launchStartedAt: launchStartedAt.toISOString(),
      frontendLaunch
    });
    updateKickoffLiveProgress(
      options,
      (state) => {
        upsertStage(state, 'vm-frontend', {
          label: 'VM frontend',
          status: 'running',
          detail: 'VirtualBox GUI session launched on the canonical laptop screen.',
          progressPercent: 45
        });
        return state;
      },
      interruptAwareDeps,
      'VirtualBox frontend launched.'
    );

    const hostWindowTransition = waitForHostWindowTransition(
      options.vmName,
      defaultWindowAppearTimeoutMs,
      launchStartedAt,
      hostWindowBeforeLaunch,
      { ...interruptAwareDeps, sleepImpl }
    );
    writeJson(options.files.hostWindowTransitionPath, hostWindowTransition, deps);
    retainBoundary('host-window-detect-succeeded', {
      outcome: 'succeeded',
      hostWindowTransitionPath: options.files.hostWindowTransitionPath
    });
    updateKickoffLiveProgress(
      options,
      (state) => {
        upsertStage(state, 'vm-frontend', {
          label: 'VM frontend',
          status: 'running',
          detail: 'Host window transition retained. Validating fullscreen primary-monitor visibility.',
          progressPercent: 55
        });
        return state;
      },
      interruptAwareDeps,
      'Host window transition retained.'
    );

    const launchedOffPrimary = hostWindowTransition?.after?.ScreenPrimary === false;
    let normalizedWindow = null;
    if (launchedOffPrimary) {
      const moveResult = moveWindowToPrimary(options.vmName, deps);
      throwIfOperatorControlInterrupted(options.operatorControl, deps, 'kickoff');
      sleepImpl(750);
      normalizedWindow = {
        action: 'host-remediate-off-primary-launch',
        status: 'remediated',
        moveResult,
        fullscreenPolicy: 'do-not-toggle-display-or-fullscreen'
      };
    } else {
      normalizedWindow = {
        action: 'host-remediate-off-primary-launch',
        status: 'skipped',
        reason: 'launch-observed-on-primary'
      };
    }
    const normalizedWindowInfo = readHostWindowInfo(options.vmName, deps);
    const primaryMonitorProof = waitForPrimaryMonitorClassification(
      options.kickoffDirectory,
      options.vmName,
      {
        imageFileName: 'host-primary-monitor-proof.png',
        jsonFileName: 'host-primary-monitor-proof.json',
        classifyImpl: (ocr) => classifyHostReviewSurfaceTransition(normalizedWindowInfo, ocr),
        label: 'Host-visible primary-monitor transition proof',
        timeoutMs: defaultHostReviewSurfaceTimeoutMs,
        pollIntervalMs: defaultPollIntervalMs,
        tolerateTransientCaptureErrors: true,
        isSatisfied: () => true
      },
      interruptAwareDeps
    );
    writeJson(
      options.files.hostWindowNormalizedPath,
      {
        normalizedWindow,
        normalizedWindowInfo,
        primaryMonitorProofImagePath: primaryMonitorProof.imagePath,
        primaryMonitorProofPath: primaryMonitorProof.artifactPath
      },
      deps
    );
    retainBoundary('fullscreen-primary-monitor-proof-retained', {
      outcome: primaryMonitorProof.classification.fullExtentPrimaryMonitorAuthoritative
        ? 'success'
        : 'failure',
      hostWindowNormalizedPath: options.files.hostWindowNormalizedPath,
      hostPrimaryMonitorProofImagePath: primaryMonitorProof.imagePath,
      authorityFailureReasons: primaryMonitorProof.classification.authorityFailureReasons
    });

    retainBoundary('host-review-surface-transition-observed', {
      outcome: 'observed',
      stage: primaryMonitorProof.classification.stage,
      screenshotPath: primaryMonitorProof.imagePath,
      classificationPath: primaryMonitorProof.artifactPath
    });

    const hostReviewSurfaceReady =
      primaryMonitorProof.classification.grubSurfaceVisible &&
      (
        primaryMonitorProof.classification.fullExtentPrimaryMonitorAuthoritative ||
        primaryMonitorProof.classification.primaryMonitorClientAuthoritative
      )
        ? {
            ...primaryMonitorProof,
            classification: {
              ...primaryMonitorProof.classification,
              primaryMonitorReadyAuthoritative: true,
              outcome: 'success'
            }
          }
        : waitForHostReviewSurfaceReady(
            options.kickoffDirectory,
            options.vmName,
            normalizedWindowInfo,
            defaultHostReviewSurfaceTimeoutMs,
            { ...interruptAwareDeps, sleepImpl }
          );
    retainBoundary('host-review-surface-ready-classified', {
      outcome: hostReviewSurfaceReady.classification.outcome,
      stage: hostReviewSurfaceReady.classification.stage,
      screenshotPath: hostReviewSurfaceReady.imagePath,
      classificationPath: hostReviewSurfaceReady.artifactPath,
      authorityFailureReasons: hostReviewSurfaceReady.classification.authorityFailureReasons
    });
    updateKickoffLiveProgress(
      options,
      (state) => {
        upsertStage(state, 'vm-frontend', {
          label: 'VM frontend',
          status: 'completed',
          detail: 'Host-visible GRUB review surface is authoritative on the primary monitor.',
          progressPercent: 100
        });
        upsertStage(state, 'kickoff', {
          label: 'Kickoff',
          status: 'running',
          detail: 'Routing the GRUB autoinstall command sequence.',
          progressPercent: 68
        });
        return state;
      },
      interruptAwareDeps,
      'Host-visible GRUB review surface became authoritative.'
    );

    throwIfOperatorControlInterrupted(options.operatorControl, deps, 'kickoff');
    sleepImpl(defaultInitialMenuWaitMs);
    const grubPlan = buildGrubCommandPlan(seedServerSession.serverReceipt.guestSeedUrl);
    retainBoundary('grub-entry-started', {
      outcome: 'started',
      openConsoleKey: grubPlan.openConsoleKey,
      linuxCommand: grubPlan.linuxCommand,
      initrdCommand: grubPlan.initrdCommand,
      bootCommand: grubPlan.bootCommand
    });

    runVBoxCommandOrThrow(
      vboxManageCommand,
      ['controlvm', options.vmName, 'keyboardputstring', grubPlan.openConsoleKey],
      'Open GRUB command line',
      interruptAwareDeps
    );

    const grubConsoleReady = waitForPrimaryMonitorClassification(
      options.kickoffDirectory,
      options.vmName,
      {
        label: 'GRUB command prompt readiness proof',
        imageFileName: 'grub-console-ready.png',
        jsonFileName: 'grub-console-ready.json',
        classifyImpl: classifyGrubConsolePromptReadiness,
        timeoutMs: defaultCommandPromptReadyTimeoutMs,
        pollIntervalMs: defaultPollIntervalMs
      },
      { ...interruptAwareDeps, sleepImpl }
    );
    retainBoundary('grub-console-ready-classified', {
      outcome: grubConsoleReady.classification.outcome,
      screenshotPath: grubConsoleReady.imagePath,
      classificationPath: grubConsoleReady.artifactPath
    });

    sendKeyboardChunks(
      vboxManageCommand,
      options.vmName,
      grubPlan.linuxCommandChunks,
      'Type GRUB linux command',
      { ...interruptAwareDeps, sleepImpl }
    );
    const grubLinuxCommandRendered = waitForPrimaryMonitorClassification(
      options.kickoffDirectory,
      options.vmName,
      {
        label: 'GRUB linux command render proof',
        imageFileName: 'grub-linux-command-rendered.png',
        jsonFileName: 'grub-linux-command-rendered.json',
        classifyImpl: classifyRenderedGrubLinuxCommand,
        timeoutMs: defaultLinuxCommandRenderTimeoutMs,
        pollIntervalMs: defaultPollIntervalMs
      },
      { ...interruptAwareDeps, sleepImpl }
    );
    retainBoundary('grub-linux-command-rendered-classified', {
      outcome: grubLinuxCommandRendered.classification.outcome,
      screenshotPath: grubLinuxCommandRendered.imagePath,
      classificationPath: grubLinuxCommandRendered.artifactPath
    });
    runVBoxCommandOrThrow(
      vboxManageCommand,
      ['controlvm', options.vmName, 'keyboardputscancode', '1c', '9c'],
      'Submit GRUB linux command',
      interruptAwareDeps
    );
    throwIfOperatorControlInterrupted(options.operatorControl, deps, 'kickoff');
    sleepImpl(defaultCommandApplyWaitMs);

    sendKeyboardChunks(
      vboxManageCommand,
      options.vmName,
      grubPlan.initrdCommandChunks,
      'Type GRUB initrd command',
      { ...interruptAwareDeps, sleepImpl }
    );
    runVBoxCommandOrThrow(
      vboxManageCommand,
      ['controlvm', options.vmName, 'keyboardputscancode', '1c', '9c'],
      'Submit GRUB initrd command',
      interruptAwareDeps
    );
    throwIfOperatorControlInterrupted(options.operatorControl, deps, 'kickoff');
    sleepImpl(defaultCommandApplyWaitMs);

    sendKeyboardChunks(
      vboxManageCommand,
      options.vmName,
      grubPlan.bootCommandChunks,
      'Type GRUB boot command',
      { ...interruptAwareDeps, sleepImpl }
    );
    runVBoxCommandOrThrow(
      vboxManageCommand,
      ['controlvm', options.vmName, 'keyboardputscancode', '1c', '9c'],
      'Submit GRUB boot command',
      interruptAwareDeps
    );
    throwIfOperatorControlInterrupted(options.operatorControl, deps, 'kickoff');
    sleepImpl(defaultCommandApplyWaitMs);
    retainBoundary('grub-entry-finished-or-failed', {
      outcome: 'finished',
      hostReviewSurfacePath: hostReviewSurfaceReady.artifactPath,
      grubConsoleReadyPath: grubConsoleReady.artifactPath,
      grubLinuxCommandRenderedPath: grubLinuxCommandRendered.artifactPath
    });
    updateKickoffLiveProgress(
      options,
      (state) => {
        upsertStage(state, 'grub-route', {
          label: 'GRUB route',
          status: 'running',
          detail: 'GRUB command sequence submitted. Waiting for post-route outcome proof.',
          progressPercent: 85
        });
        return state;
      },
      interruptAwareDeps,
      'GRUB command sequence submitted.'
    );

    let postRouteOutcomeObservation = null;
    try {
      postRouteOutcomeObservation = waitForPrimaryMonitorClassification(
        options.kickoffDirectory,
        options.vmName,
        {
          label: 'GRUB post-route outcome proof',
          imageFileName: 'grub-post-route-outcome.png',
          jsonFileName: 'grub-post-route-outcome.json',
          classifyImpl: classifyPostRouteGrubOutcome,
          timeoutMs: defaultPostRouteOutcomeTimeoutMs,
          pollIntervalMs: defaultPollIntervalMs
        },
        { ...interruptAwareDeps, sleepImpl }
      );
    } catch (error) {
      postRouteOutcomeObservation = error?.lastObservation ?? null;
      if (!postRouteOutcomeObservation) {
        throw error;
      }
    }
    retainBoundary('grub-post-route-outcome-classified', {
      outcome: postRouteOutcomeObservation.classification.outcome,
      screenshotPath: postRouteOutcomeObservation.imagePath,
      classificationPath: postRouteOutcomeObservation.artifactPath
    });
    if (postRouteOutcomeObservation.classification.outcome !== 'success') {
      throw new Error(
        `Retained post-route GRUB outcome proof still shows one GRUB prompt or GRUB error line at ${postRouteOutcomeObservation.artifactPath}.`
      );
    }
    updateKickoffLiveProgress(
      options,
      (state) => {
        upsertStage(state, 'grub-route', {
          label: 'GRUB route',
          status: 'completed',
          detail: 'GRUB route proof succeeded. Kickoff is ready for the operator-driven install window.',
          progressPercent: 100
        });
        upsertStage(state, 'kickoff', {
          label: 'Kickoff',
          status: 'completed',
          detail: 'Kickoff completed. Continue the governed Ubuntu install in the VM on the laptop screen.',
          progressPercent: 100
        });
        state.summary =
          'MPRR lower-layer self-test gate passed. Kickoff completed and the manual Ubuntu install window is active.';
        setCurrentPhase(state, {
          id: 'kickoff-complete',
          label: 'Kickoff complete',
          status: 'completed',
          detail:
            'MPRR already passed the lower-layer fiducial and timing gate. The VM is launched and the manual Ubuntu install can proceed on the laptop screen.',
          progressPercent: 100
        });
        setOperatorAction(
          state,
          'attention',
          'MPRR already passed the lower-layer fiducial and timing gate. Continue the Ubuntu install in the VM on the laptop screen. Keep Task Manager and agent instructions on the secondary monitor.'
        );
        return state;
      },
      interruptAwareDeps,
      'Kickoff completed and the operator install window is active.'
    );
    updateOperatorControlState(
      options.operatorControl,
      (state) => {
        state.summary =
          'MPRR lower-layer gate passed. Kickoff completed and the Ubuntu install window is active on the laptop screen.';
        state.operatorInstruction =
          'Continue the Ubuntu install on the laptop screen. Use the off-target stop or abort controls if you need MPRR to stop this zero-lineage attempt.';
        return state;
      },
      deps
    );

    receipt.authorityStatus = 'authoritative';
    receipt.kickoffStatus = 'launched';
    receipt.operatorControl = summarizeOperatorControlSession(options.operatorControl, deps);
    receipt.reviewCapture = {
      sessionReceiptPath: reviewCaptureSession.sessionReceiptPath,
      outputDirectory: reviewCaptureSession.outputDirectory,
      expectedVideoPath: reviewCaptureSession.expectedVideoPath,
      liveProgressStatePath: reviewCaptureSession.liveProgressStatePath ?? options.files.progressStatePath
    };
    receipt.operatorEventRecorder = {
      sessionReceiptPath: operatorEventRecorderSession.sessionReceiptPath,
      finalReceiptPath: operatorEventRecorderSession.finalReceiptPath,
      transportOutputDirectory: operatorEventRecorderSession.transportOutputDirectory,
      expectedTransportReceiptPath: operatorEventRecorderSession.expectedTransportReceiptPath,
      expectedFixtureManifestPath: operatorEventRecorderSession.expectedFixtureManifestPath,
      expectedCaptureBusPath: operatorEventRecorderSession.expectedCaptureBusPath,
      liveProgressStatePath:
        operatorEventRecorderSession.liveProgressStatePath ?? options.files.progressStatePath
    };
    receipt.autoinstallSeed = {
      seedReceiptPath: seedResult.receipt.files.receiptPath,
      seedServerReceiptPath: seedServerSession.serverReceiptPath,
      verificationReceiptPath: seedServerSession.localVerificationPath,
      guestSeedUrl: seedServerSession.serverReceipt.guestSeedUrl,
      kernelAppend: seedServerSession.serverReceipt.kernelAppend,
      serverPid: seedServerSession.pid
    };
    receipt.completedAt = (deps.now ?? new Date()).toISOString();
    writeJson(options.files.receiptPath, receipt, deps);
    return receipt;
  } catch (error) {
    const nonAuthoritativeReason = summarizeProcedureFailure(error);
    const progressSurfaceFailure = nonAuthoritativeReason.startsWith(
      'live-progress-surface-failed-closed:'
    );
    options.enforceProgressSurfaceHealth = false;
    receipt.authorityStatus = 'non-authoritative';
    receipt.kickoffStatus = 'poisoned';
    receipt.nonAuthoritativeReasons.push(nonAuthoritativeReason);
    if (nonAuthoritativeReason.startsWith('operator-control-stop-requested')) {
      updateOperatorControlState(
        options.operatorControl,
        (state) => {
          setVmOperatorControlSessionState(
            state,
            'stop-acknowledged',
            {
              actor: 'system',
              detail: 'MPRR acknowledged the operator stop request and is cleaning up the zero-lineage VM attempt.',
              summary: 'Operator stop acknowledged. MPRR is cleaning up the zero-lineage VM attempt.',
              operatorInstruction: 'Wait while MPRR seals supporting runtime and destroys the active VM lineage.'
            }
          );
          return state;
        },
        deps
      );
    } else if (nonAuthoritativeReason.startsWith('operator-control-abort-requested')) {
      updateOperatorControlState(
        options.operatorControl,
        (state) => {
          setVmOperatorControlSessionState(
            state,
            'stop-acknowledged',
            {
              actor: 'system',
              detail: 'MPRR acknowledged the operator abort request and is cleaning up the zero-lineage VM attempt.',
              summary: 'Operator abort acknowledged. MPRR is cleaning up the zero-lineage VM attempt.',
              operatorInstruction: 'Wait while MPRR seals supporting runtime and destroys the active VM lineage.'
            }
          );
          return state;
        },
        deps
      );
    } else {
      updateOperatorControlState(
        options.operatorControl,
        (state) => {
          state.summary = `MPRR failed closed during kickoff: ${nonAuthoritativeReason}`;
          state.operatorInstruction =
            'Wait while MPRR cleans up the poisoned zero-lineage attempt. Start a fresh attempt instead of reusing this lineage.';
          return state;
        },
        deps
      );
    }
    if (startupWatchdogSession && !startupWatchdogFinalReceipt) {
      startupWatchdogFinalReceipt = stopZeroLineageStartupWatchdogImpl(
        {
          receiptPath: options.files.startupWatchdogReceiptPath,
          stopFilePath: options.files.startupWatchdogStopFilePath,
          reason: 'kickoff-failed'
        },
        deps
      );
      receipt.startupWatchdog = startupWatchdogFinalReceipt;
    }

    let refreshedVmState = currentVmState;
    if (vboxManageCommand) {
      const refreshedLookup = runVBoxManageCommand(
        vboxManageCommand,
        ['showvminfo', options.vmName, '--machinereadable'],
        deps
      );
      if (refreshedLookup.status === 0) {
        refreshedVmState = parseMachineReadableOutput(refreshedLookup.stdout).VMState ?? refreshedVmState;
      }
    }

    const cleanup = {
      seedServerTermination: seedServerSession?.pid ? terminateProcess(seedServerSession.pid, deps) : {
        attempted: false,
        status: 'skipped',
        reason: 'seed-server-not-started'
      },
      reviewCaptureStop: null,
      operatorEventRecorderStop: null,
      destroyVmLineage: destroyVmLineage(options.vmName, vboxManageCommand, refreshedVmState, deps)
    };
    cleanup.reviewCaptureStop = reviewCaptureSession?.sessionReceiptPath
      ? (() => {
          updateKickoffLiveProgress(
            options,
            (state) => {
              upsertStage(state, 'cleanup', {
                label: 'Cleanup',
                status: 'running',
                detail: 'Kickoff failed. Stopping review capture and sealing retained evidence.',
                progressPercent: 15
              });
              state.summary = 'Kickoff failed. Stopping review capture and cleaning up the poisoned lineage.';
              setCurrentPhase(state, {
                id: 'kickoff-cleanup',
                label: 'Cleanup',
                status: 'running',
                detail: 'Stopping review capture after kickoff failure.',
                progressPercent: 15
              });
              setOperatorAction(
                state,
                'wait',
                'Wait while the poisoned kickoff attempt is sealed and the failed VM lineage is destroyed.'
              );
              return state;
            },
            deps,
            'Kickoff failed. Review capture cleanup started.',
            'error'
          );
          try {
            return stopVmAttemptReviewCaptureImpl(
              {
                sessionReceiptPath: reviewCaptureSession.sessionReceiptPath,
                reason: 'kickoff-failed',
                waitMs: 30000,
                progressStatePath: options.files.progressStatePath
              },
              deps
            );
          } catch (stopError) {
            return {
              attempted: true,
              status: 'error',
              reason: summarizeProcedureFailure(stopError)
            };
          }
        })()
      : {
          attempted: false,
          status: 'skipped',
          reason: 'review-capture-not-started'
        };
    cleanup.operatorEventRecorderStop = operatorEventRecorderSession?.sessionReceiptPath
      ? (() => {
          const captureFinalReceiptPath =
            reviewCaptureSession?.finalReceiptPath ??
            (cleanup.reviewCaptureStop?.outputDirectory
              ? path.join(cleanup.reviewCaptureStop.outputDirectory, 'review-capture-final.json')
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
                sessionReceiptPath: operatorEventRecorderSession.sessionReceiptPath,
                captureSessionReceiptPath: reviewCaptureSession?.sessionReceiptPath ?? null,
                captureFinalReceiptPath,
                reason: 'kickoff-failed',
                waitMs: 30000,
                progressStatePath: options.files.progressStatePath
              },
              deps
            );
          } catch (stopError) {
            return {
              attempted: true,
              status: 'error',
              reason: summarizeProcedureFailure(stopError)
            };
          }
        })()
      : {
          attempted: false,
          status: 'skipped',
          reason: 'operator-event-recorder-not-started'
        };
    receipt.cleanup = cleanup;
    receipt.completedAt = (deps.now ?? new Date()).toISOString();
    if (isOperatorControlStopReason(nonAuthoritativeReason)) {
      retainStopSealLiveProgressCompletion(options, cleanup, deps);
    } else {
      updateKickoffLiveProgress(
        options,
        (state) => {
          if (progressSurfaceFailure) {
            upsertStage(state, 'progress-surface', {
              label: 'Live progress surface',
              status: 'failed',
              detail: nonAuthoritativeReason,
              progressPercent: 100,
              failureClass: 'live-progress-surface-failed-closed'
            });
          }
          upsertStage(state, 'cleanup', {
            label: 'Cleanup',
            status: 'completed',
            detail: `Cleanup finished with VM lineage status ${cleanup.destroyVmLineage?.status ?? 'unknown'}.`,
            progressPercent: 100
          });
          upsertStage(state, 'kickoff', {
            label: 'Kickoff',
            status: 'failed',
            detail: nonAuthoritativeReason,
            progressPercent: 100
          });
          state.overallStatus = 'poisoned';
          state.summary = `Kickoff failed: ${nonAuthoritativeReason}`;
          setCurrentPhase(state, {
            id: 'kickoff-failed',
            label: 'Kickoff failed',
            status: 'failed',
            detail: nonAuthoritativeReason,
            progressPercent: 100
          });
          setOperatorAction(
            state,
            'blocked',
            'The kickoff attempt poisoned and its VM lineage was destroyed. Start a fresh zero-lineage attempt instead of reusing this lineage.'
          );
          return state;
        },
        deps,
        `Kickoff poisoned: ${nonAuthoritativeReason}`,
        'error'
      );
    }
    receipt.poisonedAttemptClassification = classifyZeroLineagePoisonedReceipt(
      {
        lane: 'kickoff',
        progressStatePath: options.files.progressStatePath,
        startupWatchdogReceipt: receipt.startupWatchdog,
        cleanup
      },
      deps
    );
    receipt.operatorControl = summarizeOperatorControlSession(options.operatorControl, deps);
    writeJson(options.files.receiptPath, receipt, deps);
    return receipt;
  }
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }

  return [
    `Kickoff authority: ${receipt.authorityStatus}`,
    `Attempt: ${receipt.attemptId}`,
    `Kickoff status: ${receipt.kickoffStatus}`,
    `VM: ${receipt.vmName}`,
    `Receipt: ${receipt.files.receiptPath}`,
    ...receipt.nonAuthoritativeReasons.map((reason) => `- ${reason}`)
  ].join('\n');
}

async function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;
  if (parsed.helpRequested) {
    stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = await runVirtualBoxVmGuestKickoffProcedureLane(parsed, deps);
  stdout.write(`${renderResult(receipt, parsed.json)}\n`);
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  classifyGrubConsolePromptReadiness,
  classifyHostReviewSurfaceReady,
  classifyHostReviewSurfaceTransition,
  classifyPostRouteGrubOutcome,
  classifyRenderedGrubLinuxCommand,
  parseArgs,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestKickoffProcedureLane,
  usage
};
