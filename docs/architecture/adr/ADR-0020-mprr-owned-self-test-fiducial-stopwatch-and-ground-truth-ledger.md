# ADR-0020: MPRR-Owned Self-Test Fiducial, Stopwatch, And Ground-Truth Ledger

## Status

Accepted

## Context

The current lower-layer transport work still depends too heavily on long,
operator-driven fixture procedures to reveal writer/reader drift, jitter, and
timing problems. That is too expensive as the primary iteration loop.

The `vi-history-suite` fiducial and manual procedure lane remain important, but
they belong to the first governed fixture repo boundary, not the reusable
`mprr` engine boundary. If `mprr` needs a fast characterization surface for the
TDMS packet structure, image-derived timing, short-packet timing slots, and
reader projection, that surface should be owned by `mprr` directly instead of
being borrowed from a fixture repo.

## Decision

`mprr` will add one repo-owned self-test capability for lower-layer transport
iteration.

That self-test capability will:

- provide one `mprr`-owned fiducial and stopwatch screen with controlled click
  targets, labels, and triggers
- retain one machine-readable ground-truth ledger for the rendered timing and
  event schedule instead of relying on OCR alone
- compare ground-truth timing, image-derived timing, TDMS short-packet timing
  slots, and reader projection through one governed conformance harness
- retain jitter and skew measurements as first-class evidence for transport
  characterization
- support short-run, burst, soak, and resource-pressure profiles so the writer
  and reader stack can be optimized without waiting on long operator-driven
  Ubuntu or fixture procedures
- fail closed as one lower-layer proving gate when the governed self-test
  evidence is missing, stale, or non-authoritative instead of letting the
  downstream fixture lane absorb first-discovery drift
- keep the real `vi-history-suite` fixture lane as the downstream
  real-procedure gate, with the `vi-history-suite` fixture lane remaining the
  required higher-layer proof surface rather than being replaced by the
  self-test surface
- keep the vi-history-suite fixture lane governed as the required downstream
  real-procedure gate even while `mprr` uses the self-test surface for faster
  lower-layer iteration

## Consequences

Positive:

- `mprr` gets one faster lower-layer iteration loop that it owns directly
- transport and replay improvements can be characterized without consuming long
  operator procedures
- the writer and reader stack can be tuned against one controlled surface with
  explicit ground truth
- the live fixture lane is protected from avoidable lower-layer drift because
  the self-test can block promotion when it does not pass authoritatively
- the fixture lane remains available as the higher-layer reality check instead
  of carrying the whole burden of lower-layer transport iteration

Negative:

- `mprr` now needs to own and maintain one additional governed proving surface
- the repo must prevent overfitting to the self-test surface by keeping the
  fixture lane as a required downstream gate
- the self-test ledger, image extraction, TDMS timing, and reader projection
  contracts must stay aligned as they evolve
