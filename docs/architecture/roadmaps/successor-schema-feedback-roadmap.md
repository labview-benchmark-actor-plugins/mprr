# Successor Schema Feedback Roadmap

## Scope

This roadmap covers the successor feedback substrate defined by:

- `MPRR-REQ-155`
- `MPRR-REQ-156`
- `MPRR-REQ-157`
- `MPRR-REQ-158`
- `MPRR-REQ-159`
- `MPRR-REQ-160`

It is anchored to:

- `docs/architecture/adr/ADR-0021-dual-packet-stream-tdms-timing-trigger-and-post-seal-consolidation.md`
- `docs/architecture/adr/ADR-0031-windows-first-zero-copy-rolling-block-substrate-beneath-dual-packet-path.md`
- `docs/architecture/adr/ADR-0032-windows-zero-copy-packet-harness-cli-boundary.md`
- `docs/architecture/adr/ADR-0041-successor-schema-paired-sealed-segments-and-deterministic-agent-feedback.md`

## Outcome

The first successor slice should not build the dashboard UI yet. It should
build the substrate that makes deterministic, sealed-only agent feedback
possible within one `10-second` publication target while preserving screenshot
fallback proof.

The outcome of this roadmap is one successor experimental-mode boundary that
can:

- retain paired sealed successor short and long segments under one shared
  segment identity
- reconstruct one byte-equivalent image from long-packet payload at a specific
  packet timestamp
- let an agent consume sealed packet-derived feedback instead of depending
  primarily on screenshots
- preserve screenshot fallback proof once per sealed segment
- retain benchmark overlays at `1 Hz` from the Windows host and governed active
  capture volume without elevating those overlays into replay authority

## Delivery Order

1. `feature/successor-schema-contract-and-migration-boundary`
   Status:
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-155`
   Goal:
   Freeze the successor schema boundary, explicit-opt-in experimental-mode
   activation rule, and the split between authoritative core and diagnostic
   overlays.
   Exit criteria:
   The governed package defines successor experimental mode without mutating
   governed transport schema `1.0`, and the ADR, SRS, RTM, and test plan agree
   on the new packet-family and migration boundary.
   Current retained slice:
   `profiles/review-capture/successor-feedback.experimental.profile.json`,
   `scripts/loadSuccessorFeedbackSchemaProfile.js`,
   `scripts/runReviewCaptureSuccessorSchemaContract.js`,
   `tests/unit/loadSuccessorFeedbackSchemaProfileScript.test.ts`, and
   `tests/unit/runReviewCaptureSuccessorSchemaContractScript.test.ts` now
   retain the explicit opt-in successor activation rule, the authoritative-core
   versus diagnostic-overlay split, and the migration boundary that keeps
   governed transport schema `1.0` frozen.

2. `feature/successor-schema-paired-sealed-segment-contract`
   Status:
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-156`
   Goal:
   Define one paired sealed publication unit for successor short and long
   segments with one shared segment identity, `10-second` target duration, and
   packet-timestamp-first lookup.
   Exit criteria:
   The retained contract explains how short and long successor artifacts are
   published, located, and consumed as one unit, and the first sealed-only
   reader path can resolve a timepoint to the correct paired segment.
   Current retained slice:
   `profiles/review-capture/successor-feedback.paired-sealed-segment.profile.json`,
   `scripts/loadSuccessorFeedbackPairedSealedSegmentProfile.js`,
   `scripts/runReviewCaptureSuccessorPairedSealedSegmentContract.js`,
   `tests/unit/loadSuccessorFeedbackPairedSealedSegmentProfileScript.test.ts`,
   and
   `tests/unit/runReviewCaptureSuccessorPairedSealedSegmentContractScript.test.ts`
   now retain the shared `segmentId` boundary, the sealed-only `10-second`
   publication target, and the packet-timestamp-first lookup contract with
   frame ordinal plus segment offset as secondary indexes.

3. `feature/successor-schema-short-long-sync-packet-contract`
   Status:
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-157`
   Goal:
   Freeze the successor packet-family structures for frame-start payload,
   frame-end event summary plus payload, long-packet header payload-size,
   long-packet synchronization-pattern placement, and packet-derived image
   reconstruction.
   Exit criteria:
   The governed contract defines:
   - frame-start payload capability
   - frame-end header summary plus payload event detail
   - authoritative long-packet header payload-size field
   - in-band synchronization-pattern placement
   - byte-equivalent image reconstruction from long-packet payload
   Current retained slice:
   `profiles/review-capture/successor-feedback.packet-families.profile.json`,
   `scripts/loadSuccessorFeedbackPacketFamiliesProfile.js`,
   `scripts/runReviewCaptureSuccessorPacketFamiliesContract.js`,
   `tests/unit/loadSuccessorFeedbackPacketFamiliesProfileScript.test.ts`, and
   `tests/unit/runReviewCaptureSuccessorPacketFamiliesContractScript.test.ts`
   now retain the frame-start general payload capability, frame-end summary
   plus payload detail, long-packet header `payloadByteCount`, byte-equivalent
   image reconstruction boundary, and the in-band synchronization-pattern
   placement across the short and long streams.

4. `feature/successor-schema-benchmark-overlay-and-retention`
   Status:
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-158`
   Goal:
   Add the first benchmark overlay contract and the continuous-measurement
   retention rules for time-based segmentation plus storage-budget-based
   eviction.
   Exit criteria:
   The successor package retains one `1 Hz` benchmark overlay contract,
   explicit `fresh` versus `carried-forward` semantics, Windows-host plus
   governed active capture-volume authority, and one explicit storage-budget
   retention rule.
   Current retained slice:
   `profiles/review-capture/successor-feedback.benchmark-overlay-retention.profile.json`,
   `scripts/loadSuccessorFeedbackBenchmarkOverlayRetentionProfile.js`,
   `scripts/runReviewCaptureSuccessorBenchmarkOverlayRetentionContract.js`,
   `tests/unit/loadSuccessorFeedbackBenchmarkOverlayRetentionProfileScript.test.ts`,
   and
   `tests/unit/runReviewCaptureSuccessorBenchmarkOverlayRetentionContractScript.test.ts`
   now retain the first `1 Hz` benchmark overlay contract, authority limited
   to Windows-host CPU and RAM plus the governed active capture-volume,
   explicit `fresh` versus `carried-forward` semantics, and the continuous
   measurement retention rule of time-based segmentation plus
   storage-budget-based eviction.

5. `feature/successor-schema-sealed-publication-handshake`
   Status:
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-159`
   Goal:
   Implement the first 4-phase writer or reader handshake for sealed segment
   publication and read authority.
   Exit criteria:
   The writer publishes only sealed readable paired segments, and the reader
   consumes only published-readable paired segments with retained acknowledgement
   or read-position evidence.
   Current retained slice:
   `profiles/review-capture/successor-feedback.sealed-publication-handshake.profile.json`,
   `scripts/loadSuccessorFeedbackSealedPublicationHandshakeProfile.js`,
   `scripts/runReviewCaptureSuccessorSealedPublicationHandshakeContract.js`,
   `tests/unit/loadSuccessorFeedbackSealedPublicationHandshakeProfileScript.test.ts`,
   and
   `tests/unit/runReviewCaptureSuccessorSealedPublicationHandshakeContractScript.test.ts`
   now retain the governed separation between the in-band
   synchronization-pattern packet family and sealed publication authority, plus
   the first `4-phase` writer-or-reader handshake for published-readable
   paired segments and retained acknowledgement or read-position evidence.

6. `feature/successor-schema-agent-feedback-reader-proof`
   Status:
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-160`
   Goal:
   Prove the deterministic sealed-only agent-feedback path end to end.
   Exit criteria:
   One governed proof surface shows that an agent can:
   - resolve a point in time by packet timestamp
   - reconstruct a byte-equivalent image from long-packet payload
   - cross-check that image against the screenshot fallback proof for the same
     sealed segment
   - stay within the governed `10-second` sealed feedback target for this
     machine's characterized capability
   Current retained slice:
   `profiles/review-capture/successor-feedback.agent-feedback-reader-proof.profile.json`,
   `scripts/loadSuccessorFeedbackAgentFeedbackReaderProofProfile.js`,
   `scripts/runReviewCaptureSuccessorAgentFeedbackReaderProof.js`,
   `tests/unit/loadSuccessorFeedbackAgentFeedbackReaderProofProfileScript.test.ts`,
   and
   `tests/unit/runReviewCaptureSuccessorAgentFeedbackReaderProofScript.test.ts`
   now retain one governed proof surface that resolves packet timestamp to one
   published-readable paired segment, reconstructs one byte-equivalent
   packet-derived image from long-packet payload, cross-checks it against one
   same-segment screenshot fallback proof, and proves the path remains within
   the governed `10-second` sealed feedback target.

## Notes

- This roadmap is intentionally substrate-first. The future dashboard is a
  planned consumer, not part of this first implementation package.
- This roadmap does not reopen governed transport schema `1.0`; it introduces
  one successor experimental-mode path beside it.
- The synchronization-pattern remains a real governed packet family, but it is
  intentionally kept in-band in the first slice instead of creating a separate
  third TDMS artifact too early.
- If later characterization proves the machine can safely support live tailing
  without damaging capture capability, that should be governed as a follow-on
  roadmap, not folded into this first sealed-only package.
- The next proposed package after this completed roadmap is
  `docs/architecture/roadmaps/successor-runtime-implementation-roadmap.md`,
  which turns the sealed-proof substrate into one actual successor runtime on
  the governed self-test surface before any dashboard or real fixture-lane
  adoption is considered.
