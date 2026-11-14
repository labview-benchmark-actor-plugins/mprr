# ADR-0031: Windows-First Zero-Copy Rolling-Block Substrate Beneath Dual-Packet Path

## Status

Accepted

## Context

`mprr` already governs the current lower-layer dual-packet direction through:

- `ADR-0021` for the short-packet and long-packet live-capture architecture
- `ADR-0023` for raw artifact, manifest, and correlation contracts
- `ADR-0024` for bounded-RAM buffering policy and telemetry
- `ADR-0025` for the timing-authority interface
- `ADR-0026` for the trigger handshake
- `ADR-0030` for the fail-closed gate that blocks downstream fixture work

That package is strong enough to govern the current self-test lane, but it does
not yet define one Windows-first bounded-memory substrate that:

- keeps recent capture data in memory
- maps retained history into rolling time blocks
- persists the current block plus the next chronological block when operator or
  automation events occur
- survives lag, overlap, and crash boundaries without silently losing pinned
  evidence

The newly copied research set under
`docs/research/windows/zero-copy-ring-buffer/` recommends a Windows-native
zero-copy design based on:

- `CreateFileMapping(INVALID_HANDLE_VALUE, ...)`
- `VirtualAlloc2` placeholder reservation
- `VirtualFree(..., MEM_PRESERVE_PLACEHOLDER)`
- `MapViewOfFile3(..., MEM_REPLACE_PLACEHOLDER, ...)`
- `WaitOnAddress` / `WakeByAddress*` for intra-process waiting only
- `SPSC` as the simplest variable-sized record topology

The repo also already has two important constraints:

1. the current dual-packet path and downstream fail-closed gate are the active
   authority boundary
2. the frozen governed transport schema `1.0` must not be mutated casually

So the next design needs to sit beneath the current dual-packet live-capture
and export path rather than inventing a new parallel capture system.

## Decision

`mprr` shall treat the Windows-first zero-copy ring-buffer feature as one new
bounded-memory persistence substrate beneath the existing dual-packet live
capture and export path.

### Placement

The ring-buffer substrate shall sit between live capture production and
disk-persistence/export work:

- above raw operator-input and payload production
- below the current dual-packet persistence and export surfaces
- beneath the existing fail-closed gate, not beside it

The first slice shall not replace the current governed dual-packet artifacts
such as `short.tdms`, `long.tdms`, `dual-packet-manifest.json`, or the current
consolidation receipts. It shall instead introduce one lower-layer rolling
block and persistence substrate that can later feed those retained artifacts.

### Windows Memory Model

The design shall use Windows-native pagefile-backed sections and placeholder
double mapping for the hot byte rings:

- one pagefile-backed section per retained packet stream
- one contiguous double-mapped virtual view per section
- one separate control mapping for block descriptors, counters, and state

The preferred Windows 11 mapping order is:

1. reserve `2 * capacity` bytes with `VirtualAlloc2` using
   `MEM_RESERVE | MEM_RESERVE_PLACEHOLDER`
2. split the placeholder range with `VirtualFree(..., MEM_PRESERVE_PLACEHOLDER)`
3. create one pagefile-backed section with
   `CreateFileMapping(INVALID_HANDLE_VALUE, ...)`
4. replace both placeholders with `MapViewOfFile3(..., MEM_REPLACE_PLACEHOLDER, ...)`

### Queue Topology

The first implementation slice shall use one intra-process `SPSC` data path
per retained packet stream:

- one producer thread writes variable-sized records into the ring
- one consumer thread persists pinned ranges and manages reclaim

`WaitOnAddress` / `WakeByAddress*` shall be used only inside that process.
If later control signaling must cross process boundaries, it shall use named
kernel objects such as events or semaphores rather than treating
`WaitOnAddress` as an inter-process primitive.

`MPSC` and `MPMC` remain later escalation paths only if retained evidence shows
that one producer or one consumer per stream is no longer sufficient.

### Logical Block Model

The retained three-block horizon shall be one logical time model over
continuous per-stream byte rings rather than three separate physical segments.

Each logical block descriptor shall retain at least:

- `blockId`
- `state`
- `startTick64`
- `endTick64`
- `shortPacketStartOffset` / `shortPacketEndOffset`
- `longPacketStartOffset` / `longPacketEndOffset`
- `pinCount`
- `persistDisposition`
- `eventWindowIds`

The default block duration is `45 seconds`. The substrate shall use one
monotonic high-resolution timing source, aligned to the current timing-authority
tick domain when integrated into the full dual-packet path.

The governed target is block-boundary variation of no more than `1 percent`
under normal load. A run becomes non-authoritative if block-boundary variation
exceeds `5 percent`.

### Event-Triggered Persistence

Any governed operator event or automation injection shall:

- pin the current logical block immediately
- reserve the next chronological logical block for mandatory persistence once
  it is captured

Warm-up behavior is explicit:

- if fewer than three logical blocks exist, the current block is pinned now
- the next chronological block is created later and inherits the reserved
  persistence requirement when it starts

Overlapping events shall keep separate event-window metadata while allowing
multiple events to reference the same persisted block range set instead of
duplicating bytes.

### Capacity, Degradation, And Reclaim

The ring-buffer substrate shall not silently resize or silently drop pinned
data.

It shall:

- compute required per-stream ring bytes from configured peak throughput and
  the governed three-block horizon before capture starts
- reject startup when configured budgets cannot hold that horizon
- reclaim the oldest block only when it is unpinned and no longer needed for
  pending persistence
- prioritize short-packet continuity before long-packet payload completeness
  when runtime pressure still exceeds the configured budget
- fail closed before pinned short-packet bytes are silently overwritten

### Persistence And Crash Handling

Persistence shall be hybrid:

- capture remains hot in memory
- pinned block ranges are flushed in the background
- final dual-packet export remains downstream of the block-spool layer

Persisted block artifacts shall use staged partial-write handling plus
completion markers. A block artifact shall not become complete until its footer
and completion marker are durable.

The persisted block format should include one block-level CRC32C footer or
equivalent completion checksum so crash recovery can distinguish:

- complete block artifacts
- incomplete partial artifacts
- orphaned artifacts that were never committed in the journal

### Migration Boundary

The first slice shall not mutate:

- the frozen governed transport schema `1.0`
- the current governed dual-packet artifact contracts

If later implementation proves that packet or persistence contracts above this
substrate must change, that work shall proceed through one separate successor
ADR and explicit versioned migration boundary instead of being smuggled into
the ring-buffer implementation.

## Consequences

Positive:

- the next design phase gets one concrete Windows-native bounded-memory
  substrate instead of one vague buffering ambition
- the current dual-packet path remains the governed export and gate boundary
  while the ring-buffer work happens beneath it
- `SPSC` keeps the first slice narrow enough to prove the block model, pinning
  rules, and crash-safe persistence before scaling topology
- the design now has one explicit answer for warm-up, overlap, lag, and
  eviction behavior

Negative:

- the repo now carries one additional lower-layer substrate that must be
  integrated carefully with the existing dual-packet writer and gate
- the first slice will likely produce spool or journal artifacts in addition to
  the current retained TDMS artifacts
- later expansion to inter-process or multi-producer topologies will require
  fresh retained proof instead of one casual extension

## Implementation Note

The first roadmap slice is now retained in:

- `tools/review-capture-windows-zero-copy-ring/Program.cs`
- `scripts/runReviewCaptureWindowsZeroCopyShortRing.js`
- `tests/unit/runReviewCaptureWindowsZeroCopyShortRingScript.test.ts`
- `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts`
- `tests/unit/reviewCaptureWindowsZeroCopyBlockLifecycle.test.ts`

That slice proves one Windows-hosted short-packet `SPSC` ring using
pagefile-backed placeholder double mapping, three logical block descriptors,
one synthetic current-plus-next pinning window, one background journaled block
flush path with staged partial files plus `CRC32C` footer, and one retained
receipt that stays beneath the current dual-packet artifact contracts.
The second roadmap slice now extends that proof with retained
`warmup-current-plus-next`, `steady-state-current-plus-next`, and
`boundary-crossing-current-plus-next` lifecycle scenarios plus one
`control/block-clock-summary.json` artifact that records rollover count,
steady-state attainment, reclaim eligibility, reclaimed block ids, and
boundary-trigger placement facts.
The third roadmap slice now adds
`scripts/reviewCaptureWindowsZeroCopyEventWindowClassifier.js` plus recorder
path integration in `scripts/stopVmAttemptOperatorEventRecorder.js`, so raw
Windows operator input is classified into `sustained-mouse-down`,
`sustained-mouse-drag`, and `sustained-mouse-drag-with-keystrokes` windows
using the governed debounce, hold, drag, and quiet-window thresholds. That
slice retains `event-window-journal.jsonl`, `action-log.jsonl`,
`persisted-range-intents.json`, and `event-window-classifier-receipt.json`.
Its overlap proof is intentionally scoped to one shared current-plus-next
persisted-range intent identity; later artifact-index and long-packet bridge
work still has to prove the byte-backed persisted block-range layer beneath
that identity.
The fourth roadmap slice now extends the existing short-ring spool path rather
than replacing it. `tools/review-capture-windows-zero-copy-ring/Program.cs`
now retains `control/persistence-journal.jsonl` with explicit
`persist-begin`, `partial-written`, and `promoted-final` entries and produces
one retained `control/recovery-classification.json` artifact that classifies
complete, incomplete, and orphaned block files from the staged `.partial`
write boundary plus the `CRC32C` footer completion marker. The focused proof
for that slice lives in `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts`
and `tests/unit/reviewCaptureWindowsZeroCopyPersistenceJournal.test.ts`.
The fifth roadmap slice keeps the same proof executable and now bridges the
retained short-ring and long-ring block spans back into the current governed
dual-packet artifact family. `tools/review-capture-windows-zero-copy-ring/Program.cs`
now emits `short.tdms`, `long.tdms`, `dual-packet-manifest.json`,
`dual-packet-correlation-receipt.json`, `short-packet-analysis-summary.json`,
and `dual-packet-bridge-receipt.json`, while retaining shared block bridge
artifacts beneath `dual-packet-bridge/short-packet/blocks/` and
`dual-packet-bridge/long-packet/blocks/`. The focused proof for that slice
lives in `tests/unit/reviewCaptureWindowsZeroCopyDualPacketBridge.test.ts`
and proves one shared block clock across both bridge streams without mutating
the frozen transport schema `1.0` or the current dual-packet artifact
contracts.
The sixth roadmap slice keeps the same proof executable and now promotes the
retained replay/export lineage boundary into the authoritative proof set.
`tools/review-capture-windows-zero-copy-ring/Program.cs` now emits one
replay-oriented `control/action-log.jsonl` plus one enriched
`control/persisted-range-index.json` that links governed event windows,
persisted short-packet and long-packet block spans, and the exported
`short.tdms`, `long.tdms`, `dual-packet-manifest.json`,
`dual-packet-correlation-receipt.json`, `short-packet-analysis-summary.json`,
and `dual-packet-bridge-receipt.json` artifacts. The focused proof for that
slice lives in `tests/unit/reviewCaptureWindowsZeroCopyArtifactIndex.test.ts`
and closes `MPRR-REQ-113` without mutating the frozen transport schema `1.0`
or the current dual-packet artifact contracts.
The seventh roadmap slice keeps the same proof executable as the Windows
zero-copy short-ring authority surface and adds one explicit pressure package
plus one zero-copy fail-closed gate. The retained short-ring proof now emits
`control/pressure-journal.jsonl` and `control/pressure-classification.json`,
while `scripts/runReviewCaptureWindowsZeroCopyPressureProfiles.js` retains one
authoritative `windows-zero-copy-pressure-receipt-set.json` covering
admission-control blocking, deterministic reclaim-pressure classification
through the governed lag harness, and crash-recovery artifact classification.
`scripts/runReviewCaptureWindowsZeroCopyFailClosedGate.js` and
`scripts/enforceFixtureSelfTestGate.js` now require both the latest
authoritative short-ring proof and the latest authoritative pressure receipt
set before downstream fixture work can proceed. The focused proof for that
slice lives in
`tests/unit/runReviewCaptureWindowsZeroCopyPressureProfilesScript.test.ts`,
`tests/unit/runReviewCaptureWindowsZeroCopyFailClosedGateScript.test.ts`,
`tests/unit/loadFixtureProfileScript.test.ts`, and
`tests/unit/runViHistorySuiteFixtureSelfTestGateBinding.test.ts`. This closes
`MPRR-REQ-110` while leaving `MPRR-REQ-111` intentionally planned until the
documented packet-harness refoundation lands: one governed harness contract,
generator, prerecorded playback corpus, and rate-profile plus real-`E:`
storage-fault package first, then one zero-copy integration slice that
consumes that harness output, and only after that one live long-packet
pressure proof that demonstrates real short-protection versus
long-completeness lag handling beneath the same bounded-memory substrate.
The twelfth roadmap slice is now implemented. The zero-copy ring proof tool
no longer synthesizes packet schedules internally. Instead,
`scripts/runReviewCaptureWindowsZeroCopyShortRing.js` stages retained harness
inputs beneath `packet-harness-inputs/`, and
`tools/review-capture-windows-zero-copy-ring/Program.cs` consumes the staged
`packet-harness-manifest.json`, `packet-harness-schedule.json`,
`source-short.tdms`, and `source-long.tdms` artifacts directly. The default
public short-ring proof remains authoritative by provisioning one governed
legacy-compatibility harness plan through
`scripts/runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js`, while the
direct generator-governed manifests remain lighter non-authoritative proofs
that still verify the harness-consumption boundary and preserve the governed
dual-packet export family. The focused proof for this slice lives in
`tests/unit/runReviewCaptureWindowsZeroCopyRingConsumesHarnessScript.test.ts`,
`tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts`, and
`tests/unit/runReviewCaptureWindowsZeroCopyPressureProfilesScript.test.ts`.
The thirteenth roadmap slice is now implemented. The same public pressure
package now retains one governed `live-long-pressure` profile that keeps the
short-packet ring as the primary bounded-memory substrate while adding one
live long-packet spool beneath `long-packet/live-blocks/`. Reclaim
eligibility for pinned short blocks now depends on paired long-packet block
persistence when the long-pressure harness is enabled, so the proof can record
`LongPacketLagObserved`, `LongPacketIncompleteBlockIds`,
`LongPacketLiveBlockPaths`, and `PinnedShortOverwritePrevented` before any
pinned short-packet bytes are silently reclaimed. The focused proof for this
slice lives in `tests/unit/runReviewCaptureWindowsZeroCopyPressureProfilesScript.test.ts`
and `tests/unit/reviewCaptureWindowsZeroCopyLiveLongPressure.test.ts`, and it
closes `MPRR-REQ-111` without reopening the frozen transport schema `1.0` or
the governed dual-packet artifact family.
