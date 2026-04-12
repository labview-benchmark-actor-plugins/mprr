# ADR-0033: Real VM Operator-Control-First Gate Before Zero-Lineage Kickoff

## Status

Accepted

## Context

`mprr` already owns the lower-layer fiducial and timing proof boundary, and
ADR-0019 makes that gate pass visible before the real downstream
`vi-history-suite` VM surface begins. That still left one control-plane gap in
the public `virtualbox-vm-guest-ready-from-zero` lane:

- the real VM procedure could still begin kickoff automatically without one
  governed operator start handshake
- the live progress surface was observational, but there was no separate
  operator-control surface for the real VM lane
- stop and abort intent during kickoff or preparation depended too much on chat
  timing instead of one retained attempt-scoped control surface

That is the wrong ownership boundary. The real VM procedure should begin only
when `mprr` owns both the lower-layer gate pass and the operator authorization
to spend a fresh zero-lineage VM attempt.

This ADR governs the operator-authorization boundary only. The later live
attempt-scoped fiducial and stopwatch gate that must follow operator start
acceptance is governed separately by ADR-0034.

## Decision

The public real VM guest-ready lane at
`scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js` shall launch one
separate attempt-scoped operator-control surface before zero-lineage kickoff
begins.

The governed control boundary is:

- target-monitor start control id:
  `target-monitor-start-control`
- off-target stop control id:
  `off-target-stop-control`
- emergency abort hotkey binding:
  `Ctrl+Shift+F12`
- governed start countdown:
  `5` seconds

The real VM operator-control surface:

- is launched first by the ready-from-zero lane before the kickoff lane is
  allowed to begin
- remains separate from the observational live progress surface
- writes request files only for `start`, `stop`, and `abort`
- leaves the authoritative machine-readable control-session state under Node
  control in `operator-control/vm-operator-control-state.json`
- retains one surface-session receipt under
  `operator-control/surface/vm-operator-control-surface-session.json`

The ready-from-zero control plane shall:

- require one governed operator start acceptance plus the five-second countdown
  before it authorizes zero-lineage kickoff
- fail closed before kickoff when that boundary is stopped, aborted, cancelled,
  or times out
- pass the same operator-control session into kickoff and preparation so stop
  and abort requests remain authoritative after kickoff begins

The kickoff and preparation lanes shall:

- consume retained stop and abort requests from that same operator-control
  session
- classify stop separately from abort
- seal or destroy the zero-lineage VM lineage accordingly instead of continuing
  kickoff or preparation after operator cancellation

## Consequences

Positive:

- the public real VM lane now has one explicit operator-owned start boundary
  before any zero-lineage VM kickoff begins
- `mprr` now owns both the lower-layer gate and the operator authorization
  boundary before the real `vi-history-suite` VM surface appears
- the live progress surface remains observational instead of becoming one mixed
  status-plus-control GUI
- stop and abort intent are now retained as machine-readable attempt-scoped
  facts through kickoff and preparation

Negative:

- the real VM lane now depends on one more governed Windows-host surface
- kickoff and preparation must both stay aligned with the same operator-control
  state contract
- tests and documentation now need to keep the real VM operator-control-first
  boundary aligned with the existing self-test operator-control contract
