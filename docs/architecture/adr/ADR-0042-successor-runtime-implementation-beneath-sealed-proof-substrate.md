# ADR-0042: Successor Runtime Implementation Beneath Sealed Proof Substrate

## Status

Accepted

## Context

`ADR-0041` and the completed `successor-schema-feedback-roadmap.md` now define
the successor experimental-mode boundary, the paired sealed successor segment
contract, the successor packet families, the benchmark-overlay contract, the
sealed publication handshake, and the first deterministic agent-feedback proof.

That package is intentionally substrate-first and proof-first. It shows that
the repo can describe and verify:

- one explicit-opt-in successor runtime boundary beside governed schema `1.0`
- paired sealed successor short and long segments
- an in-band synchronization-pattern family
- packet-derived image reconstruction from long-packet payload
- screenshot fallback proof once per sealed segment
- one governed `10-second` sealed feedback target

But the current package still stops at contract and proof surfaces. It does not
yet implement one actual successor runtime that emits real successor artifacts
on the governed self-test surface.

Without a separate runtime ADR:

- the repo could blur proof-surface governance with actual writer or reader
  implementation work
- the next runtime work could drift into the real fixture lane too early
- the future dashboard could re-enter the design before the runtime substrate
  is real
- characterization of actual sealed feedback lag on this machine could remain
  implied instead of retained as one governed runtime proof

The next step should therefore be narrower than "build the dashboard" and
stronger than "keep adding contracts." The repo needs one actual successor
runtime beneath the sealed proof substrate, and that runtime should start on
the `mprr` self-test surface rather than on the real `vi-history-suite`
fixture lane.

## Decision

`mprr` shall implement the first actual successor runtime only on the governed
self-test surface before any downstream fixture-lane adoption is allowed.

That successor runtime shall:

- remain explicit opt-in experimental mode
- leave governed transport schema `1.0` unchanged and non-default
- emit real successor short, long, and synchronization-pattern artifacts into
  paired sealed segments
- keep the first publication target at `10` seconds on this machine's governed
  self-test surface
- retain real published-readable receipts plus reader acknowledgement or
  read-position receipts
- retain real benchmark overlays with explicit `fresh` versus
  `carried-forward` semantics
- retain storage-budget eviction evidence for continuous measurement
- prove packet timestamp to packet-derived image resolution on real emitted
  successor artifacts
- fail closed if characterized sealed feedback exceeds `10` seconds or if the
  emitted runtime drifts from the successor contract frozen by `ADR-0041`

This runtime package is not the future dashboard UI. The dashboard remains a
consumer-layer follow-on after the repo has one real successor writer, one real
successor reader, and one retained runtime proof on the self-test surface.

The first implementation order beneath this ADR shall be:

1. successor runtime self-test writer foundation
2. real packet-family emission on successor artifacts
3. retention and eviction on actual successor artifacts
4. published-readable receipts plus reader acknowledgement or read-position
   receipts
5. packet-derived image reader on actual successor artifacts
6. runtime self-test proof with machine characterization

## Consequences

Positive:

- the repo gets a clean bridge from successor contract surfaces into one actual
  successor runtime
- self-test remains the first authority surface, which keeps risk below the
  real fixture lane
- actual lag characterization becomes retained evidence instead of assumption
- the dashboard stays downstream of a real substrate instead of driving the
  runtime contract prematurely

Negative:

- the repo now needs a second successor roadmap, not just the first proof
  roadmap
- runtime implementation work must carry both writer and reader evidence,
  which is broader than simple contract-proof scripts
- downstream fixture-lane use remains deferred until the self-test runtime
  proves itself
