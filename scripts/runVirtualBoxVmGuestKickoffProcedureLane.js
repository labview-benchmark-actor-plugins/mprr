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
const { startVmAttemptReviewCapture } = require('./startVmAttemptReviewCapture.js');
const { stopVmAttemptReviewCapture } = require('./stopVmAttemptReviewCapture.js');
const {
  capturePrimaryMonitorScreenshot,
  launchVmFrontend,
  moveWindowToPrimary,
  readHostWindowInfo,
  resolveVirtualBoxVmCommand,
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

function sleepMs(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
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
    captureMatchesPrimaryMonitorExtent,
    fullExtentPrimaryMonitorAuthoritative:
      authorityFailureReasons.length === 0 && windowCoversPrimaryMonitor,
    authorityFailureReasons,
    authorityFailureSummary: authorityFailureReasons.length > 0 ? authorityFailureReasons.join(', ') : null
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
  const virtualBoxLogoVisible =
    normalizedText.includes('virtualb') || normalizedText.includes('oracle');
  const stage = startingVmVisible
    ? 'starting-vm-shell'
    : grubSurfaceVisible
      ? 'real-vm-ready'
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
    virtualBoxLogoVisible,
    ...primaryMonitorCoverage,
    lines: Array.isArray(ocrResult?.lines) ? ocrResult.lines : [],
    width: Number.isFinite(ocrResult?.width) ? ocrResult.width : null,
    height: Number.isFinite(ocrResult?.height) ? ocrResult.height : null,
    summary: startingVmVisible
      ? 'Retained host-visible review-surface transition observation still shows the transient VirtualBox Starting VM shell.'
      : grubSurfaceVisible
        ? 'Retained host-visible review-surface transition observation already shows the real VM review surface.'
        : 'Retained host-visible review-surface transition observation is still between the transient shell and the real VM review surface.'
  };
}

function classifyHostReviewSurfaceReady(windowInfo, ocrResult) {
  const transition = classifyHostReviewSurfaceTransition(windowInfo, ocrResult);
  const outcome =
    transition.grubSurfaceVisible && transition.fullExtentPrimaryMonitorAuthoritative ? 'success' : 'failure';
  return {
    ...transition,
    outcome,
    summary:
      outcome === 'success'
        ? 'Retained host-visible ready proof shows the real VM review surface before GRUB entry.'
        : transition.grubSurfaceVisible
          ? `Retained host-visible ready proof shows the real VM review surface, but it remains non-authoritative because ${transition.authorityFailureSummary ?? 'the primary-monitor coverage proof is incomplete'}.`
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
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    sleepImpl(defaultPollIntervalMs);
    const after = readHostWindowInfo(vmName, deps);
    if (after.Found) {
      const detectedAt = new Date();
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
  for (let index = 0; index < maxAttempts; index += 1) {
    lastObservation = captureAndClassifyPrimaryMonitor(
      outputDirectory,
      vmName,
      options.imageFileName,
      options.jsonFileName,
      options.classifyImpl,
      deps
    );
    if (lastObservation.classification.outcome === 'success') {
      return lastObservation;
    }
    if (index < maxAttempts - 1) {
      sleepImpl(pollIntervalMs);
    }
  }

  const error = new Error(
    `${options.label} did not reach the required host-visible proof within ${timeoutMs} ms. Last artifact: ${lastObservation?.artifactPath ?? 'unavailable'}. Last summary: ${lastObservation?.classification?.summary ?? 'unknown'}.`
  );
  error.lastObservation = lastObservation;
  throw error;
}

function waitForHostReviewSurfaceReady(outputDirectory, vmName, initialWindowInfo, timeoutMs, deps = {}) {
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const deadline = Date.now() + timeoutMs;
  let lastObservation = null;
  let lastWindowInfo = initialWindowInfo ?? null;
  while (Date.now() <= deadline) {
    const hostWindowInfo = readHostWindowInfo(vmName, deps);
    if (hostWindowInfo?.Found) {
      lastWindowInfo = hostWindowInfo;
    }
    lastObservation = captureAndClassifyPrimaryMonitor(
      outputDirectory,
      vmName,
      'host-review-surface-ready.png',
      'host-review-surface-ready.json',
      (ocr) => classifyHostReviewSurfaceReady(lastWindowInfo ?? hostWindowInfo, ocr),
      deps
    );
    if (lastObservation.classification.outcome === 'success') {
      return lastObservation;
    }
    sleepImpl(defaultPollIntervalMs);
  }

  const error = new Error(
    `Host-visible real VM review-surface ready proof did not reach success within ${timeoutMs} ms. Last artifact: ${lastObservation?.artifactPath ?? 'unavailable'}. Last summary: ${lastObservation?.classification?.summary ?? 'unknown'}.`
  );
  error.lastObservation = lastObservation;
  throw error;
}

function waitForReceiptFile(filePath, timeoutMs, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    if (existsSyncImpl(filePath)) {
      return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')));
    }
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
    guestPasswordFile:
      parsed.guestPasswordFile ?? procedureProfile.defaults.guestPasswordFile ?? null,
    seedRoot: procedureProfile.fixtureArtifactRoots.vmAutoinstallSeedRoot,
    seedPort: parsed.seedPort ?? procedureProfile.defaults.seedPort ?? DEFAULT_PORT,
    guestHost: procedureProfile.defaults.guestHost ?? DEFAULT_GUEST_HOST,
    files: {
      receiptPath: path.join(kickoffDirectory, receiptFileName),
      reviewCaptureSessionPath: path.join(kickoffDirectory, 'review-capture-session.json'),
      hostWindowTransitionPath: path.join(kickoffDirectory, 'host-window-transition.json'),
      hostWindowNormalizedPath: path.join(kickoffDirectory, 'host-window-normalized.json')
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

  const now = deps.now ?? new Date();
  const runBootstrapImpl = deps.runBootstrapImpl ?? runBootstrap;
  const generateAutoinstallSeedImpl = deps.generateAutoinstallSeedImpl ?? generateAutoinstallSeed;
  const startVmAttemptReviewCaptureImpl =
    deps.startVmAttemptReviewCaptureImpl ?? startVmAttemptReviewCapture;
  const stopVmAttemptReviewCaptureImpl =
    deps.stopVmAttemptReviewCaptureImpl ?? stopVmAttemptReviewCapture;
  const resolveVBoxManageCommandImpl =
    deps.resolveVBoxManageCommandImpl ?? resolveVBoxManageCommand;
  const resolveVirtualBoxVmCommandImpl =
    deps.resolveVirtualBoxVmCommandImpl ?? resolveVirtualBoxVmCommand;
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
    operatorWorkflow: options.procedureProfile.operatorWorkflow,
    vmProfileId: options.vmProfileId,
    vmName: options.vmName,
    targetFps: options.targetFps,
    outputDirectory: options.attemptOutputDirectory,
    kickoffDirectory: options.kickoffDirectory,
    proofBoundaries,
    nonAuthoritativeReasons: [],
    cleanup: null
  };

  let reviewCaptureSession = null;
  let seedServerSession = null;
  let vboxManageCommand = null;
  let currentVmState = null;

  function retainBoundary(id, value) {
    proofBoundaries[id] = value;
  }

  try {
    vboxManageCommand = resolveVBoxManageCommandImpl(deps);
    if (!vboxManageCommand) {
      throw new Error('VBoxManage is unavailable on this host.');
    }

    const staleVmLookup = runVBoxManageCommand(
      vboxManageCommand,
      ['showvminfo', options.vmName, '--machinereadable'],
      deps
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
      deps
    );
    currentVmState = bootstrapResult?.result?.finalVmInfo?.VMState ?? 'poweroff';
    retainBoundary('bootstrap-shell-succeeded', {
      outcome: 'succeeded',
      basefolder: bootstrapResult?.result?.basefolder ?? null,
      vmDirectory: bootstrapResult?.result?.vmPaths?.vmDirectory ?? null,
      diskPath: bootstrapResult?.result?.vmPaths?.diskPath ?? null,
      isoPath: bootstrapResult?.result?.isoSurface?.expectedWindowsPath ?? null
    });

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
      deps
    );
    retainBoundary('autoinstall-seed-prepared', {
      outcome: 'succeeded',
      seedId,
      seedReceiptPath: seedResult.receipt.files.receiptPath,
      guestSeedUrl: seedResult.receipt.guestSeedUrl,
      kernelAppend: seedResult.receipt.kernelAppend
    });

    seedServerSession = await startDetachedAutoinstallSeedServerImpl(
      {
        seedId,
        seedRoot: options.seedRoot,
        seedPort: options.seedPort,
        guestHost: options.guestHost,
        kickoffDirectory: options.kickoffDirectory
      },
      deps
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

    reviewCaptureSession = startVmAttemptReviewCaptureImpl(
      {
        attemptId: options.attemptId,
        sessionReceiptPath: options.files.reviewCaptureSessionPath,
        outputRoot: options.outputRoot,
        targetFps: options.targetFps
      },
      deps
    );
    retainBoundary('review-capture-session-started', {
      outcome: 'succeeded',
      sessionReceiptPath: reviewCaptureSession.sessionReceiptPath,
      outputDirectory: reviewCaptureSession.outputDirectory,
      expectedVideoPath: reviewCaptureSession.expectedVideoPath,
      targetFps: reviewCaptureSession.targetFps
    });

    const virtualBoxVmCommand = resolveVirtualBoxVmCommandImpl(deps);
    if (!virtualBoxVmCommand) {
      throw new Error('VirtualBoxVM is unavailable on this host.');
    }

    const hostWindowBeforeLaunch = readHostWindowInfo(options.vmName, deps);
    if (hostWindowBeforeLaunch.Found) {
      throw new Error(
        `VirtualBox window for ${options.vmName} already existed before launch; refusing to treat this as a fresh visibility transition.`
      );
    }

    const launchStartedAt = new Date();
    const frontendLaunch = launchVmFrontend(
      virtualBoxVmCommand,
      [
        `--startvm=${options.vmName}`,
        '--separate',
        '--fullscreen',
        '--no-startvm-errormsgbox',
        '--start-running'
      ],
      'Start VM fullscreen for autoinstall boot entry',
      deps
    );
    retainBoundary('vm-frontend-launch-returned', {
      outcome: 'succeeded',
      launchStartedAt: launchStartedAt.toISOString(),
      frontendLaunch
    });

    const hostWindowTransition = waitForHostWindowTransition(
      options.vmName,
      defaultWindowAppearTimeoutMs,
      launchStartedAt,
      hostWindowBeforeLaunch,
      { ...deps, sleepImpl }
    );
    writeJson(options.files.hostWindowTransitionPath, hostWindowTransition, deps);
    retainBoundary('host-window-detect-succeeded', {
      outcome: 'succeeded',
      hostWindowTransitionPath: options.files.hostWindowTransitionPath
    });

    const launchedOffPrimary = hostWindowTransition?.after?.ScreenPrimary === false;
    let normalizedWindow = null;
    if (launchedOffPrimary) {
      const moveResult = moveWindowToPrimary(options.vmName, deps);
      sleepImpl(750);
      const viewMenu = sendHostKeys(options.vmName, '%v', deps);
      sleepImpl(250);
      const fullscreenToggle = sendHostKeys(options.vmName, 'f', deps);
      sleepImpl(1500);
      normalizedWindow = {
        action: 'host-remediate-off-primary-fullscreen-launch',
        status: 'remediated',
        moveResult,
        viewMenu,
        fullscreenToggle
      };
    } else {
      normalizedWindow = {
        action: 'host-remediate-off-primary-fullscreen-launch',
        status: 'skipped',
        reason: 'launch-observed-on-primary'
      };
    }
    const normalizedWindowInfo = readHostWindowInfo(options.vmName, deps);
    const primaryMonitorProof = captureAndClassifyPrimaryMonitor(
      options.kickoffDirectory,
      options.vmName,
      'host-primary-monitor-proof.png',
      'host-primary-monitor-proof.json',
      (ocr) => classifyHostReviewSurfaceTransition(normalizedWindowInfo, ocr),
      deps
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
      primaryMonitorProof.classification.fullExtentPrimaryMonitorAuthoritative
        ? {
            ...primaryMonitorProof,
            classification: {
              ...primaryMonitorProof.classification,
              outcome: 'success'
            }
          }
        : waitForHostReviewSurfaceReady(
            options.kickoffDirectory,
            options.vmName,
            normalizedWindowInfo,
            defaultHostReviewSurfaceTimeoutMs,
            { ...deps, sleepImpl }
          );
    retainBoundary('host-review-surface-ready-classified', {
      outcome: hostReviewSurfaceReady.classification.outcome,
      stage: hostReviewSurfaceReady.classification.stage,
      screenshotPath: hostReviewSurfaceReady.imagePath,
      classificationPath: hostReviewSurfaceReady.artifactPath,
      authorityFailureReasons: hostReviewSurfaceReady.classification.authorityFailureReasons
    });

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
      deps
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
      { ...deps, sleepImpl }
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
      { ...deps, sleepImpl }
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
      { ...deps, sleepImpl }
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
      deps
    );
    sleepImpl(defaultCommandApplyWaitMs);

    sendKeyboardChunks(
      vboxManageCommand,
      options.vmName,
      grubPlan.initrdCommandChunks,
      'Type GRUB initrd command',
      { ...deps, sleepImpl }
    );
    runVBoxCommandOrThrow(
      vboxManageCommand,
      ['controlvm', options.vmName, 'keyboardputscancode', '1c', '9c'],
      'Submit GRUB initrd command',
      deps
    );
    sleepImpl(defaultCommandApplyWaitMs);

    sendKeyboardChunks(
      vboxManageCommand,
      options.vmName,
      grubPlan.bootCommandChunks,
      'Type GRUB boot command',
      { ...deps, sleepImpl }
    );
    runVBoxCommandOrThrow(
      vboxManageCommand,
      ['controlvm', options.vmName, 'keyboardputscancode', '1c', '9c'],
      'Submit GRUB boot command',
      deps
    );
    sleepImpl(defaultCommandApplyWaitMs);
    retainBoundary('grub-entry-finished-or-failed', {
      outcome: 'finished',
      hostReviewSurfacePath: hostReviewSurfaceReady.artifactPath,
      grubConsoleReadyPath: grubConsoleReady.artifactPath,
      grubLinuxCommandRenderedPath: grubLinuxCommandRendered.artifactPath
    });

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
        { ...deps, sleepImpl }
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

    receipt.authorityStatus = 'authoritative';
    receipt.kickoffStatus = 'launched';
    receipt.reviewCapture = {
      sessionReceiptPath: reviewCaptureSession.sessionReceiptPath,
      outputDirectory: reviewCaptureSession.outputDirectory,
      expectedVideoPath: reviewCaptureSession.expectedVideoPath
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
    receipt.authorityStatus = 'non-authoritative';
    receipt.kickoffStatus = 'poisoned';
    receipt.nonAuthoritativeReasons.push(nonAuthoritativeReason);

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
      reviewCaptureStop: reviewCaptureSession?.sessionReceiptPath
        ? (() => {
            try {
              return stopVmAttemptReviewCaptureImpl(
                {
                  sessionReceiptPath: reviewCaptureSession.sessionReceiptPath,
                  reason: 'kickoff-failed',
                  waitMs: 30000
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
          },
      destroyVmLineage: destroyVmLineage(options.vmName, vboxManageCommand, refreshedVmState, deps)
    };
    receipt.cleanup = cleanup;
    receipt.completedAt = (deps.now ?? new Date()).toISOString();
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
