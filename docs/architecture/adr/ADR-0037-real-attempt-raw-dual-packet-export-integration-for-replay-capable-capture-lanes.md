# ADR-0037: Real-Attempt Raw Dual-Packet Export Integration For Replay-Capable Capture Lanes

## Status

Accepted

## Context

`ADR-0023` froze the governed raw dual-packet artifact family for the repo-owned
self-test transport direction:

- `short.tdms`
- `long.tdms`
- `dual-packet-manifest.json`
- `dual-packet-correlation-receipt.json`

That boundary existed in the lower-layer self-test and zero-copy proof surfaces,
but the real Windows-host capture lane, the real VM guest capture lane, and the
real zero-lineage supporting-runtime cleanup path still stopped too early. They
retained:

- sealed screen-evidence artifacts
- one operator-event transport TDMS segment
- stop and cleanup receipts

but they did not retain the raw dual-packet replay family under the real attempt
root. One real VM attempt therefore produced tens of thousands of captured
frames yet still lacked `short.tdms` and `long.tdms`, which is the wrong replay
boundary.

The correction must be explicit about scope. The repo already has one post-seal
consolidator, but that consolidator and its current reader path are not yet
streaming-safe for large real-attempt long-packet streams. So the immediate
correction is the raw dual-packet export family, not `consolidated.tdms`.

## Decision

The real capture lanes shall retain one streaming-safe raw dual-packet export
family under the same attempt root after both of these source receipts exist:

- one sealed `review-capture-final.json`
- one sealed `operator-event-recorder-final.json`

The governed real-attempt raw export family is:

- `short.tdms`
- `long.tdms`
- `dual-packet-manifest.json`
- `dual-packet-correlation-receipt.json`
- `short-packet-analysis-summary.json`
- `real-attempt-dual-packet-export-receipt.json`

The export shall bridge:

- actual sealed frame payload bytes from the retained review-capture run
  manifest
- actual operator-event transport packets from the retained operator-event
  transport segment

The export shall classify authority instead of suppressing artifacts. A
non-authoritative source attempt may still retain the raw export family, but the
retained export receipt shall state why the export is authoritative or
non-authoritative.

The Windows-host capture stop lane, the VM guest capture stop lane, and the real
zero-lineage ready-from-zero supporting-runtime cleanup path shall retain the
export receipt path and artifact paths in their machine-readable receipts. The
ready-from-zero lane shall fail closed when otherwise-authoritative supporting
runtime cleanup cannot retain one authoritative raw dual-packet export boundary.

This slice does not reopen the frozen governed transport schema `1.0`, and it
does not promise `consolidated.tdms`.

## Consequences

Positive:

- real attempts now retain replay-grade raw dual-packet artifacts instead of
  leaving only screen evidence plus operator-event transport
- the replay boundary is now consistent between lower-layer proof surfaces and
  real capture lanes
- historical real attempts can be backfilled into the raw export family without
  redefining the transport schema
- authority is classified explicitly instead of being inferred from missing or
  omitted files

Negative:

- stop and cleanup now do more work before the attempt is fully sealed
- the real-attempt exporter introduces one more governed retained artifact
  family that receipts and tests must track
- `consolidated.tdms` remains deferred until the consolidator and reader path
  are made streaming-safe for large real-attempt long-packet streams
