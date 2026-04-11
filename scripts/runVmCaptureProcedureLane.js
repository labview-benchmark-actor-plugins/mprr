#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { loadProcedureProfile, summarizeProcedureProfile } = require('./loadProcedureProfile.js');
const { startVmAttemptReviewCapture } = require('./startVmAttemptReviewCapture.js');
const { stopVmAttemptReviewCapture } = require('./stopVmAttemptReviewCapture.js');

const startProcedureReceiptFileName = 'vm-capture-procedure-lane-start.json';
const stopProcedureReceiptFileName = 'vm-capture-procedure-lane-stop.json';

function usage() {
  return [
    'Usage:',
    '  node scripts/runVmCaptureProcedureLane.js --procedure-profile <path> --phase <start|stop> [--attempt-id <id>] [--session-receipt-path <path>] [--output-root <path>] [--target-fps <integer>] [--reason <text>] [--wait-ms <integer>] [--json]',
    '',
    'Run one governed VM-capture procedure lane by delegating to the attempt-scoped review-capture start/stop entrypoints and retaining one phase-specific procedure-lane receipt.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'vm-capture-procedure')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'vm-capture-procedure';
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
    throw new Error(`VM capture procedure lane requires --procedure-profile.\n\n${usage()}`);
  }
  if (!parsed.helpRequested && !parsed.phase) {
    throw new Error(`VM capture procedure lane requires --phase.\n\n${usage()}`);
  }

  return parsed;
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildDefaultSessionReceiptPath(procedureProfile, attemptId) {
  return path.join(
    procedureProfile.fixtureArtifactRoots.vmReviewCaptureRoot,
    'sessions',
    `${sanitizePathSegment(attemptId)}-session.json`
  );
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadProcedureProfileImpl = deps.loadProcedureProfileImpl ?? loadProcedureProfile;
  const procedureProfile = loadProcedureProfileImpl(parsed.procedureProfilePath, deps);

  if (procedureProfile.procedureKind !== 'vm-attempt-review-capture') {
    throw new Error(`Unsupported procedure kind: ${procedureProfile.procedureKind}.`);
  }
  if (!procedureProfile.supportedPhases.includes(parsed.phase)) {
    throw new Error(
      `Procedure lane ${procedureProfile.procedureId} does not support phase ${parsed.phase}.`
    );
  }

  if (parsed.phase === 'start') {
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
      targetFps: parsed.targetFps ?? procedureProfile.defaults.targetFps
    };
  }

  if (!parsed.sessionReceiptPath) {
    throw new Error('VM capture stop phase requires --session-receipt-path.');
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

function runVmCaptureProcedureLane(parsed, deps = {}) {
  const options = resolveEffectiveOptions(parsed, deps);
  const now = deps.now ?? new Date();

  if (options.phase === 'start') {
    const startVmAttemptReviewCaptureImpl =
      deps.startVmAttemptReviewCaptureImpl ?? startVmAttemptReviewCapture;
    const sessionReceipt = startVmAttemptReviewCaptureImpl(
      {
        attemptId: options.attemptId,
        sessionReceiptPath: options.sessionReceiptPath,
        outputRoot: options.outputRoot,
        targetFps: options.targetFps
      },
      deps
    );

    const receiptPath = path.join(sessionReceipt.outputDirectory, startProcedureReceiptFileName);
    const procedureReceipt = {
      schemaVersion: 'vm-capture-procedure-lane-runner-v1',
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
        outputDirectory: sessionReceipt.outputDirectory,
        finalReceiptPath: sessionReceipt.finalReceiptPath
      },
      operatorWorkflow: options.procedureProfile.operatorWorkflow,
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
      }
    };

    writeJson(receiptPath, procedureReceipt, deps);
    return procedureReceipt;
  }

  const stopVmAttemptReviewCaptureImpl = deps.stopVmAttemptReviewCaptureImpl ?? stopVmAttemptReviewCapture;
  const finalReceipt = stopVmAttemptReviewCaptureImpl(
    {
      sessionReceiptPath: options.sessionReceiptPath,
      reason: options.reason,
      waitMs: options.waitMs
    },
    deps
  );

  const finalReceiptPath = path.join(finalReceipt.outputDirectory, 'review-capture-final.json');
  const receiptPath = path.join(finalReceipt.outputDirectory, stopProcedureReceiptFileName);
  const procedureReceipt = {
    schemaVersion: 'vm-capture-procedure-lane-runner-v1',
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
      finalReceiptPath,
      outputDirectory: finalReceipt.outputDirectory,
      manifestPath: finalReceipt.manifestPath,
      videoPath: finalReceipt.videoPath
    },
    operatorWorkflow: options.procedureProfile.operatorWorkflow,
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
    `VM capture procedure lane ready for ${receipt.procedure.procedureId}`,
    `Phase: ${receipt.phase}`,
    `Attempt: ${receipt.attemptId}`,
    `Receipt: ${receipt.files.receiptPath}`
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runVmCaptureProcedureLane(parsed);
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
  buildDefaultSessionReceiptPath,
  parseArgs,
  renderResult,
  resolveEffectiveOptions,
  runVmCaptureProcedureLane,
  startProcedureReceiptFileName,
  stopProcedureReceiptFileName
};
