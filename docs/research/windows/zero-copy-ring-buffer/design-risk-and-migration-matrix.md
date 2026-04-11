# Design Risk And Migration Matrix

This matrix records how the Windows zero-copy research package fits the current
`mprr` architecture and where later governed changes may still be required.

Fit classes:

- `direct-fit`: can sit beneath the current dual-packet path without reopening
  governed public contracts
- `direct-fit-with-new-substrate-artifacts`: fits beneath the current path but
  needs new lower-layer journals, spool files, or telemetry receipts
- `deferred-governed-change`: valid later, but not for the first slice
- `conflict-until-successor-adr`: cannot be adopted in the first slice without
  reopening a governed boundary

| Design area | Fit class | Current governed anchor | Migration impact | Risk |
| --- | --- | --- | --- | --- |
| Windows pagefile-backed sections and placeholder double mapping beneath the current writers | `direct-fit` | `ADR-0031`, `MPRR-REQ-104` | Add one new lower-layer memory substrate under the current live-capture path. Do not change `short.tdms` or `long.tdms` contracts in the first slice. | Medium |
| One intra-process `SPSC` producer and one persistence consumer per retained packet stream | `direct-fit` | `ADR-0031`, `MPRR-REQ-105` | Keep topology narrow in the first slice. This limits churn while proving block rollover, pinning, and persistence semantics. | Low |
| Logical three-block time model over continuous byte rings | `direct-fit-with-new-substrate-artifacts` | `ADR-0031`, `MPRR-REQ-106`, `MPRR-REQ-107` | Add block descriptors, block journal entries, and persisted-range indexes beneath the current export boundary. | Medium |
| Event-window classifier that turns raw input into persistence intents | `direct-fit-with-new-substrate-artifacts` | `ADR-0031`, `MPRR-REQ-107`-`MPRR-REQ-109` | Reuse the current input primitives and add one repo-governed classifier above them. The PDFs do not provide this policy layer. | Medium |
| Background block spool plus journaled crash classification | `direct-fit-with-new-substrate-artifacts` | `ADR-0031`, `MPRR-REQ-111`-`MPRR-REQ-113` | Introduce block journals, event-window journals, and staged block files beneath the current post-seal consolidation path. | Medium |
| Dual-packet export continues as the first public proof surface | `direct-fit` | `ADR-0021`, `ADR-0023`, `ADR-0029`, `ADR-0030`, `MPRR-REQ-114` | Keep the current export and gate stable while the substrate changes underneath. | Low |
| Named kernel objects for later inter-process control | `deferred-governed-change` | `ADR-0025`, `ADR-0026`, `ADR-0031` | Valid later if the timing authority, trigger coordinator, or operator control moves across process boundaries. Not required for the first slice. | Medium |
| `MPSC` reserve/publish or `MPMC` fixed-slot queues | `deferred-governed-change` | `MPRR-REQ-105` currently rejects them for the first slice | Requires fresh retained evidence and likely one new ADR before adoption. | High |
| `VirtualLock`, large pages, or privilege-heavy tuning | `deferred-governed-change` | research package plus future optimization evidence only | Keep out of the first slice unless retained measurements prove a real page-fault or residency problem. | Medium |
| Any change to the frozen governed transport schema `1.0` or current dual-packet public artifact contracts | `conflict-until-successor-adr` | `ADR-0001`, `ADR-0021`, `ADR-0023`, `MPRR-REQ-114` | Requires one explicit successor ADR and versioned migration boundary. The ring-buffer roadmap does not authorize smuggling that change into the substrate work. | High |

## Immediate Migration Boundary

The safe first-slice migration line is:

1. add a Windows-first bounded-memory ring substrate beneath the current
   dual-packet live-capture and export path
2. add block journals, event-window journals, and staged block spool files as
   new lower-layer artifacts
3. keep the current governed short-packet, long-packet, manifest, and
   fail-closed gate contracts unchanged

If the implementation ever needs to reopen packet headers, TDMS artifact
contracts, or the post-seal public proof surface, stop and create one separate
successor ADR first.
