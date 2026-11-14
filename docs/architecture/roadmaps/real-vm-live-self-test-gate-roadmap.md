# Real VM Live Self-Test Gate Roadmap

## Scope

This roadmap covers the real VM trust-boundary correction defined by:

- `MPRR-REQ-125`
- `MPRR-REQ-126`
- `MPRR-REQ-127`
- `MPRR-REQ-128`
- `MPRR-REQ-129`
- `MPRR-REQ-130`
- `MPRR-REQ-131`
- `MPRR-REQ-132`
- `MPRR-REQ-133`

It is anchored to:

- `docs/architecture/adr/ADR-0033-real-vm-operator-control-first-gate-before-zero-lineage-kickoff.md`
- `docs/architecture/adr/ADR-0034-live-attempt-scoped-fiducial-stopwatch-gate-before-real-vm-kickoff.md`
- `docs/architecture/adr/ADR-0035-real-vm-operator-control-ready-heartbeat-and-crash-receipts.md`

## Outcome

The public real `vi-history-suite` VM lane should no longer promote from
retained proof age alone. After operator start acceptance, `mprr` should run
one live attempt-scoped fiducial surface immediately followed by one live
attempt-scoped stopwatch surface, retain durable operator-action evidence, and
fail closed before zero-lineage kickoff when that pre-kickoff proof sequence is
missing, stale-only, or broken.
The first visible operator gate should also stop relying on one launch receipt
alone. `mprr` should not tell the operator to press `Start` until the
operator-control surface has retained one explicit `ready` receipt, one current
heartbeat, and one fail-closed crash boundary.

## Delivery Order

1. `feature/real-vm-operator-control-ready-crash-proof`
   Requirements:
   `MPRR-REQ-130`, `MPRR-REQ-131`, `MPRR-REQ-132`, `MPRR-REQ-133`
   Goal:
   Add the attempt-scoped operator-control `ready`, heartbeat, and crash
   receipt family plus the rule that the lane is not operator-prompt-eligible
   until that boundary is current and alive.
   Exit criteria:
   The governed package defines one `ready` receipt, one heartbeat receipt, one
   crash receipt, and one explicit `operatorPromptEligible` decision boundary
   for the real VM operator-control surface.

2. `feature/real-vm-live-self-test-contract`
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

3. `feature/real-vm-live-fiducial-stopwatch-sequence`
   Requirements:
   `MPRR-REQ-125`, `MPRR-REQ-129`
   Goal:
   Launch the real VM pre-kickoff fiducial and stopwatch surfaces in order on
   the target monitor and retain the sequence timing and evidence paths.
   Exit criteria:
   The real VM lane can prove the visible order
   `operator control -> fiducial -> stopwatch -> kickoff`.

4. `feature/real-vm-live-self-test-fail-closed-gate`
   Requirements:
   `MPRR-REQ-126`, `MPRR-REQ-127`
   Goal:
   Replace stale-proof-only promotion with the attempt-scoped live self-test
   gate and classify broken pre-kickoff surfaces before VirtualBox VM launch.
   Exit criteria:
   The real VM lane blocks kickoff when the fiducial or stopwatch sequence is
   absent, stale-only, or crashes.

5. `feature/real-vm-operator-action-journal`
   Requirements:
   `MPRR-REQ-128`
   Goal:
   Retain durable machine-readable `start`, `stop`, and `abort` evidence even
   after the control plane consumes the request files.
   Exit criteria:
   Request consumption no longer deletes the only retained operator-action
   evidence for the real VM lane.

6. `feature/real-vm-live-gate-visibility`
   Requirements:
   `MPRR-REQ-129`
   Goal:
   Surface the full pre-kickoff sequence, timestamps, and receipt paths through
   the real VM operator-control state, live-progress state, and kickoff
   receipt.
   Exit criteria:
   The operator and future sessions can reconstruct the exact pre-kickoff proof
   order from attempt-scoped evidence instead of chat memory.

7. `feature/real-vm-live-self-test-proof`
   Requirements:
   `TEST-UNIT-087` through `TEST-UNIT-095`
   Goal:
   Prove the combined live self-test gate, stale-proof rejection, durable
   operator-action evidence, and operator-visible sequence work end to end.
   Exit criteria:
   The real VM lane retains one attempt-scoped proof package that explains why
   kickoff was allowed or blocked before the VM surface appeared.

## Notes

- The operator-control surface remains the first visible gate for the real VM
  lane.
- The first visible gate is not trustworthy on a launch receipt alone; the
  operator prompt now depends on explicit `ready`, heartbeat, and crash
  evidence.
- The attempt-scoped fiducial and stopwatch sequence is a later gate inside the
  same real VM attempt, not a return to `vi-history-suite` owning the lower
  layer.
- Prior retained self-test receipts remain useful for diagnostics and drift
  review, but they are no longer sufficient as the real VM kickoff gate.
- The follow-on work that turns the stopwatch into one governed timing-
  validation gate and keeps post-stop sealing visibly active now lives in
  `docs/architecture/adr/ADR-0036-real-vm-stopwatch-timing-validation-and-post-stop-seal-visibility.md`
  and
  `docs/architecture/roadmaps/real-vm-stopwatch-timing-and-seal-visibility-roadmap.md`.
