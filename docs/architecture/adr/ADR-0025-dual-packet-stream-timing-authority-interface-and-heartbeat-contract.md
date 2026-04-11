# ADR-0025: Dual-Packet-Stream Timing Authority Interface And Heartbeat Contract

## Status

Accepted

## Context

`ADR-0021` requires one independent timing authority before dual-packet live
capture can claim authoritative packet timing. The short-packet and
long-packet writers must not invent separate timing domains locally, and the
timing boundary itself must not become one heavy IPC bottleneck that creates
the next jitter source.

The timing-authority branch needs one governed answer to:

- what low-overhead access mode the writers will use
- what the timing source is expected to prove
- what heartbeat or supervisory evidence will show that the timing source
  stayed healthy and monotonic
- what fault classes future branches must classify when timing is unavailable,
  late, or non-monotonic

Without one frozen interface and heartbeat contract, later trigger and live
writer branches would be free to invent incompatible timing semantics.

## Decision

The dual-packet-stream self-test phase shall use one independent timing-
authority process that exposes one hardware-backed high-resolution monotonic
64-bit tick source through one governed low-overhead local boundary.

The governed low-overhead access mode is:

- `memory-mapped-shared-page`

The governed timing-source kind is:

- `hardware-backed-high-resolution-monotonic-counter`

This branch freezes:

- one timing-authority interface contract
- one timing-authority heartbeat contract
- one set of explicit fault classes for unavailable, late, or non-monotonic
  timing reads

## Interface Contract

The governed interface schema is
`mprr-dual-packet-timing-authority-interface-contract-v1`.

The retained interface contract shall include at least:

- `schemaVersion`
- `timingAuthorityId`
- `timingSourceKind`
- `accessMode`
- `tickBitWidth`
- `monotonicityExpectation`
- `lateReadThresholdMicroseconds`
- `writerConsumers`
- `faultClasses`

The governed writer consumers are:

- `short-packet-writer`
- `long-packet-writer`

The governed late-read threshold is:

- `250` microseconds

## Heartbeat Contract

The governed heartbeat schema is
`mprr-dual-packet-timing-authority-heartbeat-contract-v1`.

Future runtime heartbeats such as `timing-authority-heartbeat.json` shall
retain at least:

- `schemaVersion`
- `timingAuthorityId`
- `timingSourceIdentity`
- `heartbeatIssuedAtUtc`
- `latestTick64`
- `monotonicityState`
- `accessMode`
- `lastObservedReadLatencyMicroseconds`
- `unavailableFaultObserved`
- `lateFaultObserved`
- `nonMonotonicFaultObserved`

## Fault Classes

The governed timing fault classes are:

- `timing-source-unavailable`
- `timing-read-late`
- `timing-non-monotonic`

Future live capture shall become non-authoritative when required timing facts
are missing or when the timing authority reports a governed fault without one
separate authoritative recovery classification.

## Consequences

Positive:

- the trigger branch now has one exact timing boundary to target
- the live writers can be built against one low-overhead access contract
  instead of one ad hoc timing call pattern
- future sessions will be able to distinguish timing-source health from
  downstream packet symptoms

Negative:

- later implementation work now has to conform to this access mode and
  heartbeat shape until one governed change updates them
- if the low-overhead access mode proves insufficient on some machines, the
  repo will need one retained contract update rather than one casual rewrite
