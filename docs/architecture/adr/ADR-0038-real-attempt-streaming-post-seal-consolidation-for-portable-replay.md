# ADR-0038: Real-Attempt Streaming Post-Seal Consolidation For Portable Replay

## Status

Accepted

## Context

`ADR-0029` froze the governed post-seal consolidation contract for the
dual-packet self-test lane, and `ADR-0037` corrected the real capture lanes so
they now retain the raw replay family:

- `short.tdms`
- `long.tdms`
- `dual-packet-manifest.json`
- `dual-packet-correlation-receipt.json`
- `short-packet-analysis-summary.json`
- `real-attempt-dual-packet-export-receipt.json`

That correction solved the immediate replay defect. Real attempts no longer stop
at screen evidence plus operator-event transport alone.

But `ADR-0037` also left one explicit follow-on unresolved: the current
consolidator still depends on `DualPacketStreamReader`, which reads the entire
short and long packet streams into memory. That path is acceptable for the
lower-layer self-test and smaller proof surfaces, but it is not a safe default
for large real-attempt `long.tdms` artifacts measured in multiple gigabytes.

So the next portability boundary is not “call the existing consolidator from the
real stop lane.” The next portability boundary is one streaming-safe
real-attempt consolidation path that can preserve the raw evidence boundary
while producing `consolidated.tdms` without reopening transport schema `1.0` or
pretending the current in-memory reader is sufficient for large real attempts.

## Decision

`mprr` shall add one governed streaming-safe real-attempt post-seal
consolidation path as a successor to the current self-test-oriented
consolidator.

For real attempts, this successor path shall:

- preserve the raw replay family as the minimum replay boundary
- emit one portable `consolidated.tdms` artifact plus one consolidation receipt
  and one verification receipt under the same attempt root
- validate the raw packet streams through one sequential or otherwise
  bounded-memory reader path instead of requiring the entire long-packet stream
  in memory at once
- retain explicit bounded-memory and input-size evidence so future sessions can
  explain why the consolidation path remained safe or why it degraded

The governed real-attempt streaming consolidator shall classify:

- authoritative merge
- non-authoritative merge
- failed merge
- deferred portability when the raw replay family exists but the portable
  consolidated artifact was not produced

The raw replay family retained by `ADR-0037` remains the minimum replay
boundary. `consolidated.tdms` is a portability surface layered on top of that
raw evidence, not a replacement for it.

## Consequences

Positive:

- real attempts can eventually retain one portable consolidated artifact without
  sacrificing the raw replay boundary
- the portability path becomes explicit about bounded memory instead of relying
  on optimistic in-memory reads
- live stop lanes can later expose one honest post-seal consolidation phase for
  real attempts instead of quietly skipping that portability work

Negative:

- the repo now needs one second consolidation path or one substantial refactor
  of the current consolidator before real attempts can safely emit
  `consolidated.tdms`
- the portability surface remains deferred until the sequential reader and
  bounded-memory verification path are retained
- stop-lane integration for real attempts becomes more complex because raw
  replay and portable replay are now related but distinct authority boundaries
