# ADR-0004: Synthetic VM Replay Proof Before Real VM Injection

## Status

Accepted

## Context

`mprr` now has a reader-driven normalized replay plan, but it does not yet have
one governed real-VM input injector. The next safe step is to prove that the
normalized replay plan can bind to the existing VirtualBox-target VM profile
boundary and produce one ordered replay action ledger without requiring a real
operator-guided VM session.

That proof should stay synthetic first so the repo can validate packet order,
mapped VM-client coordinates, keyboard continuity, trigger and annotation
markers, and rollover-derived frame references before a later slice spends
operator time or introduces a real VM input transport.

## Decision

- `mprr` shall keep one synthetic VM replay proof lane ahead of any real VM
  input injection lane
- the synthetic proof consumes the governed reader replay plan rather than
  reparsing retained TDMS-compatible transport bytes independently
- the synthetic proof binds to one governed VirtualBox VM profile and VM name
  so replay targets remain aligned to the existing `mprr` VM automation
  boundary
- the synthetic proof retains one ordered replay action ledger plus one proof
  receipt under the first fixture lane's governed artifact root
- pointer and click replay actions use retained mapped VM-client coordinates as
  the primary replay target; annotations, triggers, and frame references remain
  ordered markers instead of being discarded
- the synthetic proof fails closed when replay-plan projection fails or when
  required mapped coordinates or monotonic packet-order facts are absent

## Consequences

`mprr` can now prove that the replay plan is sufficient to drive one VirtualBox
target surface synthetically before adding a real injector. The next slice can
focus on a real VM replay adapter or a synthetic-to-real bridge without
reopening the normalized replay contract itself.
