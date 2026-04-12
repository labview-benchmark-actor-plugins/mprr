# ADR-0043: Successor Runtime Shadow Adoption on Real VM Fixture Lane

## Status

Accepted

## Context

`ADR-0041` and `ADR-0042` are now fully implemented on `develop`. `mprr` has:

- one governed successor schema boundary beside frozen transport schema `1.0`
- one real successor runtime on the governed self-test surface
- retained `4-phase` writer or reader handshake evidence
- retained packet-derived image proof on real successor artifacts
- retained machine-characterized sealed feedback lag proof within the governed
  `10-second` budget on this machine

That closes the self-test runtime package, but it does not yet answer the next
live user value:

- agents still depend on screenshot-first cognition in downstream fixture work
- the successor runtime is still isolated from the real `vi-history-suite`
  fixture lane
- the repo could jump too early to a dashboard UI instead of first governing
  one real fixture-lane adoption boundary
- the repo could also over-correct and replace the current governed capture
  floor before the first downstream adoption has retained real evidence

The next package therefore should not be "make the dashboard". It should also
not be "flip the real fixture lane to successor as the new default." The next
trustworthy step is one explicit downstream shadow adoption on the real VM
fixture lane so agent feedback can use real successor artifacts while the
current governed capture and replay family remains the authority floor.

## Decision

`mprr` shall adopt the proven successor runtime into one downstream real VM
fixture lane only as an explicit opt-in shadow path before any future
authoritative promotion or dashboard work.

The first downstream adoption target shall be the public
`virtualbox-vm-guest-ready-from-zero` lane after the current governed capture
path has reached `capture-live`.

That adoption shall:

- retain successor shadow artifacts beneath the same real attempt root
- preserve governed transport schema `1.0`, the raw replay family, and the
  current stop-path authority floor as the authoritative baseline
- keep successor packet-derived feedback advisory for the operator or agent in
  this first downstream slice
- retain the same `10-second` sealed feedback target and the same-segment
  screenshot fallback cross-check on real fixture artifacts
- classify successor shadow outcome explicitly as authoritative-shadow-ready,
  non-authoritative-shadow, deferred, disabled, or failed instead of silently
  omitting the shadow path
- defer dashboard UI work until one real fixture-lane shadow proof is retained

The first implementation order beneath this ADR shall be:

1. successor fixture shadow contract and attempt-root boundary
2. successor fixture shadow paired sealed segment emission
3. successor fixture shadow agent-feedback reader
4. successor fixture shadow authority-floor and gating rules
5. successor fixture shadow adoption proof

## Consequences

Positive:

- the next live agent-feedback value reaches the real VM procedure without
  replacing the current governed capture floor
- screenshot proof stays available while successor feedback becomes real on
  live downstream attempts
- the repo gets one retained downstream adoption boundary before dashboard work
- the authority split remains explicit instead of drifting into an accidental
  in-place migration

Negative:

- the repo now carries a shadow-adoption layer in addition to self-test runtime
  proof
- fixture-lane receipts and proof surfaces become broader because they must
  retain both current authority floor and successor shadow outcome
- dashboard work remains deferred even though the substrate is now ready for it
