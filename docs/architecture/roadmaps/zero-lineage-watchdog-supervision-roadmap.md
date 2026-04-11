# Zero-Lineage Watchdog Supervision Roadmap

## Scope

This roadmap covers the proactive and introspective zero-lineage VM runtime
supervision slice defined by:

- `MPRR-REQ-073`
- `MPRR-REQ-074`
- `MPRR-REQ-075`
- `MPRR-REQ-076`
- `MPRR-REQ-077`

It is anchored to
`docs/architecture/adr/ADR-0019-zero-lineage-live-progress-surface-for-operator-visible-vm-runtime-state.md`
and the planned proof surface in `docs/testing/test-plan.md`.

## Outcome

The zero-lineage VirtualBox VM guest control plane should stop leaving the
operator and future sessions in one ambiguous `running` or `wait` state when
kickoff or cleanup has actually stalled. The governed runtime should classify
stall conditions, retain the last completed stage, tell the operator what to do
next, and fail closed with cleanup evidence.

## Delivery Order

1. `feature/zero-lineage-watchdog-supervisor`
   Requirements:
   `MPRR-REQ-073`, `MPRR-REQ-077`
   Goal:
   Add one out-of-band watchdog plus one supervisory heartbeat or receipt that
   can poison a startup attempt when kickoff does not advance through governed
   deadlines.
   Exit criteria:
   The zero-lineage runtime retains one independent supervision artifact and can
   classify no-progress before `bootstrap-shell-succeeded`.

2. `feature/live-progress-liveness-contract`
   Requirements:
   `MPRR-REQ-074`
   Goal:
   Extend `vm-live-progress-state.json` with per-stage `startedAt`,
   `lastAdvancedAt`, `deadlineAt`, `stalledAfterMilliseconds`, and
   `failureClass` facts.
   Exit criteria:
   The retained state file distinguishes healthy latency from real control-plane
   drift without breaking the existing live progress surface.

3. `feature/live-progress-recovery-actions`
   Requirements:
   `MPRR-REQ-075`
   Goal:
   Make the operator-facing action surface switch from passive `wait` to one
   explicit recovery instruction when a stage becomes late or stalled.
   Exit criteria:
   The progress surface identifies the offending stage, the lateness budget, and
   the next advised operator action.

4. `feature/zero-lineage-poisoned-receipt-classifier`
   Requirements:
   `MPRR-REQ-076`
   Goal:
   Extend poisoned zero-lineage receipts with last completed stage, first
   missing or failed stage, missing or late evidence boundary, and cleanup
   outcome.
   Exit criteria:
   Future sessions can reconstruct why a zero-lineage attempt failed without
   relying on chat memory or manual log archaeology.

5. `feature/zero-lineage-stalled-kickoff-proof`
   Requirements:
   `TEST-UNIT-034` through `TEST-UNIT-038`
   Goal:
   Prove the combined watchdog, liveness, recovery-action, and poisoned-receipt
   path works end to end on one stalled kickoff fixture.
   Exit criteria:
   The governed runtime auto-classifies, auto-poisons, retains cleanup facts,
   and changes the operator instruction surface without requiring manual
   interpretation. The retained proof surface is
   `tests/unit/zeroLineageStalledKickoffProof.test.ts`.

## Notes

- This roadmap is intentionally ordered from control-plane detection to state
  contract to operator guidance to retained failure evidence.
- The first implementation branch is
  `feature/zero-lineage-watchdog-supervisor`.
- The combined stalled-kickoff proof now lives at
  `tests/unit/zeroLineageStalledKickoffProof.test.ts`.
