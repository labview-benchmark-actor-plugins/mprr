# ADR-0011: Machine-Readable `vi-history-suite` Procedure-Lane Profile

## Status

Accepted

## Context

`mprr` already had the first `vi-history-suite` fixture profile and already had
the top-level Windows-host replay attempt runner. That still left one operator
workflow gap:

- future sessions had to remember or reconstruct which source flags, attempt-id
  pattern, VM defaults, and monitor-policy assumptions belonged to the first
  real `vi-history-suite` replay lane
- the first procedure lane existed as one narrative intent, not one retained
  machine-readable profile
- the operator-facing replay lane could regress into ad hoc flag bundles even
  though the lower replay stack was already governed

The first real `vi-history-suite` Windows-host replay lane should inherit the
same governance discipline already used for the fixture profile and the
attempt-scoped replay receipt.

## Decision

- `mprr` shall retain one machine-readable procedure-lane profile for the first
  `vi-history-suite` Windows-host replay lane at
  `procedures/vi-history-suite/windows-host-primary-monitor-replay.procedure-profile.json`
- that procedure profile shall reference the retained `vi-history-suite`
  fixture profile, declare its accepted replay sources, define its attempt-id
  prefix, and retain its VM defaults plus operator workflow expectations
- `mprr` shall provide one procedure-lane runner that consumes one retained
  procedure profile, derives one attempt id when the operator does not provide
  one, delegates to the governed Windows-host replay attempt runner, and
  retains one procedure-lane receipt
- the procedure-lane receipt shall link procedure profile, fixture profile,
  attempt receipt, source selection, operator workflow, and final execution
  outcome for future sessions
- the procedure-lane runner shall fail closed on unsupported procedure kinds or
  replay sources instead of silently mapping them to some other lane

## Consequences

The first `vi-history-suite` replay lane now has one retained machine-readable
procedure boundary, not just one top-level attempt script. Future sessions can
invoke that lane through one governed procedure profile and one stable runner
instead of rebuilding the lane from remembered flags.

This also creates the pattern needed for later procedure lanes, whether they
target Windows-host replay, VM replay, or operator-guided capture, without
redefining the fixture boundary each time.
