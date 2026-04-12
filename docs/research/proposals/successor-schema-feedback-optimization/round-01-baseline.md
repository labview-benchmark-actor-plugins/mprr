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

