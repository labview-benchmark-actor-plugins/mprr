# Successor Runtime Fixture Adoption Roadmap

## Scope

This roadmap covers the first downstream adoption package after the completed
successor self-test runtime package defined by:

- `MPRR-REQ-167`
- `MPRR-REQ-168`
- `MPRR-REQ-169`
- `MPRR-REQ-170`
- `MPRR-REQ-171`

It is anchored to:

- `docs/architecture/adr/ADR-0041-successor-schema-paired-sealed-segments-and-deterministic-agent-feedback.md`
- `docs/architecture/adr/ADR-0042-successor-runtime-implementation-beneath-sealed-proof-substrate.md`
- `docs/architecture/adr/ADR-0043-successor-runtime-shadow-adoption-on-real-vm-fixture-lane.md`

## Outcome

This roadmap should not build the future dashboard UI and should not replace
the current governed capture authority floor.

It should adopt the proven successor runtime into one explicit-opt-in shadow
path on the public `virtualbox-vm-guest-ready-from-zero` lane so a real live
fixture attempt can retain successor paired sealed segments for agent feedback
under the same attempt root while the current governed transport `1.0`, raw
replay family, and stop-path authority remain authoritative.

The outcome of this roadmap is one downstream real-VM shadow-adoption package
that can:

- retain one machine-readable successor shadow boundary on real attempts
- emit paired sealed successor short and long shadow segments under the real
  attempt root with the same `10-second` target
- resolve real fixture timestamps to packet-derived successor images on those
  real shadow artifacts
- retain screenshot fallback cross-check on the same real shadow segments
- classify successor shadow outcome honestly without replacing the current
  governed authority floor
- retain one downstream fixture adoption proof before dashboard work is allowed

## Delivery Order

1. `feature/successor-fixture-shadow-contract-and-attempt-root`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-167`
   Goal:
   Freeze the explicit-opt-in shadow boundary for the real VM fixture lane.
   Exit criteria:
   The public `virtualbox-vm-guest-ready-from-zero` lane retains one successor
   shadow contract beneath the real attempt root, and that contract keeps the
   current governed capture plus raw replay family as the authority floor.
   Implemented in:
   `profiles/review-capture/successor-fixture-shadow.contract.profile.json`,
   `scripts/loadSuccessorFixtureShadowContractProfile.js`,
   `scripts/vmSuccessorShadowState.js`, and
   `scripts/runReviewCaptureSuccessorFixtureShadowContract.js`.

2. `feature/successor-fixture-shadow-segment-emission`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-168`
   Goal:
   Emit real successor shadow paired sealed segments beneath the real fixture
   attempt root.
   Exit criteria:
   After `capture-live`, the real VM lane emits successor shadow paired sealed
   segments with shared `segmentId`, published-readable receipts, governed
   `10-second` target duration, and same-segment screenshot fallback proof.
   Implemented in:
   `profiles/review-capture/successor-fixture-shadow.segment-emission.profile.json`,
   `scripts/runReviewCaptureSuccessorFixtureShadowSegmentEmission.js`, and
   `scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`.

3. `feature/successor-fixture-shadow-agent-feedback-reader`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-169`
   Goal:
   Resolve real fixture artifacts into shadow packet-derived feedback.
   Exit criteria:
   One real fixture packet timestamp resolves to one published-readable shadow
   segment, reconstructs one byte-equivalent packet-derived image from
   long-packet payload, cross-checks it against one same-segment screenshot
   fallback, and classifies the result as advisory agent feedback.
   Implemented in:
   `profiles/review-capture/successor-fixture-shadow.agent-feedback-reader.profile.json`,
   `scripts/loadSuccessorFixtureShadowAgentFeedbackReaderProfile.js`,
   `scripts/runReviewCaptureSuccessorFixtureShadowAgentFeedbackReader.js`, and
   `scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`.

4. `feature/successor-fixture-shadow-authority-floor-and-gate`
   Status:
   Implemented.
   Requirements:
   `MPRR-REQ-170`
   Goal:
   Preserve the current capture authority floor while governing the shadow path.
   Exit criteria:
   The real VM lane never promotes successor shadow feedback above the current
   governed authority floor in this slice, and shadow lag or drift failures are
   retained as non-authoritative shadow outcomes instead of silently replacing
   or poisoning the current capture authority.
   Implemented in:
   `profiles/review-capture/successor-fixture-shadow.authority-floor.profile.json`,
   `scripts/loadSuccessorFixtureShadowAuthorityFloorProfile.js`,
   `scripts/runReviewCaptureSuccessorFixtureShadowAuthorityFloorGate.js`, and
   `scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`.

5. `feature/successor-fixture-shadow-adoption-proof`
   Status:
   In progress.
   Requirements:
   `MPRR-REQ-171`
   Goal:
   Retain one downstream fixture adoption proof before dashboard work begins.
   Exit criteria:
   One governed proof shows one real `virtualbox-vm-guest-ready-from-zero`
   attempt emitted successor shadow artifacts, stayed within the governed
   `10-second` sealed feedback target, preserved the screenshot fallback
   cross-check, and retained explicit shadow authority classification beside
   the current governed capture floor.
   Current state:
   The retained proof surface exists at
   `scripts/runReviewCaptureSuccessorFixtureShadowAdoptionProof.js` and the
   proof command exists at
   `npm run fixture:vihs:proof:real-vm-successor-shadow-adoption`, but this
   branch is not implemented until one fresh real
   `virtualbox-vm-guest-ready-from-zero` attempt retains authoritative shadow
   evidence and the proof receipt classifies that attempt as authoritative.

## Notes

- This roadmap intentionally adopts the successor runtime into one downstream
  fixture lane only as a shadow path.
- The current governed transport `1.0`, raw replay family, and stop-path
  authority remain the required capture floor in this package.
- The future dashboard remains downstream of this roadmap and should not drive
  the first real fixture adoption boundary.
