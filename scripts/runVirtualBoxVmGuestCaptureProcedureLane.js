#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { loadProcedureProfile, summarizeProcedureProfile } = require('./loadProcedureProfile.js');
const { startVmAttemptReviewCapture } = require('./startVmAttemptReviewCapture.js');
const { stopVmAttemptReviewCapture } = require('./stopVmAttemptReviewCapture.js');
const {
  startVmAttemptOperatorEventRecorder
} = require('./startVmAttemptOperatorEventRecorder.js');
const {
  stopVmAttemptOperatorEventRecorder
} = require('./stopVmAttemptOperatorEventRecorder.js');
const {
  runReviewCaptureRealAttemptDualPacketExport
} = require('./runReviewCaptureRealAttemptDualPacketExport.js');
const {
  buildDeferredPortabilityResult,
  runReviewCaptureRealAttemptStreamingConsolidation
} = require('./runReviewCaptureRealAttemptStreamingConsolidation.js');
const {
  enforceFixtureSelfTestGate,
  summarizeFixtureSelfTestGate
} = require('./enforceFixtureSelfTestGate.js');

const startProcedureReceiptFileName = 'virtualbox-vm-guest-capture-procedure-lane-start.json';
const stopProcedureReceiptFileName = 'virtualbox-vm-guest-capture-procedure-lane-stop.json';

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmGuestCaptureProcedureLane.js --procedure-profile <path> --phase <start|stop> [--attempt-id <id>] [--session-receipt-path <path>] [--output-root <path>] [--target-fps <integer>] [--guest-ready-receipt-path <path>] [--reason <text>] [--wait-ms <integer>] [--json]',
    '',
    'Run one explicit VirtualBox VM guest review-capture procedure lane. Start fails closed unless one authoritative guest-ready receipt proves the governed Ubuntu VM and installed extension are ready.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'virtualbox-vm-guest-capture-procedure')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'virtualbox-vm-guest-capture-procedure';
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
    phase: null,
    attemptId: null,
    sessionReceiptPath: null,
    outputRoot: null,
    targetFps: null,
    guestReadyReceiptPath: null,
    reason: null,
    waitMs: null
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
    if (argument === '--phase') {
      parsed.phase = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--attempt-id') {
      parsed.attemptId = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--session-receipt-path') {
      parsed.sessionReceiptPath = path.resolve(requireValue(argument, argv[++index]));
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
    if (argument === '--guest-ready-receipt-path') {
      parsed.guestReadyReceiptPath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--reason') {
      parsed.reason = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--wait-ms') {
      parsed.waitMs = parseInteger(argument, argv[++index], 0);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested && !parsed.procedureProfilePath) {
    throw new Error(`VirtualBox VM guest capture procedure lane requires --procedure-profile.\n\n${usage()}`);
  }
  if (!parsed.helpRequested && !parsed.phase) {
    throw new Error(`VirtualBox VM guest capture procedure lane requires --phase.\n\n${usage()}`);
  }

  return parsed;
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath, deps = {}) {
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')));
}

function combineAuthorityStatuses(...statuses) {
  const filtered = statuses.filter(Boolean);
  if (filtered.includes('non-authoritative')) {
    return 'non-authoritative';
  }
  if (filtered.length > 0 && filtered.every((status) => status === 'authoritative')) {
    return 'authoritative';
  }

  return filtered.length > 0 ? 'unknown' : null;
}

function buildDefaultSessionReceiptPath(procedureProfile, attemptId) {
  return path.join(
    procedureProfile.fixtureArtifactRoots.vmReviewCaptureRoot,
    'sessions',
    `${sanitizePathSegment(attemptId)}-session.json`
  );
}

function assertGuestReadyReceipt(receipt, procedureProfile) {
  const expected = procedureProfile.guestPrerequisites;
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) {
    throw new Error('VirtualBox VM guest capture requires one JSON-object guest-ready receipt.');
  }
  if (receipt.schemaVersion !== expected.readinessReceiptSchema) {
    throw new Error(
      `Guest-ready receipt schema mismatch: expected ${expected.readinessReceiptSchema}, got ${receipt.schemaVersion ?? 'unknown'}.`
    );
  }
  if (receipt.authorityStatus !== 'authoritative') {
    throw new Error('VirtualBox VM guest capture requires one authoritative guest-ready receipt.');
  }
  if (receipt.vmProfileId !== expected.vmProfileId) {
    throw new Error(
      `Guest-ready receipt VM profile mismatch: expected ${expected.vmProfileId}, got ${receipt.vmProfileId ?? 'unknown'}.`
    );
  }
  if (receipt.vmName !== expected.vmName) {
    throw new Error(
      `Guest-ready receipt VM name mismatch: expected ${expected.vmName}, got ${receipt.vmName ?? 'unknown'}.`
    );
  }
  if (receipt.installedExtensionId !== expected.installedExtensionId) {
    throw new Error(
      `Guest-ready receipt installed extension mismatch: expected ${expected.installedExtensionId}, got ${receipt.installedExtensionId ?? 'unknown'}.`
    );
  }
  if (receipt.guestPlatformId !== expected.guestPlatformId) {
    throw new Error(
      `Guest-ready receipt guest platform mismatch: expected ${expected.guestPlatformId}, got ${receipt.guestPlatformId ?? 'unknown'}.`
    );
  }
}

function summarizeGuestReadyReceipt(receipt, receiptPath) {
  return {
    guestReadyReceiptPath: receiptPath,
    authorityStatus: receipt.authorityStatus,
    vmProfileId: receipt.vmProfileId,
    vmName: receipt.vmName,
    guestPlatformId: receipt.guestPlatformId,
    installedExtensionId: receipt.installedExtensionId,
    capturedAt: receipt.capturedAt ?? null
  };
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadProcedureProfileImpl = deps.loadProcedureProfileImpl ?? loadProcedureProfile;
  const procedureProfile = loadProcedureProfileImpl(parsed.procedureProfilePath, deps);

  if (procedureProfile.procedureKind !== 'virtualbox-vm-guest-review-capture') {
    throw new Error(`Unsupported procedure kind: ${procedureProfile.procedureKind}.`);
  }
  if (!procedureProfile.supportedPhases.includes(parsed.phase)) {
    throw new Error(
      `Procedure lane ${procedureProfile.procedureId} does not support phase ${parsed.phase}.`
    );
  }

  if (parsed.phase === 'start') {
    if (!parsed.guestReadyReceiptPath) {
      throw new Error(
        'VirtualBox VM guest capture start phase requires --guest-ready-receipt-path.'
      );
    }

    const attemptId =
      parsed.attemptId ??
      `${sanitizePathSegment(procedureProfile.attemptIdPrefix)}-${formatUtcPathTimestamp(now)}`;
    const sessionReceiptPath =
      parsed.sessionReceiptPath ?? buildDefaultSessionReceiptPath(procedureProfile, attemptId);

    return {
      helpRequested: parsed.helpRequested,
      json: parsed.json,
      procedureProfilePath: procedureProfile.profilePath,
      procedureProfile,
      phase: parsed.phase,
      attemptId,
      sessionReceiptPath,
      outputRoot:
        parsed.outputRoot ?? procedureProfile.fixtureArtifactRoots.vmAttemptReviewCaptureRoot,
      targetFps: parsed.targetFps ?? procedureProfile.defaults.targetFps,
      guestReadyReceiptPath: parsed.guestReadyReceiptPath
    };
  }

  if (!parsed.sessionReceiptPath) {
    throw new Error('VirtualBox VM guest capture stop phase requires --session-receipt-path.');
  }

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    procedureProfilePath: procedureProfile.profilePath,
    procedureProfile,
    phase: parsed.phase,
    attemptId: parsed.attemptId,
    sessionReceiptPath: parsed.sessionReceiptPath,
    reason: parsed.reason ?? procedureProfile.defaults.stopReason,
    waitMs: parsed.waitMs ?? procedureProfile.defaults.stopWaitMs
  };
}

function runVirtualBoxVmGuestCaptureProcedureLane(parsed, deps = {}) {
  const options = resolveEffectiveOptions(parsed, deps);
  const now = deps.now ?? new Date();

  if (options.phase === 'start') {
    const enforceFixtureSelfTestGateImpl =
      deps.enforceFixtureSelfTestGateImpl ?? enforceFixtureSelfTestGate;
    const fixtureSelfTestGateReceipt = enforceFixtureSelfTestGateImpl(
      options.procedureProfile,
      {
        attemptId: options.attemptId,
        phase: 'start',
        now
      }
    );
    const guestReadyReceipt = readJson(options.guestReadyReceiptPath, deps);
    assertGuestReadyReceipt(guestReadyReceipt, options.procedureProfile);

    const startVmAttemptReviewCaptureImpl =
      deps.startVmAttemptReviewCaptureImpl ?? startVmAttemptReviewCapture;
    const startVmAttemptOperatorEventRecorderImpl =
      deps.startVmAttemptOperatorEventRecorderImpl ?? startVmAttemptOperatorEventRecorder;
    const sessionReceipt = startVmAttemptReviewCaptureImpl(
      {
        attemptId: options.attemptId,
        sessionReceiptPath: options.sessionReceiptPath,
        outputRoot: options.outputRoot,
        targetFps: options.targetFps
      },
      deps
    );
    const operatorEventRecorderReceipt = startVmAttemptOperatorEventRecorderImpl(
      {
        attemptId: sessionReceipt.attemptId,
        outputDirectory: sessionReceipt.outputDirectory,
        captureSessionReceiptPath: options.sessionReceiptPath,
        sourceMonitorBoundsJson: JSON.stringify(sessionReceipt.primaryMonitorBounds ?? {})
      },
      deps
    );
    const guestReadiness = summarizeGuestReadyReceipt(
      guestReadyReceipt,
      options.guestReadyReceiptPath
    );
    const linkedCaptureSessionReceipt = {
      ...(fs.existsSync(options.sessionReceiptPath)
        ? readJson(options.sessionReceiptPath, deps)
        : sessionReceipt),
      guestReadiness,
      operatorEventRecorder: {
        sessionReceiptPath: operatorEventRecorderReceipt.sessionReceiptPath,
        finalReceiptPath: operatorEventRecorderReceipt.finalReceiptPath,
        transportOutputDirectory: operatorEventRecorderReceipt.transportOutputDirectory,
        expectedTransportReceiptPath: operatorEventRecorderReceipt.expectedTransportReceiptPath,
        expectedFixtureManifestPath: operatorEventRecorderReceipt.expectedFixtureManifestPath,
        expectedCaptureBusPath: operatorEventRecorderReceipt.expectedCaptureBusPath
      }
    };
    writeJson(options.sessionReceiptPath, linkedCaptureSessionReceipt, deps);

    const receiptPath = path.join(sessionReceipt.outputDirectory, startProcedureReceiptFileName);
    const procedureReceipt = {
      schemaVersion: 'virtualbox-vm-guest-capture-procedure-lane-runner-v1',
      phase: 'start',
      completedAt: now.toISOString(),
      procedure: summarizeProcedureProfile(options.procedureProfile),
      description: options.procedureProfile.description,
      attemptId: sessionReceipt.attemptId,
      fixture: sessionReceipt.hostSetupProfile?.fixture ?? options.procedureProfile.fixture,
      files: {
        receiptPath,
        procedureProfilePath: options.procedureProfile.profilePath,
        fixtureProfilePath: options.procedureProfile.fixtureProfilePath,
        sessionReceiptPath: options.sessionReceiptPath,
        guestReadyReceiptPath: options.guestReadyReceiptPath,
        operatorEventRecorderSessionPath: operatorEventRecorderReceipt.sessionReceiptPath,
        outputDirectory: sessionReceipt.outputDirectory,
        finalReceiptPath: sessionReceipt.finalReceiptPath
      },
      operatorWorkflow: options.procedureProfile.operatorWorkflow,
      lowerLayerSelfTestGate: summarizeFixtureSelfTestGate(fixtureSelfTestGateReceipt),
      guestReadiness,
      capture: {
        status: sessionReceipt.status,
        authorityStatus: sessionReceipt.authorityStatus,
        targetFps: sessionReceipt.targetFps,
        outputRoot: options.outputRoot,
        surfaceId: sessionReceipt.surfaceId,
        validationSinkId: sessionReceipt.validationSinkId,
        calibrationOracleAuthorityStatus:
          sessionReceipt.calibrationOraclePreflight?.authorityStatus ?? null,
        independentWitnessStartAuthorityStatus:
          sessionReceipt.independentWitnessStartComparison?.authorityStatus ?? null
      },
      operatorEvents: {
        status: operatorEventRecorderReceipt.status,
        authorityStatus: 'unknown',
        sessionReceiptPath: operatorEventRecorderReceipt.sessionReceiptPath,
        outputDirectory: operatorEventRecorderReceipt.outputDirectory,
        sourceMonitorBounds: operatorEventRecorderReceipt.sourceMonitorBounds,
        pollIntervalMs: operatorEventRecorderReceipt.pollIntervalMs
      }
    };

    writeJson(receiptPath, procedureReceipt, deps);
    return procedureReceipt;
  }

  const stopVmAttemptReviewCaptureImpl =
    deps.stopVmAttemptReviewCaptureImpl ?? stopVmAttemptReviewCapture;
  const stopVmAttemptOperatorEventRecorderImpl =
    deps.stopVmAttemptOperatorEventRecorderImpl ?? stopVmAttemptOperatorEventRecorder;
  const runReviewCaptureRealAttemptDualPacketExportImpl =
    deps.runReviewCaptureRealAttemptDualPacketExportImpl ?? runReviewCaptureRealAttemptDualPacketExport;
  const runReviewCaptureRealAttemptStreamingConsolidationImpl =
    deps.runReviewCaptureRealAttemptStreamingConsolidationImpl
      ?? runReviewCaptureRealAttemptStreamingConsolidation;
  const buildDeferredPortabilityResultImpl =
    deps.buildDeferredPortabilityResultImpl ?? buildDeferredPortabilityResult;
  const captureSessionReceipt = readJson(options.sessionReceiptPath, deps);
  const guestReadiness = captureSessionReceipt.guestReadiness ?? null;
  if (!guestReadiness?.guestReadyReceiptPath) {
    throw new Error(
      'VirtualBox VM guest capture stop phase requires one retained guestReadiness record in the session receipt.'
    );
  }
  const operatorEventRecorderSessionPath =
    captureSessionReceipt.operatorEventRecorder?.sessionReceiptPath ??
    captureSessionReceipt.operatorEventRecorderSessionPath ??
    null;
  const finalReceipt = stopVmAttemptReviewCaptureImpl(
    {
      sessionReceiptPath: options.sessionReceiptPath,
      reason: options.reason,
      waitMs: options.waitMs,
      progressOutput: deps.progressOutput ?? null
    },
    deps
  );
  const finalReceiptPath = path.join(finalReceipt.outputDirectory, 'review-capture-final.json');
  const operatorEventRecorderFinalReceipt = operatorEventRecorderSessionPath
    ? stopVmAttemptOperatorEventRecorderImpl(
        {
          sessionReceiptPath: operatorEventRecorderSessionPath,
          captureSessionReceiptPath: options.sessionReceiptPath,
          captureFinalReceiptPath: finalReceiptPath,
          reason: options.reason,
          waitMs: options.waitMs
        },
        deps
      )
    : null;
  const dualPacketExportReceipt = operatorEventRecorderFinalReceipt?.files?.finalReceiptPath
    ? runReviewCaptureRealAttemptDualPacketExportImpl(
        {
          reviewCaptureFinalReceiptPath: finalReceiptPath,
          operatorEventFinalReceiptPath: operatorEventRecorderFinalReceipt.files.finalReceiptPath,
          outputDirectory: finalReceipt.outputDirectory
        },
        deps
      )
    : null;
  const postSealConsolidation = dualPacketExportReceipt?.authoritativeOutcome === 'authoritative'
    && finalReceipt.outputDirectory
    ? (() => {
        try {
          return runReviewCaptureRealAttemptStreamingConsolidationImpl(
            {
              inputDirectory: finalReceipt.outputDirectory,
              outputDirectory: finalReceipt.outputDirectory,
              attemptId: finalReceipt.attemptId,
              statePath: null
            },
            deps
          );
        } catch (error) {
          return {
            attempted: true,
            status: 'error',
            attemptId: finalReceipt.attemptId,
            inputDirectory: finalReceipt.outputDirectory,
            outputDirectory: finalReceipt.outputDirectory,
            statePath: null,
            portabilityOutcome: 'failed',
            reason: error instanceof Error ? error.message : String(error),
            mergeAuthorityClass: 'failed-merge',
            verificationOutcome: 'failed',
            consolidatedArtifactPath: null,
            consolidationReceiptPath: null,
            verificationReceiptPath: null
          };
        }
      })()
    : buildDeferredPortabilityResultImpl(
        {
          attemptId: finalReceipt.attemptId,
          inputDirectory: finalReceipt.outputDirectory,
          outputDirectory: finalReceipt.outputDirectory,
          statePath: null
        },
        dualPacketExportReceipt
          ? 'raw-replay-boundary-non-authoritative'
          : 'raw-replay-boundary-unavailable',
        deps
      );
  const receiptPath = path.join(finalReceipt.outputDirectory, stopProcedureReceiptFileName);
  const authorityStatus = combineAuthorityStatuses(
    guestReadiness.authorityStatus ?? null,
    finalReceipt.authorityStatus ?? null,
    operatorEventRecorderFinalReceipt?.authorityStatus ?? null,
    dualPacketExportReceipt?.authoritativeOutcome ?? null
  );
  const procedureReceipt = {
    schemaVersion: 'virtualbox-vm-guest-capture-procedure-lane-runner-v1',
    phase: 'stop',
    completedAt: now.toISOString(),
    procedure: summarizeProcedureProfile(options.procedureProfile),
    description: options.procedureProfile.description,
    attemptId: finalReceipt.attemptId,
    fixture: options.procedureProfile.fixture,
    files: {
      receiptPath,
      procedureProfilePath: options.procedureProfile.profilePath,
      fixtureProfilePath: options.procedureProfile.fixtureProfilePath,
      sessionReceiptPath: options.sessionReceiptPath,
      guestReadyReceiptPath: guestReadiness.guestReadyReceiptPath,
      operatorEventRecorderSessionPath,
      operatorEventRecorderFinalReceiptPath:
        operatorEventRecorderFinalReceipt?.files?.finalReceiptPath ?? null,
      finalReceiptPath,
      outputDirectory: finalReceipt.outputDirectory,
      manifestPath: finalReceipt.manifestPath,
      videoPath: finalReceipt.videoPath,
      operatorEventTransportReceiptPath:
        operatorEventRecorderFinalReceipt?.files?.transportReceiptPath ?? null,
      operatorEventTransportManifestPath:
        operatorEventRecorderFinalReceipt?.files?.fixtureManifestPath ?? null,
      dualPacketExportReceiptPath:
        dualPacketExportReceipt
          ? path.join(finalReceipt.outputDirectory, 'real-attempt-dual-packet-export-receipt.json')
          : null,
      dualPacketManifestPath:
        dualPacketExportReceipt ? path.join(finalReceipt.outputDirectory, 'dual-packet-manifest.json') : null,
      shortPacketPath:
        dualPacketExportReceipt ? path.join(finalReceipt.outputDirectory, 'short.tdms') : null,
      longPacketPath:
        dualPacketExportReceipt ? path.join(finalReceipt.outputDirectory, 'long.tdms') : null,
      postSealConsolidationReceiptPath:
        postSealConsolidation?.consolidationReceiptPath
          ? path.join(finalReceipt.outputDirectory, postSealConsolidation.consolidationReceiptPath)
          : null,
      postSealVerificationReceiptPath:
        postSealConsolidation?.verificationReceiptPath
          ? path.join(finalReceipt.outputDirectory, postSealConsolidation.verificationReceiptPath)
          : null,
      consolidatedPacketPath: postSealConsolidation?.consolidatedArtifactPath ?? null
    },
    operatorWorkflow: options.procedureProfile.operatorWorkflow,
    lowerLayerSelfTestGate: null,
    guestReadiness,
    authorityStatus,
    finalStatus: authorityStatus === 'authoritative' ? 'sealed' : 'non-authoritative',
    capture: {
      reason: options.reason,
      waitMs: options.waitMs,
      authorityStatus: finalReceipt.authorityStatus,
      finalStatus: finalReceipt.finalStatus,
      frameCount: finalReceipt.frameCount,
      calibrationOracleAuthorityStatus:
        finalReceipt.calibrationOraclePreflight?.authorityStatus ?? null,
      secondaryWitnessAuthorityStatus: finalReceipt.secondaryWitnessAuthorityStatus ?? null,
      independentWitnessStartAuthorityStatus:
        finalReceipt.independentWitnessStartComparison?.authorityStatus ?? null,
      independentWitnessStopAuthorityStatus:
        finalReceipt.independentWitnessStopComparison?.authorityStatus ?? null
    },
    operatorEvents: operatorEventRecorderFinalReceipt
      ? {
          authorityStatus: operatorEventRecorderFinalReceipt.authorityStatus,
          status: operatorEventRecorderFinalReceipt.status,
          shutdownStatus: operatorEventRecorderFinalReceipt.shutdownStatus,
          sourceMonitorBounds: operatorEventRecorderFinalReceipt.sourceMonitorBounds,
          totalCapturedInputEventCount:
            operatorEventRecorderFinalReceipt.summary?.totalCapturedInputEventCount ?? null,
          unsupportedKeyboardEventCount:
            operatorEventRecorderFinalReceipt.summary?.unsupportedKeyboardEventCount ?? null,
          packetCount: operatorEventRecorderFinalReceipt.transport?.packetCount ?? null,
          cursorSampleCount:
            operatorEventRecorderFinalReceipt.transport?.cursorSampleCount ?? null,
          clickCount: operatorEventRecorderFinalReceipt.transport?.clickCount ?? null,
          keyboardCount: operatorEventRecorderFinalReceipt.transport?.keyboardCount ?? null,
          governedTriggerCount:
            operatorEventRecorderFinalReceipt.transport?.governedTriggerCount ?? null
        }
      : {
          authorityStatus: 'unknown',
          status: 'not-configured'
        },
    dualPacketExport: dualPacketExportReceipt
      ? {
          authoritativeOutcome: dualPacketExportReceipt.authoritativeOutcome,
          manifestPath: dualPacketExportReceipt.manifestPath ?? 'dual-packet-manifest.json',
          correlationReceiptPath:
            dualPacketExportReceipt.correlationReceiptPath ?? 'dual-packet-correlation-receipt.json',
          shortPacketAnalysisSummaryPath:
            dualPacketExportReceipt.shortPacketAnalysisSummaryPath
              ?? 'short-packet-analysis-summary.json',
          shortPacketCount: dualPacketExportReceipt.shortPacketCount ?? null,
          longPacketCount: dualPacketExportReceipt.longPacketCount ?? null
        }
      : null,
    postSealConsolidation: {
      portabilityOutcome: postSealConsolidation.portabilityOutcome,
      status: postSealConsolidation.status,
      reason: postSealConsolidation.reason ?? null,
      mergeAuthorityClass: postSealConsolidation.mergeAuthorityClass ?? null,
      verificationOutcome: postSealConsolidation.verificationOutcome ?? null,
      consolidationReceiptPath: postSealConsolidation.consolidationReceiptPath ?? null,
      verificationReceiptPath: postSealConsolidation.verificationReceiptPath ?? null,
      consolidatedArtifactPath: postSealConsolidation.consolidatedArtifactPath
        ? path.basename(postSealConsolidation.consolidatedArtifactPath)
        : null
    }
  };

  writeJson(receiptPath, procedureReceipt, deps);
  return procedureReceipt;
}

function renderResult(receipt, json) {
  if (json) {
    return JSON.stringify(receipt, null, 2);
  }

  return [
    `VirtualBox VM guest capture procedure lane ready for ${receipt.procedure.procedureId}`,
    `Phase: ${receipt.phase}`,
    `Attempt: ${receipt.attemptId}`,
    `Receipt: ${receipt.files.receiptPath}`
  ].join('\n');
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stderr = deps.stderr ?? process.stderr;
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runVirtualBoxVmGuestCaptureProcedureLane(parsed, {
    ...deps,
    progressOutput: deps.progressOutput ?? stderr
  });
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
  assertGuestReadyReceipt,
  buildDefaultSessionReceiptPath,
  parseArgs,
  renderResult,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestCaptureProcedureLane,
  startProcedureReceiptFileName,
  stopProcedureReceiptFileName,
  summarizeGuestReadyReceipt
};
