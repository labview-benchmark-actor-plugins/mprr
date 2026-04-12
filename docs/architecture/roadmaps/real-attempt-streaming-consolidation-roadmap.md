# Real-Attempt Streaming Consolidation Roadmap

## Scope

This roadmap covers the portability follow-on defined by:

- `MPRR-REQ-140`
- `MPRR-REQ-141`
- `MPRR-REQ-142`
- `MPRR-REQ-143`

It is anchored to:

- `docs/architecture/adr/ADR-0029-dual-packet-post-seal-consolidation-artifact-and-verification-contract.md`
- `docs/architecture/adr/ADR-0037-real-attempt-raw-dual-packet-export-integration-for-replay-capable-capture-lanes.md`
- `docs/architecture/adr/ADR-0038-real-attempt-streaming-post-seal-consolidation-for-portable-replay.md`

## Outcome

Real capture attempts should keep the raw replay family as the minimum replay
boundary, but they should also gain one streaming-safe path to
`consolidated.tdms` that is suitable for large real-attempt `long.tdms`
artifacts.

This roadmap is specifically about portability after the raw replay boundary is
already retained. It does not reopen packet schema `1.0`, and it does not
replace `short.tdms` or `long.tdms` as the primary retained evidence.

## Delivery Order

1. `feature/real-attempt-streaming-consolidation-contract`
   Requirements:
   `MPRR-REQ-140`
   Goal:
   Freeze the real-attempt streaming consolidation contract, retained artifact
   family, and bounded-memory evidence requirements.
   Exit criteria:
   The governed package defines one real-attempt portability boundary that
   preserves raw replay and emits `consolidated.tdms` only through a
   streaming-safe path.
   Current retained slice:
   Not yet implemented. `ADR-0038` and the new requirements define the target
   boundary.

2. `feature/real-attempt-sequential-dual-packet-reader`
   Requirements:
   `MPRR-REQ-141`
   Goal:
   Add one sequential or otherwise bounded-memory packet verification path that
   can validate large `long.tdms` inputs without loading the full stream into
   memory.
   Exit criteria:
   The transport layer retains one reader or verifier surface suitable for
   large real-attempt post-seal work, including peak working-set and failure-
   stage evidence.
   Current retained slice:
   Implemented in
   `tools/review-capture-real-attempt-sequential-dual-packet-reader/Program.cs`,
   `tools/review-capture-transport-core/DualPacketTransport.cs`, and
   `tests/unit/reviewCaptureSequentialDualPacketReaderDotnet.test.ts`. The
   current consolidator still depends on the in-memory
   `DualPacketStreamReader`, so the next branch must rewire consolidation onto
   the new bounded-memory verification path.

3. `feature/real-attempt-streaming-consolidator-runtime`
   Requirements:
   `MPRR-REQ-140`, `MPRR-REQ-141`
   Goal:
   Emit `consolidated.tdms`, consolidation receipt, and verification receipt
   for real attempts through the bounded-memory path.
   Exit criteria:
   One streaming-safe real-attempt consolidator can consume the raw replay
   family and retain portable replay artifacts plus bounded-memory telemetry.
   Current retained slice:
   Implemented in
   `tools/review-capture-dual-packet-consolidator/Program.cs`,
   `scripts/runReviewCaptureRealAttemptStreamingConsolidation.js`, and
   `tests/unit/runReviewCaptureRealAttemptStreamingConsolidationScript.test.ts`.
   The consolidator now streams `short.tdms` and `long.tdms` into
   `consolidated.tdms`, retains sequential-bounded-memory verification
   telemetry, and preserves the raw replay family under the same real-attempt
   root. The next branch is stop-lane integration.

4. `feature/real-attempt-stop-lane-consolidation-integration`
   Requirements:
   `MPRR-REQ-142`, `MPRR-REQ-143`
   Goal:
   Integrate streaming consolidation into the Windows-host stop lane, VM guest
   stop lane, and ready-from-zero supporting-runtime cleanup while preserving
   the raw replay family as the minimum replay boundary.
   Exit criteria:
   The stop and cleanup receipts retain consolidation outcome and artifact
   paths, and the visible post-stop progress surface reports real-attempt
   post-seal consolidation phase, progress, and ETA honestly.
   Current retained slice:
   Implemented in
   `scripts/runWindowsHostCaptureProcedureLane.js`,
   `scripts/runVirtualBoxVmGuestCaptureProcedureLane.js`,
   `scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`,
   `scripts/runReviewCaptureRealAttemptStreamingConsolidation.js`,
   `tests/unit/runWindowsHostCaptureProcedureLaneScript.test.ts`,
   `tests/unit/runVirtualBoxVmGuestCaptureProcedureLaneScript.test.ts`, and
   `tests/unit/runVirtualBoxVmGuestReadyFromZeroStopSealVisibilityScript.test.ts`.
   The real stop and cleanup receipts now retain explicit portability outcome
   and artifact paths, raw replay remains the authority floor, deferred
   portability is explicit instead of silent, and the visible progress surface
   publishes the real-attempt `post-seal-consolidation` phase honestly.

5. `feature/real-attempt-streaming-consolidation-proof`
   Requirements:
   `TEST-UNIT-102` through `TEST-UNIT-104`
   Goal:
   Prove the bounded-memory reader, the streaming consolidator, and the stop-
   lane integration end to end.
   Exit criteria:
   The retained proof package explains whether portable replay was
   authoritative, non-authoritative, failed, or deferred while preserving the
   raw replay boundary.
   Current retained slice:
   Implemented in
   `scripts/runReviewCaptureRealAttemptStreamingConsolidationProof.js`,
   `tests/unit/runReviewCaptureRealAttemptStreamingConsolidationProofScript.test.ts`,
   and the package command
   `fixture:vihs:proof:real-attempt-streaming-consolidation`. The retained
   proof receipt now packages the raw replay boundary, portable replay outcome,
   and ready-from-zero visibility evidence into one governed portability proof
   surface without reopening the lower-layer contracts.

## Notes

- `ADR-0037` remains the correction that made real attempts replay-capable. The
  raw replay family is already sufficient to avoid “nothing to replay.”
- This roadmap adds a portable replay layer on top of that raw evidence, not a
  substitute for it.
- The stop-lane integration should classify deferred portability explicitly
  rather than silently omitting post-seal consolidation work.
