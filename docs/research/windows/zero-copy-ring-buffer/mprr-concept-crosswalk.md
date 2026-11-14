# MPRR Concept Crosswalk For Windows Zero-Copy Ring Buffer Research

This note maps the copied Windows research package onto the current governed
`mprr` architecture so future sessions can see where the PDFs fit and where
they do not.

## Start Here In The Repo

These are the current repo surfaces most relevant to the Windows-first
ring-buffer substrate:

- `docs/architecture/adr/ADR-0021-dual-packet-stream-tdms-timing-trigger-and-post-seal-consolidation.md`
- `docs/architecture/adr/ADR-0023-dual-packet-stream-raw-artifact-manifest-and-correlation-contract.md`
- `docs/architecture/adr/ADR-0024-dual-packet-stream-buffering-policy-and-telemetry-contract.md`
- `docs/architecture/adr/ADR-0025-dual-packet-stream-timing-authority-interface-and-heartbeat-contract.md`
- `docs/architecture/adr/ADR-0026-dual-packet-stream-trigger-coordinator-and-handshake-contract.md`
- `docs/architecture/adr/ADR-0029-dual-packet-post-seal-consolidation-artifact-and-verification-contract.md`
- `docs/architecture/adr/ADR-0030-dual-packet-fail-closed-gate-and-fixture-enforcement.md`
- `docs/architecture/adr/ADR-0031-windows-first-zero-copy-rolling-block-substrate-beneath-dual-packet-path.md`
- `tools/review-capture-transport-core/DualPacketTransport.cs`
- `tools/review-capture-dual-packet-self-test-writer/Program.cs`
- `scripts/runReviewCaptureSelfTestDualPacketLiveCapture.js`
- `scripts/runReviewCaptureDualPacketPostSealConsolidation.js`
- `scripts/runReviewCaptureDualPacketFailClosedGate.js`
- `scripts/recordWindowsHostOperatorEvents.ps1`

## Crosswalk

| Research concept | Research pages | Current `mprr` authority | Current repo surface | Fit and implication |
| --- | --- | --- | --- | --- |
| Pagefile-backed section plus placeholder double mapping | `blueprint` pages `01`, `03`-`06`; `implementation` pages `01`, `03`-`06` | `ADR-0031`, `MPRR-REQ-104` | `tools/review-capture-dual-packet-self-test-writer/Program.cs`, `tools/review-capture-transport-core/DualPacketTransport.cs` | Direct fit beneath the current writers. The new work should replace or sit beneath the current buffering layer, not replace the public dual-packet artifacts. |
| `SPSC` as the first variable-sized topology | `blueprint` pages `09`-`12`, `18`, `20`; `implementation` pages `02`, `08`-`10`, `18`, `19` | `ADR-0031`, `MPRR-REQ-105` | `scripts/runReviewCaptureSelfTestDualPacketLiveCapture.js`, `tools/review-capture-dual-packet-self-test-writer/Program.cs` | Direct fit. The first slice should keep one producer and one persistence consumer per retained packet stream. |
| `WaitOnAddress` is intra-process only; named kernel objects for cross-process coordination | `blueprint` pages `07`-`09`; `implementation` pages `08`-`13` | `ADR-0025`, `ADR-0026`, `ADR-0031`, `MPRR-REQ-105` | current timing and trigger scripts plus future operator-control work | Direct fit. Same-process waiting can stay lightweight; any later cross-process control must use events or semaphores. |
| Continuous byte rings with logical time windows above them | `blueprint` pages `01`, `10`, `18`, `19`; `implementation` pages `09`, `18`, `19` | `ADR-0031`, `MPRR-REQ-106`, `MPRR-REQ-107` | future block-descriptor layer beneath current export and replay surfaces | Direct fit. The ring-buffer layer should rotate logical block descriptors instead of chopping memory into three fixed segments. |
| Control mappings, cache-line padding, and telemetry counters | `blueprint` pages `13`, `15`-`20`; `implementation` pages `07`, `16`-`19` | `ADR-0024`, `ADR-0028`, `ADR-0031`, `MPRR-REQ-110`-`MPRR-REQ-113` | `scripts/runReviewCaptureDualPacketOptimizationTelemetry.js`, `vm-live-progress-state.json` lineage | Direct fit. The new ring-buffer layer should retain its own counters and still feed the current optimization and progress surfaces. |
| Journaled persistence with completion markers and corruption checks | `blueprint` pages `18`-`20`; `implementation` pages `18`-`20` | `ADR-0031`, `MPRR-REQ-112`, `MPRR-REQ-113`, `ADR-0029` | future block journal and spool artifacts, plus current post-seal consolidator | Direct fit with new lower-layer artifacts. The block spool and journals should be private substrate artifacts beneath the current export boundary. |
| Event-driven persistence tied to operator or automation behavior | PDFs support variable-sized rings and timing, but the current-plus-next block rule is repo-specific | `ADR-0031`, `MPRR-REQ-107`-`MPRR-REQ-109` | `scripts/recordWindowsHostOperatorEvents.ps1`, `scripts/startVmAttemptOperatorEventRecorder.js`, `scripts/stopVmAttemptOperatorEventRecorder.js` | Repo-specific layer above the raw ring. The PDFs do not define these semantics, so `mprr` must govern them explicitly. |
| Export and replay continue to use the current dual-packet contract in the first slice | Indirect support from layered design; not a PDF-level mandate | `ADR-0021`, `ADR-0023`, `ADR-0029`, `ADR-0030`, `ADR-0031`, `MPRR-REQ-114` | `short.tdms`, `long.tdms`, `dual-packet-manifest.json`, current consolidator and gate runners | Direct fit. The ring-buffer work is a new substrate, not a justification to reopen the public packet or artifact contracts. |
| Later inter-process attach or stronger producer/consumer topologies | `blueprint` pages `07`-`09`, `17`-`20`; `implementation` pages `11`-`20` | current package defers this beyond the first slice | future timing, trigger, and control-plane expansions only if evidence demands it | Deferred fit. Treat as later escalation, not a first-slice requirement. |

## What The PDFs Do Not Decide For `mprr`

These questions still belong to repo governance rather than the PDF blueprint:

- the current-plus-next persistence rule for operator or automation events
- warm-up behavior before all three logical blocks exist
- overlap and coalescing rules for multiple event windows
- how block spool artifacts map into the current dual-packet export and
  fail-closed gate
- whether future packet or manifest contracts above the substrate ever need one
  versioned successor ADR
