# Successor Shadow Sealed Review Dashboard Roadmap

## Scope

This roadmap covers the first dashboard package allowed after the completed
real fixture adoption proof defined by:

- `MPRR-REQ-171`
- `MPRR-REQ-172`
- `MPRR-REQ-173`
- `MPRR-REQ-174`
- `MPRR-REQ-175`
- `MPRR-REQ-176`

It is anchored to:

- `docs/architecture/adr/ADR-0041-successor-schema-paired-sealed-segments-and-deterministic-agent-feedback.md`
- `docs/architecture/adr/ADR-0043-successor-runtime-shadow-adoption-on-real-vm-fixture-lane.md`
- `docs/architecture/adr/ADR-0044-successor-shadow-sealed-review-dashboard-on-windows-workstation.md`

## Outcome

This roadmap should build the first sealed-only local review dashboard for the
Windows workstation and should not replace the current governed capture
authority floor.

The outcome of this roadmap is one Windows-host dashboard package that can:

- point at one retained attempt or artifact root
- discover successor shadow sealed segments and their retained authority-floor
  classification
- resolve one operator-selected packet timestamp to one packet-derived image,
  screenshot fallback, and benchmark datapoint set
- synchronize graph navigation and image navigation on the same sealed segment
- retain one dashboard proof showing the local review package stayed within the
  governed sealed-only consumer boundary

## Delivery Order

1. `feature/successor-shadow-dashboard-dataset-contract`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-172`
   Goal:
   Freeze the dashboard dataset contract and workstation boundary.
   Exit criteria:
   The dashboard consumes one sealed-only real-attempt successor shadow dataset
   from a Windows workstation path, surfaces the current authority-floor
   classification explicitly, and never mutates retained attempt artifacts.
   Implemented in:
   `profiles/review-capture/successor-shadow.dashboard-dataset.profile.json`,
   `scripts/loadSuccessorShadowDashboardDatasetProfile.js`,
   `scripts/runReviewCaptureSuccessorShadowDashboardDatasetContract.js`, and
   `package.json`.

2. `feature/successor-shadow-dashboard-timepoint-resolver`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-173`
   Goal:
   Resolve one operator-selected timepoint to retained dashboard artifacts.
   Exit criteria:
   One packet timestamp resolves to one retained successor shadow segment, one
   packet-derived image, one screenshot fallback, and the benchmark overlay
   state that governs the same sealed segment.
   Implemented in:
   `profiles/review-capture/successor-shadow.dashboard-timepoint-resolver.profile.json`,
   `scripts/loadSuccessorShadowDashboardTimepointResolverProfile.js`,
   `scripts/runReviewCaptureSuccessorShadowDashboardTimepointResolver.js`, and
   `package.json`.

3. `feature/successor-shadow-dashboard-windows-shell`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-174`
   Goal:
   Provide one governed Windows-local dashboard shell for sealed review.
   Exit criteria:
   The Windows workstation can launch one local review shell that opens one
   chosen attempt root, surfaces explicit authority classification, and keeps
   sealed review read-only.
   Implemented in:
   `profiles/review-capture/successor-shadow.dashboard-windows-shell.profile.json`,
   `scripts/loadSuccessorShadowDashboardWindowsShellProfile.js`,
   `scripts/runReviewCaptureSuccessorShadowDashboardWindowsShell.js`, and
   `package.json`.

4. `feature/successor-shadow-dashboard-synchronized-review-surface`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-175`
   Goal:
   Synchronize graph and image review on the same retained timepoint.
   Exit criteria:
   Selecting one benchmark point moves the image surface, packet timestamp, and
   screenshot fallback cross-check to the same sealed successor shadow segment
   without losing explicit authority-floor context.
   Implemented in:
   `profiles/review-capture/successor-shadow.dashboard-synchronized-review.profile.json`,
   `scripts/loadSuccessorShadowDashboardSynchronizedReviewProfile.js`,
   `scripts/runReviewCaptureSuccessorShadowDashboardSynchronizedReviewSurface.js`,
   and `package.json`.

5. `feature/successor-shadow-dashboard-proof`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-176`
   Goal:
   Retain one governed dashboard proof before any live-tail or authoritative
   successor dashboard work begins.
   Exit criteria:
   One governed proof shows the Windows workstation dashboard consumed a sealed
   real-attempt successor shadow dataset read-only, retained explicit authority
   classification beside the current governed capture floor, resolved one
   packet timestamp to synchronized graph and image evidence, and stayed within
   the sealed-only consumer boundary.
   Implemented in:
   `profiles/review-capture/successor-shadow.dashboard-proof.profile.json`,
   `scripts/loadSuccessorShadowDashboardProofProfile.js`,
   `scripts/runReviewCaptureSuccessorShadowDashboardProof.js`, and
   `package.json`.

## Notes

- This roadmap is intentionally sealed-only.
- Live-tail dashboard work remains downstream of this package.
- The current governed capture, raw replay family, and stop-path authority
  remain the required authority floor throughout this roadmap.
