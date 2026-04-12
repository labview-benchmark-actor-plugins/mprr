# ADR-0019: Zero-Lineage Live Progress Surface For Operator-Visible VM Runtime State

## Status

Accepted

## Context

The zero-lineage VirtualBox VM guest kickoff, preparation, and ready-from-zero
control plane already retains machine-readable receipts, but the operator still
has to reverse-engineer live state from logs, JSON files, or detached process
lists. That creates unnecessary friction precisely during the phases where the
operator needs to know whether to wait, continue the Ubuntu install, or expect
cleanup and retry.

The repo already governs:

- the laptop screen as the canonical live VM interaction target
- the secondary monitor as the expected operator observation surface for Task
  Manager and agent instructions
- operator-visible wait-budget text during review-capture sealing

What is missing is one governed live progress surface that reuses the retained
attempt lineage instead of inventing an ad hoc second control plane.

## Decision

`mprr` now provides one attempt-scoped Windows-host C# live progress surface
for the zero-lineage VirtualBox VM guest lanes.

The progress surface:

- is launched by the zero-lineage kickoff lane and prefers the secondary
  monitor when one is available, falling back to the primary monitor only when
  no secondary monitor exists
- reads one retained attempt-scoped JSON state file under the governed attempt
  output root instead of polling detached processes directly
- is updated by the zero-lineage kickoff runner, the guest preparation helper,
  the ready-from-zero control plane cleanup, the review-capture stop path, and
  the operator-event recorder stop path
- remains observational while the separate real-VM operator-control surface
  owns the governed start, stop, and abort boundary for the public
  ready-from-zero lane
- publishes retained phase, stage, operator-action, and wait-budget facts
  without changing the retained final receipt schemas
- now surfaces one completed `mprr` lower-layer gate stage and gate-passed
  summary before the real downstream `vi-history-suite` VM surface is treated
  as the next operator boundary, so the operator can see that the fiducial and
  timing proof was already owned and passed by `mprr`
- now retains per-stage `startedAt`, `lastAdvancedAt`, `deadlineAt`,
  `stalledAfterMilliseconds`, and `failureClass` facts so the same state file
  can distinguish healthy stage advancement from one stale or failed stage
  without creating one second late-stage diagnosis channel
- now switches the retained operator action from passive `wait` to one
  explicit stage-aware `restart` or `blocked` recovery instruction when the
  retained stage facts show one managed startup, cleanup, or sealing stage is
  late or failed
- now extends poisoned kickoff and ready-from-zero receipts with one retained
  `poisonedAttemptClassification` block that records the last completed stage,
  the first missing or failed stage, the missing or late evidence boundary,
  and the cleanup outcome for that lineage
- keeps the same shared state boundary as the authority location for one first
  startup watchdog slice plus one retained poisoned-receipt classifier instead
  of moving the governed artifact boundary again

The first retained watchdog slice is
`scripts/runZeroLineageStartupWatchdog.js`. It launches as one detached
supervisory process during kickoff, writes one independent supervisory receipt
under `watchdog-supervisor`, and poisons the attempt when the kickoff does not
advance through `bootstrap-shell-succeeded` within its governed deadline.

The governed shared state file is `vm-live-progress-state.json`, and the
surface session receipt is retained under the attempt-scoped
`live-progress-surface` directory.

## Consequences

Positive:

- the operator can see whether kickoff, preparation, or cleanup is actually
  progressing without reading logs manually
- the operator can see that `mprr` already passed the lower-layer fiducial and
  timing gate before the real fixture surface starts, instead of having to
  infer that trust boundary from hidden receipts or chat memory
- the operator can distinguish the governed start or stop boundary from the
  observational status boundary because the two surfaces no longer share the
  same responsibility
- the agent gets one clearer handoff boundary for when operator action is
  required
- the wait-budget progress from review-capture sealing is now visible in the
  same operator surface as the rest of the zero-lineage VM runtime
- the same surface now has one first independent watchdog boundary for early
  kickoff stalls and can evolve toward richer last-completed versus first-
  missing stage diagnosis without moving the governed artifact boundary again
- future sessions can read one retained stage timeline directly from the shared
  state file instead of inferring stage liveness from coarse status text only
- the operator no longer has to infer whether to keep waiting after the stage
  facts already show one managed late or failed boundary
- poisoned kickoff and ready-from-zero receipts now explain what progressed,
  what failed or never appeared, and how cleanup ended without requiring chat
  memory or manual log archaeology

Negative:

- the zero-lineage kickoff path now depends on one additional governed Windows
  surface
- docs and tests must keep the live progress state contract aligned with the
  zero-lineage lanes
- the first watchdog slice only covers the early kickoff boundary before
  `bootstrap-shell-succeeded`; the retained combined stalled-kickoff proof now
  has to stay aligned with the same watchdog, liveness, recovery-action, and
  poisoned-receipt contract instead of drifting into one ad hoc proof shape
