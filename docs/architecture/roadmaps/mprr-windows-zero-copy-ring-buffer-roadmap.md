# MPRR Windows Zero-Copy Ring Buffer Roadmap

## Scope

This roadmap covers the next Windows-first bounded-memory design phase defined
by:

- `MPRR-REQ-104`
- `MPRR-REQ-105`
- `MPRR-REQ-106`
- `MPRR-REQ-107`
- `MPRR-REQ-108`
- `MPRR-REQ-109`
- `MPRR-REQ-110`
- `MPRR-REQ-111`
- `MPRR-REQ-112`
- `MPRR-REQ-113`
- `MPRR-REQ-114`
- `MPRR-REQ-115`
- `MPRR-REQ-116`
- `MPRR-REQ-117`
- `MPRR-REQ-118`
- `MPRR-REQ-119`

It is anchored to
`docs/architecture/adr/ADR-0031-windows-first-zero-copy-rolling-block-substrate-beneath-dual-packet-path.md`
and
`docs/architecture/adr/ADR-0032-windows-zero-copy-packet-harness-cli-boundary.md`
and uses the research set copied into
`docs/research/windows/zero-copy-ring-buffer/`.

## Problem Statement

`mprr` needs one Windows-first capture and persistence substrate that keeps
recent live data in memory, maps that data into governed rolling time blocks,
persists the correct ranges when operator or automation events occur, and still
feeds the current dual-packet export and replay surfaces without inventing a
parallel architecture.

## Repo-Coupled Context Map

The new design must stay coupled to these existing repo authorities:

- current dual-packet direction:
  `docs/architecture/adr/ADR-0021-dual-packet-stream-tdms-timing-trigger-and-post-seal-consolidation.md`
- raw artifact, manifest, and correlation boundary:
  `docs/architecture/adr/ADR-0023-dual-packet-stream-raw-artifact-manifest-and-correlation-contract.md`
- bounded-RAM policy and telemetry:
  `docs/architecture/adr/ADR-0024-dual-packet-stream-buffering-policy-and-telemetry-contract.md`
- timing and trigger control plane:
  `docs/architecture/adr/ADR-0025-dual-packet-stream-timing-authority-interface-and-heartbeat-contract.md`
  and
  `docs/architecture/adr/ADR-0026-dual-packet-stream-trigger-coordinator-and-handshake-contract.md`
- operator control and fail-closed promotion:
  `docs/architecture/adr/ADR-0027-dual-packet-operator-control-session-and-start-stop-contract.md`
  and
  `docs/architecture/adr/ADR-0030-dual-packet-fail-closed-gate-and-fixture-enforcement.md`
- internal packet-harness boundary for future zero-copy inputs:
  `docs/architecture/adr/ADR-0032-windows-zero-copy-packet-harness-cli-boundary.md`
- current live-capture surfaces:
  `scripts/runReviewCaptureSelfTestDualPacketLiveCapture.js`,
  `tools/review-capture-dual-packet-self-test-writer/Program.cs`, and
  `tools/review-capture-transport-core/DualPacketTransport.cs`
- current operator-input primitives:
  `scripts/startVmAttemptOperatorEventRecorder.js`,
  `scripts/recordWindowsHostOperatorEvents.ps1`, and
  `scripts/stopVmAttemptOperatorEventRecorder.js`

Placement decision:

- this ring-buffer design sits beneath the current dual-packet capture,
  buffering, and persistence path
- it is not one separate parallel capture system
- it does not mutate the frozen governed transport schema `1.0` in the first
  slice

## Assumptions And Resolved Ambiguities

- The first slice is Windows-only and uses one intra-process data plane per
  retained packet stream.
- The three retained blocks are logical time windows over continuous byte
  rings, not three fixed memory segments.
- The same monotonic tick domain used by the current timing-authority contract
  is the target time base for block rollover and persistence metadata once the
  substrate is integrated into the live dual-packet path.
- The recommended timing target is block-boundary variation of `1 percent` or
  better under normal load, with `5 percent` as the non-authoritative
  threshold. The user-tolerated `15 percent` ceiling is not the governed
  design target.
- Ring capacity is derived from configured peak throughput:
  `requiredBytes = peakBytesPerSecond * 45 seconds * 3 blocks * 1.10 safety factor`
  per stream.
- If startup capacity cannot satisfy that required horizon, capture start is
  rejected instead of silently shrinking the block horizon.
- Operator or automation triggers pin the current block and reserve the next
  chronological block for persistence.
- Multiple event windows may reference the same persisted block range set
  instead of duplicating persisted bytes.
- The existing raw input primitives remain the minimum viable detection surface
  for the first design pass; the roadmap does not invent a new sensor stack.
- The current dual-packet export artifacts remain the downstream public proof
  surface even if the live persistence substrate beneath them changes.

## Recommended Architecture

### Input And Event Detection

- Keep the existing Windows host raw primitives:
  `cursor-sample`, `click`, and `keyboard`.
- Add one event-window classifier above those primitives.
- Event classification produces persistence intents and replay-oriented action
  metadata, not just raw input lines.
- Automation injection enters the same event model with
  `eventSource = automation`.

### Ring Buffer And Block Management

- Keep two data rings:
  - short-packet ring
  - long-packet ring
- Use one pagefile-backed section and one contiguous double-mapped virtual view
  per stream.
- Keep one small control mapping for:
  - head and tail counters
  - block descriptors
  - persistence queue state
  - heartbeat and lag counters
- Rotate block descriptors on tick boundaries rather than moving or copying
  bytes between fixed segments.

### Persistence And Disk Sink

- Persist only pinned block ranges during live capture.
- Use one background persistence consumer per stream.
- Write staged block spool artifacts first, not final public artifacts.
- Keep a block journal and event-window journal so recovery and later export do
  not rely on log scraping.
- Add CRC32C-protected block completion markers so recovery can distinguish
  complete, partial, and orphaned block files.

### Replay And Reproduction

- Persist enough action metadata to reconstruct event windows deterministically
  or near-deterministically:
  - tick range
  - pointer anchor and path summary
  - button transitions
  - replay-compatible key transitions
  - automation intent identity
- Map each event window to one or more persisted block spans.
- Keep the downstream export path responsible for producing the current
  dual-packet artifacts and later replay surfaces.

### Observability And Diagnostics

- Retain block lifecycle state transitions in one block journal.
- Retain event-window creation, coalescing, and completion in one event-window
  journal.
- Retain persistence lag, reclaim pressure, spill decisions, and degradation
  state per stream.
- Add Windows-native diagnostics such as map or unmap failures, section sizes,
  wait counts, wake counts, and block-boundary variation measurements.

## Queue Topology Recommendation

The first implementation slice should use `SPSC`.

Why:

- the current self-test writer is one process and does not require multiple
  writers per stream to prove the substrate
- the research inputs call `SPSC` the simplest and fastest variable-sized
  zero-copy design on Windows
- `WaitOnAddress` remains valid and efficient for intra-process producer and
  consumer coordination
- `MPSC` would add two-phase reserve/publish complexity before the repo has
  retained evidence that one producer per stream is insufficient
- `MPMC` is the wrong first move for variable-sized packet streams and should
  only appear later through one fixed-slot design if the repo truly needs it

## Time-Block Model

Each stream uses one continuous byte ring. The three retained blocks are
logical descriptors over those rings.
The retained horizon is always expressed as three logical time blocks even
though the underlying memory is one continuous ring per stream.

Each descriptor tracks:

- `blockId`
- `state`
- `startTick64`
- `endTick64`
- per-stream byte offsets
- `pinCount`
- `flushState`
- `eventWindowIds`

Recommended block states:

```text
warming -> active -> active-pinned -> sealed-pending-flush -> persisted -> reclaimable
                    active ---------> sealed-unpinned ------> reclaimable
```

Rules:

- block `N` starts when the monotonic tick crosses the next 45-second boundary
- block `N - 2`, `N - 1`, and `N` are the only live descriptors in steady
  state
- when block `N + 1` starts, block `N - 2` is reclaimable only if it is
  unpinned and no flush still depends on it
- if block `N - 2` is still pinned or pending flush, reclaim is deferred and
  persistence pressure is raised immediately

## Event Model

The minimum governed event states are:

- `sustained-mouse-down`
- `sustained-mouse-drag`
- `sustained-mouse-drag-with-keystrokes`

Resolved thresholds:

- pointer debounce window:
  `50 milliseconds`
- sustained-hold threshold:
  `100 milliseconds` after button-down
- drag threshold:
  `6` in-bounds pixels from the press anchor
- event-end quiet window:
  `75 milliseconds` after button release

Grouping rules:

- a raw button-down begins one candidate pointer session
- if release happens before the `100 millisecond` threshold, it remains one raw
  click and does not become one sustained event window
- if the button remains down beyond `100 milliseconds`, the event window begins
  at the original press tick
- movement beyond `6` in-bounds pixels upgrades the session from
  `sustained-mouse-down` to `sustained-mouse-drag`
- replay-compatible keyboard transitions observed between event start and the
  quiet-window end upgrade the session to
  `sustained-mouse-drag-with-keystrokes` when drag is already active
- repeated raw samples inside one active event window do not create new
  persistence intents

## Persistence Model

Pinning rules:

- every governed event window creates one `persistSetId`
- the current block is pinned immediately
- the next chronological block is reserved for mandatory persistence
- when that next block eventually starts, the reservation is attached to the
  new descriptor automatically

Overlap rules:

- multiple event windows inside the same current and next block pair keep
  separate event metadata
- if two event windows reference the same block pair, they share the same
  persisted block bytes and differ only in metadata
- if a later event extends beyond the earlier event's reserved next block, it
  opens one new persistence intent instead of mutating the earlier event
  history

Flush rules:

- flush current pinned block bytes in the background as soon as practical
- flush the reserved next block once it seals
- do not reclaim the oldest block until every required flush and export
  dependency is clear

Lag rules:

- short-packet continuity is preserved before long-packet payload completeness
- long-packet incompleteness is classified first
- pinned short-packet overwrite is never silent; the run downgrades or aborts
  first

## On-Disk Artifact Design

Recommended attempt-scoped layout:

```text
ring-buffer/
  config/
    ring-buffer-config.json
  control/
    block-journal.jsonl
    event-window-journal.jsonl
    persisted-range-index.json
  short-packet/
    blocks/
      block-000001-<startTick>-short.bin
  long-packet/
    blocks/
      block-000001-<startTick>-long.bin
  replay/
    action-log.jsonl
  export/
    short.tdms
    long.tdms
    dual-packet-manifest.json
    dual-packet-correlation-receipt.json
```

Recommended block-file contract:

- header:
  schema id, stream id, block id, start tick, end tick, payload bytes
- body:
  raw retained packet bytes for that block span
- footer:
  final length, completion marker, CRC32C

Crash and partial-write handling:

- write to `*.partial`
- append footer and completion marker only when the block is complete
- rename or mark complete only after journal commit
- on recovery, replay the block journal and classify each block file as
  complete, incomplete, or orphaned

Replay inputs:

- `action-log.jsonl`
- `persisted-range-index.json`
- exported `short.tdms` and `long.tdms`

## Concrete Scenario Walkthroughs

### Trigger Before All 3 Blocks Exist

1. block `0` is active and blocks `1` and `2` do not exist yet
2. the operator creates one sustained drag event
3. block `0` is pinned immediately
4. one reservation is created for block `1`
5. block `1` starts later and inherits that reservation
6. block `0` and block `1` are persisted when their required spans are
   complete

### Trigger In The Middle Of Steady State

1. blocks `8`, `9`, and `10` are live
2. block `10` is active
3. one operator event starts in block `10`
4. block `10` is pinned now
5. block `11` is reserved for persistence
6. block `8` remains reclaimable only if it is unpinned and already clear of
   flush dependencies

### Multiple Triggers Inside The Same Block

1. two distinct event windows begin inside block `10`
2. both map to current block `10` and next block `11`
3. the system retains two event-window records
4. both records point to the same persisted block-range set
5. persisted bytes are not duplicated

### Trigger Near A Block Boundary

1. block `10` is about to seal
2. the event begins `200 milliseconds` before rollover
3. block `10` is still the current block and is pinned immediately
4. block `11` is reserved even though only part of it will contain the event
   aftermath
5. block `11` is persisted once captured and sealed

### Automation Injection While Another Event Window Is Already Active

1. one sustained drag event is active in block `10`
2. one governed automation injection fires before the drag ends
3. the automation injection creates its own event-window metadata with
   `eventSource = automation`
4. both event windows may reference the same current and next block pair
5. the persisted-range index shows both identities without duplicating bytes

## Verification Plan

- functional correctness:
  ring reserve or publish, wrap, reclaim, and block descriptor state tests
- timing-tolerance:
  block-boundary variation under synthetic and real Windows timing pressure
- event-detection:
  sustained hold, drag, drag-with-keystrokes, debounce, and quiet-window tests
- overlap:
  shared persisted-range sets with distinct event metadata
- replay fidelity:
  action-log reconstruction and deterministic pointer or keyboard ordering
- persistence backpressure:
  flush lag, reclaim pressure, long-packet degradation, and short-packet
  protection
- crash handling:
  `.partial` files, journal replay, orphan classification, and restart recovery
- performance checkpoints:
  map or unmap cost, producer reserve latency, consumer flush latency,
  `WaitOnAddress` park or wake counts, memory watermark, and bytes-per-second
  against the Windows placeholder design

## Migration Impact

The current design can sit beneath the existing dual-packet path without
changing the governed packet contracts in the first slice.

Modules most likely affected later:

- `tools/review-capture-dual-packet-self-test-writer/Program.cs`
- `tools/review-capture-transport-core/DualPacketTransport.cs`
- `scripts/runReviewCaptureSelfTestDualPacketLiveCapture.js`
- `scripts/runReviewCaptureDualPacketBufferingPolicy.js`
- `scripts/runReviewCaptureDualPacketPostSealConsolidation.js`
- `scripts/runReviewCaptureDualPacketFailClosedGate.js`

If later implementation proves that exported packet or manifest semantics must
change, that work requires one separate successor ADR rather than one implicit
ring-buffer-side mutation.

## Implementation Phases

1. `feature/windows-zero-copy-short-ring-core`
   Status:
   Implemented
   Objective:
   prove one Windows-native pagefile-backed placeholder double-mapped short-
   packet ring with one control block and one `SPSC` reserve or publish path
   Scope:
   new Windows-native ring library plus focused self-test harness
   Likely files or modules:
   new `tools/review-capture-windows-zero-copy-ring/`, focused tests, and one
   thin hook from the current dual-packet self-test writer
   Risk:
   Medium
   Exit criteria:
   one authoritative short-packet-only ring proof with wrap, wait, and cleanup
   behavior
   Must test:
   map creation, wrap correctness, `WaitOnAddress` wake behavior, and cleanup
   Implemented surfaces:
   `tools/review-capture-windows-zero-copy-ring/Program.cs`,
   `scripts/runReviewCaptureWindowsZeroCopyShortRing.js`,
   `tests/unit/runReviewCaptureWindowsZeroCopyShortRingScript.test.ts`, and
   `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts`

2. `feature/windows-zero-copy-block-clock-and-descriptors`
   Objective:
   add three logical block descriptors over the continuous ring plus monotonic
   45-second rollover state
   Scope:
   block state machine, block journal, and timing-bound measurement
   Likely files or modules:
   `tools/review-capture-windows-zero-copy-ring/Program.cs`,
   `scripts/runReviewCaptureWindowsZeroCopyShortRing.js`,
   `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts`, and
   `tests/unit/reviewCaptureWindowsZeroCopyBlockLifecycle.test.ts`
   Risk:
   Medium
   Exit criteria:
   block lifecycle and rollover are authoritative in warm-up and steady state
   Must test:
   early trigger, steady state, boundary crossing, reclaim eligibility
   Governed lifecycle scenarios:
   `warmup-current-plus-next`,
   `steady-state-current-plus-next`, and
   `boundary-crossing-current-plus-next`
   Implemented surfaces:
   `tools/review-capture-windows-zero-copy-ring/Program.cs`,
   `scripts/runReviewCaptureWindowsZeroCopyShortRing.js`,
   `tests/unit/runReviewCaptureWindowsZeroCopyShortRingScript.test.ts`,
   `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts`, and
   `tests/unit/reviewCaptureWindowsZeroCopyBlockLifecycle.test.ts`
   Retained artifacts:
   `control/block-clock-summary.json`,
   `control/block-journal.jsonl`,
   `control/event-window-journal.jsonl`, and
   `windows-zero-copy-short-ring-receipt.json`

3. `feature/windows-zero-copy-event-window-intents`
   Status:
   Implemented
   Objective:
   map the current raw operator-input primitives into sustained event windows
   and persistence intents
   Scope:
   event classifier, event-window journal, and persisted-range intent model
   Likely files or modules:
   `scripts/recordWindowsHostOperatorEvents.ps1`, recorder stop or packaging
   surfaces, new classifier module
   Risk:
   Medium
   Exit criteria:
   sustained hold, drag, and drag-with-keystrokes become machine-readable
   persistence intents
   Must test:
   debounce, movement threshold, keyboard association, overlap
   Implemented surfaces:
   `scripts/reviewCaptureWindowsZeroCopyEventWindowClassifier.js`,
   `scripts/startVmAttemptOperatorEventRecorder.js`,
   `scripts/stopVmAttemptOperatorEventRecorder.js`,
   `tests/unit/reviewCaptureWindowsZeroCopyEventWindowClassifier.test.ts`,
   `tests/unit/reviewCaptureWindowsZeroCopyOverlap.test.ts`, and
   `tests/unit/vmAttemptOperatorEventRecorderScripts.test.ts`
   Retained artifacts:
   `event-window-journal.jsonl`,
   `action-log.jsonl`,
   `persisted-range-intents.json`, and
   `event-window-classifier-receipt.json`
   Note:
   this branch proves overlap at the shared current-plus-next persisted-range
   intent identity; later persistence-journal work still has to prove the
   byte-backed persisted block-range layer beneath that identity

4. `feature/windows-zero-copy-persistence-journal`
   Objective:
   add background persistence, `.partial` handling, completion markers, and
   crash recovery
   Scope:
   short-ring spool files, persistence journal, recovery classification
   Likely files or modules:
   `tools/review-capture-windows-zero-copy-ring/Program.cs`,
   `scripts/runReviewCaptureWindowsZeroCopyShortRing.js`, and focused unit
   proofs over the retained short-ring harness
   Risk:
   High
   Exit criteria:
   pinned block artifacts retain explicit persistence lifecycle entries and one
   recovery classification surface that distinguishes complete, incomplete, and
   orphaned artifacts without changing the governed current-plus-next
   resolution
   Must test:
   partial writes, journal replay, orphan classification, lag pressure

5. `feature/windows-zero-copy-long-ring-and-dual-packet-bridge`
   Objective:
   extend the short-packet proof to the long-packet ring and bridge the spool
   layer back into the current dual-packet export path
   Scope:
   long-packet ring, shared block descriptors, export bridge
   Likely files or modules:
   ring library, dual-packet self-test writer, transport core, live-capture
   entrypoints
   Risk:
   High
   Exit criteria:
   both streams share the same block clock and export the current governed
   artifacts without packet mutation
   Must test:
   current and next block persistence across both streams, correlation
   continuity, export compatibility

6. `feature/windows-zero-copy-replay-index-and-export`
   Objective:
   retain replay-oriented action logs and persisted-range indices that map back
   to exported short-packet and long-packet artifacts
   Scope:
   action-log emission, persisted-range indexing, replay metadata
   Likely files or modules:
   recorder packaging, export bridge, transport reader projections
   Risk:
   Medium
   Exit criteria:
   one exported run can explain which event windows caused which persisted
   block ranges and replay metadata
   Must test:
   replay index coherence, event-to-block mapping, export lineage
   Implemented surfaces:
   `tools/review-capture-windows-zero-copy-ring/Program.cs`,
   `scripts/runReviewCaptureWindowsZeroCopyShortRing.js`,
   `tests/unit/reviewCaptureWindowsZeroCopyArtifactIndex.test.ts`,
   `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts`, and
   `tests/unit/runReviewCaptureWindowsZeroCopyShortRingScript.test.ts`
   Retained artifacts:
   `control/action-log.jsonl`,
   `control/persisted-range-index.json`,
   `short.tdms`,
   `long.tdms`,
   `dual-packet-manifest.json`,
   `dual-packet-correlation-receipt.json`,
   `short-packet-analysis-summary.json`, and
   `dual-packet-bridge-receipt.json`
   Note:
   this branch closes the authoritative replay/export lineage gap for
   `MPRR-REQ-113` while keeping the ring-buffer proof beneath the current
   governed dual-packet artifact contracts

7. `feature/windows-zero-copy-pressure-and-gate`
   Objective:
   characterize pressure behavior, crash behavior, and gate promotion through
   retained proof instead of one ad hoc confidence claim
   Scope:
   stress harness, lag harness, gate integration
   Likely files or modules:
   self-test scripts, fail-closed gate, docs package
   Risk:
   Medium
   Exit criteria:
   downstream fixture work is blocked when the zero-copy proof set is missing,
   stale, or non-authoritative
   Must test:
   overflow pressure, reclaim pressure, crash recovery, gate failure reasons
   Implemented surfaces:
   `tools/review-capture-windows-zero-copy-ring/Program.cs`,
   `scripts/runReviewCaptureWindowsZeroCopyShortRing.js`,
   `scripts/runReviewCaptureWindowsZeroCopyPressureProfiles.js`,
   `scripts/runReviewCaptureWindowsZeroCopyFailClosedGate.js`,
   `scripts/enforceFixtureSelfTestGate.js`,
   `fixtures/vi-history-suite.fixture-profile.json`,
   `tests/unit/runReviewCaptureWindowsZeroCopyPressureProfilesScript.test.ts`,
   `tests/unit/runReviewCaptureWindowsZeroCopyFailClosedGateScript.test.ts`,
   `tests/unit/loadFixtureProfileScript.test.ts`, and
   `tests/unit/runViHistorySuiteFixtureSelfTestGateBinding.test.ts`
   Retained artifacts:
   `control/pressure-journal.jsonl`,
   `control/pressure-classification.json`,
   `windows-zero-copy-pressure-receipt-set.json`, and
   `windows-zero-copy-fail-closed-gate-*.json`
   Note:
   this branch closes `MPRR-REQ-110` through governed admission-control and
   reclaim-pressure proof plus fixture-gate enforcement, while leaving
   `MPRR-REQ-111` planned until the packet-harness refoundation and the later
   live long-packet pressure slice prove real long-packet lag handling instead
   of only the current short-packet-first classification boundary

8. `feature/windows-zero-copy-packet-harness-contract`
   Status:
   Implemented
   Objective:
   freeze one governed internal harness contract for synthetic or playback
   packet generation beneath the zero-copy proof path
   Scope:
   schedule schema, payload-corpus schema, rate-profile schema, manifest
   provenance, and retained expected-count or byte-rate facts
   Likely files or modules:
   roadmap and ADR package, harness manifest script, focused contract tests
   Risk:
   Low
   Exit criteria:
   the repo has one stable internal harness contract that can feed the
   zero-copy proof tool without reopening the governed packet schema `1.0`
   Must test:
   schema stability, manifest provenance, replay of governed scenario ids
   Implemented surfaces:
   `package.json`,
   `scripts/runReviewCaptureWindowsZeroCopyPacketHarnessContract.js`, and
   `tests/unit/runReviewCaptureWindowsZeroCopyPacketHarnessContractScript.test.ts`
   Retained artifacts:
   `packet-harness-manifest.contract.json`,
   `packet-harness-schedule.contract.json`,
   `packet-harness-payload-corpus.contract.json`,
   `packet-harness-rate-profile.contract.json`, and
   `windows-zero-copy-packet-harness-contract-receipt.json`
   Note:
   this branch closes `MPRR-REQ-115` without generating packet sources yet;
   the next generator branch still owns the first governed `source-short.tdms`
   and `source-long.tdms` artifacts

9. `feature/windows-zero-copy-packet-harness-generator`
   Status:
   Implemented
   Objective:
   add one dedicated CLI that generates governed short-packet and long-packet
   source artifacts plus one retained packet-schedule manifest
   Scope:
   synthetic packet generation only, without ring or persistence behavior
   Likely files or modules:
   new harness CLI under `tools/` or `scripts/`, focused generation tests
   Risk:
   Medium
   Exit criteria:
   the generator emits governed short and long source artifacts for warm-up,
   steady-state, late steady-state, and boundary scenarios
   Must test:
   expected packet counts, timing ticks, frame ids, payload descriptor ids,
   and trigger placement
   Implemented surfaces:
   `package.json`,
   `scripts/runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js`,
   `tools/review-capture-windows-zero-copy-packet-harness-generator/Program.cs`,
   `tools/review-capture-windows-zero-copy-packet-harness-generator/ReviewCaptureWindowsZeroCopyPacketHarnessGenerator.csproj`, and
   `tests/unit/runReviewCaptureWindowsZeroCopyPacketHarnessGeneratorScript.test.ts`
   Retained artifacts:
   `source-short.tdms`,
   `source-long.tdms`,
   `packet-harness-schedule.json`,
   `packet-harness-manifest.json`,
   `windows-zero-copy-packet-harness-generator-receipt.json`, and
   `windows-zero-copy-packet-harness-generator-receipt-set.json`
   Note:
   this branch closes `MPRR-REQ-116` with generated synthetic sources only;
   prerecorded playback corpora remain the next distinct branch

10. `feature/windows-zero-copy-packet-harness-playback-corpus`
    Status:
    Implemented
    Objective:
    let the harness load governed prerecorded on-disk corpora in addition to
    generated synthetic payloads
    Scope:
    corpus manifest, file-hash retention, deterministic playback loading
    Likely files or modules:
    harness CLI, corpus fixture roots, focused playback tests
    Risk:
    Medium
    Exit criteria:
    one retained manifest can prove exactly which prerecorded corpus produced
    which short and long source artifacts
    Must test:
    corpus hash verification, replayable playback selection, missing-corpus
    fail-closed behavior
    Implemented surfaces:
    `fixtures/windows-zero-copy-packet-harness-playback-corpora/governed-prerecorded-pointer-sequence-v1/corpus-manifest.json`,
    `package.json`,
    `scripts/runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js`,
    `scripts/runReviewCaptureWindowsZeroCopyPacketHarnessPlaybackCorpus.js`,
    `tools/review-capture-windows-zero-copy-packet-harness-generator/Program.cs`, and
    `tests/unit/runReviewCaptureWindowsZeroCopyPacketHarnessPlaybackCorpusScript.test.ts`
    Retained artifacts:
    `source-short.tdms`,
    `source-long.tdms`,
    `packet-harness-schedule.json`,
    `packet-harness-manifest.json`,
    `windows-zero-copy-packet-harness-generator-receipt.json`, and
    `windows-zero-copy-packet-harness-playback-corpus-receipt-set.json`
    Note:
    this branch closes `MPRR-REQ-117` by proving one governed prerecorded
    corpus root with retained file hashes, deterministic scenario playback
    selection, and fail-closed missing or drifted corpus handling

11. `feature/windows-zero-copy-packet-harness-rate-profiles`
    Status:
    Implemented
    Objective:
    add governed rate profiles so the harness can exercise steady, burst,
    jittered, boundary-crossing, reclaim-pressure, asymmetric short-vs-long,
    and real `E:` storage-fault drills
    Scope:
    profile library plus retained profile receipts, including one dedicated
    `E:\MPRR\review-capture-self-test-surface\packet-harness-storage-pressure`
    target, one reclaimable reserve-file strategy, one `100 GB` remaining
    near-full threshold, and one governed `150 MB/s` benchmark profile
    Likely files or modules:
    harness CLI, profile manifests, focused rate-profile tests
    Risk:
    Medium
    Exit criteria:
    the harness can reproduce multiple retained data-rate and storage-fault
    profiles without rewriting the zero-copy proof tool and can drive the real
    `E:` volume to governed near-full and full boundaries without touching the
    `E:\VI History Suite` fixture roots
    Must test:
    steady-state rate adherence, burst windows, jitter bounds, asymmetric
    short-vs-long rates, the `100 GB` remaining near-full transition, and the
    real-`E:` full recovery classification
    Implemented surfaces:
    `package.json`,
    `scripts/runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js`,
    `scripts/runReviewCaptureWindowsZeroCopyPacketHarnessRateProfiles.js`,
    `scripts/runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfiles.js`,
    `tools/review-capture-windows-zero-copy-packet-harness-generator/Program.cs`,
    `tests/unit/runReviewCaptureWindowsZeroCopyPacketHarnessRateProfilesScript.test.ts`, and
    `tests/unit/runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfilesScript.test.ts`
    Retained artifacts:
    `rate-profile-config.json`,
    `packet-harness-schedule.json`,
    `packet-harness-manifest.json`,
    `windows-zero-copy-packet-harness-rate-profile-receipt-set.json`, and
    `windows-zero-copy-packet-harness-real-e-storage-receipt-set.json`
    Note:
    this branch closes `MPRR-REQ-118` by retaining governed steady, burst,
    jittered, boundary-crossing, reclaim-pressure, asymmetric short-vs-long,
    and delegated storage-pressure profile receipts. The follow-on
    `MPRR-REQ-120` promotion is now complete through one retained
    authoritative run against the governed `E:\MPRR` target using the
    default `100 GB` threshold and the governed `150 MB/s` benchmark profile.
    The real full-disk fault on this Windows/WSL path surfaced as
    `failureErrorCode = EIO`, and the runner now retains that observed code
    explicitly alongside the failed write stage and recovery outcome.

12. `feature/windows-zero-copy-ring-consumes-packet-harness`
    Status:
    Implemented
    Objective:
    refactor the current zero-copy proof tool so it consumes harness output
    instead of synthesizing packet schedules internally
    Scope:
    tool integration, manifest consumption, source-artifact ingestion
    Likely files or modules:
    `tools/review-capture-windows-zero-copy-ring/Program.cs`,
    `scripts/runReviewCaptureWindowsZeroCopyShortRing.js`, and focused tests
    Risk:
    High
    Exit criteria:
    the zero-copy proof tool consumes retained harness manifests and staged
    source artifacts instead of internal packet synthesis, while the public
    short-ring proof path stays authoritative through governed
    legacy-compatibility provisioning
    Must test:
    backward-compatible short-ring proofs, pressure package compatibility, and
    export-lineage preservation
    Implemented surfaces:
    `package.json`,
    `scripts/runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js`,
    `scripts/runReviewCaptureWindowsZeroCopyPressureProfiles.js`,
    `scripts/runReviewCaptureWindowsZeroCopyShortRing.js`,
    `tools/review-capture-windows-zero-copy-packet-harness-generator/Program.cs`,
    `tools/review-capture-windows-zero-copy-ring/Program.cs`,
    `tests/unit/runReviewCaptureWindowsZeroCopyRingConsumesHarnessScript.test.ts`,
    `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts`, and
    `tests/unit/runReviewCaptureWindowsZeroCopyPressureProfilesScript.test.ts`
    Retained artifacts:
    `packet-harness-inputs/packet-harness-manifest.json`,
    `packet-harness-inputs/packet-harness-schedule.json`,
    `packet-harness-inputs/source-short.tdms`,
    `packet-harness-inputs/source-long.tdms`, and
    `windows-zero-copy-short-ring-receipt.json`
    Note:
    this branch closes `MPRR-REQ-119` by moving the ring proof executable
    fully behind the governed packet-harness boundary without changing the
    public short-ring entry point or the downstream dual-packet export
    contract. The default public proof remains authoritative through the
    legacy-compatibility harness plan; the later live long-packet pressure
    slice remains the next explicit gate for `MPRR-REQ-111`.

13. `feature/windows-zero-copy-live-long-pressure`
    Status:
    Implemented
    Objective:
    close `MPRR-REQ-111` by proving one real live long-packet lag and
    degradation path beneath the bounded-memory substrate
    Scope:
    long-packet live spool path, pinned long-block flush prioritization,
    coupled short/long lag classification, and gate promotion
    Likely files or modules:
    zero-copy ring tool, pressure profile runner, fail-closed gate, docs
    package, focused long-pressure proofs
    Risk:
    High
    Exit criteria:
    one retained proof run shows pinned short-packet continuity preserved,
    long-packet incompleteness classified first, and fail-closed downgrade
    before any pinned short-packet bytes are silently overwritten
    Must test:
    live long-packet persistence lag, coupled reclaim pressure, short/long
    classification order, and fixture-gate enforcement of the new proof set
    Focused proof:
    `tests/unit/runReviewCaptureWindowsZeroCopyPressureProfilesScript.test.ts`
    and `tests/unit/reviewCaptureWindowsZeroCopyLiveLongPressure.test.ts`
    Retained artifacts:
    `control/pressure-journal.jsonl`,
    `control/pressure-classification.json`, and
    `long-packet/live-blocks/*.bin`
    Note:
    this branch closes `MPRR-REQ-111` by making reclaim eligibility for
    pinned short blocks depend on paired long-packet block persistence when
    the governed live-long-pressure harness is enabled, while still failing
    closed before any pinned short-packet bytes are silently overwritten

## Recommended First Slice

The smallest, lowest-risk first slice is:

- one Windows-only short-packet `SPSC` ring
- one pagefile-backed placeholder double map
- one three-block logical descriptor table
- one synthetic event intent that pins the current block and the next block
- one background spool writer with journaled completion

Why this slice:

- it proves the Windows memory-mapping substrate
- it proves the 45-second block model without needing both streams at once
- it proves current-plus-next persistence semantics
- it avoids prematurely changing the current dual-packet export contract

## Repo Additions For Future Sessions

- PDFs copied under:
  `docs/research/windows/zero-copy-ring-buffer/`
- extracted text and `pdfinfo` companions live alongside those PDFs
- research index note:
  `docs/research/windows/zero-copy-ring-buffer/README.md`
- verified tooling:
  `pdftotext`, `pdfinfo`, `rg`
- key verification commands:
  `command -v pdftotext`
  `command -v pdfinfo`
  `command -v rg`
  `pdfinfo <repo-local-pdf>`
  `rg "VirtualAlloc2|MapViewOfFile3|CreateFileMapping|WaitOnAddress" docs/research/windows/zero-copy-ring-buffer`

## Unresolved Questions

- The repo still needs real retained peak-rate evidence from the future Windows
  live writer to choose the first governed default ring capacities confidently.
- The long-packet spool format may still need one later choice between raw
  packet bytes and one chunk container if export cost becomes the dominant
  bottleneck.
- Later integration may still prove that one inter-process control signal is
  worth formalizing, but the first slice does not need inter-process data-ring
  sharing.
