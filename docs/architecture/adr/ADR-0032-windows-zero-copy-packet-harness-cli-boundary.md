# ADR-0032: Windows Zero-Copy Packet Harness CLI Boundary

## Status

Accepted

## Context

`ADR-0031` establishes the Windows-first zero-copy rolling-block substrate as
one bounded-memory layer beneath the current dual-packet capture and export
path. That substrate still needs one stronger internal proof boundary for how
short-packet and long-packet source material is produced during lower-layer
self-test and pressure work.

The current zero-copy proof tool can synthesize packet schedules internally,
but that mixes multiple responsibilities into one executable:

- packet schedule generation
- payload generation
- rate shaping
- ring-buffer proof
- persistence proof
- export-bridge proof

That coupling is too broad for the next slices. It makes it harder to:

- reproduce exact short-packet and long-packet source inputs across branches
- compare generated versus prerecorded workloads
- exercise multiple data-rate profiles without reworking the ring tool
- evolve the lower-layer harness without turning the ring proof tool into a
  monolith

The repo also now needs one governed answer for the user-approved direction:

- generated short-packet and long-packet sources should be reusable outside the
  ring tool
- prerecorded on-disk corpora should be supported as first-class harness input
- rate profile variation should be retained and replayable
- real `E:`-volume near-full and full drills should be exercised as lower-layer
  benchmark and fault surfaces before operator-heavy VM capture work depends on
  them

## Decision

`mprr` shall introduce one dedicated Windows zero-copy packet harness CLI as an
internal lower-layer proof boundary beneath the zero-copy ring tool.

## Scope

The packet harness CLI shall own:

- short-packet and long-packet source artifact generation
- packet schedule manifests
- payload-corpus selection
- rate-profile selection
- retained provenance for generated or prerecorded inputs

The packet harness CLI shall not own:

- the bounded-memory ring implementation
- live block pinning and reclaim decisions
- persistence journaling and recovery classification
- fail-closed fixture promotion
- any mutation of the governed transport schema `1.0`

## Harness Contract

The CLI shall retain one governed harness manifest per run that records at
least:

- attempt id
- scenario id
- schedule id
- payload-corpus id
- rate-profile id
- whether the run used generated payloads or one prerecorded playback corpus
- hashes of any prerecorded input files
- expected short-packet count and byte totals
- expected long-packet count and byte totals
- timing facts needed to reproduce packet placement
- when the harness targets storage pressure, the target volume id, target root,
  threshold mode, free-space facts, reserve-file facts, realized byte rate, and
  first failed persistence stage

The harness output is one internal proof input boundary. It is not one new
public artifact family for downstream users.

## Payload Sources

The harness CLI shall support both:

- generated synthetic payloads
- governed prerecorded on-disk corpora

Generated payloads are the default for parameterized sweeps and low-cost
regression. Prerecorded corpora are the default for exact comparison,
historical replay, and known-good workload retention.

Both modes shall be reproducible through the retained harness manifest.

## Rate And Storage-Fault Profiles

The harness CLI shall support governed rate profiles rather than one hard-coded
packet cadence in the ring tool. The intended profile family includes:

- steady
- burst
- jittered
- boundary-crossing
- reclaim-pressure
- asymmetric short-vs-long rates
- real-E-near-full
- real-E-full

These profiles exist to drive lower-layer ring and persistence proofs. They do
not reopen the higher-layer packet or export contracts.

The real `E:` storage-fault drills shall:

- target one dedicated self-test root named by `--storage-root` or
  `MPRR_STORAGE_PRESSURE_ROOT`, with no default and not on the `os.tmpdir()`
  filesystem, instead of the `${MPRR_VHS_ROOT}` fixture roots
- use one reclaimable reserve-file strategy so the harness can drive the real
  volume beneath that root to governed thresholds and recover quickly
- default `real-E-near-full` to `100 GB` remaining free space
- expose one governed sustained benchmark profile at `150 MB/s` so the
  near-full transition happens in a practical proof window instead of taking
  most of an hour on the current free-space envelope

That promotion is now proven on the governed `E:` target. On this
Windows/WSL path, the real full-volume write fault surfaced as `EIO` rather
than `ENOSPC`, so the harness retains the observed `failureErrorCode`
explicitly instead of assuming one POSIX-only full-disk code.

## Integration Boundary

The current zero-copy ring proof tool shall evolve to consume harness output
instead of synthesizing packet schedules internally.

That integration keeps the ring proof tool focused on:

- Windows placeholder mapping
- bounded-memory ring behavior
- block descriptors
- pinning
- persistence
- pressure classification
- export bridge

This ADR therefore precedes the later live long-packet pressure slice required
to close `MPRR-REQ-111`.

## Consequences

Positive:

- packet generation and playback become reusable proof surfaces
- rate and payload variation become governed harness inputs instead of ad hoc
  code edits
- the ring proof tool gets a narrower responsibility boundary
- prerecorded workloads can be retained as stable lower-layer regression assets
- real `E:`-volume storage pressure becomes one deliberate benchmark and
  failure drill instead of a surprise first encountered during live capture

Negative:

- the repo gains one additional internal CLI and manifest contract to maintain
- the zero-copy proof path now depends on one extra integration boundary
- later slices must keep the internal harness contract clearly separate from
  the public packet and export contracts

## Implementation Note

This ADR governs the roadmap sequence recorded after branch 7 of the
Windows-first zero-copy roadmap:

1. packet-harness contract
2. packet-harness generator
3. packet-harness playback corpus
4. packet-harness rate profiles
5. zero-copy ring consumes packet harness
6. live long-packet pressure proof for `MPRR-REQ-111`

The fifth slice is now implemented. The public
`review:capture:self-test:windows-zero-copy-short-ring` runner provisions
staged harness inputs through the dedicated generator boundary, and the ring
proof tool consumes the retained manifest and staged source artifacts instead
of building packet schedules internally. The default public runner preserves
authoritative proof through the governed legacy-compatibility harness plan,
while direct generator-governed manifests remain retained lighter proofs for
the harness-consumption boundary itself.
