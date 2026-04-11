# ADR-0009: Attempt-Scoped Windows Host Replay Runner

## Status

Accepted

## Context

`mprr` can now execute a retained Windows host replay plan through the
host-governed actuator, but the repo still needs one governed attempt surface
above that actuator. Future sessions should not need to rediscover how to bind
fixture inputs, retained proof lineage, setup-profile evidence, stop-file
paths, and actuator receipts into one coherent Windows-host replay attempt.

The Windows-host capture lane already uses attempt-scoped orchestration and receipts. The
first real Windows-host replay lane should keep the same evidence discipline
instead of leaving the operator to chain lower-level scripts manually. That
top-level runner also needs to retain which monitor was targeted so future
sessions do not rediscover why a host replay was safe or unsafe.

## Decision

- `mprr` shall provide one attempt-scoped Windows host primary-monitor replay
  runner for the `vi-history-suite` fixture lane
- the runner accepts one retained synthetic proof receipt directly or one
  proof-generating transport input (`fixture-manifest` or single retained
  segment) and retains one attempt receipt under the governed fixture output
  root
- each attempt captures one retained Windows host setup profile before replay
  and records one governed stop-file path for the attempt
- the runner routes replay through the existing host-governed controller into
  the Windows host primary-monitor actuator sink instead of bypassing the
  planning and controller lineage
- when no explicit target-monitor override is supplied, the runner defaults to
  the canonical laptop/Windows-primary replay target
- the governed operator workflow expects a secondary monitor to remain
  available for Task Manager review and agent instructions during live replay
- the runner accepts explicit source-monitor bounds and one explicit target-
  monitor selection when replay should avoid the session display
- the retained attempt receipt links setup profile, proof receipt, controller receipt,
  actuator receipt, stop-file path, target-monitor facts, replay counts, and
  the final execution outcome

## Consequences

The Windows-host lane now has one governed top-level replay attempt surface,
not just lower-level controller and actuator primitives. Future sessions can
resume from one retained attempt receipt, including which monitor was targeted,
while real host execution still remains bounded by the actuator's explicit
countdown, stop-file, and safety-screenshot gates.
