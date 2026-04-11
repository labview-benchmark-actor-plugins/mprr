# ADR-0028: Dual-Packet Optimization Telemetry And Comparative Tuning Receipts

## Status

Accepted

## Context

The dual-packet live-capture slice now retains authoritative `short.tdms` and
`long.tdms`, but `MPRR-REQ-096` requires more than one successful run. The
repo-owned self-test lane must exercise the bounded-RAM policy through burst,
soak, and resource-pressure profiles and retain comparative evidence that can
drive tuning decisions before downstream fixture work is promoted.

Without one explicit optimization telemetry contract, later tuning work would
either:

- rely on ad hoc judgment instead of one retained baseline-versus-tuned record
- overfit to one profile without proving the same policy on burst, soak, and
  pressure classes
- change budgets, spill thresholds, or degradation policy without a portable
  receipt set that explains why the newer tuning is preferred

## Decision

The dual-packet self-test lane shall retain one comparative optimization
receipt set over three governed profile classes:

- `burst`
- `soak`
- `resource-pressure`

Each governed profile shall retain at least two variants:

- `baseline`
- `tuned`

The comparative optimization entry point is:

- `npm run review:capture:self-test:dual-packet-optimization`

## Runtime Artifacts

The governed receipt-set schema is:

- `mprr-dual-packet-optimization-receipt-set-v1`

Each profile receipt shall use:

- `mprr-dual-packet-optimization-profile-receipt-v1`

Each retained runtime stream-telemetry receipt shall use:

- `mprr-dual-packet-buffering-telemetry-v1`

The optimization receipt set shall retain at least:

- one contract receipt path for the bounded-RAM policy
- one per-profile receipt path for `burst`, `soak`, and `resource-pressure`
- one preferred variant per profile
- one improvement classification per profile
- one explicit next gate pointing at post-seal consolidation

Each profile receipt shall retain at least:

- `profileName`
- `tuningChangeCategory`
- `frameCount`
- `frameIntervalMilliseconds`
- `environment`
- `preferredVariant`
- `shortContinuityPreserved`
- `improvementClassification`
- `profileOutcome`
- one `baseline` section
- one `tuned` section

Each `baseline` or `tuned` section shall retain at least:

- `attemptId`
- `outputDirectory`
- `liveCaptureReceiptPath`
- `shortPacketTelemetryPath`
- `longPacketTelemetryPath`
- the exact tuning facts for byte budgets, packet budgets, spill thresholds,
  and long-packet degradation policy

## Governed Comparison Rules

The governed comparison rules are:

- short-packet continuity remains the priority condition across all profiles
- `burst` tuning must show how buffer-budget changes affect long-packet
  overflow or payload completeness
- `soak` tuning must show how spill-threshold changes affect long-running
  backlog classification
- `resource-pressure` tuning must show how degradation-policy changes affect
  long-packet backlog handling before short-packet continuity is placed at risk

The preferred variant may change per profile, but the receipt set shall fail
closed if the profile cannot retain one explicit preferred variant and one
portable explanation of why it is preferred.

## Consequences

Positive:

- the repo now retains comparative evidence instead of one isolated pressure
  anecdote
- tuning decisions become portable across future sessions
- later post-seal consolidation and fail-closed gating work can depend on one
  concrete optimization proof set

Negative:

- optimization receipts now become a governed deliverable instead of one
  temporary experiment
- later buffer-policy changes must update the comparative tuning evidence when
  the preferred variant changes
