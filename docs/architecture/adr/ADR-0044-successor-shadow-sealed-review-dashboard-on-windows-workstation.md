# ADR-0044: Successor Shadow Sealed Review Dashboard on Windows Workstation

## Status

Accepted

## Context

`ADR-0043` required one real downstream successor-shadow adoption proof before
any dashboard package could begin. That proof now exists on the real
`virtualbox-vm-guest-ready-from-zero` lane and retained:

- successor shadow paired sealed segments beneath the real attempt root
- one authoritative advisory agent-feedback reader receipt
- one authoritative shadow authority-floor receipt
- one authoritative downstream adoption proof within the governed `10-second`
  sealed feedback budget

The next package should therefore not revisit the capture substrate or attempt
to promote successor artifacts above the current governed capture floor. The
next trustworthy step is one sealed-only local dashboard package on the Windows
workstation that consumes the retained successor shadow artifacts for review.

The user direction for this package is explicit:

- the dashboard is installed on the Windows laptop
- the operator points it at one artifact root
- the operator chooses one point in time and sees the image from that point
- the operator can inspect benchmark datapoints aligned to that same image
- screenshots remain fallback proof rather than the primary cognition path

## Decision

The next governed package is a sealed-only successor-shadow review dashboard on
the Windows workstation.

That package shall:

- consume retained real-attempt successor shadow artifacts only after sealing
- preserve the current governed capture floor and surface that authority
  classification explicitly in the dashboard
- resolve packet timestamps to retained successor shadow segments using the
  existing sealed publication and advisory reader boundary
- synchronize one benchmark graph surface with one packet-derived image surface
  plus screenshot fallback cross-check
- remain a local review consumer and not mutate attempt artifacts in place

The first dashboard package shall not:

- tail in-progress artifacts
- replace the current governed capture floor
- promote successor shadow feedback to authoritative capture truth
- skip the retained screenshot fallback proof

## Consequences

Positive:

- the repo can finally turn the retained successor shadow substrate into a real
  operator-facing review surface
- the dashboard uses the already-governed sealed publication boundary instead of
  inventing a second read path
- the operator gets one local timepoint-driven graph and image inspector on the
  Windows workstation without weakening the current authority floor

Negative:

- the first dashboard package remains sealed-only, so it does not yet remove
  all latency during live attempts
- the package adds a new local Windows review surface that must carry its own
  packaging and proof burden

Neutral:

- live-tail dashboard work remains explicitly downstream
- future authoritative successor promotion remains downstream
