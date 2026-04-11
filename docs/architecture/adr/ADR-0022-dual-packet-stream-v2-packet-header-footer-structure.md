# ADR-0022: Dual-Packet-Stream `v2.0` Packet Header/Footer Structure

## Status

Proposed

## Context

The current governed transport schema `1.0` is frozen in
`ADR-0001-mprr-tdms-transport-and-fixture-repo-boundary.md`.

That frozen contract uses:

- one fixed `72-byte` packet header
- no packet footer
- one retained per-packet SHA-256 in the header for every packet

That shape was acceptable for the earlier single-stream proving lane, but it is
not the ideal packet contract for the planned dual-packet-stream phase.

The next planned phase needs a packet structure that better fits two different
packet-stream responsibilities:

- one short-packet stream that should remain small, cheap to parse, and easy
  for the agent and the reader to navigate
- one long-packet stream that carries heavier frame or image payloads and can
  justify stronger payload-integrity cost

The user also requested CRC-based packet integrity. I agree with that
direction. A CRC should be added, but not as the only integrity mechanism. Fast
packet-level validation and stronger long-payload verification should coexist.

`ADR-0021` intentionally did not mutate packet `v1`. This ADR defines the
ideal successor packet structure if the dual-packet-stream phase moves forward.
It is the required one separate packet-structure ADR for this planned schema
evolution.

## Decision

If `mprr` evolves beyond the frozen transport schema `1.0`, the ideal packet
structure should evolve as a successor schema `2.0` with:

- one common fixed packet header for both packet streams
- one short-packet footer optimized for fast validation
- one long-packet footer optimized for fast validation plus stronger retained
  payload verification
- CRC32C for fast packet-level validation
- retained SHA-256 for long-packet payload verification

The successor packet contract should not repeat every run-level identity fact
inside every packet. `runId`, `triggerId`, `timingAuthorityId`, and broader
stream identity belong at segment or manifest scope unless one later ADR proves
that packet-level duplication is required.

## Common Packet Header

The ideal common packet header for schema `2.0` is one fixed `64-byte` record
used by both the short-packet and long-packet streams.

### Header Layout

| Offset | Size | Field | Notes |
| --- | ---: | --- | --- |
| `0` | `8` | `PacketMagic` | Successor-schema packet magic, distinct from `VPKT0001` |
| `8` | `4` | `SchemaVersionEncoded` | Encoded successor schema version |
| `12` | `2` | `HeaderBytes` | Fixed `64` in schema `2.0` |
| `14` | `2` | `FooterBytes` | `16` for short packets, `48` for long packets |
| `16` | `1` | `StreamId` | Short-packet or long-packet stream identifier |
| `17` | `1` | `PacketKind` | `frame-start`, `frame-end`, `cursor-sample`, `click`, `keyboard`, etc. |
| `18` | `2` | `PacketFlags` | Governed packet flags and reserved bits |
| `20` | `4` | `HeaderCrc32C` | CRC32C over the header with this field zeroed |
| `24` | `8` | `WriterLocalSequence` | Monotonic within the writer process |
| `32` | `8` | `TimingTicks64` | Shared 64-bit time from the timing authority |
| `40` | `8` | `FrameId` | Primary frame correlation key |
| `48` | `8` | `PayloadDescriptorId` | Descriptor or identity key for image, text, or payload correlation |
| `56` | `4` | `PayloadBytes` | Payload body length |
| `60` | `4` | `Reserved32` | Must be zero in schema `2.0` |

### Header Rules

- `HeaderCrc32C` should use CRC32C, not CRC32, because the Castagnoli variant
  is the better modern fit for fast software and hardware-assisted validation.
- `HeaderCrc32C` should cover all fixed header bytes except `PacketMagic`,
  with the `HeaderCrc32C` field zeroed during calculation.
- `WriterLocalSequence` is required because a shared timing source does not
  create true serialization on its own.
- `TimingTicks64` must come from the independent timing-authority process.
- `PayloadDescriptorId` exists so the packet structure can retain explicit
  descriptor identity without forcing image or event interpretation into the
  base header.

## Short-Packet Footer

The ideal short-packet footer for schema `2.0` is one fixed `16-byte` record.

### Short-Packet Footer Layout

| Offset | Size | Field | Notes |
| --- | ---: | --- | --- |
| `0` | `8` | `FooterMagic` | Successor-schema footer magic |
| `8` | `4` | `PayloadCrc32C` | CRC32C over the payload body |
| `12` | `4` | `PacketSpanBytes` | Total packet bytes from header start to footer end |

### Short-Packet Footer Rules

- The short-packet stream should not pay the cost of per-packet SHA-256 by
  default.
- CRC32C is sufficient for fast validation and packet-boundary recovery on the
  short-packet stream.
- A short packet should not be treated as fully retained unless its footer is
  present and valid.

## Long-Packet Footer

The ideal long-packet footer for schema `2.0` is one fixed `48-byte` record.

### Long-Packet Footer Layout

| Offset | Size | Field | Notes |
| --- | ---: | --- | --- |
| `0` | `8` | `FooterMagic` | Successor-schema footer magic |
| `8` | `4` | `PayloadCrc32C` | CRC32C over the payload body |
| `12` | `4` | `PacketSpanBytes` | Total packet bytes from header start to footer end |
| `16` | `32` | `PayloadSha256` | Strong retained integrity for long payloads |

### Long-Packet Footer Rules

- The long-packet stream should keep CRC32C for fast validation and recovery.
- The long-packet stream should also retain `PayloadSha256` because frame or
  image payloads justify stronger integrity evidence.
- A long packet should not be treated as fully retained unless both CRC32C and
  SHA-256 validation pass.

## Stream-Specific Payload Intent

This ADR is about packet header and footer structure, not the full payload
grammar, but the ideal split is:

- short-packet `frame-start` payload:
  image type or codec, dimensions, and descriptor facts needed to interpret the
  later long-packet payload
- long-packet payload:
  frame or image bytes plus any chunk-specific payload facts when chunking is
  required
- short-packet `frame-end` payload:
  operator events, labels, triggers, and frame-close facts

The merger should verify that one coherent
`frame-start -> long payload -> frame-end` relationship exists and should
classify drift explicitly instead of assuming it never occurs.

## Rationale

- CRC32C should be added because fast packet-level corruption detection and
  packet-boundary recovery matter more in live dual-packet streams than they do
  in the earlier single-stream shape.
- CRC32C alone is not enough for long payload archival confidence, so long
  packets should also retain SHA-256.
- The current `72-byte` header puts strong-digest cost on every packet,
  including small short packets that should be cheap to produce and cheap to
  read.
- Adding a packet footer is worth the extra bytes because footer presence gives
  cleaner seal validation, recovery behavior, and post-seal consolidation
  evidence.
- A shared hardware-backed timing source improves the common time base, but it
  does not replace explicit sequence, trigger, acknowledgement, and correlation
  facts.

## Consequences

Positive:

- short packets become cheaper to parse and validate
- long packets retain stronger payload integrity where it matters
- CRC32C gives fast corruption detection and recovery support
- packet footers give one cleaner retained packet-boundary and seal contract
- the successor schema aligns better with the planned dual-packet-stream writer,
  reader, and consolidator work

Negative:

- this is a real schema evolution, not a minor `1.0` tweak
- writers, readers, manifests, and consolidation logic all need explicit
  compatibility handling if `2.0` is implemented
- segment-level run and trigger identity still need one separate governed
  contract around this packet design
