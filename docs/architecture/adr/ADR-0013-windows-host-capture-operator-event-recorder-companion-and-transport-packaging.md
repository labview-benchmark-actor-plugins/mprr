# ADR-0013: Windows-Host Capture Operator-Event Recorder Companion And Transport Packaging

## Status

Accepted

## Context

ADR-0012 gave the first `vi-history-suite` Windows-host capture lane one
retained machine-readable procedure boundary and the lower review-capture
envelope is now authoritative at `12 fps` on the observed host. That solved
the screen-evidence side of the lane, but it did not yet retain replayable
operator input alongside the authoritative frames.

The remaining gap was specific:

- the capture lane could retain authoritative screen evidence, calibration-
  oracle proof, and independent-witness evidence, but not one governed input
  transport for cursor path, click transitions, and replay-compatible keyboard
  input from the same attempt
- the operator workflow now expects the laptop screen to remain the canonical
  live target while the secondary monitor stays available for Task Manager and
  agent instructions, so the input recorder must not blindly retain keyboard
  activity from the observation monitor
- the existing transport and replay stack already knows how to consume TDMS-
  compatible cursor, click, keyboard, and trigger packets, so the missing work
  is to bridge real operator activity into that frozen `1.0` packet contract

## Decision

The first `vi-history-suite` Windows-host capture procedure lane shall gain
one attempt-scoped operator-event recorder companion plus one governed
transport packaging step under the same attempt output root.

- `mprr` shall provide one detached host operator-event recorder for the
  Windows-host capture lane through
  `scripts/startVmAttemptOperatorEventRecorder.js`,
  `scripts/stopVmAttemptOperatorEventRecorder.js`, and
  `scripts/recordWindowsHostOperatorEvents.ps1`
- that recorder shall be gated by the retained canonical source-monitor bounds
  from the Windows-host capture lane, retain pointer activity only while the
  cursor is inside those bounds, and retain keyboard transitions only while
  the foreground window remains on that canonical monitor
- the first governed keyboard slice shall retain replay-compatible keyboard
  transitions only: printable ASCII plus `Tab` and `Return`
- unsupported keyboard transitions shall not be silently converted into
  transport packets; they shall remain explicit summary findings so the event
  recorder authority can be downgraded instead of guessing replay semantics
- `mprr` shall package the retained raw operator-event JSONL log through one
  governed C# transport packager at
  `tools/review-capture-transport-recorder/ReviewCaptureTransportRecorder.csproj`
- that packager shall emit one TDMS-compatible segment, one
  `capture-bus.jsonl`, one `fixture-manifest.json`, and one
  `operator-event-transport-receipt.json` under the same attempt output root
- the packaged transport shall retain cursor-sample, click, and keyboard
  packets from the raw event log, map the source cursor coordinates directly
  into the retained transport coordinate fields for this first host-side
  capture slice, derive frame indexes from the authoritative capture FPS and
  sealed frame count, and add automatic governed `capture-start` and
  `capture-stop` trigger packets
- `scripts/runWindowsHostCaptureProcedureLane.js` shall start this recorder
  companion during `start`, link its session receipt into the retained capture
  session receipt, finalize it during `stop`, and retain one composite
  procedure-lane receipt that carries both review-capture lineage and
  operator-event transport lineage

## Consequences

The first authoritative Windows-host capture lane now retains more than video.
One governed attempt can keep authoritative full-screen evidence plus one
replay-ready operator-event transport in the same attempt root without
inventing a parallel control plane.

The canonical laptop-screen policy is also now enforced technically, not only
described in prose. Keyboard activity from the secondary observation monitor
is ignored by design, which matches the governed workflow where Task Manager
and agent instructions remain on the secondary monitor while the laptop screen
is the capture target.

This is still a bounded first slice. The operator-event transport currently
captures replay-compatible keyboard input plus automatic governed start/stop
triggers; it does not yet claim full arbitrary-key coverage, rich operator
annotations, or frame-image packetization inside the event transport itself.
Those remain later extensions to the lane rather than hidden assumptions in
the first authoritative capture-to-transport bridge.
