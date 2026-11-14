# MPRR Self-Test Surface Roadmap

## Scope

This roadmap covers the repo-owned self-test capability defined by:

- `MPRR-REQ-078`
- `MPRR-REQ-079`
- `MPRR-REQ-080`
- `MPRR-REQ-081`
- `MPRR-REQ-082`
- `MPRR-REQ-083`

It is anchored to
`docs/architecture/adr/ADR-0020-mprr-owned-self-test-fiducial-stopwatch-and-ground-truth-ledger.md`
and the planned proof surface in `docs/testing/test-plan.md`.

## Outcome

`mprr` should have one fast, controlled lower-layer proving surface that it
owns directly. That surface should let the repo characterize TDMS short-packet
timing, image-derived timing, reader projection, jitter, and writer/reader
resilience without waiting on long fixture procedures, while still keeping the
real `vi-history-suite` fixture lane as the downstream gate. That lower-layer
gate should fail closed when the governed self-test evidence is missing, stale,
or non-authoritative.

## Delivery Order

1. `feature/mprr-self-test-surface`
   Requirements:
   `MPRR-REQ-078`
   Goal:
   Add one repo-owned fiducial and stopwatch screen plus controlled click
   targets, labels, and triggers.
   Exit criteria:
   `mprr` owns one deterministic rendered self-test surface that is no longer
   borrowed from the `vi-history-suite` fixture lane.

2. `feature/mprr-self-test-ground-truth-ledger`
   Requirements:
   `MPRR-REQ-079`
   Goal:
   Add one machine-readable ground-truth ledger for the rendered timing and
   event schedule.
   Exit criteria:
   The self-test surface retains authoritative non-image timing and event facts
   that can be compared against image extraction and transport results.

3. `feature/mprr-self-test-transport-conformance`
   Requirements:
   `MPRR-REQ-080`
   Goal:
   Add one conformance harness that compares the ground-truth ledger,
   image-derived timing, TDMS short-packet timing slots, and reader projection.
   Exit criteria:
   The self-test retains jitter and skew metrics that directly characterize the
   writer and reader stack.

4. `feature/mprr-self-test-stress-profiles`
   Requirements:
   `MPRR-REQ-081`
   Goal:
   Add short-run, burst, soak, and resource-pressure profiles for the self-test
   lane.
   Exit criteria:
   The lower-layer transport stack can be exercised and optimized on one fast,
   governed surface without long operator procedures.

5. `feature/mprr-self-test-fail-closed-gate`
   Requirements:
   `MPRR-REQ-083`
   Goal:
   Turn the self-test surface into one fail-closed lower-layer gate that blocks
   downstream promotion when the governed self-test proof is missing, stale, or
   non-authoritative.
   Exit criteria:
   The repo does not spend downstream operator or fixture time when the
   lower-layer self-test evidence has not passed authoritatively.

6. `feature/mprr-self-test-vihs-fixture-gate`
   Requirements:
   `MPRR-REQ-082`
   Goal:
   Bind the self-test surface into the wider program as the lower-layer gate
   while preserving the real `vi-history-suite` fixture lane as the downstream
   real-procedure gate.
   Exit criteria:
   The repo can iterate quickly on the self-test surface without confusing that
   gate for the real fixture proof.

## Notes

- This roadmap is intentionally ordered from rendered surface to ground truth
  to conformance to stress profiles to fail-closed gating to fixture-gate
  integration.
- The first implementation branch is `feature/mprr-self-test-surface`.
- The initial deterministic rendered self-test surface now lives at
  `tools/review-capture-self-test-surface/Program.cs` and is launched through
  `scripts/startReviewCaptureSelfTestSurface.js`.
- The second implementation branch now also retains one governed
  `ground-truth-ledger.json` sidecar for that surface under
  `E:\MPRR\review-capture-self-test-surface`.
- The third implementation branch now also retains one governed transport
  conformance harness at `scripts/runReviewCaptureSelfTestTransportConformance.js`.
- The fourth implementation branch now also retains one governed stress-profile
  runner at `scripts/runReviewCaptureSelfTestStressProfiles.js`, exposed
  through `npm run review:capture:self-test:stress-profiles`, with one
  aggregate receipt for short-run, burst, soak, and resource-pressure
  profiles.
- The fifth implementation branch now also retains one governed fail-closed
  gate at `scripts/runReviewCaptureSelfTestFailClosedGate.js`, exposed through
  `npm run review:capture:self-test:gate`, which blocks downstream promotion
  when the latest self-test stress receipt is missing, stale, or
  non-authoritative.
- The sixth implementation branch now also binds that gate into the public
  `vi-history-suite` fixture lane through the retained fixture profile plus the
  public replay, Windows-host capture, and zero-lineage VM kickoff or capture
  entrypoints through `scripts/enforceFixtureSelfTestGate.js`, while keeping
  the self-test surface as the lower-layer gate and the `vi-history-suite`
  lane as the downstream real-procedure proof.
- The self-test surface is a lower-layer proving surface, not a replacement for
  the real `vi-history-suite` fixture lane.
