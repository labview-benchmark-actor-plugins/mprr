# ADR-0047: In-Band Subject-Under-Test Operator Trigger Milestones And JSONL Sidecar Contract

## Status

Accepted

## Context

`ADR-0026` and `ADR-0027` froze the dual-packet trigger coordinator and
target-monitor operator-control session for `mprr`'s own capture harness, and
`ADR-0046` (`MPRR-REQ-182`) published `contracts/mprr-shared-contract.v1.json`
(`contractRevision: 1`) as the upstream wire contract vendored by downstream
repositories (`labview-benchmark-actor`, `vi-history-suite`).

When benchmarking an interactive LabVIEW Subject-Under-Test (such as the `wei`
testbench UI), the capture ring starts before the operator clicks the LabVIEW
front-panel `Start` control. `mprr/capture-ring-packet@1` already defines
`dhash64 = 0` as a pure timing marker with no frame, yet `milestoneIds` (`1..4`)
previously covered only boot/mesh milestones, and no shared JSONL sidecar schema
existed for an external SUT process to append operator `Start`/`Stop` triggers
into an active run directory.

## Decision

Advance `contracts/mprr-shared-contract.v1.json` to `contractRevision: 2` under
`MPRR-REQ-182`:

1. Allocate `"5": "OPERATOR-START"` and `"6": "OPERATOR-STOP"` in
   `mprr/capture-ring-packet@1` `milestoneIds`, narrowing
   `reservedMilestoneIdRange` from `[5, 255]` to `[7, 255]`.
2. Publish `mprr/operator-trigger@1` (alias
   `labview-benchmark-actor/operator-trigger@1`, `kind: "jsonl-record"`),
   requiring `schema`, `id`, `milestoneId`, `milestoneName`, `kind`,
   `sourceKind`, `epochMs`, `timingTicks64` (nullable), `testId` (nullable),
   `emittedAtUtc`, and `label`, with `allowedMilestones` `5` and `6`.
3. Add `"markers"` and `"operatorTriggers"` to `optionalRecordFields` on
   `mprr/launch-capture@1`.
4. Extend `scripts/loadSharedContract.js` to fail closed on malformed
   `jsonl-record` contracts or invalid `allowedMilestones` maps.

## Consequences

- `mprr/capture-ring-packet@1` stays 24 bytes at `packetVersion: 1`.
- Downstream consumers (`labview-benchmark-actor` `ADR-0086` / `ADR-0103` and
  `diadem-reviewer-station` `ADR-0008` / `ADR-0025`) share one pinned upstream
  wire definition for `OPERATOR-START` and `OPERATOR-STOP`.
