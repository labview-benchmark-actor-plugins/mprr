# ADR-0026: Dual-Packet-Stream Trigger Coordinator And Handshake Contract

## Status

Accepted

## Context

`ADR-0025` froze the timing-authority boundary. The next dual-packet branch now
needs one governed trigger coordinator contract so live start does not depend
on one vague assumption that the short-packet and long-packet writers were both
ready and started at the same time.

The trigger branch needs one exact answer to:

- what readiness evidence the coordinator must verify before issuing trigger
- what handshake states and timestamps must be retained
- how start skew is measured and classified
- what failure classes future live capture must retain when readiness or
  acknowledgement facts are missing

Without one frozen trigger-handshake contract, later live-capture work would be
free to invent incompatible start semantics or flatten readiness failures into
one opaque startup error.

## Decision

The dual-packet-stream self-test phase shall use one independent trigger
coordinator that consumes authoritative timing-authority health plus retained
per-writer `ready-for-trigger` evidence before issuing one governed live-start
trigger.

This branch freezes:

- one trigger-coordinator readiness contract
- one trigger-handshake receipt contract
- one governed start-skew threshold and skew classification table
- one explicit readiness and acknowledgement fault-class set

## Readiness Contract

The governed readiness schema is
`mprr-dual-packet-trigger-readiness-contract-v1`.

The retained readiness contract shall include at least:

- `schemaVersion`
- `triggerCoordinatorId`
- `timingAuthorityDependency`
- `requiredWriterReadiness`
- `readyStateName`
- `maximumReadinessDriftMicroseconds`
- `faultClasses`

The governed trigger coordinator id is:

- `dual-packet-trigger-coordinator`

The governed timing-authority dependency is:

- `dual-packet-timing-authority`

The governed writer readiness entries are:

- `short-packet-writer`
- `long-packet-writer`

Each required writer readiness entry shall retain at least:

- `writerId`
- `requiredState`
- `requiredAuthority`
- `requiredTimingAuthorityId`

The governed ready state is:

- `ready-for-trigger`

The governed maximum readiness drift is:

- `2000` microseconds

## Handshake Receipt Contract

The governed handshake schema is
`mprr-dual-packet-trigger-handshake-contract-v1`.

Future runtime handshakes such as `trigger-handshake-receipt.json` shall retain
at least:

- `schemaVersion`
- `triggerCoordinatorId`
- `timingAuthorityId`
- `triggerIssuedTick`
- `triggerIssuedAtUtc`
- `shortWriterReadyTick`
- `longWriterReadyTick`
- `shortWriterAcknowledgedTick`
- `longWriterAcknowledgedTick`
- `shortWriterStartObservedTick`
- `longWriterStartObservedTick`
- `measuredStartSkewMicroseconds`
- `skewClassification`
- `authoritativeOutcome`
- `faultClassification`

## Start-Skew Classification

The governed skew classes are:

- `within-threshold`
- `ready-drift-exceeded`
- `acknowledgement-missing`
- `start-observation-missing`
- `start-skew-exceeded`

The governed maximum trigger-to-writer start skew is:

- `5000` microseconds

## Fault Classes

The governed trigger fault classes are:

- `timing-authority-not-authoritative`
- `short-writer-not-ready`
- `long-writer-not-ready`
- `ready-state-drift-exceeded`
- `short-acknowledgement-missing`
- `long-acknowledgement-missing`
- `short-start-observation-missing`
- `long-start-observation-missing`
- `trigger-to-writer-start-skew-exceeded`

Future live capture shall become non-authoritative when any required readiness,
acknowledgement, or start-observation fact is missing or classified outside the
governed handshake thresholds.

## Consequences

Positive:

- the live-capture branch now has one exact startup handshake to implement
- future sessions can distinguish readiness drift from acknowledgement loss and
  from true start-skew problems
- fail-closed gating can point to one concrete trigger-handshake receipt

Negative:

- later trigger or live-start implementation now has to conform to these
  thresholds and receipt fields until one governed update changes them
- if future measurements show the skew thresholds are too strict or too loose,
  the repo will need one retained tuning change instead of one silent rewrite
