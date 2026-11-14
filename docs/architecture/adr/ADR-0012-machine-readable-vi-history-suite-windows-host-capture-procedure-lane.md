# ADR-0012: Machine-Readable `vi-history-suite` Windows-Host Capture Procedure Lane

## Status

Accepted

## Context

`mprr` already had the first retained `vi-history-suite` fixture profile and
already had the low-level attempt-scoped review-capture start/stop entrypoints.
Those entrypoints were already producing real artifacts under
`E:\VI History Suite\vm-review-capture\attempts` and
`E:\VI History Suite\vm-review-capture\sessions`, including calibration-oracle
preflight evidence and independent-witness comparisons.

The gap was the same one the replay lane had before ADR-0011:

- the real Windows-host capture lane existed as working scripts plus retained
  output, not as one retained machine-readable procedure boundary
- the operator still had to remember how to compose start and stop invocations
  and where the session receipt should live
- future sessions could see the artifacts, but not one governed procedure
  profile that explained how that host capture lane should be invoked

## Decision

The first real `vi-history-suite` Windows-host capture lane should inherit the
same machine-readable procedure treatment as the replay lane, but with one
dedicated runner because capture is phase-oriented rather than replay-source
oriented.

- `mprr` shall retain one machine-readable Windows-host capture procedure
  profile for the first `vi-history-suite` host procedure lane at
  `procedures/vi-history-suite/windows-host-review-capture.procedure-profile.json`
- that procedure profile shall reference the retained `vi-history-suite`
  fixture profile and declare supported `start` and `stop` phases, attempt-id
  prefix, target FPS, stop defaults, and operator workflow expectations
- `mprr` shall provide one dedicated Windows-host capture procedure runner at
  `scripts/runWindowsHostCaptureProcedureLane.js`
- in `start`, that runner shall derive one attempt id and one session receipt
  path when the operator does not provide them, then delegate to the governed
  `startVmAttemptReviewCapture` surface
- in `stop`, that runner shall require one retained session receipt path, then
  delegate to the governed `stopVmAttemptReviewCapture` surface
- the phase-specific procedure-lane receipts shall link the procedure profile,
  retained fixture profile, session receipt, output directory, and retained
  calibration-oracle plus independent-witness authority facts
- the runner shall fail closed on unsupported procedure kinds, unsupported
  phases, or `stop` without one retained session receipt
- the initial governed full-screen live-capture envelope for this first
  fixture lane shall default to `12 fps` until a higher rate is re-proven
  against the bounded-resource evidence on the observed host hardware

## Consequences

The first real `vi-history-suite` Windows-host recording lane now has one
retained machine-readable procedure boundary instead of only low-level
start/stop commands. Future sessions can start and stop the governed
Windows-host capture lane through one explicit procedure profile, inherit the
canonical `E:\VI History Suite` artifact roots automatically, and preserve
calibration-oracle preflight plus independent-witness authority within one
procedure lineage.

The retained procedure profile is also now the control point for the first
authoritative-envelope adjustment. The `vi-history-suite` live capture lane
defaults to `12 fps` rather than `18 fps` because the earlier full-screen
operator runs produced bounded-resource overflow evidence on the current host.

This also keeps the replay procedure runner stable. Replay remains governed by
`scripts/runProcedureLane.js`, while Windows-host capture gets its own
phase-oriented runner instead of forcing replay-style source selection onto
the review-capture session model.
