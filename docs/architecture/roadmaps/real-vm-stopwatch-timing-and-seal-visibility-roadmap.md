# Real VM Stopwatch Timing And Seal Visibility Roadmap

## Scope

This roadmap covers the follow-on trust and observability correction defined
by:

- `MPRR-REQ-134`
- `MPRR-REQ-135`
- `MPRR-REQ-136`

It is anchored to:

- `docs/architecture/adr/ADR-0019-zero-lineage-live-progress-surface-for-operator-visible-vm-runtime-state.md`
- `docs/architecture/adr/ADR-0034-live-attempt-scoped-fiducial-stopwatch-gate-before-real-vm-kickoff.md`
- `docs/architecture/adr/ADR-0035-real-vm-operator-control-ready-heartbeat-and-crash-receipts.md`
- `docs/architecture/adr/ADR-0036-real-vm-stopwatch-timing-validation-and-post-stop-seal-visibility.md`

## Outcome

The public real `vi-history-suite` VM lane should no longer treat the live
stopwatch as one brief surface-health marker. After operator start acceptance
and the live fiducial handoff, `mprr` should keep the stopwatch visible long
enough to validate attempt-scoped timing against the short-packet and
long-packet evidence family before kickoff.

After the operator presses `Stop`, the visible `MPRR Live Progress` surface
should remain explicitly in sealing and cleanup, with progress and ETA, until
review-capture sealing, operator-event transport sealing, and cleanup are
actually complete.

## Delivery Order

1. `feature/real-vm-stopwatch-timing-validation-contract`
   Requirements:
   `MPRR-REQ-134`
   Goal:
   Freeze the attempt-scoped stopwatch timing-validation receipt family,
   comparison inputs, and the governed visible window of `10` seconds minimum,
   `12` seconds target, and `15` seconds upper budget.
   Exit criteria:
   The governed package defines one retained timing-validation outcome that
   compares image-derived stopwatch progression with same-attempt short-packet
   and long-packet timing evidence before kickoff is allowed.
   Current retained slice:
   `scripts/vmLiveSelfTestState.js`,
   `scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`, and
   `tests/unit/vmLiveSelfTestStateScript.test.ts` now retain one pending
   attempt-scoped stopwatch timing-validation receipt family plus same-attempt
   evidence paths under `lower-layer-live-self-test/stopwatch-timing-validation/`.
   The contract is in place, but the gate is not yet fail-closed on that
   receipt.

2. `feature/real-vm-stopwatch-timing-validation-fail-closed-gate`
   Requirements:
   `MPRR-REQ-135`
   Goal:
   Block kickoff unless the stopwatch timing-validation result becomes
   authoritative inside the governed visible window.
   Exit criteria:
   The real VM lane fails closed for too-short stopwatch windows, over-budget
   stopwatch windows, or non-authoritative timing-validation outcomes.
   Current retained slice:
   `scripts/vmLiveStopwatchTimingValidation.js`,
   `scripts/vmLiveSelfTestState.js`,
   `scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`,
   `tests/unit/runVirtualBoxVmGuestReadyFromZeroStopwatchTimingValidationScript.test.ts`,
   and
   `tests/unit/runVirtualBoxVmGuestReadyFromZeroStopwatchTimingBudgetGateScript.test.ts`
   now retain one authoritative same-attempt timing-validation receipt before
   kickoff is allowed and fail closed when the observed stopwatch window is
   shorter than `10` seconds, exceeds `15` seconds, or the same-attempt packet
   comparison is non-authoritative.

3. `feature/real-vm-stop-seal-live-progress-visibility`
   Requirements:
   `MPRR-REQ-136`
   Goal:
   Keep the visible `MPRR Live Progress` window in sealing and cleanup after
   operator stop until the stop path really completes.
   Exit criteria:
   After `Stop`, the live progress surface shows review-capture sealing,
   operator-event transport sealing, cleanup progress, and ETA instead of
   collapsing early into one final poisoned summary.
   Current retained slice:
   `scripts/stopVmAttemptOperatorEventRecorder.js`,
   `scripts/runVirtualBoxVmGuestPreparationProcedureLane.js`,
   `scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`,
   `scripts/runVirtualBoxVmGuestKickoffProcedureLane.js`,
   `tests/unit/vmAttemptOperatorEventRecorderScripts.test.ts`, and
   `tests/unit/runVirtualBoxVmGuestReadyFromZeroStopSealVisibilityScript.test.ts`
   now retain active operator-event recorder wait-budget progress plus ETA,
   classify operator stop separately from generic kickoff or preparation
   failure, and keep the public real-VM live progress surface in explicit
   sealing and cleanup until the stop path really finishes.

4. `feature/real-vm-stopwatch-seal-proof`
   Requirements:
   `TEST-UNIT-096` through `TEST-UNIT-098`
   Goal:
   Prove the strengthened stopwatch gate and the stop-path visibility contract
   end to end.
   Exit criteria:
   The retained proof package explains why the attempt-scoped timing gate
   passed or blocked and shows that post-stop sealing stayed visibly active
   until completion.
   Current retained slice:
   `scripts/runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof.js`,
   `tests/unit/runVirtualBoxVmGuestReadyFromZeroStopwatchSealProofScript.test.ts`,
   and the package hook
   `fixture:vihs:proof:real-vm-stopwatch-seal` now retain one combined
   proof receipt that consumes the same-attempt live-self-test artifacts,
   explains why the stopwatch timing gate passed or blocked, and classifies
   whether operator-stop sealing stayed visibly active until completion.

## Notes

- This roadmap is a follow-on to
  `docs/architecture/roadmaps/real-vm-live-self-test-gate-roadmap.md`, not a
  replacement for it.
- The stopwatch gate remains `mprr`-owned and attempt-scoped for the real VM
  lane; this is not a return to `vi-history-suite` owning the lower layer.
- The stop-path visibility correction is about the operator-facing live
  progress surface, not about adding more terminal-only status text.
- This roadmap is now fully retained on `develop`.
