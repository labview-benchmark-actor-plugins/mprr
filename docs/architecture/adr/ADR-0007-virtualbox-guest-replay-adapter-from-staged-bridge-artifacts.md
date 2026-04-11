# ADR-0007: VirtualBox Guest Replay Adapter From Staged Bridge Artifacts

## Status

Accepted

## Context

`mprr` can now stage one governed replay bridge into the VirtualBox shared
folder, but that bridge alone does not execute the replay inside the guest.
The next safe step is one guest-side adapter that consumes the staged envelope
and action ledger, validates them, and adapts the retained replay actions into
guest-side commands.

That keeps the VM lane moving forward without forcing the Windows-host
actuation problem first. The VM adapter should still keep dry-run proof as the
default mode so the command mapping can be validated independently from a live
guest desktop session.

## Decision

- `mprr` shall provide one VirtualBox guest replay adapter that consumes one
  staged replay bridge envelope plus one staged bridge action ledger from the
  governed shared-folder inbox boundary
- the guest adapter validates the bridge envelope schema, action-ledger
  digest, action count, monotonic packet order, monotonic logical replay
  timeline, and mapped VM-client replay coordinate space before adapting any
  replay action
- pointer and click actions map to guest pointer actuation commands, keyboard
  actions map to guest keyboard actuation commands, and annotation, trigger,
  and frame-reference actions remain retained marker-only dispatch entries
- dry-run remains the default adapter mode; explicit execution is opt-in and
  stays behind one guest-side tool boundary
- the adapter retains one dispatch ledger plus one receipt that distinguish
  marker-only entries from actual actuation entries

## Consequences

The VM lane now has a real guest-side adapter surface rather than only a staged
shared-folder bridge. The next VM-specific step can launch that adapter inside
the guest more directly, while the Windows-host lane remains free to evolve its
own actuation safety gates independently.
