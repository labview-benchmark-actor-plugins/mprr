# Successor Runtime Implementation Roadmap

## Scope

This roadmap covers the first actual successor runtime package defined by:

- `MPRR-REQ-161`
- `MPRR-REQ-162`
- `MPRR-REQ-163`
- `MPRR-REQ-164`
- `MPRR-REQ-165`
- `MPRR-REQ-166`

It is anchored to:

- `docs/architecture/adr/ADR-0021-dual-packet-stream-tdms-timing-trigger-and-post-seal-consolidation.md`
- `docs/architecture/adr/ADR-0031-windows-first-zero-copy-rolling-block-substrate-beneath-dual-packet-path.md`
- `docs/architecture/adr/ADR-0032-windows-zero-copy-packet-harness-cli-boundary.md`
- `docs/architecture/adr/ADR-0041-successor-schema-paired-sealed-segments-and-deterministic-agent-feedback.md`
- `docs/architecture/adr/ADR-0042-successor-runtime-implementation-beneath-sealed-proof-substrate.md`

## Outcome

This roadmap should not build the future dashboard UI. It should build one
actual successor runtime on the governed self-test surface so the repo can emit
real successor artifacts, publish them as readable paired sealed segments, let
one reader consume them deterministically, and characterize real sealed
feedback lag on this machine.

The outcome of this roadmap is one successor experimental-mode self-test
runtime that can:

- emit real successor short, long, and synchronization-pattern artifacts
- publish them under one paired sealed `segmentId` with a `10-second` target
- retain actual benchmark overlays and storage-budget eviction evidence
- retain published-readable receipts plus reader acknowledgement or
  read-position receipts
- resolve packet timestamp to one real packet-derived image on emitted
  successor artifacts
- fail closed if actual sealed feedback exceeds `10` seconds or contract drift
  occurs

## Delivery Order

1. `feature/successor-runtime-self-test-writer-foundation`
   Status:
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-161`
   Goal:
   Build the explicit-opt-in self-test runtime entrypoint that emits paired
   sealed successor segments without mutating governed schema `1.0` or becoming
   the default runtime.
   Exit criteria:
   The self-test runtime can emit real successor segment roots beneath one
   governed self-test surface, retain one runtime manifest, and keep governed
   transport schema `1.0` untouched and non-default.
   Current retained slice:
   `profiles/review-capture/successor-runtime.self-test-writer.profile.json`,
   `scripts/loadSuccessorRuntimeSelfTestWriterProfile.js`,
   `scripts/runReviewCaptureSuccessorRuntimeSelfTestWriter.js`,
   `tests/unit/loadSuccessorRuntimeSelfTestWriterProfileScript.test.ts`, and
   `tests/unit/runReviewCaptureSuccessorRuntimeWriterFoundationScript.test.ts`
   now retain one explicit-opt-in successor runtime self-test writer that emits
   one paired sealed successor segment root, one runtime manifest, and one
   authoritative receipt without mutating governed transport schema `1.0` or
   becoming the default runtime.

2. `feature/successor-runtime-packet-family-emission`
   Status:
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-162`
   Goal:
   Emit the real successor packet families on actual artifacts.
   Exit criteria:
   The self-test runtime emits:
   - frame-start benchmark payloads
   - frame-end header summary plus payload event detail
   - long-packet header `payloadByteCount`
   - in-band synchronization-pattern placement across the short and long
     streams
   Current retained slice:
   `scripts/runReviewCaptureSuccessorRuntimeSelfTestWriter.js`,
   `scripts/runReviewCaptureSuccessorRuntimePacketFamilyEmission.js`, and
   `tests/unit/runReviewCaptureSuccessorRuntimePacketFamilyEmissionScript.test.ts`
   now retain real frame-start benchmark payloads, frame-end header summary
   plus payload event detail, authoritative long-packet header
   `payloadByteCount`, and governed synchronization-pattern placement across
   the emitted short and long successor artifacts.

3. `feature/successor-runtime-retention-and-eviction`
   Status:
   Implemented on develop.
   Requirements:
   `MPRR-REQ-163`
   Goal:
   Apply continuous-measurement retention to real successor artifacts.
   Exit criteria:
   The runtime uses time-based segmentation plus storage-budget-based eviction,
   retains eviction receipts, and preserves explicit `fresh` versus
   `carried-forward` benchmark semantics on actual successor artifacts.
   Current retained slice:
   [runReviewCaptureSuccessorRuntimeSelfTestWriter.js](../../../../scripts/runReviewCaptureSuccessorRuntimeSelfTestWriter.js),
   [runReviewCaptureSuccessorRuntimeRetentionEviction.js](../../../../scripts/runReviewCaptureSuccessorRuntimeRetentionEviction.js),
   and
   [runReviewCaptureSuccessorRuntimeRetentionEvictionScript.test.ts](../../../../tests/unit/runReviewCaptureSuccessorRuntimeRetentionEvictionScript.test.ts)
   now retain real successor segments under one `10-second` target, evict the
   oldest sealed segment under a governed byte budget, retain explicit
   eviction receipts, and preserve `fresh` versus `carried-forward` benchmark
   state on retained short artifacts.

4. `feature/successor-runtime-handshake-and-reader-receipts`
   Status:
   Implemented on develop.
   Requirements:
   `MPRR-REQ-164`
   Goal:
   Implement the real `4-phase` publish-consume handshake on successor
   artifacts.
   Exit criteria:
   The runtime retains published-readable receipts at the writer boundary and
   reader acknowledgement or read-position receipts at the consumer boundary
   for real paired sealed segments.
   Current retained slice:
   [runReviewCaptureSuccessorRuntimeSelfTestWriter.js](../../../../scripts/runReviewCaptureSuccessorRuntimeSelfTestWriter.js),
   [runReviewCaptureSuccessorRuntimeHandshakeReaderReceipts.js](../../../../scripts/runReviewCaptureSuccessorRuntimeHandshakeReaderReceipts.js),
   and
   [runReviewCaptureSuccessorRuntimeHandshakeReaderReceiptsScript.test.ts](../../../../tests/unit/runReviewCaptureSuccessorRuntimeHandshakeReaderReceiptsScript.test.ts)
   now retain published-readable receipts for each retained segment, retain
   per-segment reader read-position evidence against the same segment ids,
   and persist the governed `4-phase` handshake manifest beneath the real
   successor self-test runtime output root.

5. `feature/successor-runtime-packet-derived-image-reader`
   Status:
   Implemented on develop.
   Requirements:
   `MPRR-REQ-165`
   Goal:
   Resolve real successor artifacts into packet-derived image feedback.
   Exit criteria:
   The reader can resolve a packet timestamp to one real published-readable
   paired segment, reconstruct a byte-equivalent image from long-packet
   payload, and cross-check it against one same-segment screenshot fallback
   proof.
   Current retained slice:
   [runReviewCaptureSuccessorRuntimeSelfTestWriter.js](../../../../scripts/runReviewCaptureSuccessorRuntimeSelfTestWriter.js),
   [runReviewCaptureSuccessorRuntimePacketDerivedImageReader.js](../../../../scripts/runReviewCaptureSuccessorRuntimePacketDerivedImageReader.js),
   and
   [runReviewCaptureSuccessorRuntimePacketDerivedImageReaderScript.test.ts](../../../../tests/unit/runReviewCaptureSuccessorRuntimePacketDerivedImageReaderScript.test.ts)
   now retain one same-segment screenshot fallback per retained successor
   segment, resolve one real packet timestamp against the retained
   published-readable long artifacts, reconstruct one byte-equivalent image
   from the real long-packet payload bytes, and retain the packet-derived
   image cross-check proof beside the self-test runtime artifacts.

6. `feature/successor-runtime-self-test-proof`
   Status:
   Implemented on develop.
   Requirements:
   `MPRR-REQ-166`
   Goal:
   Retain the machine-characterized runtime proof.
   Exit criteria:
   One governed self-test proof shows the actual successor runtime stays within
   the `10-second` sealed feedback target on this machine, and the proof fails
   closed if lag exceeds that budget or if runtime emission drifts from the
   contract frozen by `ADR-0041`.
   Current retained slice:
   [profiles/review-capture/successor-runtime.self-test-proof.profile.json](../../../../profiles/review-capture/successor-runtime.self-test-proof.profile.json),
   [scripts/loadSuccessorRuntimeSelfTestProofProfile.js](../../../../scripts/loadSuccessorRuntimeSelfTestProofProfile.js),
   [scripts/runReviewCaptureSuccessorRuntimeSelfTestProof.js](../../../../scripts/runReviewCaptureSuccessorRuntimeSelfTestProof.js),
   and
   [tests/unit/runReviewCaptureSuccessorRuntimeSelfTestProofScript.test.ts](../../../../tests/unit/runReviewCaptureSuccessorRuntimeSelfTestProofScript.test.ts)
   now retain one governed machine-characterization proof that computes actual
   sealed feedback lag from the retained published-readable receipt to the
   packet-derived image proof on the same real successor self-test artifacts,
   rejects runtime contract drift on retained outputs, and fails closed above
   the governed `10-second` budget.

## Notes

- This roadmap intentionally starts on the governed self-test surface rather
  than the real `vi-history-suite` fixture lane.
- This roadmap is the bridge between the completed successor proof substrate
  and any future dashboard or live-tail consumer work.
- The future dashboard remains a planned consumer and is not part of this
  runtime package.
- Any downstream fixture-lane adoption should be governed only after this
  runtime roadmap is implemented and proven on the self-test surface.
