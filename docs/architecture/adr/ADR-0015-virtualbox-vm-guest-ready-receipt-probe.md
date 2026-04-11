# ADR-0015: VirtualBox VM Guest-Ready Receipt Probe

## Status

Accepted

## Context

ADR-0014 split the Windows-host capture lane from the true VirtualBox VM guest
capture lane and made the guest lane fail closed until one authoritative
guest-ready receipt exists. That boundary was correct, but the repo still had
no governed producer for the receipt itself.

Without a dedicated readiness probe:

- future sessions would have to assemble ad hoc `VBoxManage guestcontrol`
  checks by hand
- the retained fixture profile would not define one dedicated artifact root
  for guest-ready receipts
- the guest lane could require a receipt schema without `mprr` owning the
  concrete evidence producer that proves guest readiness

## Decision

`mprr` shall retain one dedicated VirtualBox VM guest-ready receipt probe that
proves the governed guest boundary before a guest-scoped procedure starts.

- the first `vi-history-suite` fixture profile shall define one dedicated
  guest-ready receipt root under
  `E:\VI History Suite\vm-review-capture\guest-ready-receipts`
- `mprr` shall provide one dedicated readiness probe at
  `scripts/runVirtualBoxVmGuestReadyProbe.js`
- the readiness probe shall resolve the governed guest lane through
  `procedures/vi-history-suite/virtualbox-vm-guest-review-capture.procedure-profile.json`
- the readiness probe shall retain one
  `virtualbox-vm-guest-ready-receipt-v1` receipt plus raw `showvminfo` and
  guest-probe logs under the governed guest-ready receipt root
- readiness remains authoritative only when the governed VM name, running VM
  state, guest-control access, `/var/lib/vihs/base-ready`,
  `/var/lib/vihs/vboxadd-installed`, and installed
  `svelderrainruiz.vi-history-suite` extension all hold
- when `--destroy-on-non-authoritative` is explicitly requested, the probe
  retains the non-authoritative receipt first and then destroys the probed VM
  lineage through retained cleanup evidence instead of leaving that failed
  lineage available for repair-in-place reuse
- drift from the governed VM name, missing guest credentials, guest-control
  failure, poweroff state, or missing installed extension shall downgrade the
  receipt to `non-authoritative` instead of silently over-claiming guest
  readiness
- the default guest credential source shall remain the operator-local
  `~/.codex/.sandbox-secrets/vihs-linux-vm-rebuild-password.txt` surface,
  with explicit override allowed through the probe arguments

## Consequences

The guest-capture lane now has an owned evidence producer instead of a missing
middle step. Future sessions can run one governed readiness probe, inspect one
retained receipt, and know whether the guest boundary is genuinely ready or
still blocked.

The repo also stops depending on remembered VM-inspection commands. The
machine-readable guest lane, the readiness receipt schema, and the receipt
producer now live in the same governed repo boundary. The same probe can also
enforce the no-lineage-reuse rule when one failed guest lineage should be
destroyed before later sessions continue from zero. That readiness probe now
follows the explicit zero-lineage kickoff lane defined in ADR-0016 and the
Marketplace-backed guest preparation lane defined in ADR-0017 instead of
acting as the first place where a previously drifted VM is discovered. ADR-0018
now narrows the public live control plane further by treating this probe as a
diagnostic proof surface instead of the main zero-lineage live entrypoint.
