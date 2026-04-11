# ADR-0005: VirtualBox Shared-Folder Replay Bridge Before Guest Input Adapter

## Status

Accepted

## Context

`mprr` now has a reader-driven replay plan and a synthetic VirtualBox-target
replay proof, but it still does not have one governed guest-side input adapter
that can execute pointer, click, and keyboard actions inside the VM.

The existing Oracle VirtualBox host CLI is not enough on its own for the whole
replay surface because it can inject keyboard strings or scancodes, but it does
not provide the same governed host-side pointer injection path for mapped
VM-client cursor coordinates. The next safe step is therefore one bridge that
stages the replay actions through the governed VirtualBox shared-folder
boundary that `mprr` already owns.

## Decision

- `mprr` shall provide one VirtualBox shared-folder replay bridge ahead of any
  governed guest-side input adapter
- the bridge consumes one retained synthetic VM replay proof receipt and its
  authoritative action ledger rather than reparsing the TDMS-compatible
  transport directly
- the bridge revalidates the synthetic proof receipt schema, action-ledger
  digest, monotonic packet order, monotonic logical replay timeline, and
  governed VM profile consistency before staging any replay input
- the bridge stages one replay-bridge envelope plus one ordered replay-bridge
  action ledger into the governed VirtualBox shared-folder boundary for the
  target VM profile and VM name
- pointer, click, keyboard, annotation, trigger, and frame-reference actions
  remain ordered replay facts in the staged bridge ledger instead of being
  collapsed into only keyboard-capable host CLI commands
- the bridge fails closed when the retained synthetic proof has drifted or when
  profile or action facts no longer match the governed replay boundary

## Consequences

`mprr` now has one concrete bridge from retained replay proof into the real VM
boundary it already governs, without pretending the host CLI alone can cover
the full input surface. The next slice can add one governed guest-side replay
adapter that consumes the staged shared-folder envelope and executes the input
actions inside the VM.
