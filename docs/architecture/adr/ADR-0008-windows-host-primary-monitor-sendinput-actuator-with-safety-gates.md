# ADR-0008: Windows Host Primary-Monitor SendInput Actuator With Safety Gates

## Status

Accepted

## Context

`mprr` already has one retained Windows host primary-monitor replay plan, but
planning alone does not prove that the governed replay surface can actuate a
real Windows host desktop. The VM lane can continue to rely on its own guest-
side adapter, while the Windows-host lane needs one distinct actuation surface
because later replay must also be able to drive the real Windows host on the
selected monitor, defaulting to the primary monitor only when no other target
is governed for the run.

That host lane cannot skip straight from the retained synthetic proof to raw
input injection. The retained dry-run plan is still the safety boundary that
locks in governed source and target monitor bounds, ordered actions, and
action digests before any real host input is attempted.

## Decision

- `mprr` shall provide one Windows host primary-monitor actuator that consumes
  one retained dry-run plan receipt plus its retained plan and action ledger
- the actuator revalidates the plan receipt schema, plan digest, action-ledger
  digest, monotonic packet order, monotonic logical replay timeline, governed
  target-monitor bounds, one single-monitor-target planning fact, and
  supported pointer, click, and keyboard actuation semantics before any real
  host input is attempted
- the actuator defaults to dry-run and only injects real host input when
  explicit execute mode is requested
- execute mode requires one countdown gate, one stop-file gate, and retained
  independent pre/post target-monitor safety screenshots
- pointer and click actions are actuated through one host-side SendInput-based
  PowerShell boundary, supported keyboard actions are actuated through the same
  governed boundary, and annotation, trigger, and frame-reference actions stay
  retained as marker-only dispatch entries
- if the stop file appears, the actuator stops before further actuation and
  retains the partial execution outcome instead of continuing silently
- the current script path and lower-level PowerShell parameter names retain the
  historical `primary-monitor` wording for continuity with earlier retained
  evidence, but the retained plan and actuator receipts now describe one
  explicit target monitor

## Consequences

The Windows-host lane now has one real host-input surface that remains
governed by the retained plan boundary instead of bypassing it. Replay can
pivot from the VM lane to the Windows host, including one non-session monitor,
but the host actuator keeps a clear execution receipt, target-monitor safety
evidence, and explicit stop behavior rather than hiding real desktop control
behind ad hoc scripts.
