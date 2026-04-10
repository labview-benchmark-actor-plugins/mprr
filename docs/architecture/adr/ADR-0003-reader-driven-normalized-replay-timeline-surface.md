# ADR-0003: Reader-Driven Normalized Replay Timeline Surface

## Status

Accepted

## Context

The frozen TDMS-compatible `1.0` transport contract is now strong enough to
support the next layer: a replay-side surface that later VM automation can
consume without reparsing raw packet bytes ad hoc. That surface needs to stay
reader-owned so record and replay continue to meet at one governed binary
boundary.

The retained transport keeps packet sequence, segment index, segment-relative
timestamps, frame index, and packet payload bytes. Segment-relative timing can
reset at rollover boundaries, so higher layers also need one deterministic
logical replay timeline that is stitched from retained segment order without
pretending to recover wall-clock continuity that was never retained.

## Decision

- the governed C# reader owns the replay-time projection boundary between
  retained authoritative transport segments and higher-level replay consumers
- the reader may project one normalized replay plan from either one retained
  segment or one fixture-manifest-defined retained segment set
- the replay plan preserves packet sequence, segment index, segment path,
  frame index, and each packet's retained segment-relative timestamp
- the replay plan exposes one stitched logical replay timeline that uses a
  minimal seam tick only when needed to keep cross-segment replay order
  monotonic; that logical timeline is not wall-clock truth
- the replay plan derives replay-oriented cursor-path, click, keyboard-path,
  operator-annotation, governed-trigger, ungoverned-trigger, and frame-
  reference views directly from retained binary packets
- manifest-driven replay projection fails closed when any referenced segment is
  damaged, non-authoritative, or out of monotonic packet or segment order
  instead of continuing partial replay from mixed-quality inputs

## Consequences

`mprr` now has one governed replay-side surface that later VM automation can
consume directly. The higher layer can reuse a deterministic normalized replay
plan while still retaining the underlying TDMS-compatible segment bytes as the
authority source. The reader remains responsible for refusing damaged transport
before later replay or analysis work spends operator time.
