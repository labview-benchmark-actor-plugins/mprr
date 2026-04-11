# ADR-0014: Explicit VirtualBox VM Guest Capture Lane Boundary

## Status

Accepted

## Context

The existing governed review-capture start/stop lane and the operator-event
recorder both run on the Windows host and capture the canonical laptop-screen
surface. That is a useful first real capture lane, but it is not the same as
claiming the procedure is already a guest-native lane with Ubuntu and the
`vi-history-suite` extension installed inside the VM.

Without an explicit split, the repo would keep over-claiming what the current
lane proves:

- the Windows-host capture lane would continue to sound like a guest lane even
  though the procedure surface today is the host-displayed laptop screen
- future sessions would not know that a real VM guest lane must prove Ubuntu
  guest readiness, the governed VirtualBox VM profile and name, and the
  installed `vi-history-suite` extension before a guest-scoped procedure starts
- the repo would not have one fail-closed machine-readable place to enforce
  those guest prerequisites

## Decision

`mprr` shall separate the Windows-host capture lane from the VirtualBox VM
guest capture lane and make the guest lane fail closed until explicit
guest-readiness evidence exists.

- the existing host capture lane shall remain the authoritative lane for the
  current Windows-host laptop-screen procedure surface
- `mprr` shall retain one separate machine-readable VirtualBox VM guest
  capture procedure profile at
  `procedures/vi-history-suite/virtualbox-vm-guest-review-capture.procedure-profile.json`
- that profile shall declare supported `start` and `stop` phases, target FPS,
  stop defaults, the governed VirtualBox VM profile and VM name, and the
  required installed extension id
- `mprr` shall provide one dedicated guest capture runner at
  `scripts/runVirtualBoxVmGuestCaptureProcedureLane.js`
- guest capture `start` shall require one authoritative retained guest-ready
  receipt whose schema, VM profile id, VM name, guest platform id, and
  installed extension id all match the governed procedure profile
- the guest runner shall link that guest-readiness lineage into the retained
  capture session receipt and the phase-specific procedure-lane receipts
- the guest runner shall fail closed when the guest-ready receipt is missing,
  non-authoritative, or drifted from the governed VM and extension contract

## Consequences

The repo no longer needs to blur host capture and guest capture into one
misleading lane name. The Windows-host procedure lane stays useful for the
current authoritative capture surface, while the VirtualBox VM guest lane now
exists as a separate governed boundary with explicit prerequisites.

The next guest-side work is also clearer. Future slices need to produce the
authoritative guest-ready receipt through real Ubuntu and installed-extension
proof, not by assuming the Windows-host capture lane already proved it. That
receipt producer now lives at `scripts/runVirtualBoxVmGuestReadyProbe.js` and
retains its evidence under the fixture-governed guest-ready receipt root. The
fresh-attempt kickoff that precedes that readiness probe now lives at
`scripts/runVirtualBoxVmGuestKickoffProcedureLane.js` and owns the zero-lineage
VM creation plus GRUB proof boundary. The Marketplace-backed guest preparation
lane that sits between kickoff and readiness now lives at
`scripts/runVirtualBoxVmGuestPreparationProcedureLane.js` and owns the governed
VS Code plus installed-extension handoff into the guest-ready probe.
