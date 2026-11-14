# ADR-0045: Successor Shadow Live-Tail Dashboard on Windows Workstation

## Status

Accepted

## Context

`ADR-0044` established and proved the first sealed-only Windows-workstation
dashboard over retained successor shadow artifacts. That package is now
complete and retained one governed real-attempt dashboard proof showing that:

- the workstation dashboard consumed one sealed real-attempt successor shadow
  dataset read-only
- explicit authority-floor classification remained visible beside the current
  governed capture floor
- one packet timestamp resolved to synchronized graph and image evidence
- the sealed-only dashboard boundary held on a real retained VM attempt

That proof closes the first local review package, but it does not yet reduce
feedback latency during an active fixture attempt. The user direction remains
to move away from screenshot-first cognition where the machine can support it
without weakening the current governed capture floor.

The next trustworthy step is therefore not authoritative successor promotion.
That would be premature. The next trustworthy step is one live-tail dashboard
package that:

- consumes only successor shadow artifacts that are already
  `published-readable`
- stays below the current governed capture floor as advisory review only
- updates graph and image review as new sealed successor shadow segments appear
- fails closed to an explicit degraded or sealed-only mode when live-tail
  evidence becomes missing, stale, over-budget, or non-authoritative

## Decision

The next governed package is a live-tail successor-shadow dashboard on the
Windows workstation.

That package shall:

- watch one real attempt root for newly retained successor shadow
  `published-readable` segments only
- consume only segments that have completed the existing writer-publication and
  reader-evidence handshake
- keep the current governed capture floor explicit and retain successor shadow
  as advisory review only in this slice
- update synchronized graph navigation, packet timestamp navigation,
  packet-derived image inspection, and screenshot fallback cross-check as new
  sealed segments appear
- retain live-tail lag characterization and fail closed to an explicit
  degraded or sealed-only mode when the workstation can no longer sustain the
  governed refresh boundary

The first live-tail dashboard package shall not:

- read partial or unpublished successor shadow artifacts
- mutate retained attempt artifacts in place
- hide authority-floor classification while live-tail mode is active
- promote successor dashboard output to authoritative capture truth

## Consequences

Positive:

- the workstation review surface can begin reducing latency without reopening
  raw transport or authority-floor questions
- the package reuses the already-governed `published-readable` and screenshot
  fallback boundary instead of inventing a second live read contract
- operator and agent review can move toward near-live assistance while keeping
  the governed capture floor explicit

Negative:

- the package introduces a new live consumer that must now characterize refresh
  lag, stale evidence, and degraded-mode behavior on this machine
- live-tail packaging and proof become more expensive than the sealed-only
  workstation package

Neutral:

- future authoritative successor promotion remains explicitly downstream
- the sealed-only dashboard remains the fallback review mode when live-tail is
  unavailable or unhealthy
