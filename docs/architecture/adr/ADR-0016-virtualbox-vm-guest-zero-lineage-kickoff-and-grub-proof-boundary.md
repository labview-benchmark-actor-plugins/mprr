# ADR-0016: VirtualBox VM Guest Zero-Lineage Kickoff And GRUB Proof Boundary

## Status

Accepted

## Context

ADR-0014 split the Windows-host capture lane from the true VirtualBox VM guest
capture lane, and ADR-0015 added the governed guest-ready receipt probe. That
still left one important gap: the repo could inspect guest readiness, but it
did not yet own the fresh-attempt kickoff surface that creates a new governed
VM shell from zero, records the GRUB terminal, and destroys poisoned VM
attempts instead of repairing them in place.

That gap conflicts with the tranche authority the repo is supposed to absorb:

- poisoned VM attempts must not remain available for reuse
- the GRUB terminal and autoinstall route must be retained as governed kickoff
  evidence
- the guest-ready probe should be a downstream check after a fresh kickoff, not
  a license to continue from an already drifted or previously failed VM

## Decision

`mprr` shall retain one explicit zero-lineage VirtualBox VM guest kickoff lane
that starts from no reusable VM lineage, records host-visible GRUB kickoff
proof, and destroys poisoned lineages automatically.

- the first `vi-history-suite` fixture profile shall define one dedicated
  kickoff artifact root under
  `E:\VI History Suite\vm-review-capture\guest-kickoff-attempts`
- `mprr` shall retain one machine-readable kickoff procedure profile at
  `procedures/vi-history-suite/virtualbox-vm-guest-kickoff.procedure-profile.json`
- `mprr` shall provide one dedicated kickoff runner at
  `scripts/runVirtualBoxVmGuestKickoffProcedureLane.js`
- kickoff shall refuse attempt-output reuse, destroy one stale VM lineage of
  the governed name before bootstrap, then create one fresh governed VirtualBox
  shell before continuing
- kickoff shall start governed autoinstall seed delivery and host-visible
  review capture plus one companion operator-event recorder before the
  VirtualBox GUI launch so the GRUB terminal remains inside the retained
  evidence stream and the same zero-lineage attempt can package replay-ready
  operator input transport without a later blind spot
- kickoff shall retain machine-readable proof boundaries for:
  review-capture start, operator-event-recorder start, frontend launch return,
  host-window detection, fullscreen primary-monitor proof, host review-surface
  transition, host review-surface ready classification, GRUB console-ready
  classification, GRUB rendered linux-command classification, and GRUB
  post-route outcome
- kickoff shall submit the governed GRUB route for the autoinstall seed URL
  instead of depending on remembered manual typing
- when kickoff becomes non-authoritative after seed delivery or review capture
  starts, the runner shall retain the poisoned kickoff receipt first, stop the
  supporting review-capture session when possible, stop the companion
  operator-event recorder when the retained review-capture final receipt is
  available, terminate the seed-server lineage, and destroy the VM lineage
  instead of leaving it available for repair-in-place reuse

## Consequences

The repo no longer has to choose between an ad hoc fresh-VM workflow and one
readiness probe against whatever VM happens to exist. The guest lane now has an
owned first step that starts from zero, retains the GRUB proof boundary, starts
the companion operator-event recorder under the same attempt root, and keeps
failed VM lineage out of later sessions.

The readiness probe also becomes cleaner. `scripts/runVirtualBoxVmGuestReadyProbe.js`
is now a downstream gate that checks whether a fresh kickoff eventually reached
an authoritative guest-ready state, rather than a tool that normalizes reuse of
one previously poisoned VM attempt. The governed preparation step that turns
that fresh VM into an installed-extension candidate now lives separately in
ADR-0017 instead of being implied by kickoff alone.
