# Successor Shadow Live-Tail Dashboard Roadmap

## Scope

This roadmap covers the first live-tail dashboard package allowed after the
completed sealed-only dashboard proof defined by:

- `MPRR-REQ-176`
- `MPRR-REQ-177`
- `MPRR-REQ-178`
- `MPRR-REQ-179`
- `MPRR-REQ-180`
- `MPRR-REQ-181`

It is anchored to:

- `docs/architecture/adr/ADR-0043-successor-runtime-shadow-adoption-on-real-vm-fixture-lane.md`
- `docs/architecture/adr/ADR-0044-successor-shadow-sealed-review-dashboard-on-windows-workstation.md`
- `docs/architecture/adr/ADR-0045-successor-shadow-live-tail-dashboard-on-windows-workstation.md`

## Outcome

This roadmap should build the first advisory live-tail dashboard package for
the Windows workstation and should not replace the current governed capture
authority floor.

The outcome of this roadmap is one Windows-host live dashboard package that
can:

- watch one retained or active real attempt root for newly
  `published-readable` successor shadow segments
- incrementally update synchronized graph and image review without reloading
  the entire dashboard
- preserve explicit authority-floor classification while live-tail mode is
  healthy or degraded
- fail closed into an explicit degraded or sealed-only dashboard mode when
  live-tail evidence becomes missing, stale, over-budget, or non-authoritative
- retain one real-attempt live-tail dashboard proof before any authoritative
  successor dashboard promotion is allowed

## Delivery Order

1. `feature/successor-shadow-live-tail-dataset-watcher-contract`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-177`
   Goal:
   Freeze the live-tail watcher boundary over `published-readable` successor
   shadow segments.
   Exit criteria:
   The workstation dashboard watches one real attempt root for newly retained
   successor shadow segments, consumes only handshake-complete
   `published-readable` artifacts, and never reads partial or unpublished
   artifacts in place.
   Implemented in:
   `profiles/review-capture/successor-shadow.live-tail-dataset-watcher.profile.json`,
   `scripts/loadSuccessorShadowLiveTailDatasetWatcherProfile.js`,
   `scripts/runReviewCaptureSuccessorShadowLiveTailDatasetWatcherContract.js`,
   and `package.json`.

2. `feature/successor-shadow-live-tail-timepoint-stream-resolver`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-178`
   Goal:
   Incrementally resolve live-tail timepoints without rescanning unrelated
   attempts.
   Exit criteria:
   One live-tail resolver integrates each newly retained successor shadow
   segment into one coherent packet timestamp, packet-derived image, screenshot
   fallback, and benchmark overlay stream while preserving same-segment
   context.
   Implemented in:
   `profiles/review-capture/successor-shadow.live-tail-timepoint-stream-resolver.profile.json`,
   `scripts/loadSuccessorShadowLiveTailTimepointStreamResolverProfile.js`,
   `scripts/runReviewCaptureSuccessorShadowLiveTailTimepointStreamResolver.js`,
   and `package.json`.

3. `feature/successor-shadow-live-tail-windows-shell`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-179`
   Goal:
   Provide one governed Windows-local live review shell over successor shadow
   artifacts.
   Exit criteria:
   The workstation dashboard refreshes synchronized graph and image evidence
   without page reload, preserves one operator-selectable coherent timepoint,
   and keeps explicit authority-floor classification beside live-tail mode.
   Implemented in:
   `profiles/review-capture/successor-shadow.live-tail-windows-shell.profile.json`,
   `scripts/loadSuccessorShadowLiveTailWindowsShellProfile.js`,
   `scripts/runReviewCaptureSuccessorShadowLiveTailWindowsShell.js`,
   and `package.json`.

4. `feature/successor-shadow-live-tail-lag-gate`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-180`
   Goal:
   Characterize workstation live-tail lag and fail closed honestly.
   Exit criteria:
   The live-tail dashboard retains refresh characterization, classifies
   healthy versus degraded or sealed-only mode on this machine, and fails
   closed when live-tail evidence is missing, stale, over-budget, or
   non-authoritative.
   Implemented in:
   `profiles/review-capture/successor-shadow.live-tail-lag-gate.profile.json`,
   `scripts/loadSuccessorShadowLiveTailLagGateProfile.js`,
   `scripts/runReviewCaptureSuccessorShadowLiveTailLagGate.js`,
   and `package.json`.

5. `feature/successor-shadow-live-tail-dashboard-proof`
   Status:
   Groundwork implemented; live Windows proof pending.
   Requirements:
   `MPRR-REQ-181`
   Goal:
   Retain one governed real-attempt proof before any authoritative successor
   dashboard promotion begins.
   Exit criteria:
   One governed proof shows the Windows workstation live-tail dashboard
   consumed newly `published-readable` successor shadow segments from one real
   `virtualbox-vm-guest-ready-from-zero` attempt, preserved explicit
   authority-floor classification, kept synchronized graph and image evidence,
   and stayed within the characterized live-tail refresh boundary on this
   machine.
   Groundwork in:
   `profiles/review-capture/successor-shadow.live-tail-dashboard-proof.profile.json`,
   `scripts/loadSuccessorShadowLiveTailDashboardProofProfile.js`,
   `scripts/runReviewCaptureSuccessorShadowLiveTailDashboardProof.js`,
   and `package.json`.
   The exit criteria remain open until one governed proof is retained from a
   real attempt; `MPRR-REQ-181` stays planned until then.

## Notes

- This roadmap remains advisory and does not promote successor dashboard output
  above the current governed capture floor.
- The sealed-only dashboard remains the governed fallback mode.
- Future authoritative successor dashboard promotion remains downstream of this
  package.
