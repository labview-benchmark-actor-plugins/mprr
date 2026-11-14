# ADR-0023: Dual-Packet-Stream Raw Artifact, Manifest, And Correlation Contract

## Status

Accepted

## Context

`ADR-0021` froze the direction for the next `mprr` self-test transport phase:

- one short-packet TDMS stream as the primary analysis surface
- one long-packet TDMS stream as the correlated payload surface
- one shared manifest
- one explicit correlation contract instead of inferred stream stitching

That direction is not actionable enough for implementation until the raw
artifact contract is machine-readable. The next code branches need one exact
answer to:

- what the runtime artifact names are
- what the shared manifest must retain
- what the short-packet versus long-packet responsibilities are
- what the cross-stream correlation receipt must retain

Without that contract, the timing-authority, trigger, live-capture, and
post-seal consolidation branches would all be free to invent incompatible
artifact shapes.

## Decision

The dual-packet-stream self-test transport contract is frozen for the next
implementation phase as these governed runtime artifacts:

- `short.tdms`
- `long.tdms`
- `dual-packet-manifest.json`
- `dual-packet-correlation-receipt.json`

This branch also retains one contract-generation receipt and three machine-
readable contract artifacts under the repo-owned self-test root so future
branches can consume one authoritative contract instead of copying ADR prose by
hand.

## Runtime Artifact Contract

The governed runtime artifact names for the dual-packet-stream self-test lane
are:

- `short.tdms`
  Purpose:
  primary agent-analysis surface for `frame-start`, `frame-end`, operator
  events, labels, triggers, and descriptor facts
- `long.tdms`
  Purpose:
  correlated payload surface for frame or image payload packets
- `dual-packet-manifest.json`
  Purpose:
  shared manifest for run identity, stream identity, timing-authority
  identity, trigger-session identity, and per-stream retained facts
- `dual-packet-correlation-receipt.json`
  Purpose:
  per-frame correlation evidence for
  `short-packet frame-start -> long-packet payload -> short-packet frame-end`

## Shared Manifest Contract

The governed manifest schema is `mprr-dual-packet-manifest-contract-v1`.

The runtime manifest `dual-packet-manifest.json` shall retain at least:

- `schemaVersion`
- `runId`
- `attemptId`
- `transportSchemaId`
- `packetSchemaId`
- `timingAuthorityId`
- `triggerSessionId`
- `streamArtifacts`

Each `streamArtifacts[]` entry shall retain at least:

- `streamId`
- `relativePath`
- `role`
- `packetSchemaId`
- `wireClass`
- `authoritativeOutcome`
- `packetCount`
- `firstWriterLocalSequence`
- `lastWriterLocalSequence`
- `firstTimingTicks64`
- `lastTimingTicks64`
- `packetKindsRetained`
- `frameRangeStart`
- `frameRangeEnd`

## Packet-Stream Responsibilities

The governed packet-stream responsibilities are:

- short-packet stream:
  `frame-start`, `frame-end`, `cursor-sample`, `click`, `keyboard`,
  `operator-annotation`, `ungoverned-trigger`, `governed-trigger`
- long-packet stream:
  `frame-payload`, `frame-payload-chunk`

The short-packet stream remains the primary analysis surface. The long-packet
stream is not allowed to absorb short-packet responsibilities just because it
already carries heavier payloads.

## Correlation Contract

The governed correlation receipt schema is
`mprr-dual-packet-correlation-receipt-contract-v1`.

The cross-stream correlation contract is:

- manifest-scoped identity facts:
  `runId`, `attemptId`, `timingAuthorityId`, `triggerSessionId`
- packet-scoped identity facts:
  `streamId`, `writerLocalSequence`, `timingTicks64`, `frameId`,
  `payloadDescriptorId`
- handshake facts:
  `triggerIssuedTick`, `shortWriterAcknowledgedTick`,
  `longWriterAcknowledgedTick`, `shortWriterStartObservedTick`,
  `longWriterStartObservedTick`
- per-frame correlation facts:
  `frameId`, `payloadDescriptorId`, `shortFrameStartPacketSequence`,
  `longPayloadPacketSequences`, `shortFrameEndPacketSequence`,
  `correlationOutcome`, `driftClass`

The retained correlation receipt shall classify drift explicitly instead of
assuming that every `frame-start -> long payload -> frame-end` relationship is
coherent.

## Consequences

Positive:

- later branches now have one frozen runtime artifact model to implement
- the shared manifest contract is concrete enough to support timing, trigger,
  and consolidation work without re-arguing file names or field ownership
- packet-stream responsibilities are explicit before live writers exist
- the correlation contract now has a concrete receipt shape instead of one
  vague promise in ADR prose

Negative:

- future branches now need to conform to this raw artifact contract instead of
  reshaping it informally
- if the contract proves insufficient, the repo will need one further governed
  ADR or requirements change rather than one casual implementation tweak
