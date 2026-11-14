# Real VM Live-Progress Surface Hard-Gate Roadmap

## Scope

This roadmap covers the live-progress correction defined by:

- `MPRR-REQ-144`
- `MPRR-REQ-145`
- `MPRR-REQ-146`
- `MPRR-REQ-147`

It is anchored to:

- `docs/architecture/adr/ADR-0019-zero-lineage-live-progress-surface-for-operator-visible-vm-runtime-state.md`
- `docs/architecture/adr/ADR-0036-real-vm-stopwatch-timing-validation-and-post-stop-seal-visibility.md`
- `docs/architecture/adr/ADR-0038-real-attempt-streaming-post-seal-consolidation-for-portable-replay.md`
- `docs/architecture/adr/ADR-0039-real-vm-live-progress-surface-hard-gate-and-published-binary-boundary.md`

## Outcome

The public real VM lane should not continue when the governed live progress
surface is blocked, never shown, or crashes. The next retained boundary must
fail closed on that condition, explain it with Windows event evidence, and then
move the authoritative launch path away from one repo-local debug DLL and onto
one governed published Windows binary boundary.

This correction is intentionally split. The fail-closed gate and the Windows
application-control compatibility work are related, but they are not the same
change.

## Delivery Order

1. `feature/live-progress-surface-fail-closed-contract`
   Requirements:
   `MPRR-REQ-144`, `MPRR-REQ-145`, `MPRR-REQ-146`, `MPRR-REQ-147`
   Goal:
   Freeze the live-progress-surface hard-gate contract, receipt family,
   Windows event evidence boundary, and branch order before runtime edits.
   Exit criteria:
   The governed package defines the live progress surface as a required public
   boundary, not one best-effort sidecar.
   Current retained slice:
   `ADR-0039`, this roadmap, the new SRS rows, RTM rows, and test-plan rows
   now freeze the correction order and make the published-binary boundary
   explicit.

2. `feature/live-progress-surface-blocked-launch-detection`
   Requirements:
   `MPRR-REQ-144`, `MPRR-REQ-145`
   Goal:
   Fail closed when the live progress surface is blocked, never reaches ready,
   or crashes, and retain the block or crash evidence under the attempt root.
   Exit criteria:
   The ready-from-zero lane poisons the attempt instead of continuing whenever
   the live progress surface cannot become or remain authoritative.
   Current retained slice:
   `scripts/startVmAttemptLiveProgressSurface.js`,
   `scripts/runVirtualBoxVmGuestKickoffProcedureLane.js`,
   `scripts/runVirtualBoxVmGuestPreparationProcedureLane.js`,
   `scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`,
   `tools/review-capture-live-progress-surface/Program.cs`, and the focused
   live-progress tests now retain ready, heartbeat, crash, launch-boundary,
   and failure receipts and fail closed when the repo-local debug-DLL path is
   blocked, never becomes ready, or loses liveness.
   Notes:
   This branch now blocks live attempts in the current environment until the
   published-binary boundary exists. That is intentional.

3. `feature/live-progress-surface-published-binary-boundary`
   Requirements:
   `MPRR-REQ-146`
   Goal:
   Replace the diagnostic repo-local debug-DLL launch path with one governed
   published Windows binary boundary that retains provenance and version
   identity.
   Exit criteria:
   The authoritative public lane launches the live progress surface from one
   published binary path and no longer depends on
   `bin/Debug/net8.0-windows/ReviewCaptureLiveProgressSurface.dll`.
   Current retained slice:
   `scripts/startVmAttemptLiveProgressSurface.js`,
   `scripts/vmLiveProgressState.js`,
   and `tests/unit/startVmAttemptLiveProgressSurfaceScript.test.ts` now
   publish one `win-x64` single-file Windows apphost under the attempt-scoped
   `live-progress-surface/published-binary/` directory, retain one
   machine-readable provenance manifest with version identity and source
   revision, and launch the public lane from that published boundary by
   default while keeping the repo-local debug-DLL path diagnostic-only.

4. `feature/live-progress-surface-proof-and-gate-promotion`
   Requirements:
   `MPRR-REQ-147`
   Goal:
   Prove both the blocked-launch classification and the healthy published-binary
   launch path end to end.
   Exit criteria:
   The repo retains one proof surface that explains why a blocked launch was
   rejected and why a healthy published launch was allowed to continue.
   Current retained slice:
   `scripts/runReviewCaptureRealVmLiveProgressSurfaceProof.js`,
   `tests/unit/runReviewCaptureRealVmLiveProgressSurfaceProofScript.test.ts`,
   and the public command
   `npm run fixture:vihs:proof:real-vm-live-progress-surface` now retain one
   combined proof receipt under the fixture root that pairs retained
   blocked-launch evidence with one authoritative published `win-x64` launch
   through the same live-progress launcher and ready or liveness contract used
   by the public lane.

## Notes

- This roadmap is a trust-boundary correction on top of `ADR-0019`, not a
  replacement for the live progress surface itself.
- The current failure came from the real attempt
  `vihs-vm-guest-ready-from-zero-20260412-170106z`, where Windows blocked the
  live progress surface DLL while the lane still continued.
- The real VM lane should become stricter before it becomes more convenient.
  That is the correct dependency order here.
