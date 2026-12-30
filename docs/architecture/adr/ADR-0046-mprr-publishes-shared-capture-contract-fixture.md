# ADR-0046: mprr Publishes the Shared Capture Contract Fixture

## Status

Accepted

## Context

Two downstream projects carry their own copies of contracts that `mprr`
defines:

- `labview-benchmark-actor` absorbed the ring-buffer model under its
  `experiments/mprr-ring/` tree. Its ADR-0009 declares that copy self-owned.
  Later it added three wire contracts on top: the 24-byte capture-ring packet,
  the launch-capture dual-packet record, and the boot-benchmark record.
- `vi-history-suite` keeps byte-identical copies of the C# transport tools
  under `tools/tdms`.

The copies have already drifted from the specification. The downstream
absorbed-constants gate attributes the `1.10` admission safety factor to
`MPRR-REQ-110`, but before this ADR that requirement did not state the value.
The value lived only in the ring implementation and in one roadmap formula.

The operator decided that `mprr` is upstream for these contracts and publishes
one reference fixture that downstream projects gate against.

## Decision

`mprr` publishes `contracts/mprr-shared-contract.v1.json`
(`mprr-shared-contract-v1`). The fixture carries:

- the governed constants: the 100 ns timing tick rate, the `45 second` block,
  the three-block horizon, the `1 percent` and `5 percent` block-boundary
  limits, the `1.10` admission capacity safety factor, and the default and
  minimum ring capacities;
- for each constant, the governing requirement, and, in the private bindings
  file described below, at least one binding: the
  requirement wording that states the value, the source pattern in this
  repository that implements it, or both. The timing tick rate and the ring
  capacities are bound to sources only, because no requirement states them.
  The `1 percent` normal-load limit is bound to requirement wording only,
  because it is a target that no code checks;
- one canonical identifier (`mprr/<name>@<major>`) for each shared wire
  contract, with the downstream identifiers already in use listed as accepted
  aliases;
- the wire shape of each contract: the field layout and fail-closed version
  rule of the capture-ring packet, and the required fields of the
  launch-capture and boot-benchmark records.

`scripts/loadSharedContract.js` validates the fixture and fails when it
disagrees with the requirement text or with the bound implementation sources.
Each binding must carry exactly one number, and that number must equal the
fixture value. For example, a pattern edited to `15.0` does not satisfy a
value of `5`.
`TEST-UNIT-143` runs it in the merge-request gate.

Evolution rules:

- Any change to a constant value or a wire shape increments
  `contractRevision`, and changes the governing requirement in the same merge
  request.
- An incompatible wire change creates a new canonical major identifier. A
  canonical identifier or alias is never reused for a different shape, and
  aliases are never removed within a major version, so records that are
  already sealed stay valid.

Publication boundary (`v0.1.1`): `mprr` is private, and some downstream
projects are public. The published contract therefore carries only values,
units, requirement identifiers and wire shapes. The verification bindings
(requirement wording and implementation source patterns) live in
`contracts/mprr-shared-contract.bindings.json`, which is never vendored.
The validator rejects a published contract that carries `boundTo` or
`requirementText`, and requires the bindings file to cover exactly the
published constants.

Downstream projects vendor only the contract file from a tagged `mprr` release,
record the tag and the file's SHA-256, and gate their own implementations
against it.
The implementations stay downstream and dependency-free. Only the contract
comes from `mprr`.

## Consequences

- A downstream gate can cite one versioned upstream source for every shared
  constant, instead of attributing values to requirement text that does not
  carry them.
- `labview-benchmark-actor` needs a decision record that supersedes its
  ADR-0009: the implementation stays self-owned, but the contract is pinned to
  this fixture.
- The capture-ring packet, launch-capture and boot-benchmark contracts have no
  implementation in this repository. Here they are checked for internal
  consistency only. The binding to running code is checked downstream, where
  that code lives.
- The constant bindings in this repository are checked against source text.
  Executing the C# tools that use them needs the Windows/.NET lane.
