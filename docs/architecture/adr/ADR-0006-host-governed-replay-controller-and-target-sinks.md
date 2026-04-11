# ADR-0006: Host-Governed Replay Controller And Target Sinks

## Status

Accepted

## Context

`mprr` now has a retained replay action model that can already target the VM
through a shared-folder bridge, but the long-term goal is broader than one VM.
The same governed replay lineage should later be able to pivot to the Windows
host primary monitor so a real Windows-host manual procedure can be recorded
and replayed after the lower layers have already been proven in the VM path.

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
  monitor actuator sink
- the VirtualBox sink continues to use retained mapped VM-client coordinates
  and the governed shared-folder boundary for later guest-side execution
- the Windows host primary-monitor planning sink uses retained source cursor
  coordinates and governed primary-monitor bounds to retain one dry-run plan
- the Windows host primary-monitor actuator sink consumes the retained dry-run
  plan and applies its own explicit host-input safety gates rather than
  bypassing the plan boundary
- the controller retains one controller receipt that links the source proof to
  the sink receipt, target controller, replay coordinate space, and action
  counts

## Consequences

Replay is now governed by the host even when the dispatch target differs. The
same ordered action surface can move across VM and Windows-host sinks without
redefining packet semantics. The Windows-host lane now has one real actuation
sink, but it still stays behind the retained plan boundary and explicit host-
side safety controls.
