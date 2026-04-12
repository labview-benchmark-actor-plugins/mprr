# Real VM Live Self-Test Gate Roadmap

## Scope

This roadmap covers the real VM trust-boundary correction defined by:

- `MPRR-REQ-125`
- `MPRR-REQ-126`
- `MPRR-REQ-127`
- `MPRR-REQ-128`
- `MPRR-REQ-129`

It is anchored to:

- `docs/architecture/adr/ADR-0033-real-vm-operator-control-first-gate-before-zero-lineage-kickoff.md`
- `docs/architecture/adr/ADR-0034-live-attempt-scoped-fiducial-stopwatch-gate-before-real-vm-kickoff.md`

## Outcome

The public real `vi-history-suite` VM lane should no longer promote from
retained proof age alone. After operator start acceptance, `mprr` should run
one live attempt-scoped fiducial surface immediately followed by one live
attempt-scoped stopwatch surface, retain durable operator-action evidence, and
fail closed before zero-lineage kickoff when that pre-kickoff proof sequence is
missing, stale-only, or broken.

## Delivery Order

1. `feature/real-vm-live-self-test-contract`
   Requirements:
   `MPRR-REQ-125`, `MPRR-REQ-126`
   Goal:
   Freeze the attempt-root receipt package, target-monitor sequence, and the
   rule that prior retained self-test receipts are diagnostic-only for the real
   VM lane.
   Exit criteria:
   The governed package defines one attempt-scoped fiducial receipt, one
   attempt-scoped stopwatch receipt, and one attempt-scoped live self-test gate
   receipt that must exist after operator start acceptance and before kickoff.

2. `feature/real-vm-live-fiducial-stopwatch-sequence`
   Requirements:
   `MPRR-REQ-125`, `MPRR-REQ-129`
   Goal:
   Launch the real VM pre-kickoff fiducial and stopwatch surfaces in order on
   the target monitor and retain the sequence timing and evidence paths.
   Exit criteria:
   The real VM lane can prove the visible order
   `operator control -> fiducial -> stopwatch -> kickoff`.

3. `feature/real-vm-live-self-test-fail-closed-gate`
   Requirements:
   `MPRR-REQ-126`, `MPRR-REQ-127`
   Goal:
   Replace stale-proof-only promotion with the attempt-scoped live self-test
   gate and classify broken pre-kickoff surfaces before VirtualBox VM launch.
   Exit criteria:
   The real VM lane blocks kickoff when the fiducial or stopwatch sequence is
   absent, stale-only, or crashes.

4. `feature/real-vm-operator-action-journal`
   Requirements:
   `MPRR-REQ-128`
   Goal:
   Retain durable machine-readable `start`, `stop`, and `abort` evidence even
   after the control plane consumes the request files.
   Exit criteria:
   Request consumption no longer deletes the only retained operator-action
   evidence for the real VM lane.

5. `feature/real-vm-live-gate-visibility`
   Requirements:
   `MPRR-REQ-129`
   Goal:
   Surface the full pre-kickoff sequence, timestamps, and receipt paths through
   the real VM operator-control state, live-progress state, and kickoff
   receipt.
   Exit criteria:
   The operator and future sessions can reconstruct the exact pre-kickoff proof
   order from attempt-scoped evidence instead of chat memory.

6. `feature/real-vm-live-self-test-proof`
   Requirements:
   `TEST-UNIT-087` through `TEST-UNIT-091`
   Goal:
   Prove the combined live self-test gate, stale-proof rejection, durable
   operator-action evidence, and operator-visible sequence work end to end.
   Exit criteria:
   The real VM lane retains one attempt-scoped proof package that explains why
   kickoff was allowed or blocked before the VM surface appeared.

## Notes

- The operator-control surface remains the first visible gate for the real VM
  lane.
- The attempt-scoped fiducial and stopwatch sequence is a later gate inside the
  same real VM attempt, not a return to `vi-history-suite` owning the lower
  layer.
- Prior retained self-test receipts remain useful for diagnostics and drift
  review, but they are no longer sufficient as the real VM kickoff gate.
