# ADR-0027: Dual-Packet Operator Control Session And Start-Stop Contract

## Status

Accepted

## Context

The dual-packet-stream roadmap requires one governed operator-control boundary
before live dual-packet capture begins. The operator must be able to start and
stop a run without relying on chat as the only control surface, and the
retained evidence must distinguish normal stop from emergency abort.

The operator-control branch needs one governed answer to:

- what the target-monitor start control is
- what the off-target stop control is
- what emergency abort backup is available
- what state transitions the control session must retain from arming through
  stop or abort

Without one frozen control-session contract, later live-capture work would be
free to invent inconsistent start, stop, and abort semantics or to collapse
all operator intent into one generic final status.

## Decision

The dual-packet-stream self-test lane shall use one separate operator-control
surface that is not the observational live progress surface.

The governed operator-control surfaces are:

- target-monitor start control id:
  `target-monitor-start-control`
- off-target stop control id:
  `off-target-stop-control`
- emergency abort hotkey binding:
  `Ctrl+Shift+F12`

The governed start countdown is:

- `5` seconds

This branch freezes:

- one operator-control session contract
- one operator-control lifecycle contract
- one explicit state timeline for start, stop, and abort transitions

## Operator-Control Session Contract

The governed session schema is
`mprr-dual-packet-operator-control-session-contract-v1`.

The retained operator-control session contract shall include at least:

- `schemaVersion`
- `controlSessionId`
- `targetMonitorRole`
- `targetMonitorControlId`
- `offTargetStopControlId`
- `emergencyAbortHotkey`
- `countdownSeconds`
- `controlSurfaceSeparationRule`

The governed target monitor role is:

- `target-monitor`

The control surface separation rule is:

- `operator-control surface shall remain separate from live progress surface`

## Operator-Control Lifecycle Contract

The governed lifecycle schema is
`mprr-dual-packet-operator-control-lifecycle-contract-v1`.

Future runtime control-session receipts such as
`operator-control-session.json` shall retain at least:

- `schemaVersion`
- `controlSessionId`
- `controlSessionState`
- `stateTimeline`
- `countdownStartedAtUtc`
- `countdownCompletedAtUtc`
- `startAcceptedAtUtc`
- `triggerIssuedAtUtc`
- `captureLiveAtUtc`
- `stopRequestedAtUtc`
- `abortRequestedAtUtc`
- `stopAcknowledgedAtUtc`
- `finalStopDisposition`
- `emergencyAbortAvailable`
- `authoritativeOutcome`

The governed lifecycle states are:

- `armed`
- `countdown-running`
- `countdown-completed`
- `start-accepted`
- `trigger-issued`
- `capture-live`
- `stop-requested`
- `abort-requested`
- `stop-acknowledged`
- `sealed`
- `aborted`

The governed final stop dispositions are:

- `sealed`
- `aborted`
- `cancelled-before-start`
- `failed-closed`

## Consequences

Positive:

- future live dual-packet runs can start and stop without using chat as the
  only control path
- the program will retain a separate control-session evidence boundary instead
  of overloading the observational live progress surface
- stop and abort intent become distinguishable in retained receipts

Negative:

- later implementation work now has to conform to these control ids, state
  names, and hotkey binding until one governed update changes them
- if the emergency abort binding proves unsuitable on some machines, the repo
  will need one retained contract update instead of one silent reassignment
