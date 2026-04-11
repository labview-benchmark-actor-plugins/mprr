# ADR-0010: Machine-Readable `vi-history-suite` Fixture Profile Binding

## Status

Accepted

## Context

`mprr` already treated `vi-history-suite` as the first governed fixture repo
and already retained canonical artifact roots under `E:\VI History Suite`.
However, the replay stack still carried those defaults as repeated string
literals across the synthetic proof, bridge, controller, plan, actuator, and
attempt scripts.

That left one governance gap:

- the first fixture lane existed in documentation, but not as one
  machine-readable profile inside `mprr`
- replay defaults could drift between scripts without one retained source of
  truth
- receipts could prove local replay outcomes without retaining which fixture
  profile defined their default artifact roots and monitor policy

The same first-fixture lane also now has one governed live-monitor policy:

- the canonical live Windows-host replay target is the laptop screen, treated
  as the Windows primary monitor
- the operator workflow expects a secondary monitor to remain available for
  Task Manager review and agent instructions
- explicit non-primary target selection remains allowed for proof and special
  workflow cases

## Decision

- `mprr` shall retain one governed machine-readable fixture profile for the
  first `vi-history-suite` fixture lane at
  `fixtures/vi-history-suite.fixture-profile.json`
- that profile shall define the canonical Linux and Windows artifact roots for
  the first fixture lane, including the dedicated guest kickoff attempt root,
  the dedicated guest preparation attempt root, the dedicated guest-ready
  receipt root, the governed replay output roots, the governed Windows-host
  monitor policy, and the published Marketplace source for the installed
  `svelderrainruiz.vi-history-suite` extension
- the replay stack shall resolve its default output roots from that retained
  fixture profile rather than from duplicated hard-coded path literals
- replay receipts and staged replay envelopes shall retain fixture-profile
  lineage so future sessions can identify which fixture boundary governed the
  run
- replay surfaces that consume retained upstream replay receipts or envelopes
  shall fail closed when an explicit retained fixture id disagrees with the
  operator-selected fixture profile

## Consequences

The first fixture lane now has one authoritative machine-readable binding
inside `mprr`, not just a narrative boundary in README and ADR text. The
synthetic proof, VirtualBox bridge, VirtualBox guest adapter, host-governed
controller, Windows-host plan, Windows-host actuator, and attempt runner all
derive their default replay roots from the same retained profile. The same
profile now also governs the dedicated guest kickoff attempt root for the first
fresh-VM GRUB kickoff lane, the guest preparation attempt root for the first
Marketplace-backed guest preparation lane, and the published extension source
those guest receipts are expected to install.

Future fixture lanes can add their own governed profiles without redefining the
replay scripts one path literal at a time. Future sessions also inherit one
retained fixture lineage in replay evidence instead of inferring it from output
directory conventions alone.
