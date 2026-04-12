# ADR-0039: Real VM Live-Progress Surface Hard Gate And Published Binary Boundary

## Status

Accepted

## Context

`ADR-0019` made the Windows-host live progress surface the governed
observational surface for the zero-lineage VM lanes, and `ADR-0036` plus
`ADR-0038` extended that surface through stop sealing and post-seal
consolidation.

But the real attempt `vihs-vm-guest-ready-from-zero-20260412-170106z` exposed
one harder boundary defect:

- Windows Application Control blocked
  `tools/review-capture-live-progress-surface/bin/Debug/net8.0-windows/ReviewCaptureLiveProgressSurface.dll`
- the Windows event evidence showed Code Integrity `3033`, `3077`, and `3118`
  plus one `.NET Runtime` `FileLoadException` with `0x800711C7`
- the ready-from-zero lane still continued because the live progress surface
  was treated as one best-effort sidecar instead of one hard operator-trust
  boundary

That is the wrong control plane. If `mprr` says the live progress surface is
the governed operator-visible observation boundary, then a blocked or crashed
surface cannot be allowed to disappear silently while the lane continues.

The attempt also exposed a second problem: the current launcher builds the
surface from the repo-local `bin/Debug/net8.0-windows` path and launches it
through `dotnet.exe`. That is acceptable for local diagnostics, but it is not
the right authoritative boundary for the public real VM lane on one Windows
host with application-control policy.

## Decision

For the public real zero-lineage VM lanes, the governed live progress surface
shall become one hard gate with one governed published Windows binary launch
boundary.

`mprr` shall:

- fail closed when the live progress surface cannot reach governed readiness,
  is blocked by application-control policy, crashes, or loses liveness while
  the lane still depends on that visible observation surface
- retain one explicit launch-boundary receipt and one explicit failure receipt
  under the attempt-scoped `live-progress-surface/` directory
- capture Windows event evidence for policy-blocked launches when available,
  including Code Integrity and Windows Error Reporting facts needed to explain
  why the surface did not become authoritative
- treat repo-local `bin/Debug/.../ReviewCaptureLiveProgressSurface.dll`
  launches as diagnostic-only for this surface
- require one governed published Windows binary boundary, with retained
  provenance and version identity, before the real public lane treats the live
  progress surface as authoritative

The retained receipt family for this surface shall expand to include at least:

- `vm-live-progress-surface-session.json`
- `vm-live-progress-surface-ready.json`
- `vm-live-progress-surface-heartbeat.json`
- `vm-live-progress-surface-launch-boundary.json`
- `vm-live-progress-surface-failure.json` when launch, policy, or runtime
  failure occurs

The public ready-from-zero lane shall not continue toward kickoff,
preparation, guest-ready, or stop-path observation on soft evidence alone. If
the live progress surface cannot prove readiness and continued liveness from
the governed published boundary, the lane shall poison the attempt explicitly.

## Consequences

Positive:

- `mprr` stops pretending the operator-visible live progress surface is
  optional when the requirements say it is governed
- Smart App or Code Integrity blocks become retained, classifiable failures
  instead of silent side effects
- the repo gains one cleaner separation between diagnostic local DLL launches
  and the authoritative public Windows-host surface boundary
- future live attempts can prove that the visible observation surface was
  healthy from an approved binary path before the lane continued

Negative:

- the public real VM lane will block more often until the published binary
  boundary is retained
- the launcher, live progress surface, and ready-from-zero lane must all align
  on one stricter liveness and failure contract
- promotion now depends on one extra proof package for blocked-launch and
  healthy-launch cases
