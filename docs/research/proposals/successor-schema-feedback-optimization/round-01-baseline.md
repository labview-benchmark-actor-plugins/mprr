# Successor Schema Feedback Optimization Proposal

## Round 1 Baseline

Status:
- exploratory
- not yet promoted into ADR / SRS / RTM / roadmap
- intended to preserve flow even if chat compacts

Branch:
- `feature/successor-schema-feedback-optimization`

Baseline source:
- chat-origin proposal, also retained by the user at [new 17.txt](/mnt/c/Users/sveld/Downloads/new%2017.txt)

## Baseline Proposal Text

```text
I need to iterate on an optimization proposal with you. I will list my assumptions for mprr, followed by my optimization proposal:

A) Current MPRR Assumptions

Short-packet assumptions:
1. frame-end header has a component to store user events.
2. frame-start and frame-end headers contain a component on the header to stamp a timestamp.
3. short packets have no payload, only headers.
4. Timestamp is taken from a timing-source shared by long-packet headers.
5. A short-packet TDMS holds sequences of frame-start/frame-end packets.
6. A short-packet TDMS file metadata that contains information about the specific TDMS file, and the information is defined at the time of file creation.
7. Frame-start and frame-end are serialized without data between them that would signal a transition between a frame-start and a frame-end, or a frame-end to a frame-start.
8. Frame-end header holds events such as keyboard, mouse, etc.

Long-packet assumptions:
1. timestamp is taken by the same short-packet timing-source.
2. A long-packet TDMS holds sequential long-packets that are serialized.
3. There is no packet between long-packets that signals a transition from long-packet to long-packet.

B) Optimization proposal

1. Define a short packet frame-start that would contain benchmark datapoints for disk active-time, CPU, RAM usage, transfer-rate, and available storage.
2. Benchmark payload uses E to measure disk related datapoints.
3. If the framerate is 12fps, then there are 12 benchmark data points per second.
4. Introduce the known payload on the long-packet TDMS structure to separate long packets.
5. Introduce the known payload on short-packet TDMS structure to separate short packet packets.
6. The defined payload shall be called a "synchronization-pattern", and it helps to have a clear separation between current packet header and previous packet.
7. Establish determinism on critical components by leveraging a 4-wire handshake.
8. Design a mode called "continuous measurement" that leverages the ring-buffer.
9. "Continuous measurement" mode stores data to disk continuosly.
10. If ring-buffer used the default of 45 seconds, then continuous mode holds TDMS files that contain around 45-seconds.
11. if ring-buffer time parameter is set to 10 seconds, then continuous mode stores 10-seconds
12. Define a new packet structure additional to the long and short packets called "synchronization pattern"
13. Synchronization pattern packets will be stored on its own TDMS, just as there is a TDMS for long and short packets.

C) What i am looking to replace.
1. The method used by agents that requires taking screenshots from the target monitor in order to have feedback.

D) What i think this brings to MPRR and why i think it is important.
1. Storing data into multiple TDMS files means that the TDMS has been sealed and can be read by the agent without getting in the way of data transfer to TDMS, since the file reference will be closed and will not compete with recording if an agent reads it to get an immediate feedback.
2. If the default for file-split is 45-seconds, then the agent have a lag of 45-seconds on the feedback, since the file needs to close its reference in order to be read by the agent.
3. Establish the foundation for a dashboard i can use that i can point to an artifact folder. A user can leverage this dashboard by selecting a point in time, and the image is shown from that specific point in time. The specific image from the specific point in time gets shown by clicking on the benchmark graph, that has an X Axis of the time used to navigate the TDMS structure(s) to retrieve the image and the data point.
4. dashboard would have first-class usability requirements, and first class UX and devX requirements.
5. dashboard is installed on my windows laptop, and i can use it to review a session's performance, and have a mechanism for a user to see what the benchmark datapoints were at the time of the image that was taken.

E) What i ask of you now.
1. Start a first round of questions you will have after reading this proposal in order to assume nothing. Create a feature branch after i answer the first round of questions so you can store the progress and subsequent progress.
2. After i answer the first round of questions, provide recommendations and follow-up questions that i will be able to pick from if you have them, commit our progress.
3. recommendations and questions are numbered so that i can address them individually.
4. Ask me any follow-up questions and make any follow up recommendations after i answer your first round of questions, so that you decrease your assumptions.
5. Make as many follow up rounds until you determine that a roadmap can be established.
6. Every round gets its own commit on the feature branch.
7. Guarantee that compacting text will not stop our flow.
```

## Round 1 Answers Captured

Answered:
1. The proposal is explicitly proposing a successor transport/schema boundary.
2. The new `synchronization-pattern` is intended to be a real governed packet family with its own ADR and TDMS contract.
5. Maximum acceptable feedback lag should be defined via characterization so that it fits this machine's capability.
6. `continuous measurement` should run all the time during capture.
7. Event-triggered rolling-block persistence would need to evolve to deleting TDMS files instead of discarding RAM.
8. A lower benchmark cadence is acceptable. Frames without a fresh datapoint should store the previous datapoint so continuity is preserved when graphing.
10. Disk datapoints should mean the governed active capture volume, which happens to be `E:` today.
11. The synchronization pattern is wanted in-band to make the wire longer and to measure timing between frame-end and frame-start.
12. For long packets, the separator is proposed after every long packet.
15. Image bytes for dashboard navigation should come from the long-packet payload.
18. "4-wire handshake" was clarified to mean a 4-phase handshake.

## Round 1 Open Questions

Still open from the first question set:
3. Replace screenshots completely, or only for agent feedback while keeping screenshots as fallback proof?
4. What exact feedback does the agent need from the new surface?
9. What benchmark sources are authoritative?
13. For short packets, is the separator between every `frame-start` and `frame-end`, or only between frame pairs?
14. Should the synchronization pattern live in its own third TDMS, or be embedded plus indexed differently?
16. Is the dashboard part of this same roadmap, or only a later consumer of the substrate?
17. Should the dashboard read only sealed artifacts, or also tail live in-progress data?
19. Which determinism problems should the 4-phase handshake solve exactly?
20. Should the optimization be replay-authoritative, diagnostics-only, or split into an authoritative core plus diagnostic overlays?

## Initial Working Interpretation

These are not yet decisions. They are the currently safest inferences from the user's answers:

- This work is likely not a narrow optimization under the frozen governed transport schema `1.0`; it is likely a successor schema effort.
- The synchronization pattern is not merely a parser convenience. It is being proposed as a first-class packet family.
- The proposal is trying to improve agent feedback latency and also establish a substrate for a future dashboard.
- The proposal may materially change packetization, file segmentation, persistence policy, and replay boundaries, so later ADR and roadmap work will likely be required.

## Round 1 Recommendations For Discussion

These are discussion recommendations only. They are not yet committed as architecture decisions.

1. Keep the successor boundary explicit.
   The proposal is already beyond a local optimization. Treat it as a successor transport/storage design, not as an in-place mutation of the current short/long packet family.

2. Separate three concerns early.
   The proposal currently mixes:
   - feedback latency
   - packet boundary determinism
   - dashboard usability
   Those should be separated early so one weak area does not blur the others.

3. Be careful with per-frame benchmark stamping.
   Even if the storage layer can carry it, per-frame benchmark data may not be the right characterization cadence. It should be justified by the actual query and graphing needs.

4. Treat "continuous measurement" as a new persistence model, not just a ring-buffer mode.
   The user answer on deleting TDMS files instead of discarding RAM implies a much larger change than just zero-copy buffering.

5. Avoid assuming that a synchronization pattern packet automatically needs its own third TDMS.
   That may be right, but it is still an open design decision and should be justified against parsing, timing, and read-latency goals.

## Round 2 Answers Captured

Answered:
1. Screenshots should be replaced only for agent feedback, while screenshots remain a fallback proof surface.
2. The agent should be able to extract payload from TDMS at a specific point in time, reconstruct that payload into an image, verify it against the screenshot, and use OCR against the reconstructed image so assistance is based on a deterministic source.
4. For short packets, the synchronization pattern should live between each frame pair only.
6. The user explicitly asked the assistant to make the sequencing decision between substrate and dashboard.
7. The user is leaning toward sealed-only dashboard consumption first, but is open to tailing live in-progress data if the machine can do it without harming system capability.
8. The user is open to recommendation on which determinism problem the 4-phase handshake should solve first.
9. The user is open to recommendation on whether the successor design should be authoritative, diagnostics-only, or split into layers.
10. The replacement target for screenshot-driven feedback is both the agent surface and the future dashboard surface.

## Round 2 Decisions And Recommendations

These are the current assistant recommendations after the second answer set.

1. Sequence the work as substrate first, dashboard second.
   The capture/storage substrate should be governed first. The dashboard should be treated as a direct planned consumer of that substrate, but not as part of the first implementation roadmap. This keeps the schema, packet family, persistence policy, and feedback path from being distorted by UI concerns too early.

2. Keep screenshots as proof, but move agent awareness toward packet-derived images.
   The strongest immediate target is:
   - packet-derived image for deterministic agent feedback
   - screenshot retained as fallback proof and cross-check surface
   This keeps the current proof boundary while reducing dependence on screenshots for agent cognition.

3. Start sealed-only for the new feedback consumer path.
   The first governed consumer path should read sealed artifacts only. Live tailing may still be valuable later, but it should be treated as a characterization-backed follow-on once the sealed path proves its cost and correctness.

4. Prioritize writer/reader coordination as the first determinism problem for the 4-phase handshake.
   If the goal is deterministic agent feedback and later dashboard reads, the first handshake target should be the boundary between:
   - writer sealing or publishing a readable segment
   - reader consuming only a proven-readable segment
   This gives immediate value to both agent feedback and later dashboard navigation.

5. Recommend an authoritative core plus diagnostic overlays.
   The likely clean split is:
   - authoritative core:
     short-packet, long-packet, successor timing, successor synchronization, publish/seal boundary
   - diagnostic overlays:
     benchmark datapoints, dashboards, additional observability curves
   This avoids forcing benchmark cadence and dashboard affordances into the same authority class as replay-critical transport.

6. Keep the packet-derived image reconstruction use case explicit.
   The design is no longer just about metrics. It must preserve deterministic lookup from timepoint to:
   - short-packet timing position
   - long-packet payload
   - reconstructed image
   - screenshot fallback proof

## Round 2 Open Questions

Still open:
1. What benchmark sources are authoritative in the first slice?
   - Windows host only
   - Windows host plus active capture volume
   - Windows host plus guest metrics

2. Do you still want the synchronization-pattern in its own third TDMS?
   Or do you want to revisit that and allow it to be embedded in another successor file family if that proves cleaner?

3. For the 4-phase handshake, do you agree that writer/reader coordination should be the first determinism target?
   If not, which target should come first instead?

4. Do you agree with splitting the successor design into an authoritative core plus diagnostic overlays?
   If not, should it instead be all-authoritative or diagnostics-only?

5. For sealed-only first, what is the highest acceptable sealed feedback lag target for the first slice?
   This can still be later characterized, but we need an initial engineering target to reason about file segmentation.

6. Do you want the reconstructed image to be byte-equivalent to the long-packet payload image representation, or is visual equivalence sufficient for the first slice?

## Round 3 Answers Captured

Answered:
1. The user delegated the authoritative first-slice benchmark-source decision to the assistant.
2. The user delegated the synchronization-pattern storage-form decision to the assistant.
3. The user delegated the first determinism target for the 4-phase handshake to the assistant.
4. The user delegated the authority split decision to the assistant.
5. Highest acceptable sealed feedback lag target for the first slice: `10 seconds`.
6. The user delegated the reconstructed-image equivalence decision to the assistant.

## Round 3 Decisions And Recommendations

These are the current assistant decisions after the third answer set.

1. First-slice benchmark authority should be Windows host plus governed active capture volume only.
   The first slice should not include guest metrics. The benchmark authority should stay on:
   - Windows host CPU and RAM usage
   - governed active capture volume metrics such as active-time, transfer-rate, and available storage
   This keeps the first slice aligned with the actual capture writer and avoids cross-machine timebase and privilege complexity too early.

2. The synchronization-pattern should not be a standalone third TDMS in the first slice.
   It should remain a real governed packet family with its own ADR and successor contract, but it should be embedded in-band within the successor packet streams rather than written to its own third TDMS initially.
   Reason:
   - the stated purpose is to create explicit packet separation and measure timing between adjacent packet boundaries
   - a separate TDMS would weaken that physical adjacency goal and add another join problem for readers
   - the first slice should minimize extra multi-file correlation burden while the successor schema is still being defined

3. The first 4-phase handshake target should be writer/publisher to reader/consumer coordination.
   Specifically:
   - writer assembles a readable sealed segment
   - writer publishes that segment as ready
   - reader consumes only published-readable segments
   - reader acknowledges read completion or current read position
   This is the most immediately useful determinism boundary for both agent feedback and later dashboard work.

4. The successor design should be split into authoritative core plus diagnostic overlays.
   Current recommended split:
   - authoritative core:
     successor short-packet family, successor long-packet family, successor synchronization-pattern family, shared timing source, sealing/publication boundary, packet/image lookup rules
   - diagnostic overlays:
     benchmark datapoints, performance graphs, dashboard affordances, and comparative screenshot cross-checks

5. The first-slice sealed feedback target should be engineered toward `10 seconds` maximum lag.
   This should be treated as an engineering target for first-slice segmentation and publication policy, then validated by characterization on this machine.

6. Reconstructed images should be byte-equivalent to the long-packet payload representation in the first slice.
   Visual equivalence alone is weaker than needed for deterministic agent feedback. The packet-derived image should be reproduced exactly from the stored payload representation, and the screenshot should remain a fallback proof and cross-check surface.

## Round 3 Working Architecture Direction

With the current answers and assistant decisions, the working direction is:

- successor schema effort, not an in-place optimization
- screenshots remain as fallback proof, but not the primary agent feedback source
- sealed-only first consumer path
- first-slice feedback target of `10 seconds`
- host-plus-capture-volume benchmark authority only in the first slice
- in-band synchronization-pattern family, not a separate third TDMS in the first slice
- authoritative core plus diagnostic overlays
- packet-derived image reconstruction must be byte-equivalent to the long-packet payload representation

## Round 3 Open Questions

Still open and now narrower:

1. Should benchmark datapoints ride on every published frame pair, or should they be sampled at a lower cadence and explicitly marked as carried-forward versus freshly measured?

2. For the successor short-packet family, where should user events live?
   - only frame-end payload
   - both frame-end header summary plus frame-end payload
   - separate event packet family

3. For the successor short-packet family, do you want frame-start to gain a payload only for benchmark data, or do you want frame-start payload capacity as a general successor capability?

4. For the successor long-packet family, what is the exact role of the in-band synchronization-pattern after every long packet?
   - parsing recovery
   - inter-packet timing measurement
   - publication/read boundary marker
   - all three

5. Do you want continuous measurement retention to be count-based, time-based, storage-budget-based, or a combination?
   Right now the proposal implies time-based segmentation plus deletion, but the retention rule is still not explicit enough for a roadmap.

6. When an agent asks for a point in time inside the sealed-only first slice, what should be the primary lookup key?
   - packet timestamp
   - frame ordinal
   - published segment id plus offset
   - all of the above

## Round 4 Answers Captured

Answered:
1. The user delegated the benchmark-cadence storage decision to the assistant.
2. The user delegated the successor short-packet event-placement decision to the assistant.
3. The user delegated the successor frame-start payload-scope decision to the assistant.
4. The user delegated the exact role of the long-packet synchronization-pattern to the assistant.
5. The user delegated the continuous-measurement retention-model decision to the assistant.
6. The user delegated the primary lookup-key decision to the assistant.

## Round 4 Decisions And Recommendations

These are the current assistant decisions after the fourth answer set.

1. Benchmark datapoints should be sampled at a lower cadence and explicitly marked as `fresh` versus `carried-forward`.
   Recommended first-slice rule:
   - benchmark measurements are sampled at a lower governed cadence than frame cadence
   - every published frame pair carries benchmark continuity metadata
   - only measurement frames carry fresh benchmark values
   - non-measurement frames carry the previous benchmark sample id plus a `carried-forward` marker
   This preserves graph continuity without pretending every frame performed a fresh measurement.

2. Successor short-packet user events should live in both frame-end header summary and frame-end payload.
   Recommended split:
   - frame-end header summary:
     event-present flag, event-count summary, compact classifier bits for fast navigation
   - frame-end payload:
     authoritative detailed event records
   This keeps the short stream useful for indexing and selection while moving exact event detail out of the constrained header.

3. Frame-start should gain payload capacity as a general successor capability, but the first authoritative use should be benchmark data.
   This avoids locking the successor schema into a one-purpose frame-start payload while still keeping first-slice scope disciplined.

4. The in-band synchronization-pattern after every long packet should serve parsing recovery and inter-packet timing measurement, but not segment publication authority.
   Segment publication/read authority should stay at the sealed segment handshake boundary, not at the per-packet synchronization-pattern level.

5. Continuous-measurement retention should use a combination of time-based segmentation plus storage-budget-based eviction.
   Recommended rule:
   - time-based sealed segments with a governed target duration
   - rolling retention constrained by a governed storage budget on the active capture volume
   - count of retained files is derived from those two rules, not the primary retention control

6. The primary lookup key for agent and dashboard timepoint queries should be packet timestamp.
   Secondary indexes should still be retained for:
   - frame ordinal
   - sealed segment id plus intra-segment offset
   The public first-class lookup surface should remain time-based because that matches the user's intended graph-navigation model.

## Round 4 Working Design Direction

With the current answers and assistant decisions, the working successor direction is:

- successor schema with general-capability frame-start payloads
- successor short-packet frame-end header summary plus frame-end payload for events
- successor long-packet payload as the authoritative image source
- in-band synchronization-pattern family used inside packet streams
- synchronization-pattern used for parsing recovery and inter-packet timing measurement
- segment publication authority handled separately by the 4-phase writer/reader handshake
- sealed-only first consumer path
- time-based segment publication with storage-budget-based retention eviction
- packet timestamp as the primary external lookup key

## Round 4 Open Questions

The proposal is narrower now, but a few decisions still matter before a roadmap can be honest:

1. What should the first-slice governed benchmark sampling cadence be?
   Recommendation is to start with one explicit default, not leave it vague.

2. What should the first-slice sealed segment target duration be for continuous measurement?
   There is already a user-acceptable feedback ceiling of `10 seconds`, but the first publication target still needs to be chosen.

3. Should successor continuous measurement publish paired short/long sealed segments under one shared segment identity, or publish them independently and correlate by timing only?

4. Should the screenshot fallback proof be taken once per sealed segment, once per operator event, or by another governed rule in the successor design?

5. How should the current governed `v1` transport coexist with the successor schema during migration?
   - dual-write for a period
   - successor only in experimental mode first
   - offline export from current `v1`

## Round 5 Answers Captured

Answered:
1. The user agrees with `1 Hz` as the first-slice benchmark sampling default.
2. The user agrees with `10-second` sealed segments as the first-slice publication target.
3. The user agrees that short and long successor artifacts should publish under one paired segment identity.
4. The user agrees that screenshot fallback proof should be taken once per sealed segment in the first slice.
5. The user agrees that migration should begin as successor experimental mode first rather than default dual-write.

## Round 5 Decisions And Recommendations

These round-5 answers close the remaining first-order design questions that were still blocking honest roadmap work.

1. First-slice benchmark cadence is fixed at `1 Hz`.
2. First-slice sealed publication target is fixed at `10 seconds`.
3. Successor short and long artifacts will publish under one paired sealed segment identity.
4. Screenshot fallback proof will be retained once per sealed segment in the first slice.
5. Migration will begin as successor experimental mode first, not default dual-write.

## Roadmap Readiness Determination

The proposal is now narrow enough to support a roadmap draft.

Current roadmap-ready successor direction:

- this is a successor transport/schema effort, not an in-place optimization of governed transport schema `1.0`
- screenshots remain fallback proof and cross-check surfaces, but not the primary agent-feedback source
- the first implementation roadmap should cover the successor capture/storage substrate and deterministic agent-feedback read path, not the dashboard UI itself
- the first consumer path is sealed-only
- the first-slice publication target is `10 seconds`
- benchmark authority in the first slice is Windows host plus governed active capture volume only
- benchmark cadence in the first slice is `1 Hz`, with `fresh` versus `carried-forward` explicitly represented
- successor short and long artifacts publish under one paired sealed segment identity
- packet timestamp is the first-class external lookup key, with frame ordinal and segment-plus-offset as secondary indexes
- the synchronization-pattern is a real governed successor packet family, embedded in-band rather than stored in a separate third TDMS in the first slice
- the synchronization-pattern serves parsing recovery and inter-packet timing measurement, while publication authority is handled separately by the 4-phase writer/reader handshake
- the 4-phase handshake first governs writer/publisher to reader/consumer coordination at the sealed-segment boundary
- successor short-packet frame-start gains general payload capability, with benchmark data as the first authoritative use
- successor short-packet frame-end carries event summary in header and authoritative detailed events in payload
- long-packet payload remains the authoritative source for reconstructing the image used for deterministic agent feedback
- reconstructed packet-derived images should be byte-equivalent to the long-packet payload representation in the first slice
- continuous measurement runs all the time during capture
- continuous-measurement retention uses time-based segmentation plus storage-budget-based eviction
- event-triggered persistence is expected to evolve from RAM-only rolling retention toward deletion of sealed TDMS artifacts under the new model
- migration should begin in successor experimental mode first

## Recommended Next Step

The next step should be one roadmap and ADR package that does at least these things:

1. define the successor packet families and their authority split
2. define paired sealed segment publication and 4-phase handshake boundaries
3. define first-slice continuous-measurement retention and eviction policy
4. define the deterministic agent-feedback read path from timepoint to packet-derived image
5. define migration from governed `v1` toward successor experimental mode

## Round 6 Recommendation Captured

The user added one further successor packet recommendation after the roadmap
package was drafted:

- the successor long-packet header should contain one component that signals
  the size of the long-packet payload

## Round 6 Decision And Recommendation

This recommendation should be accepted and folded into the successor contract.

Decision:

- the successor long-packet header should retain one authoritative payload-size
  field that reports the payload byte count for that packet

Reasoning:

- deterministic sealed readers should be able to skip, bound, and validate
  long-packet payloads without guessing
- parsing recovery should not depend only on the in-band synchronization-pattern
- byte-equivalent packet-derived image reconstruction is stronger when the
  packet header itself declares the payload boundary
- corruption classification is cleaner when header-declared payload size can be
  compared against the retained packet bytes

Constraint:

- the long-packet header payload-size field should be part of the authoritative
  packet contract, while the synchronization-pattern remains responsible for
  in-band separation and inter-packet timing measurement rather than byte-size
  authority
