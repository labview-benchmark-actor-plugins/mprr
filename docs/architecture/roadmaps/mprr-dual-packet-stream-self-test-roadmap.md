# MPRR Dual-Packet-Stream Self-Test Roadmap

## Scope

This roadmap covers the next `mprr` self-test transport phase defined by:

- `MPRR-REQ-084`
- `MPRR-REQ-085`
- `MPRR-REQ-086`
- `MPRR-REQ-087`
- `MPRR-REQ-088`
- `MPRR-REQ-089`
- `MPRR-REQ-090`
- `MPRR-REQ-091`
- `MPRR-REQ-092`
- `MPRR-REQ-093`
- `MPRR-REQ-094`
- `MPRR-REQ-095`
- `MPRR-REQ-096`
- `MPRR-REQ-097`
- `MPRR-REQ-098`
- `MPRR-REQ-099`
- `MPRR-REQ-100`
- `MPRR-REQ-101`
- `MPRR-REQ-102`
- `MPRR-REQ-103`

It is anchored to
`docs/architecture/adr/ADR-0021-dual-packet-stream-tdms-timing-trigger-and-post-seal-consolidation.md`
and extends the lower-layer self-test direction from
`docs/architecture/adr/ADR-0020-mprr-owned-self-test-fiducial-stopwatch-and-ground-truth-ledger.md`.

## Outcome

`mprr` should move from one monolithic live transport assumption to one
dual-packet-stream live architecture that it owns directly:

- one short-packet TDMS stream for small, navigable control-plane and
  operator-event facts
- one long-packet TDMS stream for heavier frame or image payloads
- one independent timing authority
- one independent trigger handshake with measured start skew
- one explicit bounded-RAM ring-buffer policy for the short-packet and
  long-packet writers
- one retained per-stream RAM telemetry and optimization surface
- one post-seal C# consolidator that preserves the raw packet streams and
  emits one final portable TDMS artifact
- one operator-owned start and stop handshake that reduces live friction
- one explicit separation between the operator-control surface and the live
  progress surface

This dual-packet-stream capability remains a repo-owned `mprr` proving surface.
It is not a `vi-history-suite` fixture feature. The downstream fixture lane
should be gated by the resulting self-test proof, not used as the first place
where the architecture is invented.

## Roadmap Rules

- Later branches shall not bypass earlier authoritative proof. Branches `4`
  through `10` depend on the retained contract and buffer-policy evidence from
  branches `1` through `3`, and branch `10` is the explicit fail-closed gate
  that protects downstream fixture work.
- The frozen governed transport schema `1.0` remains in force unless branch `1`
  lands one explicit successor-schema decision through the separate packet-
  structure ADR.
- Branches that introduce live behavior shall retain machine-readable receipts
  or manifests for the exact control-plane facts they govern instead of relying
  on log inspection alone.
- Short-packet continuity remains the priority under finite-resource pressure.
  No later timing, trigger, or consolidation work is allowed to weaken that
  governed degradation rule.

## Delivery Order

1. `feature/mprr-dual-packet-structure-adr`
   Requirements:
   `MPRR-REQ-093`
   Goal:
   If the dual-packet-stream phase requires changes to the frozen transport
   schema `1.0`, create one separate packet-structure ADR and one explicit
   versioned schema decision before implementation proceeds.
   Required retained artifacts:
   One accepted packet-structure ADR or one explicit retained no-change
   decision tied to the roadmap and the requirements package.
   Exit criteria:
   The roadmap has either one accepted packet-structure ADR for the required
   schema change or one explicit retained no-change decision proving the
   existing packet structure stays in force.

2. `feature/mprr-dual-packet-stream-transport-contract`
   Requirements:
   `MPRR-REQ-084`, `MPRR-REQ-085`
   Goal:
   Freeze the raw artifact model for `short.tdms`, `long.tdms`, the shared
   manifest, the short-packet versus long-packet responsibilities, and the
   cross-stream correlation contract.
   Required retained artifacts:
   One governed manifest contract, one cross-stream correlation receipt shape,
   and one packet-stream responsibility table that names which packet kinds
   belong to the short-packet stream versus the long-packet stream.
   Exit criteria:
   The short-packet and long-packet responsibilities and correlation facts are
   governed clearly enough that later timing, trigger, and consolidation work
   can target one stable binary contract instead of one moving design.

3. `feature/mprr-dual-packet-stream-buffering-policy`
   Requirements:
   `MPRR-REQ-094`, `MPRR-REQ-095`
   Goal:
   Add one explicit bounded-RAM ring-buffer policy for the short-packet and
   long-packet writers, plus retained per-stream pressure telemetry.
   Required retained artifacts:
   One bounded-RAM policy receipt or config surface, plus one per-stream
   telemetry receipt shape covering pending bytes, pending packets, overflow,
   spill lag, watermark, and memory-slope facts.
   Exit criteria:
   The dual-packet-stream lane has explicit per-stream buffer budgets,
   short-packet priority under pressure, and retained pending-bytes,
   pending-packets, overflow, spill-lag, and memory-watermark evidence.

4. `feature/mprr-dual-packet-stream-timing-authority`
   Requirements:
   `MPRR-REQ-086`, `MPRR-REQ-100`
   Goal:
   Add one independent timing-authority process that exposes one common
   hardware-backed 64-bit time base to both live writers through one
   low-overhead local boundary.
   Required retained artifacts:
   One timing-authority heartbeat or supervisory receipt and one retained
   interface contract that proves packet writers are not inventing separate
   timing domains locally.
   Exit criteria:
   The short-packet and long-packet writers no longer own separate timing
   domains and retain one timing-authority receipt or heartbeat boundary
   without one heavyweight per-packet RPC assumption.

5. `feature/mprr-dual-packet-stream-trigger-handshake`
   Requirements:
   `MPRR-REQ-087`, `MPRR-REQ-101`
   Goal:
   Add one independent trigger coordinator that verifies timing-authority
   availability plus per-writer `ready-for-trigger` state before live capture
   begins.
   Required retained artifacts:
   One trigger-handshake receipt containing trigger issue time, writer
   acknowledgements, and measured trigger-to-writer start skew for both packet
   writers.
   Exit criteria:
   Live start is retained as one explicit handshake with measured start skew
   instead of one assumed simultaneous launch.

6. `feature/mprr-self-test-operator-start-stop-handshake`
   Requirements:
   `MPRR-REQ-091`, `MPRR-REQ-097`, `MPRR-REQ-098`, `MPRR-REQ-099`
   Goal:
   Add one target-monitor start control with one five-second countdown, one
   separate off-target stop control, one emergency abort backup, and one
   separate control-session receipt for the repo-owned self-test lane.
   Required retained artifacts:
   One operator-control receipt or session record showing countdown start,
   countdown completion, start acceptance, trigger issue, capture-live
   transition, stop activation, abort activation, and emergency-abort
   availability without reusing the observational live progress surface as the
   only control channel.
   Exit criteria:
   The operator can start and stop a governed live run without using chat as
   the only control surface.

7. `feature/mprr-self-test-dual-packet-stream-live-capture`
   Requirements:
   `MPRR-REQ-084`, `MPRR-REQ-085`, `MPRR-REQ-088`
   Goal:
   Implement the short-packet and long-packet live writers on the `mprr`
   self-test surface and make the short-packet stream the primary
   agent-analysis surface.
   Required retained artifacts:
   One authoritative self-test run that retains `short.tdms`, `long.tdms`, one
   shared manifest, and one live receipt proving the short-packet stream is the
   primary analysis surface.
   Exit criteria:
   One governed self-test run can retain authoritative short-packet and
   long-packet TDMS live artifacts with shared frame correlation and a
   reader-friendly short-packet stream.

8. `feature/mprr-dual-packet-stream-optimization-telemetry`
   Requirements:
   `MPRR-REQ-096`
   Goal:
   Add one self-test optimization loop that uses the retained per-stream buffer
   telemetry to characterize burst, soak, and pressure findings and make them
   first-class evidence for continuous tuning.
   Required retained artifacts:
   One comparative optimization receipt set that captures at least burst, soak,
   and pressure outcomes with before-or-after tuning facts for buffer budgets,
   spill thresholds, or degradation policy.
   Exit criteria:
   The self-test lane retains comparative optimization receipts that show how
   short-packet and long-packet buffering behaved under governed pressure
   profiles, rather than leaving tuning as ad hoc judgment.
   Current retained entry point:
   `npm run review:capture:self-test:dual-packet-optimization`

9. `feature/mprr-self-test-post-seal-consolidation`
   Requirements:
   `MPRR-REQ-089`, `MPRR-REQ-090`, `MPRR-REQ-102`
   Goal:
   Add one post-seal C# consolidator plus live-progress integration for merge
   and verification work.
   Required retained artifacts:
   One consolidation receipt, one verification receipt, and one visible
   live-progress record showing consolidation phase, status, and ETA.
   Exit criteria:
   The repo retains raw short-packet and long-packet streams, one consolidated
   TDMS artifact, one merge or verification receipt with start skew, stop
   skew, merge policy, and verification outcome, and one visible
   consolidation phase with ETA instead of a silent long-running seal.
   Current retained entry point:
   `npm run review:capture:self-test:dual-packet-consolidate`

10. `feature/mprr-dual-packet-stream-fail-closed-gate`
   Requirements:
   `MPRR-REQ-092`, `MPRR-REQ-103`
   Goal:
   Extend the repo-owned self-test gate so downstream fixture or operator-heavy
   work is blocked unless the dual-packet-stream proof set is present, recent,
   and authoritative.
   Required retained artifacts:
   One gate receipt that enumerates the required proof set and classifies which
   prerequisite artifact is missing, stale, or non-authoritative when the gate
   fails closed.
   Exit criteria:
   The real `vi-history-suite` fixture lane is protected from becoming the
   first defect-discovery surface for dual-packet-stream transport drift.
   Current retained entry point:
   `npm run review:capture:self-test:dual-packet-gate`

## Notes

- This roadmap is intentionally sequenced from packet-structure governance to
  binary contract to bounded-RAM buffering policy to timing to trigger to
  operator handshake to live capture to optimization telemetry to post-seal
  consolidation to fail-closed gating.
- The sequencing is deliberate because branch `2` and branch `3` define the
  binary and bounded-resource truth that timing, trigger, and consolidation
  must obey. Skipping ahead would turn later receipts into weak evidence.
- The first implementation branch should be
  `feature/mprr-dual-packet-structure-adr`.
- The first packet-structure ADR proposal now lives at
  `docs/architecture/adr/ADR-0022-dual-packet-stream-v2-packet-header-footer-structure.md`.
- The existing self-test surface and fail-closed gate remain authoritative for
  the earlier single-surface architecture until the dual-packet-stream roadmap
  lands and replaces that lower-layer proof basis.
- The dual-packet-stream phase should be proven on the repo-owned self-test
  surface before it is allowed to influence the downstream `vi-history-suite`
  fixture lane.
