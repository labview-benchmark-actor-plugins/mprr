# ADR-0030: Dual-Packet Fail-Closed Gate And Fixture Enforcement

## Status

Accepted

## Context

The dual-packet self-test lane now retains authoritative short-packet and
long-packet live artifacts, post-seal consolidation receipts, and the contract
receipts for operator control, timing authority, trigger handshake, and
buffering policy. `MPRR-REQ-092` and `MPRR-REQ-103` require one explicit
fail-closed gate that:

- enumerates the minimum required dual-packet proof set
- classifies which prerequisite is missing, stale, or non-authoritative
- blocks downstream fixture or operator-heavy procedure work when that proof
  set is not authoritative

Without a separate gate contract, the downstream `vi-history-suite` fixture
lane would still depend on judgment about whether the lower-layer proof is
fresh enough and complete enough to trust.

## Decision

`mprr` shall retain one governed dual-packet fail-closed gate at:

- `npm run review:capture:self-test:dual-packet-gate`

The gate shall retain one receipt with the schema:

- `mprr-dual-packet-fail-closed-gate-receipt-v1`

The minimum required proof set is:

- `short.tdms`
- `long.tdms`
- `dual-packet-manifest.json`
- one control-session receipt
- one timing-authority receipt
- one trigger-handshake receipt
- one per-stream buffering receipt set with preferred-variant telemetry paths
- one consolidation receipt
- one verification receipt

Those receipts may reference supporting contract artifacts such as
`operator-control-session.contract.json`,
`timing-authority-heartbeat.contract.json`, and
`trigger-handshake.contract.json`, but the gate shall classify the retained
receipt as the authoritative promotion boundary.

The gate shall classify each proof item as:

- `authoritative`
- `missing`
- `stale`
- `non-authoritative`

## Fixture Enforcement

The `vi-history-suite` fixture profile now declares the lower-layer gate with:

- `gateType = "dual-packet-proof-set"`
- one live-capture evidence root
- one operator-control evidence root
- one timing-authority evidence root
- one trigger-handshake evidence root
- one buffering-evidence root
- one consolidation-evidence root
- one fixture-scoped gate-receipt root

The fixture entrypoints shall continue to enforce the lower-layer gate through:

- `scripts/enforceFixtureSelfTestGate.js`

When the gate is blocked, the public fixture procedure lane shall fail closed
before it spends downstream operator or fixture time.

When the gate is authoritative and the downstream lane proceeds, the governed
kickoff live-progress state and kickoff receipt shall surface that
authoritative gate outcome and the retained gate receipt path before the real
`vi-history-suite` VM surface is treated as the next operator boundary. The
fiducial and timing proof remains one `mprr` responsibility even when the next
surface is one downstream fixture procedure.

## Blocking Rules

The gate shall block downstream promotion when any required proof item is:

- missing
- stale beyond the governed age window
- non-authoritative by its retained authority outcome

The gate shall retain:

- one `blockingReasons` list
- one per-proof classification entry
- one explicit `allow-downstream-promotion` or `refresh-dual-packet-proof-set`
  next action

## Consequences

Positive:

- downstream fixture work is protected from lower-layer drift
- future sessions can see the exact missing, stale, or degraded prerequisite
- fixture entrypoints no longer rely on the earlier stress-only gate

Negative:

- the dual-packet proof set becomes one maintained promotion surface
- newer contract roots and retained receipts must stay fresh enough for the
  gate to pass
