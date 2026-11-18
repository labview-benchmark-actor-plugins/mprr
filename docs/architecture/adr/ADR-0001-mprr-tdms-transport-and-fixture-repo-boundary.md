# ADR-0001: MPRR TDMS Transport And Fixture-Repo Boundary

## Status

Accepted

## Context

Manual procedure record/replay needs its own authority repo so the reusable
transport, writer, reader, and resilience proofs are not coupled to one
product repo. Existing proof work already produced artifacts under
`E:\VI History Suite`, but that output root belongs to one specific procedure
fixture lane, not to the reusable engine itself.

## Decision

- `mprr` is the authority repo for the manual procedure record/replay engine.
- Product or procedure repos are governed fixture repos consumed by `mprr`.
- `vi-history-suite` is the first governed fixture repo.
- The canonical output root for the `vi-history-suite` fixture is
  `${MPRR_VHS_ROOT}`: `MPRR_VHS_ROOT` when set, else the WSL form of
  `MPRR_VHS_WINDOWS_ROOT` when set, else `os.tmpdir()/vi-history-suite`.
- The canonical VM review-capture output root for the `vi-history-suite`
  fixture is `${MPRR_VHS_ROOT}/vm-review-capture`.
- The canonical Windows-host stopwatch surface root for the `vi-history-suite`
  fixture is `${MPRR_VHS_ROOT}/review-capture-stopwatch-surface`.
- The canonical calibration-surface root for the `vi-history-suite` fixture is
  `${MPRR_VHS_ROOT}/review-capture-calibration-surface`.
- The canonical stopwatch benchmark root for the `vi-history-suite` fixture is
  `${MPRR_VHS_ROOT}/review-capture-benchmark`.
- Retained validator diagnostics for the `vi-history-suite` fixture live under
  `${MPRR_VHS_ROOT}/docker-diagnostics`.
- Each fixture repo may define a different governed output root without
  changing the core `mprr` transport contract.
- `mprr` owns the host-side VirtualBox VM manipulation and attempt-scoped
  review-capture orchestration, stopwatch surface, benchmark runner, and
  validator control path used by fixture repos.

## Current Governed v1.0 Transport Boundary

The first migrated baseline keeps the already-proved TDMS-compatible binary
contract:

- the segment header is one fixed `24-byte` record
- the packet header is one fixed `72-byte` record before the payload body
- the segment footer is one fixed `48-byte` record
- `cursor-sample` short-packet payload length is fixed at `20 bytes`
- `click` short-packet payload length is fixed at `24 bytes`
- `keyboard` short-packet payload length is fixed at `20 bytes`
- `frame-end` short-packet payload length is fixed at `28 bytes`
- text-bearing payloads use one fixed `20-byte` binary prefix followed by
  UTF-8 bytes
- `frame-image` payloads retain one fixed `16-byte` binary prefix followed by
  inline image bytes in the first governed slice
- `capture-bus.jsonl` is derived from the authoritative retained binary
  transport and loses authority on disagreement with the segment bytes

## Contract Freeze

- transport schema `1.0` is the frozen governed replay contract for the
  current `mprr` lower layer
- future schema movement requires a successor ADR plus an explicit
  compatibility and migration plan instead of silent drift in code or tests
- forced-threshold rollover and bounded-resource soak fixtures strengthen the
  current `1.0` contract; they do not imply a schema revision on their own

## Writer And Reader Rules

- the writer emits deterministic binary segment bytes that can be audited
  without invoking the reader
- the reader consumes retained binary segment bytes and fails closed on
  malformed transport instead of continuing replay from damaged data
- writer-only and reader-only verification stay independent and use one
  machine-readable fixture manifest rather than one shared in-process helper

## Reliability And Resilience Rules

- finite-resource writer verification exercises `maxRamMiB`,
  `targetTailFrames`, `minTailFrames`, and sink spill lag before VM/operator
  recording is trusted
- RAM-stage backlog, spill-lag, and overflow evidence remain out-of-band run
  receipts so packet ordering stays monotonic and audit-friendly
- the first governed finite-resource writer fixture retains one
  `transport-writer-reliability-receipt.json` receipt that references one
  copied `setup-profile.json`
- bounded-resource soak evidence extends that receipt with pending-frame and
  pending-byte samples, memory watermarks, and late-window slope
  classification so steady-state behavior is retained instead of inferred
- interrupted-write and non-clean segment-seal fixtures now retain one
  governed multi-segment proof surface with sealed leading segments plus
  explicit non-authoritative classification for the damaged segments
- the first `4 GiB` rollover proof slice uses one governed forced-threshold
  fixture that exercises the same segment-split logic and sequence/timestamp
  transition rules as the real `4 GiB` boundary while staying runnable on
  finite local resources

## VM Review-Capture Runtime Rules

- the first governed fixture lane uses attempt-scoped review-capture artifacts
  under `${MPRR_VHS_ROOT}/vm-review-capture`
- the first governed fixture lane also retains governed stopwatch-surface,
  calibration-surface, benchmark, and validator-diagnostics artifacts under
  `${MPRR_VHS_ROOT}/review-capture-stopwatch-surface`,
  `${MPRR_VHS_ROOT}/review-capture-calibration-surface`,
  `${MPRR_VHS_ROOT}/review-capture-benchmark`, and
  `${MPRR_VHS_ROOT}/docker-diagnostics`
- host-side review-capture start/stop orchestration, setup-profile capture,
  primary-monitor screenshot capture, Windows-host stopwatch-surface launch,
  calibration-oracle preflight, governed stopwatch benchmark execution, and
  validation choke-point invocation belong to `mprr`
- the first governed VirtualBox operator slice, including the shell bootstrap
  and Ubuntu autoinstall seed helpers, belongs to `mprr` rather than to the
  `vi-history-suite` fixture repo

## Consequences

`mprr` can continue transport hardening independently while
`vi-history-suite` acts as the first real fixture repo and output-holder lane.
That keeps the reusable lower layer stable before more operator time is spent.
