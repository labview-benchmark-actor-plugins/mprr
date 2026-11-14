# ADR-0018: Zero-Lineage VM Guest-Ready Control Plane

## Status

Accepted

## Context

ADR-0016 added the zero-lineage kickoff lane and ADR-0017 added the
Marketplace-backed guest preparation lane. That still left one control-plane
gap: the public live path could still call preparation or readiness surfaces
independently, which made it too easy to continue from one already-launched VM
lineage instead of starting from zero again.

That is not acceptable for the governed VM lane:

- the public live guest-ready path must not resume from one previously launched
  VM lineage
- the preparation helper should only continue from one authoritative kickoff
  receipt for the same governed lineage
- the repo still needs the direct readiness probe as one diagnostic or audit
  surface, but not as the main zero-lineage live entrypoint

## Decision

`mprr` shall separate the internal helper surfaces from the public live
zero-lineage guest-ready entrypoint.

- the public `vm-guest-ready` control-plane command shall run one combined
  zero-lineage lane at
  `scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`
- that combined lane shall load one dedicated machine-readable procedure
  profile at
  `procedures/vi-history-suite/virtualbox-vm-guest-ready-from-zero.procedure-profile.json`
- the combined lane shall launch the governed real-VM operator-control surface
  before kickoff begins, start from zero, run the governed kickoff lane,
  continue into the governed preparation helper, and retain one combined
  ready-from-zero receipt under the governed guest-ready root
- when the combined lane completes or poisons after kickoff launched the seed
  server, review-capture, or operator-event-recorder support surfaces, it
  shall terminate those supporting runtime surfaces and retain that cleanup
  evidence in the combined receipt instead of leaving orphaned kickoff
  processes behind
- the standalone preparation helper at
  `scripts/runVirtualBoxVmGuestPreparationProcedureLane.js` shall require one
  authoritative kickoff receipt for the same VM profile and governed VM name
  before it proceeds
- when preparation is invoked with missing, non-authoritative, or drifted
  kickoff evidence and the governed VM lineage is present, the helper shall
  destroy that lineage instead of leaving the bypassed state available for
  reuse
- the direct readiness probe remains available at
  `scripts/runVirtualBoxVmGuestReadyProbe.js`, but it is a diagnostic proof
  surface rather than the public zero-lineage live entrypoint

## Consequences

The live guest-ready path is now harder to misuse. The public entrypoint starts
from zero again every time, while the preparation helper is explicitly chained
to one authoritative kickoff receipt instead of operating like a loose
follow-on command.

The repo still keeps useful sub-surfaces for diagnostic proof and focused unit
testing. Kickoff, preparation, and readiness each remain independently
verifiable, but the public live control plane now enforces the zero-lineage
sequence instead of expecting the agent to remember it correctly. It also owns
the supporting-runtime cleanup boundary, so a poisoned combined run no longer
leaves the kickoff seed server, review-capture engine, or operator-event
recorder detached from the retained receipt lineage.

ADR-0033 now tightens that public entrypoint further by making the real VM
operator-control surface the first control boundary before kickoff, instead of
allowing the public lane to auto-begin the zero-lineage VM attempt.
