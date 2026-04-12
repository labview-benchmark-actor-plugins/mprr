# ADR-0036: Real VM Stopwatch Timing Validation And Post-Stop Seal Visibility

## Status

Accepted

## Context

ADR-0034 corrected one major trust defect by requiring the real VM lane to run
one live attempt-scoped `mprr` fiducial immediately followed by one live
attempt-scoped `mprr` stopwatch before zero-lineage kickoff. That package was
enough to prove sequence ownership and stale-proof rejection, but one live run
showed two remaining defects:

- the retained live stopwatch receipt still treated `surface-metadata-retained`
  as the governed completion point, so the real VM lane could pass after only a
  brief stopwatch flash instead of proving attempt-scoped timing against the
  short-packet and long-packet evidence family
- after the operator pressed `Stop` during preparation, the retained
  `vm-live-progress-state.json` still carried sealing stages and timestamps, but
  the visible operator surface collapsed too quickly into one generic poisoned
  summary instead of staying explicitly in sealing and cleanup with progress and
  ETA until the stop path really finished

That is still the wrong boundary. For the public real VM lane, the stopwatch is
not only a sequence marker. It must become one short, governed timing-validation
gate for the same attempt that is about to launch the downstream VM surface.
And once the operator presses `Stop`, the live progress surface must remain an
honest seal-progress surface until seal and cleanup are actually done.

## Decision

The real VM live stopwatch phase shall evolve from a surface-health proof into
one attempt-scoped timing-validation gate.

For the real VM ready-from-zero lane:

- the live stopwatch surface shall remain visibly active on the target monitor
  for at least `10` seconds
- the governed target window is `12` seconds
- the governed upper budget is `15` seconds
- kickoff shall not begin until that stopwatch window has produced one retained
  authoritative timing-validation outcome for the same attempt

The retained timing-validation outcome shall compare:

- image-derived stopwatch progression for the live attempt
- attempt-scoped short-packet timing evidence
- attempt-scoped long-packet correlation and timing evidence
- governed drift, jitter, and ordering classifications needed to explain why
  the real VM lane was allowed or blocked

The real VM lane shall fail closed before kickoff when:

- the visible stopwatch interval is shorter than `10` seconds
- the stopwatch interval exceeds `15` seconds without one authoritative
  validation outcome
- the same attempt does not retain one authoritative comparison between the
  image-derived stopwatch progression and the short-packet plus long-packet
  timing evidence family

The observational live progress surface governed by ADR-0019 shall also evolve
for operator stop handling:

- after the operator presses `Stop` during kickoff, preparation, or guest-ready
  work, the visible `MPRR Live Progress` surface shall transition into one
  explicit sealing and cleanup phase instead of immediately collapsing into one
  final poisoned or failed summary
- while sealing is still active, the surface shall keep publishing operator-
  visible progress, wait-budget detail, and one ETA bound for:
  - review-capture sealing
  - operator-event transport sealing
  - cleanup
- only after those stop-path stages complete may the surface publish the final
  non-authoritative or failed-closed outcome as the primary summary

## Consequences

Positive:

- the real VM stopwatch becomes one real timing-validation gate instead of one
  brief sequence marker
- the operator gets one clearer trust boundary before the downstream VM surface
  starts
- post-stop sealing becomes visibly honest instead of requiring terminal output
  or JSON inspection to know whether the lane is still draining
- future sessions can distinguish a broken timing gate from a valid timing gate
  that simply completed quickly and authoritatively

Negative:

- the real VM pre-kickoff gate becomes longer by roughly `10` to `15` seconds
- the live stopwatch gate now depends on short-packet and long-packet evidence
  that is specific to the same attempt instead of only on one surface receipt
- the live progress state and surface need one stricter stop-path display model
  so final failure summaries do not appear before sealing really finishes
