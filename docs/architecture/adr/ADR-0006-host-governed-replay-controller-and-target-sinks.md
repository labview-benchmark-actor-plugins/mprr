# ADR-0006: Host-Governed Replay Controller And Target Sinks

## Status

Accepted

## Context

`mprr` now has a retained replay action model that can already target the VM
through a shared-folder bridge, but the long-term goal is broader than one VM.
The same governed replay lineage should later be able to pivot to the Windows
host monitor path so a real Windows-host manual procedure can be recorded and
replayed after the lower layers have already been proven in the VM path. That
host lane also needs to avoid the session display when replay is being proven
on a secondary or otherwise non-session monitor, which means the host lane now
needs one explicit target monitor instead of assuming the primary display.
However, the canonical live host replay target remains the laptop screen,
treated here as the Windows primary monitor, so a secondary monitor is not a
replay target. Instead, the operator workflow expects a secondary monitor to
remain available for Task Manager review and agent instructions while live
replay is aimed at the laptop/primary screen.

That means replay governance should live on the host even when the execution
surface differs by target. The host should own sequencing, sink selection,
receipts, and safety gates, while the actual dispatch method can vary across
the VM lane and the Windows-host lane.

## Decision

- `mprr` shall provide one host-governed replay controller above the retained
  synthetic replay proof surface
- the controller consumes one retained synthetic VM replay proof receipt and
  dispatches to one explicit replay sink at a time rather than hiding target
  choice inside ad hoc scripts
- the initial governed sinks are the VirtualBox shared-folder bridge, the
  Windows host primary-monitor planning sink, and the Windows host primary-
  monitor actuator sink, with those sink ids retained for continuity even when
  the selected target monitor is not the primary display
- the canonical live Windows-host target monitor is the laptop screen, treated
  here as the Windows primary monitor, while explicit non-primary target
  selection remains an override for proof or special operator workflow cases
- the governed operator workflow expects a secondary monitor to remain
  available as an observation surface for Task Manager review and agent
  instructions rather than as the default replay target
- the VirtualBox sink continues to use retained mapped VM-client coordinates
  and the governed shared-folder boundary for later guest-side execution
- the Windows host primary-monitor planning sink uses retained source cursor
  coordinates, governed source-monitor bounds, and one explicit target-monitor
  selection to retain one dry-run plan that maps source positions into one
  selected host monitor
- the Windows host primary-monitor actuator sink consumes the retained dry-run
  plan, revalidates one single-monitor target boundary, and applies its own
  explicit host-input safety gates rather than bypassing the plan boundary
- the controller retains one controller receipt that links the source proof to
  the sink receipt, target controller, replay coordinate space, and action
  counts

## Consequences

Replay is now governed by the host even when the dispatch target differs. The
same ordered action surface can move across VM and Windows-host sinks without
redefining packet semantics. The Windows-host lane now has one real actuation
sink that can target a non-session monitor without redefining packet
semantics, but the default live path remains the laptop/primary monitor while
the secondary display stays reserved for operator observation such as Task
Manager review and agent instructions. The lane still stays behind the
retained plan boundary and explicit host-side safety controls.
