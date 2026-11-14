# ADR-0029: Dual-Packet Post-Seal Consolidation Artifact And Verification Contract

## Status

Accepted

## Context

The dual-packet self-test lane now retains authoritative `short.tdms`,
`long.tdms`, the shared manifest, and the correlation receipt. `MPRR-REQ-089`,
`MPRR-REQ-090`, and `MPRR-REQ-102` require one governed post-seal step that:

- preserves the raw short-packet and long-packet streams
- emits one portable consolidated artifact
- retains explicit merge and verification evidence
- publishes visible post-seal progress with merge status and ETA

Without a separate consolidation contract, later sessions would not know:

- what the consolidated artifact actually embeds
- whether a produced artifact is authoritative, degraded, or failed
- whether post-seal work is progressing normally or stalled

## Decision

`mprr` shall retain one governed C# post-seal consolidation step exposed
through:

- `npm run review:capture:self-test:dual-packet-consolidate`

The consolidator shall preserve the raw packet streams and emit:

- `consolidated.tdms`
- `dual-packet-consolidation-receipt.json`
- `dual-packet-verification-receipt.json`

The post-seal runner shall also update one visible:

- `vm-live-progress-state.json`

The current consolidated artifact format is one governed portable binary
container that embeds:

- the shared manifest bytes
- the correlation receipt bytes when present
- the verification receipt bytes
- the raw `short.tdms` bytes
- the raw `long.tdms` bytes

This artifact is a post-seal portability surface. It does not replace the raw
stream artifacts as the primary retained evidence.

## Runtime Artifacts

The consolidation receipt schema is:

- `mprr-dual-packet-consolidation-receipt-v1`

The verification receipt schema is:

- `mprr-dual-packet-verification-receipt-v1`

The consolidation receipt shall retain at least:

- `attemptId`
- `runId`
- `mergePolicy`
- `startSkewTicks`
- `stopSkewTicks`
- `mergeAuthorityClass`
- `verificationOutcome`
- `verificationReceiptPath`
- `consolidatedArtifactRelativePath`
- `preservedRawStreamPaths`
- `consolidatedBytes`
- `consolidatedArtifactSha256`

The verification receipt shall retain at least:

- `attemptId`
- `runId`
- `verificationOutcome`
- `mergeAuthorityClass`
- `manifestCoherenceOutcome`
- `shortStreamVerificationOutcome`
- `longStreamVerificationOutcome`
- `correlationCompletenessOutcome`
- `startSkewTicks`
- `startSkewClass`
- `stopSkewTicks`
- `stopSkewClass`
- per-frame correlation classifications
- drift-class counts
- retained issues

## Authority Classification

The governed merge classes are:

- `authoritative-merge`
- `non-authoritative-merge`
- `failed-merge`

The governed verification outcomes are:

- `authoritative`
- `non-authoritative`
- `failed`

The consolidator shall classify, not flatten, at least:

- missing raw-stream artifacts
- manifest absence or manifest incoherence
- short-packet or long-packet verification failure
- missing, late, or mismatched frame correlation
- excessive start skew
- excessive stop skew

## Live Progress Contract

The post-seal runner shall publish one visible `post-seal-consolidation` stage
through `vm-live-progress-state.json` with at least:

- `startedAt`
- `lastAdvancedAt`
- `deadlineAt`
- `failureClass`
- `progressPercent`
- merge status detail
- ETA detail

The runner shall set the operator action to:

- `wait` while consolidation is still progressing
- `complete` for `authoritative-merge`
- `blocked` for `non-authoritative-merge` or `failed-merge`

If the consolidator process itself fails before retaining governed receipts, the
post-seal runner shall classify that as one failed post-seal stage instead of
leaving the progress state stuck at `running`.

## Consequences

Positive:

- post-seal work becomes portable and evidence-bearing
- the operator can distinguish long-running merge work from a stall
- later fail-closed gating can depend on one concrete consolidation proof
  boundary

Negative:

- the consolidated artifact format is now a governed compatibility surface
- later packet-merge changes must preserve the raw evidence boundary and update
  the verification rules explicitly
