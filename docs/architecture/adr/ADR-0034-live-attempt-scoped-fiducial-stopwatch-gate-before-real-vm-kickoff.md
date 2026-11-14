# ADR-0034: Live Attempt-Scoped Fiducial-Stopwatch Gate Before Real VM Kickoff

## Status

Accepted

## Context

ADR-0030 made the lower-layer self-test package fail closed before downstream
fixture procedures are allowed to proceed, and ADR-0033 added one separate
operator-control-first boundary before the public real VM ready-from-zero lane
can spend a fresh zero-lineage attempt.

That still left one trust defect in the real `vi-history-suite` VM lane:

- the fixture gate could authorize downstream promotion from prior retained
  self-test receipts that were still within the governed age window
- the public real VM lane did not require one live attempt-scoped
  `mprr`-owned fiducial immediately followed by the `mprr` stopwatch surface
  before zero-lineage kickoff
- the operator could see a broken or incomplete pre-kickoff surface sequence
  while the gate receipt still claimed authority
- the real VM operator-control request files were consumed and deleted, leaving
  the state timeline as the only retained operator-action evidence

That is the wrong boundary. For the real VM lane, operator trust depends on
`mprr` proving the lower-layer fiducial and stopwatch sequence inside the same
attempt that is about to launch the downstream VM procedure. Prior retained
receipts can still be useful diagnostics, but they are not sufficient by
themselves for this promotion decision.

## Decision

The public real VM ready-from-zero lane at
`scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js` shall keep the
operator-control surface as the first visible gate, but operator start
acceptance shall authorize one live attempt-scoped lower-layer self-test
sequence, not immediate zero-lineage kickoff.

The governed pre-kickoff target-monitor sequence is:

1. attempt-scoped operator-control start surface
2. `mprr` live fiducial surface
3. `mprr` live stopwatch surface
4. zero-lineage VM kickoff or installer surface

The live attempt-scoped lower-layer self-test gate shall:

- run after governed operator start acceptance and before any VirtualBox VM
  launch is treated as active
- render the `mprr` fiducial surface and then the `mprr` stopwatch surface on
  the target monitor in the same attempt-scoped session
- retain one attempt-scoped receipt package under the real VM attempt root,
  including:
  - `lower-layer-live-self-test/live-fiducial-receipt.json`
  - `lower-layer-live-self-test/live-stopwatch-receipt.json`
  - `lower-layer-live-self-test/live-self-test-gate.json`
- classify prior retained self-test receipts as diagnostic-only for this real
  VM lane; they may inform freshness review, but they shall not alone authorize
  downstream promotion
- fail closed before kickoff when:
  - the operator-control surface throws one unhandled exception or exits before
    governed handoff
  - the live fiducial surface throws one unhandled exception or exits before its
    governed completion point
  - the live stopwatch surface throws one unhandled exception or exits before
    its governed completion point
  - the stopwatch surface does not immediately follow the fiducial surface in
    the same attempt-scoped session

The real VM operator-control session shall also retain durable machine-readable
operator-action evidence under the attempt root. Consuming one `start`, `stop`,
or `abort` request shall not delete the only retained evidence of that action.
One retained action journal or equivalent action receipts shall survive request
consumption.

The operator-visible pre-kickoff state and receipt package shall retain the
exact target-monitor sequence, timestamps, and receipt paths for:

- operator start acceptance
- live fiducial completion
- live stopwatch completion
- live lower-layer gate outcome

## Consequences

Positive:

- the real VM lane will no longer promote from stale receipt age alone
- `mprr` will visibly own the entire pre-kickoff proof chain for the real VM
  lane
- the operator can trust that the fiducial and stopwatch surfaces were run in
  the same attempt that is about to launch the VM
- the retained attempt evidence becomes strong enough to explain whether
  failure came from operator control, fiducial, stopwatch, or the downstream VM
  lane

Negative:

- the real VM lane gains one more required pre-kickoff phase
- the gate integration must now coordinate three pre-kickoff surfaces instead
  of one operator-control surface plus a stale-proof receipt check
- durable operator-action evidence adds one more retained artifact family
- the existing fixture gate implementation is no longer sufficient for the real
  VM lane once this ADR is treated as authoritative for implementation
