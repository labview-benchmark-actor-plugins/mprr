# ADR-0021: Dual-Packet-Stream TDMS, Timing Authority, Trigger Handshake, And Post-Seal Consolidation

## Status

Proposed

## Context

`mprr` now has one repo-owned self-test proving surface and one fail-closed gate
for lower-layer transport iteration, but the current direction still assumes one
live transport surface is carrying too many responsibilities at once.

The next optimization direction is to split live capture into two isolated TDMS
packet streams:

- one short-packet stream that remains small, fast to navigate, and friendly to
  agent analysis
- one long-packet stream that carries image or frame payloads without forcing
  that heavier payload cost into every live control-plane packet

The same direction also needs one stronger live-control contract:

- one independent timing authority so both live writers share the same 64-bit
  time base
- one independent trigger coordinator that proves both writers were actually
  ready before live capture started
- one explicit bounded-RAM buffering policy so the short-packet writer and the
  long-packet writer do not compete blindly for the same finite resources
- one post-seal C# consolidator that merges the raw short-packet and
  long-packet streams into one governed final TDMS artifact while preserving
  the raw streams and retaining verification evidence
- one clearer operator handshake so live runs are started and stopped by the
  operator through governed controls instead of relying on chat timing
- one explicit separation between the operator-control surface and the live
  progress surface so status observation does not become one ambiguous control
  channel

This work belongs to `mprr`, not to the `vi-history-suite` fixture repo. The
first proving surface should be the repo-owned self-test lane, and the
downstream fixture lane should consume the outcome only after the dual-stream
architecture passes authoritatively.

The current governed packet structure remains the frozen transport schema `1.0`
defined earlier in the transport ADR package. ADR-0021 does not change that
packet structure by itself. If the dual-packet-stream phase needs packet-
structure changes, those changes must be governed by one separate packet-
structure ADR and one explicit versioned schema decision before implementation
proceeds.

## Decision

`mprr` will treat the next self-test transport phase as a dual-packet-stream live
architecture.

That phase will:

- retain two isolated live TDMS artifacts during a run:
  `short.tdms` as one short-packet stream and `long.tdms` as one long-packet
  stream, plus one shared manifest and one receipt set
- treat the short-packet stream as the primary agent-analysis surface and the
  long-packet stream as the correlated payload surface
- require the short-packet and long-packet streams to share one governed
  correlation contract that includes at least `runId`, `streamId`,
  `writerLocalSequence`, `frameId`, payload or descriptor identity facts, and
  trigger or acknowledgement facts
- use the short-packet stream for `frame-start`, `frame-end`, operator events,
  labels, triggers, and image-descriptor facts
- use the long-packet stream for frame or image payload packets plus payload
  hashes
- require separate bounded-RAM ring buffers for the short-packet and
  long-packet writers, with one explicit per-stream byte budget, one explicit
  per-stream packet budget, and a governed policy that prefers preserving
  short-packet continuity before long-packet payload completeness under
  pressure
- require retained per-stream buffering evidence that includes at least pending
  bytes, pending packets, overflow events, spill lag, memory watermarks, and
  late-window memory slope so optimization decisions are evidence-driven
- require the post-seal merger to verify that `frame-start -> long payload ->
  frame-end` remains coherent and to classify drift explicitly instead of
  assuming it never occurs
- require both packet streams to acquire their 64-bit packet timestamp from one
  independent timing-authority process instead of maintaining separate timing
  domains
- require the timing-authority process to expose that common time base through
  one governed low-overhead local boundary, preferably shared memory or one
  comparably thin local boundary, instead of one heavyweight per-packet RPC
- require the timing-authority process to retain one heartbeat or supervisory
  receipt that classifies unavailable, late, or non-monotonic faults
- require one independent trigger coordinator that verifies the timing
  authority is online and both writers are in one retained `ready-for-trigger`
  state before emitting the governed start trigger
- retain one trigger-handshake receipt with per-writer readiness evidence,
  trigger issue time, acknowledgement time, start-observed time, and measured
  trigger-to-writer start skew instead of assuming both live writers started
  simultaneously
- keep the raw short-packet and long-packet TDMS streams after seal and
  produce one consolidated TDMS artifact only through one post-seal C# merge
  step
- require the post-seal consolidator to retain one verification receipt that
  includes at least start skew, stop skew, merge policy, verification outcome,
  and classified missing, late, or mismatched short-packet or long-packet
  correlations instead of silently flattening them
- require the post-seal consolidator to classify authoritative merge,
  non-authoritative merge, and failed merge outcomes explicitly
- publish post-seal consolidation phase and ETA through the live progress
  surface so long merge windows do not look like a stall
- keep the detailed post-seal artifact, receipt, verification, and progress
  contract in
  `docs/architecture/adr/ADR-0029-dual-packet-post-seal-consolidation-artifact-and-verification-contract.md`
- require one operator-owned start handshake on the target monitor with one
  five-second countdown before live capture begins
- require the governed start handshake to retain `armed`,
  `countdown-running`, `start-accepted`, `trigger-issued`, and `capture-live`
  states and to fail closed when the handshake is cancelled or mistimed
- require one operator-owned stop control outside the target monitor so the
  operator does not need to ask the agent to stop a run
- require the off-target stop control and emergency abort path to retain
  `stop-requested`, `abort-requested`, `stop-acknowledged`, and final stop
  disposition facts
- require one emergency abort hotkey as one backup operator stop surface
- require the operator-control surface to remain separate from the live
  progress surface and to retain one control-session receipt
- require the repo-owned self-test lane to exercise and optimize those buffer
  policies before the downstream fixture lane is treated as the next
  defect-discovery surface
- require the fail-closed gate to enumerate the minimum authoritative proof set
  instead of treating dual-packet proof failure as one generic missing-evidence
  condition
- keep the real `vi-history-suite` fixture lane as the downstream gate after
  the `mprr` self-test lane proves the dual-packet-stream architecture
  authoritatively

## Consequences

Positive:

- the short-packet stream stays small and useful for analysis even when frame
  payloads are large
- the long-packet stream can carry image payloads without forcing every reader
  or agent workflow to parse them eagerly
- the timing contract becomes more explicit because both live writers share one
  timing authority instead of relying on separate clocks
- the trigger handshake becomes evidence-bearing instead of implicit
- bounded RAM behavior becomes one governed optimization surface rather than
  one hidden implementation detail
- the operator gets clearer control over run start and stop
- post-seal consolidation can produce one portable final TDMS artifact without
  sacrificing the original raw streams
- the frozen `1.0` packet structure is protected from casual change because any
  needed packet-shape mutation now requires one separate ADR decision

Negative:

- `mprr` now needs to govern three related artifact layers instead of one:
  short-packet stream, long-packet stream, and consolidated stream
- the timing-authority and trigger-coordinator boundaries must be kept light
  enough that they do not become the next bottleneck
- the short-packet priority policy must be explicit enough that long-packet
  pressure does not silently degrade the analysis surface first
- the consolidator must classify drift honestly instead of pretending the two
  streams always align perfectly
- the self-test gate will need to evolve so it can fail closed on the new
  dual-packet-stream proof set rather than only the earlier single-surface
  evidence
