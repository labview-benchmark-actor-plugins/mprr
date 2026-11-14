# ADR-0035: Real VM Operator-Control Ready Heartbeat And Crash Receipts

## Status

Accepted

## Context

ADR-0033 introduced the real VM operator-control-first boundary, and ADR-0034
introduced the live attempt-scoped fiducial plus stopwatch gate that must
follow operator start acceptance.

That still left one repeatable trust defect at the first visible gate:

- the launcher could retain a surface-session receipt before the operator
  surface was actually shown
- the ready-from-zero lane could treat that launch receipt plus an `armed`
  state file as enough evidence to tell the operator to press `Start`
- the operator-control surface could die before the operator ever saw a live
  start surface
- the lane retained no attempt-scoped crash receipt that explained why the
  operator-control boundary failed

That is the wrong boundary. The real VM lane should not become
operator-prompt-eligible until `mprr` has retained proof that the operator
surface is actually shown, currently alive, and still healthy enough to accept
the governed start action.

## Decision

The real VM operator-control surface shall gain one explicit liveness contract
before the ready-from-zero lane is allowed to prompt the operator.

The governed surface receipt package under
`operator-control/surface/` shall include:

- `vm-operator-control-surface-session.json`
- `vm-operator-control-surface-ready.json`
- `vm-operator-control-surface-heartbeat.json`
- `vm-operator-control-surface-crash.json` when the surface fails

The `ready` receipt shall be retained only after:

- the target-monitor start surface is shown
- the off-target stop surface is shown
- the start control is enabled
- the surface process identity is known

The `heartbeat` receipt shall retain one current
`lastSeenAliveAtUtc` fact while the operator-control session is expected to stay
interactive.

The `crash` receipt shall be retained when the operator-control surface throws
one unhandled exception, exits before governed readiness, or disappears before
the ready-from-zero lane has handed off past the start boundary. The retained
crash evidence shall include at least:

- process id when known
- failure time
- surface phase
- exception type or exit classification
- failure message
- stack trace when available

The ready-from-zero lane shall:

- fail closed before prompting the operator unless the ready receipt exists
- revalidate that the operator-control process is still alive and the heartbeat
  is still fresh before prompting the operator
- continue revalidating that liveness while waiting in `armed` and
  `countdown-running`
- fail closed immediately when readiness, heartbeat freshness, or process
  liveness is lost before kickoff

The retained operator-control state shall explicitly record:

- `surfaceStatus`
- `surfaceProcessId`
- `surfaceReadyAtUtc`
- `surfaceLastSeenAliveAtUtc`
- `surfaceCrashAtUtc`
- `operatorPromptEligible`

## Consequences

Positive:

- `mprr` can no longer ask the operator to press `Start` on soft evidence alone
- the first visible gate now has attempt-scoped ready and crash evidence
- future sessions can distinguish launch, ready, heartbeat loss, and crash
  failures without relying on chat reconstruction

Negative:

- the real VM operator-control boundary now has a stricter lifecycle contract
- the launcher, WinForms surface, and ready-from-zero lane must all stay
  aligned on the same ready and crash artifact family
- promotion now depends on more focused proof around operator-control liveness
