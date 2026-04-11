# ADR-0008: Windows Host Primary-Monitor SendInput Actuator With Safety Gates

## Status

Accepted

## Context

`mprr` already has one retained Windows host primary-monitor replay plan, but
planning alone does not prove that the governed replay surface can actuate a
real Windows host desktop. The VM lane can continue to rely on its own guest-
side adapter, while the Windows-host lane needs one distinct actuation surface
because later replay must also be able to drive the real Windows host on the
primary monitor.

That host lane cannot skip straight from the retained synthetic proof to raw
input injection. The retained dry-run plan is still the safety boundary that
locks in governed bounds, ordered actions, and action digests before any real
host input is attempted.

## Decision

- `mprr` shall provide one Windows host primary-monitor actuator that consumes
  one retained dry-run plan receipt plus its retained plan and action ledger
- the actuator revalidates the plan receipt schema, plan digest, action-ledger
  digest, monotonic packet order, monotonic logical replay timeline, governed
  primary-monitor bounds, and supported pointer, click, and keyboard actuation
  semantics before any real host input is attempted
- the actuator defaults to dry-run and only injects real host input when
  explicit execute mode is requested
- execute mode requires one countdown gate, one stop-file gate, and retained
  independent pre/post primary-monitor safety screenshots
- pointer and click actions are actuated through one host-side SendInput-based
  PowerShell boundary, supported keyboard actions are actuated through the same
  governed boundary, and annotation, trigger, and frame-reference actions stay
  retained as marker-only dispatch entries
- if the stop file appears, the actuator stops before further actuation and
  retains the partial execution outcome instead of continuing silently

## Consequences

The Windows-host lane now has one real host-input surface that remains
governed by the retained plan boundary instead of bypassing it. Replay can
pivot from the VM lane to the Windows host, but the host actuator keeps a
clear execution receipt, safety evidence, and explicit stop behavior rather
than hiding real desktop control behind ad hoc scripts.
