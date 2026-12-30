#!/usr/bin/env node

// Procedure-lane WRAPPER above the thin ready-from-zero core (WIN half of the mprr VMware port).
// Owns the review-capture / stop-seal / host-surface-cleanup bracket around the pure core spine, in the
// VBox-faithful ordering LINUX confirmed:
//   operator start-gate -> review-capture start -> thin core (create/ready/provision)
//     -> ONE governed stop-seal + host-surface cleanup (ALWAYS, on completion OR abnormal exit).
//
// This is the in-process thin lane (no child-process supervisor). The core keeps its own start-gate hook
// for standalone use, but WHEN THE LANE DRIVES IT the lane runs the gate itself first so review-capture
// can bracket strictly between the gate and VM creation; the core is then called with no start-gate to
// avoid double-gating. The review-capture engines (start/stop review capture, start/stop operator event
// recorder, host-surface cleanup) are injected -- their exact binding to the mprr review-capture scripts
// is reconciled with LINUX (who owns the operator-control contract) at gitlab-push. The value this layer
// adds is the guaranteed ordering + a fail-safe stop-seal that always runs.

const { loadProcedureProfile } = require('./loadProcedureProfile.js');
const { runVmGuestReadyFromZeroThinCore } = require('./runVmGuestReadyFromZeroThinCore.js');
const { requireGuestPasswordFile } = require('./resolvePortableGuestPasswordFile.js');

function requireFn(fn, label) {
  if (typeof fn !== 'function') {
    throw new Error(`runVmwareVmGuestReadyFromZeroLane requires ${label} to be injected (deps.${label}).`);
  }
  return fn;
}

async function runVmwareVmGuestReadyFromZeroLane(options = {}, deps = {}) {
  const loadProcedureProfileImpl = deps.loadProcedureProfileImpl ?? loadProcedureProfile;
  const runCoreImpl = deps.runVmGuestReadyFromZeroThinCoreImpl ?? runVmGuestReadyFromZeroThinCore;

  const profile = loadProcedureProfileImpl(options.procedureProfilePath, deps);
  const procedureKind = String(profile.procedureKind);
  if (!procedureKind.startsWith('vmware-')) {
    throw new Error(
      `runVmwareVmGuestReadyFromZeroLane expects a vmware- procedureKind, got ${procedureKind}.`
    );
  }

  // Review-capture engines: start/stop capture + host cleanup are required; the operator event recorder
  // and the operator start-gate are optional (the start-gate is required only when the profile asks).
  const startReviewCapture = requireFn(deps.startReviewCaptureImpl, 'startReviewCaptureImpl');
  const stopReviewCapture = requireFn(deps.stopReviewCaptureImpl, 'stopReviewCaptureImpl');
  const cleanupHostSurface = requireFn(deps.cleanupHostSurfaceImpl, 'cleanupHostSurfaceImpl');
  const startEventRecorder = deps.startEventRecorderImpl;
  const stopEventRecorder = deps.stopEventRecorderImpl;
  const requestOperatorStart = deps.requestOperatorStartImpl;
  // Fail closed before the start gate when no guest password file is given or derivable.
  const credentialsFile = requireGuestPasswordFile(
    options.credentialsFile ?? profile.defaults?.guestPasswordFile
  );

  const operatorControl = profile.operatorWorkflow?.operatorControl ?? null;
  const attemptId = options.attemptId ?? `${profile.attemptIdPrefix}-${Date.now()}`;
  const lifecycle = [];

  // 1) Operator START-GATE first -- before anything is recorded or created (VBox-faithful ordering).
  if (operatorControl?.requireStartGateBeforeKickoff) {
    const requestStart = requireFn(
      requestOperatorStart,
      'requestOperatorStartImpl (profile requires a start gate)'
    );
    await requestStart({ attemptId, profile, requestType: 'start' }, deps);
    lifecycle.push({ stage: 'operatorStartGate', ok: true });
  }

  // 2) Review-capture START -- brackets the ready guest.
  const reviewCaptureSession = await startReviewCapture({ attemptId, profile }, deps);
  lifecycle.push({ stage: 'startReviewCapture', ok: true });
  let eventRecorderSession = null;
  if (typeof startEventRecorder === 'function') {
    eventRecorderSession = await startEventRecorder({ attemptId, profile }, deps);
    lifecycle.push({ stage: 'startEventRecorder', ok: true });
  }

  // Fail-safe: ONE governed stop-seal + host cleanup, ALWAYS -- each step is independent so a failing
  // stop still lets the host-surface cleanup run.
  const stopSeal = async (reason) => {
    const seal = [];
    if (typeof stopEventRecorder === 'function' && eventRecorderSession) {
      try {
        await stopEventRecorder({ attemptId, session: eventRecorderSession, reason }, deps);
        seal.push({ step: 'stopEventRecorder', ok: true });
      } catch (error) {
        seal.push({ step: 'stopEventRecorder', ok: false, error: String(error?.message ?? error) });
      }
    }
    try {
      await stopReviewCapture({ attemptId, session: reviewCaptureSession, reason }, deps);
      seal.push({ step: 'stopReviewCapture', ok: true });
    } catch (error) {
      seal.push({ step: 'stopReviewCapture', ok: false, error: String(error?.message ?? error) });
    }
    try {
      await cleanupHostSurface({ attemptId, reason }, deps);
      seal.push({ step: 'cleanupHostSurface', ok: true });
    } catch (error) {
      seal.push({ step: 'cleanupHostSurface', ok: false, error: String(error?.message ?? error) });
    }
    return seal;
  };

  // 3) Thin core (create -> ready -> provision). No start-gate passed: the lane already gated above.
  let coreReceipt;
  try {
    coreReceipt = await runCoreImpl(
      {
        procedureKind,
        credentialsFile,
        createInput: options.createInput ?? {},
        provisionScripts: options.provisionScripts ?? [],
        waitOptions: options.waitOptions ?? {},
        retainOnFailure: options.retainOnFailure === true
      },
      { ...deps, requestOperatorStartImpl: undefined }
    );
  } catch (coreError) {
    const seal = await stopSeal('abnormal-exit');
    lifecycle.push({ stage: 'stopSeal', ok: true, reason: 'abnormal-exit', seal });
    const error = new Error(`vmware ready-from-zero lane failed: ${coreError?.message ?? coreError}`);
    error.receipt = {
      ready: false,
      attemptId,
      procedureKind,
      coreReceipt: coreError?.receipt ?? null,
      lifecycle
    };
    throw error;
  }

  // 4) On completion: ONE stop-seal + host-surface cleanup.
  const seal = await stopSeal('completed');
  lifecycle.push({ stage: 'stopSeal', ok: true, reason: 'completed', seal });

  return { ready: true, attemptId, procedureKind, coreReceipt, lifecycle };
}

module.exports = { runVmwareVmGuestReadyFromZeroLane };
