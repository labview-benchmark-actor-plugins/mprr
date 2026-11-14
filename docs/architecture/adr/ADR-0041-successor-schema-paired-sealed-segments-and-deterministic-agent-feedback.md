# ADR-0041: Successor Schema Paired Sealed Segments And Deterministic Agent Feedback

## Status

Accepted

## Context

The current governed `mprr` lower-layer direction is built around the frozen
transport schema `1.0`, the dual-packet short and long packet family, and the
current real-attempt replay and portability surfaces.

That stack is now strong enough to retain:

- raw `short.tdms` and `long.tdms`
- streaming-safe `consolidated.tdms` for real attempts
- Windows-first zero-copy rolling blocks beneath the current dual-packet path

But the current operator-assistance and review workflow still depends too
heavily on target-monitor screenshots when an agent needs awareness of the
current surface.

The user-directed optimization proposal changes the problem materially:

- this is not an in-place tweak to governed transport schema `1.0`
- this is a successor transport or storage schema effort
- the desired primary feedback surface is packet-derived, not screenshot-first
- screenshots should remain a fallback proof and cross-check surface
- continuous measurement should run for the full capture duration
- sealed publication should give agent feedback within `10` seconds
- the longer-term direction includes a dashboard consumer, but the first slice
  should stop at the capture or storage substrate and deterministic
  agent-feedback read path

The proposal also introduces new structural requirements that do not fit cleanly
inside the frozen current packet family:

- a real successor synchronization-pattern packet family
- frame-start payload capability in the successor short-packet family
- richer frame-end event structure than the current header-only event storage
- paired sealed segment publication for short and long artifacts
- a 4-phase writer or reader handshake for sealed publication and read
  authority

Without an explicit successor decision:

- future work will keep drifting between “optimize feedback” and “redefine the
  packet family” without one governed boundary
- the repo will risk mutating schema `1.0` by accretion instead of introducing
  a clean successor path
- dashboard and agent-feedback goals will keep competing with replay-critical
  transport decisions inside one undefined design space

## Decision

`mprr` shall treat this work as a successor transport or storage schema effort
that begins in successor experimental mode, requires explicit opt-in
activation, and leaves governed transport schema `1.0` unchanged.

The first governed successor slice shall establish one sealed-only,
deterministic agent-feedback substrate with these boundaries:

- successor short-packet, successor long-packet, and successor
  synchronization-pattern families are separate governed successor concepts
- the synchronization-pattern remains in-band inside the successor streams in
  the first slice rather than being stored as a standalone third TDMS artifact
- continuous measurement runs for the full capture duration
- the first publication model uses paired sealed short and long segments under
  one shared segment identity
- the first sealed publication target is `10` seconds
- the first consumer path is sealed-only, not live tail
- the primary external lookup key is packet timestamp, with frame ordinal and
  segment-plus-offset retained as secondary indexes
- long-packet payload remains the authoritative source for reconstructing the
  image used for deterministic agent feedback
- reconstructed packet-derived images in the first slice should be
  byte-equivalent to the long-packet payload representation
- screenshots remain retained fallback proof and cross-check surfaces, and the
  first slice retains one screenshot fallback proof per sealed segment

The first-slice authority split shall be:

- authoritative core:
  successor packet families, shared timing, paired sealed publication,
  packet-to-image lookup, and writer or reader publish-consume handshake
- diagnostic overlays:
  benchmark datapoints, graphs, and future dashboard affordances

The first-slice benchmark overlay shall be constrained to:

- Windows-host CPU and RAM usage
- governed active capture volume metrics such as active-time, transfer-rate,
  and available storage
- `1 Hz` default benchmark measurement cadence
- explicit `fresh` versus `carried-forward` representation so continuity does
  not hide whether a datapoint was actually measured on that frame pair

The successor short-packet family shall evolve like this in the first slice:

- frame-start gains general payload capability, with benchmark data as the
  first authoritative use
- frame-end carries compact event summary in header and authoritative detailed
  event records in payload
- synchronization-pattern placement for the short stream occurs between frame
  pairs, not between frame-start and frame-end of the same pair

The successor long-packet family shall evolve like this in the first slice:

- long-packet payload continues to carry the authoritative image source
- the long-packet header retains one authoritative payload-size field for the
  packet payload byte count
- a synchronization-pattern is written in-band after every long packet
- that synchronization-pattern serves parsing recovery and inter-packet timing
  measurement, but not segment publication authority

The 4-phase handshake shall first govern writer or publisher to reader or
consumer coordination at the sealed segment boundary:

1. the writer finishes assembling one sealed paired segment
2. the writer publishes that paired segment as readable
3. the reader consumes only published-readable paired segments
4. the reader retains acknowledgement or current read position against that
   published segment identity

The first roadmap for this successor effort shall stop at the capture or storage
substrate and deterministic agent-feedback read path. The future dashboard is a
planned consumer of that substrate, not part of the first implementation slice.

## Consequences

Positive:

- `mprr` gets a clear successor boundary instead of silently mutating governed
  transport schema `1.0`
- agent feedback can move toward packet-derived, deterministic image recovery
  without discarding screenshot-based proof
- paired sealed publication gives a concrete route toward bounded feedback lag
  and later dashboard navigation
- benchmark and dashboard concerns remain valuable without forcing them into the
  same authority class as replay-critical transport

Negative:

- the repo now needs a new successor ADR and roadmap family instead of
  continuing only inside the current dual-packet package
- migration becomes an explicit engineering problem because successor
  experimental mode must coexist with current governed `v1`
- the first slice deliberately stops short of the dashboard UI, which means
  some user-visible benefit remains deferred until the consumer layer is built
