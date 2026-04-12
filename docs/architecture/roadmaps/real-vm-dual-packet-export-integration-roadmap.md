# Real VM Dual-Packet Export Integration Roadmap

## Scope

This roadmap covers the replay-boundary correction defined by:

- `MPRR-REQ-137`
- `MPRR-REQ-138`
- `MPRR-REQ-139`

It is anchored to:

- `docs/architecture/adr/ADR-0023-dual-packet-stream-raw-artifact-manifest-and-correlation-contract.md`
- `docs/architecture/adr/ADR-0037-real-attempt-raw-dual-packet-export-integration-for-replay-capable-capture-lanes.md`

## Outcome

Real Windows-host capture attempts, real VM guest capture attempts, and real
zero-lineage supporting-runtime cleanup should no longer stop at screen evidence
plus operator-event transport alone. After both sealed source receipts exist,
`mprr` should export the governed raw replay family under the same attempt root:

- `short.tdms`
- `long.tdms`
- `dual-packet-manifest.json`
- `dual-packet-correlation-receipt.json`
- `short-packet-analysis-summary.json`
- `real-attempt-dual-packet-export-receipt.json`

This slice intentionally stops at the raw export family. It does not yet promise
`consolidated.tdms`.

## Delivery Order

1. `feature/real-vm-dual-packet-export-contract`
   Requirements:
   `MPRR-REQ-137`
   Goal:
   Freeze the real-attempt raw export contract, wrapper command, and retained
   artifact family.
   Exit criteria:
   One governed wrapper can consume sealed review-capture plus operator-event
   final receipts and retain the raw dual-packet export family under the same
   attempt root.
   Current retained slice:
   `scripts/runReviewCaptureRealAttemptDualPacketExport.js`,
   `tools/review-capture-real-attempt-dual-packet-exporter/Program.cs`, and
   `tests/unit/runReviewCaptureRealAttemptDualPacketExportScript.test.ts` now
   retain the raw export family and prove the contract on one small real-
   attempt-like fixture.

2. `feature/real-vm-dual-packet-export-procedure-integration`
   Requirements:
   `MPRR-REQ-139`
   Goal:
   Integrate the exporter into real Windows-host stop, real VM guest stop, and
   real zero-lineage supporting-runtime cleanup.
   Exit criteria:
   The affected stop and cleanup receipts retain export paths and classify
   export outcome, and the ready-from-zero lane fails closed when
   otherwise-authoritative supporting-runtime cleanup cannot retain one
   authoritative raw export boundary.
   Current retained slice:
   `scripts/runWindowsHostCaptureProcedureLane.js`,
   `scripts/runVirtualBoxVmGuestCaptureProcedureLane.js`,
   `scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`,
   `tests/unit/runWindowsHostCaptureProcedureLaneScript.test.ts`,
   `tests/unit/runVirtualBoxVmGuestCaptureProcedureLaneScript.test.ts`, and
   `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`
   now wire the export receipt into stop and cleanup authority handling.

3. `feature/real-vm-dual-packet-export-proof`
   Requirements:
   `MPRR-REQ-138`
   Goal:
   Prove the export bridges actual sealed frame payload bytes and actual
   operator-event transport packets without reopening transport schema `1.0`.
   Exit criteria:
   The retained proof package explains why the raw export is authoritative or
   non-authoritative and shows that the long stream is emitted through a
   streaming-safe path that does not require `consolidated.tdms`.
   Current retained slice:
   The exporter now writes the raw family from actual sealed frame payloads and
   actual operator-event transport packets, and the docs package explicitly
   governs the deferred `consolidated.tdms` decision.

## Notes

- This roadmap complements the existing dual-packet self-test and zero-copy
  roadmaps; it does not replace them.
- The correction is about real-attempt replay capability, not about reopening
  the frozen packet schema or replacing the current self-test proof set.
- `consolidated.tdms` remains a later streaming-safe follow-on, not part of
  this raw export integration slice.
