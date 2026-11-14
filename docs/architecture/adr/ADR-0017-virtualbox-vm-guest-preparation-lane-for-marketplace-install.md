# ADR-0017: VirtualBox VM Guest Preparation Lane For Marketplace Install

## Status

Accepted

## Context

ADR-0016 established the zero-lineage kickoff lane and ADR-0015 established
the downstream guest-ready receipt probe. That still left one missing middle
step: a freshly launched Ubuntu guest could exist, but the repo still had no
governed lane that waits for guest control, installs VS Code inside the guest,
installs the published `vi-history-suite` extension, and only then hands off
to the guest-ready probe.

Without that explicit preparation lane:

- the guest-ready probe could never become authoritative from autoinstall
  markers alone because the extension was not yet installed inside the guest
- future sessions would have to improvise the VS Code and extension install
  steps with remembered `VBoxManage guestcontrol` commands
- the repo would blur three different states into one: kickoff-launched VM,
  prepared guest, and guest-ready receipt

## Decision

`mprr` shall retain one dedicated VirtualBox VM guest preparation lane between
kickoff and guest-ready proof, using the published Marketplace item as the
governed extension source.

- the first `vi-history-suite` fixture profile shall define one dedicated guest
  preparation attempt root under
  `E:\VI History Suite\vm-review-capture\guest-preparation-attempts`
- that same fixture profile shall retain the governed Marketplace item name
  `svelderrainruiz.vi-history-suite` and Marketplace URL
  `https://marketplace.visualstudio.com/items?itemName=svelderrainruiz.vi-history-suite`
- `mprr` shall retain one machine-readable preparation procedure profile at
  `procedures/vi-history-suite/virtualbox-vm-guest-preparation.procedure-profile.json`
- `mprr` shall provide one dedicated preparation runner at
  `scripts/runVirtualBoxVmGuestPreparationProcedureLane.js`
- the preparation runner shall require one authoritative kickoff receipt for
  the same governed VM profile and VM name before it continues
- the preparation runner shall wait for governed guest-control access plus the
  retained `/var/lib/vihs/base-ready` and `/var/lib/vihs/vboxadd-installed`
  markers before installing the guest tools, using one governed operator-
  install wait window rather than one short unattended-only timeout
- when the operator-driven Ubuntu installer restart powers the VM off after
  the install phase, the preparation runner shall detach the governed ISO and
  relaunch the same zero-lineage VM from disk instead of leaving the operator
  at one failed live-ISO reboot boundary
- preparation shall install VS Code inside the governed Ubuntu guest through
  the retained `snap-classic` channel and shall install the published
  Marketplace item `svelderrainruiz.vi-history-suite` instead of copying one
  local VSIX into the guest
- preparation shall retain one
  `virtualbox-vm-guest-preparation-receipt-v1` receipt plus raw poll and
  install logs under the governed preparation root, then hand off to
  `scripts/runVirtualBoxVmGuestReadyProbe.js`
- when preparation becomes non-authoritative after the VM is already running,
  the runner shall retain the poisoned preparation receipt first and then
  destroy that VM lineage instead of leaving a half-prepared guest available
  for repair-in-place reuse
- the public live zero-lineage entrypoint that sequences kickoff plus
  preparation is defined later in ADR-0018; this preparation runner remains the
  focused helper for that control plane and for isolated verification

## Consequences

The guest lifecycle is now explicit and machine-readable end to end:
kickoff creates the VM, preparation installs the guest tools and published
extension, and the readiness probe proves the resulting guest boundary before
the guest capture lane starts. The operator-driven install gap is now covered
too: the governed preparation surface can survive the installer restart by
detaching the ISO and relaunching from disk rather than timing out against the
live environment that just finished the install.

The repo also stops depending on one local `.vsix` path for guest preparation.
The governed installed-extension source for the guest lane is now the published
Marketplace item, which matches the installed-user surface the repo is trying
to prove before it asks an operator to spend time inside the VM.
