# ADR-0024: Dual-Packet-Stream Buffering Policy And Telemetry Contract

## Status

Accepted

## Context

`ADR-0021` and the dual-packet-stream roadmap require bounded-RAM behavior to
be governed before timing-authority, trigger, or live-capture work proceeds.
The raw artifact and correlation contract from `ADR-0023` is not sufficient on
its own because the short-packet and long-packet writers still need one exact
answer to:

- what bounded-RAM ring-buffer budgets each writer starts with
- how short-packet continuity is preserved before long-packet payload
  completeness when finite resources are exceeded
- what per-stream buffering telemetry must be retained so later optimization
  work is based on evidence instead of judgment

Without one frozen buffering policy, later dual-packet branches could make
incompatible assumptions about resource budgets, overflow behavior, or the
minimum telemetry needed to characterize RAM pressure.

## Decision

The next dual-packet-stream self-test phase shall use separate bounded-RAM ring
buffers for the short-packet and long-packet writers, with these governed
starting budgets:

- short-packet ring buffer:
  - byte budget: `16 MiB` (`16777216`)
  - packet budget: `32768`
- long-packet ring buffer:
  - byte budget: `256 MiB` (`268435456`)
  - packet budget: `512`

These are the governed starting defaults for the self-test transport phase.
Later optimization branches may tune them, but only through retained
optimization evidence and one updated governed buffering-policy receipt or
contract version instead of one silent code-only change.

This branch also freezes the machine-readable buffering-policy contract and the
per-stream telemetry receipt shape so later pressure, timing, trigger, and
consolidation work all target one authoritative bounded-resource model.

## Buffering Policy Contract

The governed buffering-policy schema is
`mprr-dual-packet-buffering-policy-contract-v1`.

The runtime policy artifact `dual-packet-buffering-policy.json` shall retain at
least:

- `schemaVersion`
- `packetSchemaId`
- `streams`
- `governedDegradationOrder`
- `policyChangeRule`

Each `streams[]` entry shall retain at least:

- `streamId`
- `runtimeFileName`
- `ringBufferKind`
- `byteBudgetBytes`
- `packetBudget`
- `preservationPriority`
- `overflowClassWhenBudgetExceeded`

## Governed Degradation Policy

The governed degradation order is:

1. classify long-packet spill lag
2. classify long-packet overflow and payload incompleteness
3. preserve short-packet continuity while short-packet budgets still hold
4. downgrade the run to non-authoritative when short-packet continuity can no
   longer be preserved inside the governed short-packet budgets

The governing rule is to preserve short-packet continuity before long-packet
payload completeness when finite resources are exceeded.

The short-packet stream is not allowed to lose priority simply because the
long-packet stream carries larger payloads.

## Per-Stream Telemetry Contract

The governed per-stream buffering telemetry schema is
`mprr-dual-packet-buffering-telemetry-contract-v1`.

Future runtime telemetry receipts such as
`short-packet-buffering-telemetry.json` and
`long-packet-buffering-telemetry.json` shall retain at least:

- `schemaVersion`
- `streamId`
- `byteBudgetBytes`
- `packetBudget`
- `pendingBytes`
- `pendingPackets`
- `maximumPendingBytes`
- `maximumPendingPackets`
- `overflowCount`
- `spillLagMilliseconds`
- `maximumSpillLagMilliseconds`
- `memoryWatermarkBytes`
- `lateWindowMemorySlopeBytesPerSecond`
- `degradationState`
- `authoritativeOutcome`

Telemetry shall be retained independently for the short-packet and long-packet
writers so future tuning can characterize RAM pressure without flattening both
writers into one blended metric.

## Consequences

Positive:

- later dual-packet branches now have one frozen bounded-RAM starting point
- short-packet continuity priority is explicit before live writers exist
- optimization work can compare before-and-after policy changes against one
  stable telemetry shape
- fail-closed gating can name one concrete buffering proof surface

Negative:

- later branches now need to conform to these starting budgets and telemetry
  fields until a governed tuning slice updates them
- live implementation work may reveal that the starting budgets are too loose
  or too tight for some machines, which will require one retained tuning change
  instead of one casual constant edit
