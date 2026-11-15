# MPRR Test Plan

- `TEST-DOC-001`: run `tests/unit/mprrTransportDocs.test.ts` and confirm the
  README, ADR-0001, ADR-0002, ADR-0003, ADR-0010, ADR-0011, ADR-0012,
  ADR-0013, ADR-0014, ADR-0015, ADR-0016, ADR-0017, ADR-0018, ADR-0019,
  ADR-0020, ADR-0021, ADR-0022, ADR-0023, ADR-0024, ADR-0025, ADR-0026,
  ADR-0027, ADR-0029, ADR-0030, SRS, RTM, and
  test plan remain aligned on the `mprr` authority boundary, the `vi-history-suite`
  first-fixture designation, the `E:\VI History Suite` fixture output root,
  the TDMS-compatible transport contract, the `vm-review-capture`,
  `review-capture-stopwatch-surface`, `review-capture-calibration-surface`,
  `review-capture-benchmark`, and `docker-diagnostics` artifact families, the
  frozen governed `1.0` replay contract, the agent-operated local-validation
  workflow, the default merge request evidence template, merged feature
  branches deleted by default unless intentionally retained, GitLab CI as a
  non-blocking remote signal for normal progress, the reader-driven
  normalized replay timeline surface, the machine-readable
  `vi-history-suite` fixture profile binding, the machine-readable
  dual-packet-stream short-packet/long-packet TDMS self-test roadmap, the independent timing-authority
  and `ready-for-trigger` handshake direction, the post-seal consolidated TDMS
  artifact plan, the explicit `v2.0` packet header/footer proposal with CRC32C
  and long-packet SHA-256 retention, the five-second countdown
  operator-start handshake, and the off-target stop-control plan plus
  emergency abort backup, the machine-readable
  `vi-history-suite` replay procedure-lane profile, the machine-readable
  `vi-history-suite` Windows-host capture procedure-lane profile, the
  companion operator-event recorder boundary for that Windows-host capture
  lane, the explicit `vi-history-suite` VirtualBox VM guest capture lane
  boundary, the dedicated VirtualBox VM guest-ready receipt probe, the
  zero-lineage VirtualBox VM guest kickoff lane and GRUB proof boundary, the
  Marketplace-backed VirtualBox VM guest preparation lane, the public
  zero-lineage VirtualBox VM guest ready-from-zero control plane, the
  zero-lineage live progress surface for operator-visible VM runtime state, and
  the Windows host primary-monitor actuation safety-gate boundary plus the
  attempt-scoped Windows-host replay runner
- `TEST-UNIT-001`: run `tests/unit/reviewCaptureTransportWriterDotnet.test.ts`
  and prove one writer-emitted packet-catalog fixture retains the governed
  segment header, packet record ordering, packet-kind codes, wire-class codes,
  packet-header flags, reserved-byte zero-fill, and `capture-bus.jsonl`
  payload-digest alignment without invoking the reader
- `TEST-UNIT-002`: run
  `tests/unit/reviewCaptureTransportWriterReliabilityDotnet.test.ts` and prove
  one writer-only finite-resource pressure fixture copies one
  `setup-profile.json`, exercises `maxRamMiB`, `targetTailFrames`,
  `minTailFrames`, and sink spill lag, retains explicit backlog and overflow
  evidence in `transport-writer-reliability-receipt.json`, keeps the sealed
  TDMS segment binary-authoritative, and preserves full packet and
  `capture-bus.jsonl` counts without silent packet loss even when run
  authority is downgraded or poisoned
- `TEST-UNIT-013`: run `tests/unit/reviewCaptureTransportWriterSoakDotnet.test.ts`
  and prove one bounded-resource soak profile retains pending-frame and
  pending-byte samples, memory watermark evidence, and a stable late-window
  growth-slope classification in `transport-writer-reliability-receipt.json`
  while remaining authoritative and free of backlog or overflow findings
- `TEST-UNIT-014`: run
  `tests/unit/reviewCaptureTransportReplayTimelineDotnet.test.ts` and prove
  the governed C# reader can project one deterministic normalized replay plan
  from one single authoritative segment or one manifest-defined authoritative
  rollover fixture, preserve packet sequence plus segment-relative timing and
  retained segment lineage while exposing one stitched logical replay
  timeline, derive replay-oriented cursor-path, click, keyboard-path,
  operator-annotation, governed-trigger, ungoverned-trigger, and frame-
  reference views from retained binary packets, and fail closed when a
  manifest-driven replay plan reaches a damaged segment
- `TEST-UNIT-015`: run
  `tests/unit/runSyntheticVmReplayProofScript.test.ts` and prove the governed
  synthetic VM replay proof lane consumes one normalized replay plan through
  the reader, binds to one governed VirtualBox VM profile, retains one
  ordered replay action ledger plus one proof receipt, maps pointer and click
  actions to retained mapped VM-client coordinates, preserves keyboard
  actions and ordered label or trigger markers, keeps rollover-derived frame
  references in one monotonic logical replay timeline, and fails closed when
  the replay-plan reader reaches a damaged segment
- `TEST-UNIT-016`: run
  `tests/unit/runVirtualBoxVmReplayBridgeScript.test.ts` and prove the governed
  VirtualBox shared-folder replay bridge consumes one retained synthetic proof
  receipt plus its authoritative action ledger, revalidates the retained proof
  digest and monotonic replay facts, stages one replay-bridge envelope plus
  one replay-bridge action ledger into the governed shared-folder boundary for
  the target VM profile, preserves ordered pointer, click, keyboard,
  annotation, trigger, and frame-reference actions with dispatch-kind counts,
  and fails closed when the synthetic proof ledger drifts after proof
- `TEST-UNIT-017`: run
  `tests/unit/runHostGovernedReplayControllerScript.test.ts` and prove the
  host-governed replay controller dispatches one retained synthetic replay
  proof into an explicit replay sink, retains one controller receipt linking
  source proof to sink receipt, supports the VirtualBox shared-folder bridge
  sink plus the Windows host primary-monitor planning sink and the Windows
  host primary-monitor actuator sink, preserves sink-specific replay
  coordinate spaces, defaults live host replay to the canonical laptop/
  Windows-primary target, treats the secondary monitor as the expected
  operator observation surface for Task Manager and agent instructions,
  supports one explicit non-primary target monitor through governed source-
  monitor and target-monitor bounds, and fails closed when the Windows host
  sink reaches source cursor coordinates outside the governed source-monitor
  bounds
- `TEST-UNIT-018`: run
  `tests/unit/runVirtualBoxGuestReplayAdapterScript.test.ts` and prove the
  VirtualBox guest replay adapter consumes one staged bridge envelope plus one
  staged bridge action ledger, validates the retained bridge digest and mapped
  VM-client replay boundary, maps pointer, click, and supported keyboard
  actions to guest tool commands, preserves annotation, trigger, and frame-
  reference actions as marker-only dispatch entries, distinguishes dry-run
  from explicit execute mode, and fails closed when the staged bridge ledger
  drifts after the envelope was retained
- `TEST-UNIT-019`: run
  `tests/unit/runWindowsHostPrimaryMonitorReplayActuatorScript.test.ts` and
  prove the Windows host primary-monitor actuator consumes one retained dry-
  run plan, revalidates the retained plan and action digests, keeps dry-run as
  the default mode, executes supported pointer, click, and keyboard actions
  only behind explicit execute mode, countdown, and stop-file gates, retains
  independent pre/post target-monitor safety screenshots plus one dispatch
  ledger and one actuator receipt, defaults live replay to the canonical
  laptop/Windows-primary target, preserves annotation, trigger, and frame-
  reference actions as marker-only dispatch entries, supports one explicit
  non-primary target monitor, and stops before further actuation when the stop
  file appears
- `TEST-UNIT-020`: run
  `tests/unit/runWindowsHostPrimaryMonitorReplayAttemptScript.test.ts` and
  prove the attempt-scoped Windows host replay runner accepts one retained
  synthetic proof receipt or one proof-generating fixture input, captures one
  retained setup profile, creates or records one governed stop-file path,
  routes replay through the host-governed controller into the Windows host
  primary-monitor actuator sink, defaults live replay to the canonical laptop/
  Windows-primary target, expects the secondary monitor to remain available
  for Task Manager review and agent instructions, retains explicit source-
  monitor and target-monitor facts in one attempt receipt linking setup
  profile, proof, controller, and actuator lineage, and fails closed when
  replay-source selection is ambiguous or execute mode starts with a
  pre-existing stop file
- `TEST-UNIT-021`: run `tests/unit/loadFixtureProfileScript.test.ts`,
  `tests/unit/runSyntheticVmReplayProofScript.test.ts`,
  `tests/unit/runVirtualBoxVmReplayBridgeScript.test.ts`,
  `tests/unit/runHostGovernedReplayControllerScript.test.ts`,
  `tests/unit/runVirtualBoxGuestReplayAdapterScript.test.ts`,
  `tests/unit/runWindowsHostPrimaryMonitorReplayActuatorScript.test.ts`, and
  `tests/unit/runWindowsHostPrimaryMonitorReplayAttemptScript.test.ts` and
  prove the retained `vi-history-suite` fixture profile defines the canonical
  replay output roots and Windows-host monitor policy for the first fixture
  lane, while the replay stack derives default replay output roots from that
  profile, retains fixture-profile lineage in replay evidence, and fails
  closed on explicit retained fixture-id mismatches
- `TEST-UNIT-022`: run `tests/unit/loadProcedureProfileScript.test.ts` and
  `tests/unit/runProcedureLaneScript.test.ts` and prove the first
  `vi-history-suite` Windows-host replay procedure profile retains accepted
  replay sources, attempt-id prefix, VM defaults, and operator workflow
  expectations, while the procedure-lane runner derives one attempt id when
  omitted, delegates to the governed Windows-host replay attempt surface
  through the retained fixture profile boundary, retains one procedure-lane receipt,
  and fails closed on unsupported procedure kinds or replay sources
- `TEST-UNIT-023`: run `tests/unit/loadProcedureProfileScript.test.ts` and
  `tests/unit/runWindowsHostCaptureProcedureLaneScript.test.ts` and prove the
  first `vi-history-suite` Windows-host review-capture procedure profile
  retains supported `start`/`stop` phases, attempt-id prefix, target FPS,
  stop defaults, and operator workflow expectations, while the dedicated
  Windows-host capture procedure runner derives one attempt id and one session
  receipt path when omitted for `start`, delegates to the governed start/stop
  review-capture attempt surfaces through the retained fixture profile
  boundary, retains phase-specific procedure-lane receipts with
  calibration-oracle plus independent-witness authority facts, links the
  operator-event recorder companion into the retained capture session, retains
  one combined lane authority outcome plus retained operator-event transport
  paths during `stop`, and fails closed on unsupported procedure kinds,
  unsupported phases, or `stop` without one retained session receipt
- `TEST-UNIT-024`: run `tests/unit/vmAttemptOperatorEventRecorderScripts.test.ts`
  and prove the first companion operator-event recorder lane retains one
  detached running-session receipt, retains one final receipt after stop,
  packages retained operator events only after the capture final receipt is
  available, gates authority on clean shutdown plus supported replay-
  compatible input only, and preserves transport lineage under the same
  attempt root
- `TEST-UNIT-025`: run
  `tests/unit/reviewCaptureTransportOperatorEventRecorderDotnet.test.ts` and
  prove the governed C# operator-event transport packager converts one raw
  operator-event JSONL log into one TDMS-compatible segment, one
  `capture-bus.jsonl`, one `fixture-manifest.json`, and one
  `operator-event-transport-receipt.json`, preserves cursor, click, and
  keyboard semantics in one replay-ready reader projection, derives frame
  indexes from the retained capture envelope, and inserts automatic governed
  `capture-start` plus `capture-stop` trigger packets
- `TEST-UNIT-026`: run `tests/unit/loadProcedureProfileScript.test.ts` and
  `tests/unit/runVirtualBoxVmGuestCaptureProcedureLaneScript.test.ts` and
  prove the explicit `vi-history-suite` VirtualBox VM guest review-capture
  procedure profile retains the governed VM profile id, VM name, guest
  platform id, installed extension id, supported `start`/`stop` phases, and
  operator workflow expectations, while the dedicated guest capture runner
  requires one authoritative guest-ready receipt before `start`, links that
  guest-readiness lineage into the retained session and procedure receipts,
  and fails closed when the readiness receipt is missing or drifted
- `TEST-UNIT-027`: run `tests/unit/loadFixtureProfileScript.test.ts` and
  `tests/unit/runVirtualBoxVmGuestReadyProbeScript.test.ts` and prove the
  retained `vi-history-suite` fixture profile defines the dedicated guest-ready
  receipt root under
  `E:\VI History Suite\vm-review-capture\guest-ready-receipts`, while the
  dedicated VirtualBox VM guest-ready probe derives its default output
  directory from that root, retains one governed
  `virtualbox-vm-guest-ready-receipt-v1` receipt plus raw probe logs, and
  keeps authority only when the governed VM name, running VM state,
  guest-control access, base-ready marker, Guest Additions marker, and
  installed `svelderrainruiz.vi-history-suite` extension all hold; when
  explicit destroy-on-non-authoritative cleanup is requested, the same probe
  retains the non-authoritative receipt first and then destroys the probed VM
  lineage through retained cleanup evidence
- `TEST-UNIT-028`: run `tests/unit/loadFixtureProfileScript.test.ts`,
  `tests/unit/loadProcedureProfileScript.test.ts`, and
  `tests/unit/runVirtualBoxVmGuestKickoffProcedureLaneScript.test.ts` and
  prove the retained `vi-history-suite` fixture profile defines the dedicated
  guest kickoff attempt root under
  `E:\VI History Suite\vm-review-capture\guest-kickoff-attempts`, while the
  dedicated zero-lineage guest kickoff runner derives its default output root
  from that retained fixture profile, creates a fresh governed VM shell,
  starts seed delivery plus review capture and one companion operator-event
  recorder before GUI launch, retains host-visible GRUB proof boundaries plus
  the retained operator-event session and expected transport lineage, and
  destroys the VM lineage plus supporting runtime surfaces when the kickoff
  becomes non-authoritative
- `TEST-UNIT-029`: run `tests/unit/loadFixtureProfileScript.test.ts`,
  `tests/unit/loadProcedureProfileScript.test.ts`, and
  `tests/unit/runVirtualBoxVmGuestPreparationProcedureLaneScript.test.ts` and
  prove the retained `vi-history-suite` fixture profile defines the dedicated
  guest preparation attempt root under
  `E:\VI History Suite\vm-review-capture\guest-preparation-attempts` plus the
  governed Marketplace source for the installed
  `svelderrainruiz.vi-history-suite` extension, while the dedicated VirtualBox
  VM guest preparation runner derives its default output root from that
  retained fixture profile, waits for guest-control plus base-ready and Guest
  Additions markers within the governed operator-install window, detaches the
  ISO and relaunches from disk when installer restart powers the VM off,
  installs VS Code through the retained `snap-classic` channel, installs the
  published Marketplace item, hands off to the guest-ready probe, and
  destroys the VM lineage when preparation becomes non-authoritative
- `TEST-UNIT-030`: run `tests/unit/loadProcedureProfileScript.test.ts`,
  `tests/unit/runVirtualBoxVmGuestPreparationProcedureLaneScript.test.ts`, and
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`
  and prove the standalone preparation helper requires authoritative kickoff
  evidence for the same governed VM lineage, destroys the running lineage when
  that kickoff evidence is missing or drifted, and the public `vm-guest-ready`
  control-plane entrypoint now runs one zero-lineage combined ready-from-zero
  lane instead of the standalone probe while cleaning up kickoff seed-server
  plus review-capture and operator-event-recorder support surfaces when the
  combined lane poisons
- `TEST-UNIT-031`: run `tests/unit/vmAttemptReviewCaptureScripts.test.ts` and
  prove the governed review-capture stop/seal path emits operator-visible
  wait-budget progress plus one ETA bound while derived-video or summary post-
  processing is still pending, without changing the retained final receipt
  schema or corrupting JSON output mode
- `TEST-UNIT-032`: run `tests/unit/vmLiveProgressStateScript.test.ts`,
  `tests/unit/startVmAttemptLiveProgressSurfaceScript.test.ts`, and
  `tests/unit/reviewCaptureLiveProgressSurfaceDotnet.test.ts` and prove the
  governed zero-lineage live progress surface retains one attempt-scoped
  `vm-live-progress-state.json`, launches one C# GUI surface through Windows
  `dotnet`, and prefers one operator-visible observation surface without
  introducing one second ad hoc control plane
- `TEST-UNIT-033`: run
  `tests/unit/runVirtualBoxVmGuestKickoffProcedureLaneScript.test.ts`,
  `tests/unit/runVirtualBoxVmGuestPreparationProcedureLaneScript.test.ts`,
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`,
  `tests/unit/vmAttemptReviewCaptureScripts.test.ts`, and
  `tests/unit/vmAttemptOperatorEventRecorderScripts.test.ts` and prove the
  zero-lineage kickoff, preparation, ready-from-zero cleanup, review-capture
  stop, and operator-event recorder stop surfaces update the shared live
  progress state with retained phase, stage, operator-action, and sealing
  facts while preserving their machine-readable final receipts
- `TEST-UNIT-034`: run
  `tests/unit/runVirtualBoxVmGuestKickoffProcedureLaneScript.test.ts`,
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`,
  `tests/unit/runZeroLineageStartupWatchdogScript.test.ts`, and
  `tests/unit/zeroLineageStalledKickoffProof.test.ts`, and prove one
  out-of-band startup watchdog classifies no-progress before
  `bootstrap-shell-succeeded`, retains the offending startup stage, and poisons
  the governed attempt instead of leaving kickoff at one silent `wait` state
- `TEST-UNIT-035`: run `tests/unit/vmLiveProgressStateScript.test.ts`,
  `tests/unit/startVmAttemptLiveProgressSurfaceScript.test.ts`, and
  `tests/unit/reviewCaptureLiveProgressSurfaceDotnet.test.ts`, and
  `tests/unit/zeroLineageStalledKickoffProof.test.ts` and prove the shared
  `vm-live-progress-state.json` contract retains per-stage `startedAt`,
  `lastAdvancedAt`, `deadlineAt`, `stalledAfterMilliseconds`, and
  `failureClass` facts for kickoff, preparation, guest-ready, cleanup, and
  sealing stages, upgrades retained legacy-shaped stage entries to the same
  schema on write, and does not break the existing operator-visible surface
- `TEST-UNIT-036`: run the governed live-progress surface proof and one
  zero-lineage watchdog proof plus one sealing proof plus
  `tests/unit/zeroLineageStalledKickoffProof.test.ts` and prove the retained
  operator action changes from passive `wait` to one explicit recovery
  instruction that identifies the late or stalled stage, the consumed
  lateness budget, and the next advised operator action
- `TEST-UNIT-037`: run
  `tests/unit/runVirtualBoxVmGuestKickoffProcedureLaneScript.test.ts` and
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`
  against poisoned startup fixtures plus
  `tests/unit/zeroLineageStalledKickoffProof.test.ts` and prove the retained
  poisoned receipts retain one `poisonedAttemptClassification` block that
  classifies the last completed stage, the first missing or failed stage, the
  missing or late evidence boundary, and the cleanup outcome instead of one
  generic running or poisoned summary only
- `TEST-UNIT-038`: run `tests/unit/runZeroLineageStartupWatchdogScript.test.ts`
  and `tests/unit/zeroLineageStalledKickoffProof.test.ts` and prove the
  watchdog heartbeat or supervisory receipt is retained outside the controlled
  kickoff or preparation runner so future sessions can distinguish slow
  subordinate work from control-plane silence, deadlock, or watchdog failure
- `TEST-UNIT-039`: run
  `tests/unit/startReviewCaptureSelfTestSurfaceScript.test.ts` and
  `tests/unit/reviewCaptureSelfTestSurfaceDotnet.test.ts` and prove one
  repo-owned fiducial and stopwatch screen plus controlled click targets,
  labels, and triggers are retained under `mprr` authority, launched through
  the governed host entrypoint, and retained to
  `E:\MPRR\review-capture-self-test-surface\surface-metadata.json` instead of
  being borrowed from the `vi-history-suite` fixture lane
- `TEST-UNIT-040`: run
  `tests/unit/startReviewCaptureSelfTestSurfaceScript.test.ts` and
  `tests/unit/reviewCaptureSelfTestGroundTruthLedgerContract.test.ts` and prove
  the rendered self-test schedule retains one machine-readable timing and event
  ledger at `E:\MPRR\review-capture-self-test-surface\ground-truth-ledger.json`
  with periodic stopwatch timing authority, binary-strip encoding facts, and
  input-driven click/trigger event ids that do not depend on image extraction
  alone
- `TEST-UNIT-041`: run
  `tests/unit/runReviewCaptureSelfTestTransportConformanceScript.test.ts` and
  prove the harness compares the retained ground-truth ledger, image-derived
  stopwatch timing, TDMS short-packet timing slots from `capture-bus.jsonl`,
  and the reader replay projection while retaining jitter and skew metrics in
  one governed conformance receipt
- `TEST-UNIT-042`: run
  `tests/unit/runReviewCaptureSelfTestStressProfilesScript.test.ts` and prove
  `scripts/runReviewCaptureSelfTestStressProfiles.js` retains one governed
  aggregate receipt for short-run, burst, soak, and resource-pressure profiles
  so the real recorder, writer, and reader stack can be exercised without long
  operator-driven Ubuntu or fixture procedures
- `TEST-UNIT-043`: run
  `tests/unit/runReviewCaptureSelfTestFailClosedGateScript.test.ts` and prove
  one fail-closed gate proof through
  `scripts/runReviewCaptureSelfTestFailClosedGate.js` blocks downstream live
  fixture or operator-heavy procedure promotion when the latest self-test
  stress evidence is missing, stale, or non-authoritative
- `TEST-UNIT-044`: run
  `tests/unit/runViHistorySuiteFixtureSelfTestGateBinding.test.ts` and prove
  the repo-owned self-test surface remains the lower-layer proving gate while
  the real `vi-history-suite` fixture lane stays the downstream real-procedure
  gate through enforced binding in the public replay, Windows-host capture, and
  zero-lineage VM kickoff or capture entrypoints
- `TEST-UNIT-045`: run
  `tests/unit/runReviewCaptureDualPacketTransportContractScript.test.ts` and
  prove the next self-test transport phase freezes one short-packet TDMS
  artifact `short.tdms`, one long-packet TDMS artifact `long.tdms`, one
  governed shared manifest contract, one packet-stream responsibility table,
  and one governed cross-stream correlation receipt shape that includes
  `runId`, `streamId`, `writerLocalSequence`, `frameId`, and payload-
  descriptor identity facts instead of assuming one monolithic stream
- `TEST-UNIT-046`: run
  `tests/unit/runReviewCaptureDualPacketTimingAuthorityContractScript.test.ts`
  and prove both live writers acquire the retained 64-bit packet timestamp
  from one independent common timing-authority process through one governed
  low-overhead local boundary rather than from separate timing domains or one
  heavyweight per-packet RPC
- `TEST-UNIT-047`: run
  `tests/unit/runReviewCaptureDualPacketTriggerHandshakeContractScript.test.ts`
  and prove one independent coordinator verifies timing-authority availability
  plus per-writer `ready-for-trigger` state and retains measured start skew
  instead of assuming simultaneous start
- `TEST-UNIT-048`: run
  `tests/unit/runReviewCaptureSelfTestDualPacketLiveCaptureScript.test.ts` and
  `tests/unit/reviewCaptureSelfTestDualPacketLiveCaptureDotnet.test.ts` and
  prove one governed self-test live-capture run retains `short.tdms`,
  `long.tdms`, the shared manifest, one short-packet analysis summary, and one
  correlation receipt while keeping the short-packet TDMS stream as the primary
  agent-analysis surface and the long-packet TDMS stream as the correlated
  payload surface resolved by frame reference
- `TEST-UNIT-049`: run
  `tests/unit/runReviewCaptureDualPacketPostSealConsolidationScript.test.ts`
  and prove the C# merge step preserves the raw short-packet and long-packet
  TDMS streams, emits one consolidated TDMS artifact, and retains one
  verification receipt with start skew, stop skew, merge policy, verification
  outcome, and classified missing, late, or mismatched short-packet or
  long-packet correlations
- `TEST-UNIT-050`: run
  `tests/unit/runReviewCaptureDualPacketPostSealConsolidationScript.test.ts`
  and prove the governed live progress surface retains explicit consolidation
  phase, merge status, and ETA instead of leaving long post-seal merge work
  indistinguishable from a stall
- `TEST-UNIT-051`: run
  `tests/unit/runReviewCaptureDualPacketOperatorControlContractScript.test.ts`
  and prove the repo-owned dual-packet-stream self-test lane requires one
  target-monitor start control with one five-second countdown plus one
  separate off-target stop control and one emergency abort backup before or
  during live capture
- `TEST-UNIT-052`: run
  `tests/unit/runReviewCaptureDualPacketFailClosedGateScript.test.ts` and prove
  downstream fixture or operator-heavy procedure work is blocked when the
  authoritative short-packet stream, long-packet stream, timing-authority
  evidence, trigger-handshake evidence, bounded-RAM buffering evidence, or
  consolidation verification evidence is missing, stale, or non-authoritative
- `TEST-UNIT-053`: run `tests/unit/mprrTransportDocs.test.ts` and prove the
  dual-packet-stream roadmap does not treat ADR-0021 as implicit permission to
  mutate the frozen governed transport schema `1.0`, and instead requires one
  separate packet-structure ADR and one explicit versioned schema decision
  before packet `v1` changes are implemented
- `TEST-UNIT-054`: run
  `tests/unit/runReviewCaptureDualPacketBufferingPolicyScript.test.ts` and
  prove the short-packet and long-packet writers use separate bounded-RAM ring
  buffers with one explicit byte budget, one explicit packet budget, and one
  governed degradation policy that preserves short-packet continuity before
  long-packet payload completeness
- `TEST-UNIT-055`: run
  `tests/unit/runReviewCaptureDualPacketBufferingPolicyScript.test.ts` and
  prove the dual-packet-stream lane retains per-stream pending bytes, pending
  packets, overflow counts, spill lag, memory watermarks, late-window memory
  slope, degradation state, and authoritative outcome instead of one combined
  opaque memory summary
- `TEST-UNIT-056`: run
  `tests/unit/runReviewCaptureDualPacketOptimizationTelemetryScript.test.ts`
  and prove the repo-owned self-test burst, soak, and resource-pressure
  profiles retain comparative buffering findings that support iterative tuning
  of buffer budgets, spill thresholds, and degradation policy before
  downstream fixture promotion
- `TEST-UNIT-057`: run
  `tests/unit/runReviewCaptureDualPacketOperatorControlContractScript.test.ts`
  and prove the dual-packet-stream self-test lane keeps the operator-control
  surface separate from the live progress surface and retains one
  control-session receipt with control-surface identity, target-monitor
  identity, off-target stop-surface identity, and start/stop/abort lifecycle
  facts
- `TEST-UNIT-058`: run
  `tests/unit/runReviewCaptureDualPacketOperatorControlContractScript.test.ts`
  and prove the operator start path retains `armed`, `countdown-running`,
  `start-accepted`, `trigger-issued`, and `capture-live` states and fails
  closed when countdown cancellation, expiry, or pre-trigger prerequisite
  drift occurs
- `TEST-UNIT-059`: run
  `tests/unit/runReviewCaptureDualPacketOperatorControlContractScript.test.ts`
  and prove the off-target stop control and emergency abort path retain
  `stop-requested`, `abort-requested`, `stop-acknowledged`, and final stop
  disposition facts while classifying abort-driven termination separately from
  one normal seal
- `TEST-UNIT-060`: run
  `tests/unit/runReviewCaptureDualPacketTimingAuthorityContractScript.test.ts`
  and prove the timing-authority process retains timing-source identity,
  heartbeat facts, monotonic tick evidence, low-overhead access mode, and
  unavailable, late, or non-monotonic fault classification
- `TEST-UNIT-061`: run
  `tests/unit/runReviewCaptureDualPacketTriggerHandshakeContractScript.test.ts`
  and prove the coordinator retains per-writer `ready-for-trigger` evidence,
  trigger issue time, acknowledgement time, start-observed time, and explicit
  skew or readiness classification for both the short-packet and long-packet
  writers
- `TEST-UNIT-062`: run
  `tests/unit/runReviewCaptureDualPacketPostSealConsolidationScript.test.ts`
  and prove the post-seal consolidator classifies authoritative merge,
  non-authoritative merge, and failed merge outcomes from raw-stream presence,
  manifest coherence, CRC or SHA verification, correlation completeness, and
  measured skew or drift classes
- `TEST-UNIT-063`: run
  `tests/unit/runReviewCaptureDualPacketFailClosedGateScript.test.ts` and prove
  the dual-packet-stream gate requires at least `short.tdms`, `long.tdms`, the
  shared manifest, the control-session receipt, the timing-authority receipt,
  the trigger-handshake receipt, the per-stream buffering receipt, the
  consolidation receipt, and the verification receipt, and classifies which
  prerequisite blocked promotion
- `TEST-UNIT-003`: run `tests/unit/reviewCaptureTransportReaderDotnet.test.ts`
  and prove the reader decodes UTF-8 length-prefixed annotation and trigger
  payloads from handcrafted binary fixtures, validates one shared fixture
  manifest without one shared in-process assertion helper with the writer,
  fails closed with explicit corruption classification on malformed packet
  magic, malformed fixed-width short-packet payload layouts, non-zero
  reserved keyboard fields, truncated payload bytes, and payload-digest
  mismatches, fails closed on unknown schema majors, and classifies
  unsupported schema minors explicitly
- `TEST-INTEG-001`: run one focused governed C# writer-to-reader transport
  fixture across the `4 GiB` TDMS rollover boundary and prove monotonic packet
  sequence and segment-relative timestamp interpretation survive the segment
  transition
- `TEST-UNIT-012`: run `tests/unit/reviewCaptureTransportRolloverDotnet.test.ts`
  and prove one governed forced-threshold fixture exercises the same segment
  split logic used at the real `4 GiB` boundary, retains monotonic packet
  sequence across two authoritative segments, resets segment-relative
  timestamps at the retained boundary, and validates each retained segment
  against one shared multi-segment manifest without an in-process helper
- `TEST-INTEG-002`: run one focused governed C# transport writer-reader
  resilience fixture with one interrupted write and one non-clean segment seal
  and prove previously sealed segments remain readable while the interrupted
  segment is classified non-authoritative
- `TEST-UNIT-011`: run `tests/unit/reviewCaptureTransportSealResilienceDotnet.test.ts`
  and prove the governed writer can retain two sealed readable segments plus
  one interrupted-write segment and one non-clean sealed segment, the shared
  fixture manifest validates the sealed segments without an in-process reader
  helper, and the reader classifies the damaged segments as
  `non-authoritative` with explicit corruption classes
- `TEST-UNIT-004`: run `tests/unit/vmAttemptReviewCaptureScripts.test.ts`
  and prove the first attempt-scoped review-capture start/stop entrypoints
  remain `mprr`-owned, retain one durable running-session receipt, preserve
  setup-profile and independent-witness evidence, forward the governed
  validator image into calibration validation, and keep primary authority on
  the frame ledger plus calibration oracle
- `TEST-UNIT-005`: run
  `tests/unit/runInstalledRuntimeVirtualBoxVmBootstrapScript.test.ts` and
  prove the first governed VirtualBox bootstrap surface stays in `mprr`,
  prefers `D:` over `E:` for the VM basefolder, resolves the pinned ISO
  surface, and supports unattended dry-run or install without depending on
  `VBoxManage unattended detect`
- `TEST-UNIT-006`: run `tests/unit/runInstalledRuntimeUbuntuAutoinstallSeedScript.test.ts`
  and `tests/unit/runInstalledRuntimeUbuntuAutoinstallSeedServerScript.test.ts`
  and prove the Ubuntu autoinstall seed generation and local seed-server
  helpers remain reusable engine assets in `mprr`
- `TEST-UNIT-007`: run `tests/unit/probeReviewCaptureRuntime.test.ts`,
  `tests/unit/captureWindowsPrimaryMonitorReferenceScreenshotScript.test.ts`,
  and `tests/unit/captureWindowsHostSetupProfileScript.test.ts` and prove the
  probe, authoritative-screenshot, and setup-profile helpers remain governed
  host-side `mprr` utilities rather than fixture-repo-only wrappers
- `TEST-UNIT-008`: run `tests/unit/startReviewCaptureWindowsHostCalibrationSurfaceScript.test.ts`
  and `tests/unit/runReviewCaptureValidationChokePoint.test.ts` and prove the
  calibration-surface launcher and validation choke-point wrapper remain
  governed `mprr` entrypoints for the first fixture lane
- `TEST-UNIT-009`: run `tests/unit/reviewCaptureEngineDotnet.test.ts`,
  `tests/unit/reviewCaptureEngineStopFileDotnet.test.ts`,
  `tests/unit/reviewCaptureValidatorDotnet.test.ts`,
  `tests/unit/reviewCaptureCalibrationValidatorDotnet.test.ts`, and
  `tests/unit/reviewCaptureValidationDockerfile.test.ts` and prove the
  migrated review-capture engine, validator, calibration validation mode, and
  validator container surface remain runnable in `mprr` and remain the source
  of retained validation diagnostics for the first fixture lane
- `TEST-UNIT-010`: run `tests/unit/startReviewCaptureWindowsHostStopwatchSurfaceScript.test.ts`
  and `tests/unit/runReviewCaptureWindowsHostStopwatchBenchmark.test.ts` and
  prove the governed Windows-host stopwatch surface and the
  `windows-host-stopwatch-primary-monitor` benchmark lane remain `mprr`-owned,
  target `E:\VI History Suite\review-capture-stopwatch-surface` and
  `E:\VI History Suite\review-capture-benchmark`, reuse the shared validator
  sink, and retain setup-profile evidence alongside the benchmark output
- `TEST-UNIT-064`: run
  `tests/unit/runReviewCaptureWindowsZeroCopyShortRingScript.test.ts` and
  `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts` and prove
  the Windows-first zero-copy design stays beneath the current dual-packet
  live-capture and export path, uses pagefile-backed
  `CreateFileMapping(INVALID_HANDLE_VALUE, ...)` sections plus the Windows 11
  placeholder mapping pattern, and does not invent one parallel capture
  architecture
- `TEST-UNIT-065`: run
  `tests/unit/runReviewCaptureWindowsZeroCopyShortRingScript.test.ts` and
  `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts` and prove
  the first slice uses one intra-process `SPSC` path per retained packet
  stream, keeps `WaitOnAddress` / `WakeByAddress*` inside one process, and
  does not require `MPSC`, `MPMC`, or inter-process shared-memory consumers
- `TEST-UNIT-066`: run
  `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts` and
  `tests/unit/reviewCaptureWindowsZeroCopyBlockLifecycle.test.ts` and prove
  three logical `45-second` time blocks are tracked over continuous per-stream
  byte rings, the first slice retains the governed default block duration even
  when the proof run uses one compressed configured duration, one retained
  `control/block-clock-summary.json` artifact records rollover and reclaim
  state, and block-boundary variation remains within the retained `5 percent`
  authoritative threshold in warm-up, steady state, and boundary-crossing
  lifecycle scenarios
- `TEST-UNIT-067`: run
  `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts` and
  `tests/unit/reviewCaptureWindowsZeroCopyBlockLifecycle.test.ts` and prove
  the first governed event pins the current logical block, reserves the next
  chronological block for mandatory persistence, keeps that warm-up rule valid
  before all three logical blocks exist, and preserves the same
  current-plus-next resolution after steady-state rollover and near-boundary
  trigger placement
- `TEST-UNIT-068`: run
  `tests/unit/reviewCaptureWindowsZeroCopyOverlap.test.ts` and prove
  overlapping event windows keep separate trigger identity and replay metadata
  while sharing one current-plus-next persisted-range intent set when they
  resolve to the same block pair, which is the governed branch-3 precursor to
  the later byte-backed persisted block-range layer
- `TEST-UNIT-069`: run
  `tests/unit/reviewCaptureWindowsZeroCopyEventWindowClassifier.test.ts` and
  `tests/unit/vmAttemptOperatorEventRecorderScripts.test.ts` and prove the
  governed event model classifies `sustained-mouse-down`,
  `sustained-mouse-drag`, and `sustained-mouse-drag-with-keystrokes` using the
  retained `50 millisecond` debounce, `100 millisecond` hold threshold,
  `6-pixel` drag threshold, `75 millisecond` quiet window, keyboard-
  association rules, and retained classifier artifacts
- `TEST-UNIT-070`: run
  `tests/unit/runReviewCaptureWindowsZeroCopyPressureProfilesScript.test.ts`
  and prove the Windows zero-copy pressure package retains one
  admission-control profile that blocks before capture when the configured
  byte budget cannot hold the governed three-block horizon, plus one
  reclaim-pressure lag harness that downgrades the run before pinned
  short-packet bytes are silently overwritten while classifying long-packet
  completeness as deferred behind short-packet continuity
- `TEST-UNIT-071`: run
  `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts` and
  `tests/unit/reviewCaptureWindowsZeroCopyPersistenceJournal.test.ts` and
  prove the first background persistence path uses staged partial artifacts,
  explicit persistence-journal lifecycle entries, completion markers, and
  `CRC32C`-protected block completion so recovery can classify complete,
  incomplete, and orphaned block artifacts
- `TEST-UNIT-072`: run
  `tests/unit/reviewCaptureWindowsZeroCopyArtifactIndex.test.ts` and prove the
  on-disk persistence model retains per-stream block artifacts, one block
  journal, one event-window journal, one replay-oriented action log, and one
  persisted-range index that maps governed events back to persisted block
  spans
- `TEST-UNIT-073`: run
  `tests/unit/reviewCaptureWindowsZeroCopyDualPacketBridge.test.ts` and prove
  the ring-buffer substrate can export the current governed short-packet and
  long-packet artifacts plus their identity or timing metadata without
  rewriting the current dual-packet artifact contract
- `TEST-UNIT-074`: run
  `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts` and prove
  the first slice remains beneath the current dual-packet export path and does
  not treat the frozen governed transport schema `1.0` or the current
  dual-packet artifact contracts as implicitly reopened
- `TEST-UNIT-075`: run
  `tests/unit/runReviewCaptureWindowsZeroCopyFailClosedGateScript.test.ts`
  and `tests/unit/runViHistorySuiteFixtureSelfTestGateBinding.test.ts` and
  prove downstream fixture work is blocked when the latest Windows zero-copy
  short-ring proof or the latest pressure-profile receipt set is missing,
  stale, or non-authoritative, while still allowing downstream promotion when
  both proof families remain authoritative
- `TEST-UNIT-076`: run
  `tests/unit/runReviewCaptureWindowsZeroCopyPacketHarnessContractScript.test.ts`
  and prove the internal packet-harness CLI retains one governed manifest that
  records attempt identity, scenario identity, schedule identity,
  payload-corpus identity, rate-profile identity, payload-source mode, and the
  expected short-packet and long-packet counts and byte totals for one harness
  run
- `TEST-UNIT-077`: run
  `tests/unit/runReviewCaptureWindowsZeroCopyPacketHarnessGeneratorScript.test.ts`
  and prove the harness generator emits governed short-packet and long-packet
  source artifacts plus one retained schedule manifest for
  `warmup-current-plus-next`, `steady-state-current-plus-next`,
  `late-steady-state-current-plus-next`, and
  `boundary-crossing-current-plus-next`
- `TEST-UNIT-078`: run
  `tests/unit/runReviewCaptureWindowsZeroCopyPacketHarnessPlaybackCorpusScript.test.ts`
  and prove the harness can load governed prerecorded playback corpora,
  validate retained file hashes, and fail closed when one referenced corpus is
  missing or drifted
- `TEST-UNIT-079`: run
  `tests/unit/runReviewCaptureWindowsZeroCopyPacketHarnessRateProfilesScript.test.ts`
  and prove the harness can retain governed `steady`, `burst`, `jittered`,
  `boundary-crossing`, `reclaim-pressure`, `asymmetric-short-vs-long`,
  `real-E-near-full`, and `real-E-full` profile evidence without mutating the
  public packet contracts
- `TEST-UNIT-080`: run
  `tests/unit/runReviewCaptureWindowsZeroCopyRingConsumesHarnessScript.test.ts`,
  `tests/unit/reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts`, and
  `tests/unit/runReviewCaptureWindowsZeroCopyPressureProfilesScript.test.ts`
  and prove the zero-copy ring proof tool consumes retained packet-harness
  output instead of synthesizing packet schedules internally, preserves the
  governed dual-packet export boundary, keeps the public short-ring runner
  authoritative through the legacy-compatibility harness provisioner, and
  preserves pressure-package compatibility ahead of the later live long-packet
  pressure proof
- `TEST-UNIT-081`: run
  `tests/unit/runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfilesScript.test.ts`
  and prove the harness can drive governed `real-E-near-full` and
  `real-E-full` drills beneath
  `E:\MPRR\review-capture-self-test-surface\packet-harness-storage-pressure`
  using one reclaimable reserve-file strategy, default the near-full threshold
  to `100 GB` remaining free space, retain one governed `150 MB/s` benchmark
  profile, and classify the first failed write stage, observed
  `failureErrorCode`, and recovery outcome
- `TEST-UNIT-082`: run
  `tests/unit/runReviewCaptureWindowsZeroCopyPressureProfilesScript.test.ts`
  and `tests/unit/reviewCaptureWindowsZeroCopyLiveLongPressure.test.ts` and
  prove the pressure package retains one governed `live-long-pressure` profile
  that keeps pinned short-packet continuity protected via producer wait,
  classifies long-packet incompleteness before pinned short-packet overwrite,
  retains `LongPacketLagObserved`, `LongPacketIncompleteBlockIds`,
  `LongPacketLiveBlockPaths`, and `PinnedShortOverwritePrevented`, and emits
  retained `long-packet/live-blocks/*.bin` artifacts beneath the same
  bounded-memory substrate
- `TEST-UNIT-083`: run
  `tests/unit/runVirtualBoxVmGuestKickoffProcedureLaneScript.test.ts` and
  prove the kickoff lane surfaces one completed operator-visible
  `lower-layer-gate` stage, one `MPRR lower-layer self-test gate passed`
  summary, one retained `lowerLayerSelfTestGate` block in the live-progress
  state, and one authoritative gate summary in the kickoff receipt before the
  real downstream `vi-history-suite` VM surface is treated as the next
  operator boundary
- `TEST-UNIT-084`: run
  `tests/unit/loadProcedureProfileScript.test.ts`,
  `tests/unit/startVmAttemptOperatorControlSurfaceScript.test.ts`,
  `tests/unit/reviewCaptureVmOperatorControlSurfaceDotnet.test.ts`, and
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`
  and prove the public real VM ready-from-zero lane launches one separate
  operator-control surface before kickoff, retains one attempt-scoped
  `vm-operator-control-state.json` plus one surface-session receipt, and
  requires governed start acceptance before zero-lineage kickoff begins
- `TEST-UNIT-085`: run
  `tests/unit/runVirtualBoxVmGuestKickoffProcedureLaneScript.test.ts` and
  prove the kickoff lane honors one shared real-VM operator-control stop
  request before bootstrapping, acknowledges that request in the retained
  operator-control state, and fails closed instead of continuing kickoff
- `TEST-UNIT-086`: run
  `tests/unit/vmOperatorControlStateScript.test.ts` and
  `tests/unit/runVirtualBoxVmGuestPreparationProcedureLaneScript.test.ts` and
  prove the preparation lane honors one shared real-VM operator-control stop
  request, consumes the retained request file, destroys the poisoned lineage,
  and keeps the same operator-control state contract active through
  preparation cleanup
- `TEST-UNIT-087`: run
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroLiveSelfTestGateScript.test.ts`
  and prove the public real VM lane runs one live attempt-scoped pre-kickoff
  self-test session after operator start acceptance, renders the `mprr`
  fiducial surface immediately followed by the `mprr` stopwatch surface on the
  target monitor, and retains one fiducial receipt, one stopwatch receipt, and
  one live-self-test gate receipt under the same attempt root
- `TEST-UNIT-088`: run
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroStaleSelfTestGateScript.test.ts`
  and prove prior retained self-test receipts or age-based proof checks alone
  cannot authorize the real VM kickoff when the same attempt does not retain a
  fresh fiducial receipt and a fresh stopwatch receipt after operator start
  acceptance
- `TEST-UNIT-089`: run
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroLiveSelfTestCrashProof.test.ts`
  and prove the real VM lane fails closed before kickoff when the
  operator-control surface, live fiducial surface, or live stopwatch surface
  throws one unhandled exception, exits early, or when the stopwatch surface
  does not follow the fiducial surface in the same attempt-scoped session
- `TEST-UNIT-090`: run
  `tests/unit/vmOperatorControlActionJournalScript.test.ts` and prove the real
  VM operator-control session retains durable machine-readable `start`, `stop`,
  and `abort` evidence even after the control plane consumes the request files
- `TEST-UNIT-091`: run
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroGateVisibilityScript.test.ts`
  and prove the operator-visible pre-kickoff state and receipt package retain
  the exact `operator control -> fiducial -> stopwatch -> gate outcome`
  sequence, timestamps, and evidence paths before VirtualBox VM launch is
  treated as active
- `TEST-UNIT-092`: run
  `tests/unit/startVmAttemptOperatorControlSurfaceScript.test.ts`,
  `tests/unit/reviewCaptureVmOperatorControlSurfaceDotnet.test.ts`, and prove
  the real VM operator-control launcher and WinForms surface retain one
  attempt-scoped `ready` receipt, one heartbeat receipt, and the receipt paths
  needed for the ready-from-zero lane to verify current liveness before the
  operator is prompted
- `TEST-UNIT-093`: run
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroOperatorControlReadyGateScript.test.ts`
  and prove the ready-from-zero lane fails closed before prompting the operator
  when the operator-control process exits before the governed `ready` receipt is
  retained
- `TEST-UNIT-094`: run
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroOperatorControlCrashReceiptScript.test.ts`
  and prove the real VM operator-control surface retains one crash receipt with
  failure phase and exception evidence, and the ready-from-zero lane classifies
  that crash boundary instead of waiting on a dead first gate
- `TEST-UNIT-095`: run
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroOperatorControlHeartbeatScript.test.ts`
  and prove the ready-from-zero lane revalidates heartbeat freshness and
  process liveness while waiting in `armed` or `countdown-running`, failing
  closed instead of asking the operator to press `Start` on one dead surface
- `TEST-UNIT-096`: run
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroStopwatchTimingValidationScript.test.ts`
  and prove the real VM lane keeps the live stopwatch visible for at least
  `10` seconds, targets one `12` second timing-validation window, retains one
  attempt-scoped timing-validation receipt, and compares image-derived
  stopwatch progression against same-attempt short-packet and long-packet
  timing evidence before kickoff is allowed
- `TEST-UNIT-097`: run
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroStopwatchTimingBudgetGateScript.test.ts`
  and prove the real VM lane fails closed before kickoff when the live
  stopwatch interval is shorter than `10` seconds, exceeds `15` seconds
  without one authoritative timing-validation result, or cannot retain one
  authoritative same-attempt packet-timing comparison
- `TEST-UNIT-098`: run
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroStopSealVisibilityScript.test.ts`
  and prove that after operator `Stop`, the visible `MPRR Live Progress`
  surface stays explicitly in sealing and cleanup with active stage progress
  plus ETA until review-capture sealing, operator-event transport sealing, and
  cleanup all finish instead of collapsing early into one final failed summary
- `TEST-UNIT-099`: run
  `tests/unit/runReviewCaptureRealAttemptDualPacketExportScript.test.ts`
  and prove that one sealed real-attempt-like fixture is exported into
  `short.tdms`, `long.tdms`, `dual-packet-manifest.json`,
  `dual-packet-correlation-receipt.json`,
  `short-packet-analysis-summary.json`, and
  `real-attempt-dual-packet-export-receipt.json` without reopening transport
  schema `1.0`
- `TEST-UNIT-100`: run
  `tests/unit/runWindowsHostCaptureProcedureLaneScript.test.ts` and
  `tests/unit/runVirtualBoxVmGuestCaptureProcedureLaneScript.test.ts`
  and prove the real Windows-host and VM guest stop receipts retain the
  dual-packet export receipt path, raw artifact paths, export summary, and
  combined authority classification
- `TEST-UNIT-101`: run
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`
  and prove the real zero-lineage supporting-runtime cleanup path fails closed
  when an otherwise-authoritative cleanup cannot retain one authoritative raw
  dual-packet export boundary, while retaining the export receipt and artifact
  paths when the export succeeds
- `TEST-UNIT-102`: run
  `tests/unit/runReviewCaptureRealAttemptStreamingConsolidationScript.test.ts`
  and prove one real-attempt streaming consolidator emits `consolidated.tdms`,
  `dual-packet-consolidation-receipt.json`, and
  `dual-packet-verification-receipt.json` from retained raw replay artifacts
  without loading the entire real-attempt `long.tdms` input into memory at once
- `TEST-UNIT-103`: run
  `tests/unit/reviewCaptureSequentialDualPacketReaderDotnet.test.ts`
  and prove the bounded-memory reader path validates packet headers, footers,
  CRC32C, SHA-256, manifest coherence, correlation completeness, skew or drift
  classifications, and retains input-size plus peak-working-set evidence,
  verification duration, and failure-stage evidence for non-authoritative,
  failed, or deferred portability outcomes
- `TEST-UNIT-104`: run
  `tests/unit/runWindowsHostCaptureProcedureLaneScript.test.ts`,
  `tests/unit/runVirtualBoxVmGuestCaptureProcedureLaneScript.test.ts`, and
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`
  and prove the real stop and cleanup receipts retain post-seal consolidation
  outcome and artifact paths, preserve the raw replay family as the minimum
  replay boundary, classify deferred portability explicitly, and publish one
  visible real-attempt `post-seal-consolidation` phase with progress and ETA
- `TEST-UNIT-105`: run
  `tests/unit/startVmAttemptLiveProgressSurfaceScript.test.ts` and
  `tests/unit/runVirtualBoxVmGuestKickoffProcedureLaneScript.test.ts`,
  `tests/unit/runVirtualBoxVmGuestPreparationProcedureLaneScript.test.ts`, and
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`
  and prove the public kickoff, preparation, and ready-from-zero lanes fail
  closed when the governed live progress surface never reaches ready, is
  blocked, or loses liveness while the lane still depends on it
- `TEST-UNIT-106`: run
  `tests/unit/startVmAttemptLiveProgressSurfaceScript.test.ts` and
  `tests/unit/reviewCaptureLiveProgressSurfaceDotnet.test.ts` and prove the retained
  `vm-live-progress-surface-failure.json` classifies launch mode, binary path,
  failure class, process identity when known, and Code Integrity or Windows
  Error Reporting evidence for blocked or crashed live-progress launches
- `TEST-UNIT-107`: run
  `tests/unit/startVmAttemptLiveProgressSurfaceScript.test.ts` and prove the
  authoritative public lane publishes and launches the live progress surface
  from one governed `win-x64` single-file Windows boundary with retained
  provenance instead of one repo-local debug DLL path
- `TEST-UNIT-108`: run
  `tests/unit/runReviewCaptureRealVmLiveProgressSurfaceProofScript.test.ts`
  and prove one combined real-VM live-progress proof surface validates
  retained blocked-launch classification, accepts the healthy published-binary
  launch, and only treats the published launch path as authoritative
- `TEST-UNIT-109`: run
  `tests/unit/runVirtualBoxVmGuestPreparationDependencyContractScript.test.ts`
  and prove the real VM preparation lane retains one governed dependency
  evidence family for `git`, VS Code, the published extension, Docker
  packages, Docker daemon activation, Docker group membership, and one VS Code
  execution-context refresh instead of treating “VS Code plus extension
  installed” as sufficient on its own
- `TEST-UNIT-110`: run
  `tests/unit/runVirtualBoxVmGuestPreparationDesktopFallbackScript.test.ts`
  and prove the preparation lane can continue through one governed
  `desktop-replay` actuator path when the desktop is visible but guest-control
  is unavailable, while retaining per-step actuator-path evidence
- `TEST-UNIT-111`: run
  `tests/unit/runVirtualBoxVmGuestPreparationRepoTargetScript.test.ts` and
  prove the preparation lane clones or refreshes the governed
  `https://github.com/ni/labview-icon-editor.git` repo at
  `~/labview-icon-editor` and opens VS Code on that governed repo before
  guest-readiness is treated as authoritative
- `TEST-UNIT-112`: run
  `tests/unit/runVirtualBoxVmGuestPreparationRightClickProofScript.test.ts`
  and prove the preparation lane retains one visible Explorer-context proof
  that `VI History` is available on the governed VI target
  `resource/plugins/lv_icon.vi`
- `TEST-UNIT-113`: run
  `tests/unit/runVirtualBoxVmGuestPreparationDockerReadinessScript.test.ts`
  and prove Docker readiness requires daemon reachability and one Docker-
  reachable VS Code execution context, and prove the governed VS Code context
  no longer classifies `docker-provider-unavailable` instead of treating
  package installation alone as sufficient
- `TEST-UNIT-114`: run
  `tests/unit/runVirtualBoxVmGuestPreparationPrivilegedHelperScript.test.ts`
  and prove privileged preparation actions use one governed secret-sourced
  helper boundary, avoid visible password entry as the intended path, and
  clear guest-shell history before right-click proof is treated as
  authoritative
- `TEST-UNIT-115`: run
  `tests/unit/runVirtualBoxVmGuestPreparationAutomationStopScript.test.ts`
  and prove operator `Stop` or `Abort` interrupts active guest preparation
  automation, retains partial automation evidence plus actuator-path
  classification, and then yields into the governed sealing, cleanup, or
  destroy-lineage disposition instead of finishing the automation sequence

The Windows-first rolling-block verification package is anchored to
`ADR-0031`, `ADR-0032`, and the roadmap at
`docs/architecture/roadmaps/mprr-windows-zero-copy-ring-buffer-roadmap.md`.
The real VM operator-control-first verification package is anchored to
`ADR-0018`, `ADR-0019`, `ADR-0033`, `ADR-0034`, `ADR-0035`, and `ADR-0036`.
The real-attempt raw dual-packet export verification package is anchored to
`ADR-0023` and `ADR-0037`.
The real-attempt streaming consolidation verification package is anchored to
`ADR-0029`, `ADR-0037`, and `ADR-0038`.
The real-VM live-progress hard-gate verification package is anchored to
`ADR-0019` and `ADR-0039`.
The real-VM guest-preparation automation verification package is anchored to
`ADR-0017`, `ADR-0018`, `ADR-0033`, `ADR-0036`, and `ADR-0040`.
The successor-schema deterministic agent-feedback verification package is
anchored to `ADR-0021`, `ADR-0031`, `ADR-0032`, and `ADR-0041`.
The successor-runtime implementation verification package is anchored to
`ADR-0021`, `ADR-0031`, `ADR-0032`, `ADR-0041`, `ADR-0042`, and `ADR-0043`.

- `TEST-UNIT-116`: run
  `tests/unit/loadSuccessorFeedbackSchemaProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorSchemaContractScript.test.ts`, and
  `tests/unit/mprrTransportDocs.test.ts` and prove the package keeps governed
  transport schema `1.0` frozen while defining one explicit-opt-in successor
  experimental mode plus the split between authoritative core and diagnostic
  overlays
- `TEST-UNIT-117`: run
  `tests/unit/loadSuccessorFeedbackPairedSealedSegmentProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorPairedSealedSegmentContractScript.test.ts`,
  and `tests/unit/mprrTransportDocs.test.ts` and prove the successor first
  slice uses paired sealed short and long segments under one shared segment
  identity, one `10-second` target duration, packet timestamp as the primary
  external lookup key, and sealed-only first consumption
- `TEST-UNIT-118`: run
  `tests/unit/loadSuccessorFeedbackPacketFamiliesProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorPacketFamiliesContractScript.test.ts`,
  and `tests/unit/mprrTransportDocs.test.ts` and prove the successor packet
  family gives frame-start general payload capability, frame-end header event
  summary plus payload event detail, one authoritative long-packet header
  payload-size field, in-band synchronization-pattern placement, and
  byte-equivalent packet-derived image reconstruction from long-packet payload
- `TEST-UNIT-119`: run
  `tests/unit/loadSuccessorFeedbackBenchmarkOverlayRetentionProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorBenchmarkOverlayRetentionContractScript.test.ts`,
  and `tests/unit/mprrTransportDocs.test.ts` and prove the first successor
  benchmark overlay is limited to Windows-host CPU and RAM plus governed
  active capture-volume metrics, sampled at `1 Hz`, retains explicit `fresh`
  versus `carried-forward` semantics, and binds continuous measurement to
  time-based segmentation plus storage-budget-based eviction
- `TEST-UNIT-120`: run
  `tests/unit/loadSuccessorFeedbackSealedPublicationHandshakeProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorSealedPublicationHandshakeContractScript.test.ts`,
  and `tests/unit/mprrTransportDocs.test.ts` and prove the
  synchronization-pattern remains one in-band governed packet family, appears
  between short frame pairs and after every long packet, serves parsing
  recovery plus inter-packet timing measurement, and stays separate from the
  sealed publication authority governed by the first `4-phase` writer-or-reader
  handshake
- `TEST-UNIT-121`: run
  `tests/unit/loadSuccessorFeedbackAgentFeedbackReaderProofProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorAgentFeedbackReaderProofScript.test.ts`,
  and `tests/unit/mprrTransportDocs.test.ts` and prove the first successor
  agent-feedback path resolves one packet timestamp to one published-readable
  paired segment, preserves retained acknowledgement or read-position evidence
  at that handshake boundary, reconstructs one byte-equivalent packet-derived
  image from long-packet payload, cross-checks it against one same-segment
  screenshot fallback proof retained once per sealed segment, and stays within
  the governed 10-second sealed feedback target for this machine's
  characterized capability
- `TEST-UNIT-122`: run
  `tests/unit/loadSuccessorRuntimeSelfTestWriterProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorRuntimeWriterFoundationScript.test.ts`,
  and `tests/unit/mprrTransportDocs.test.ts` and prove the first actual
  successor runtime starts only on the governed self-test surface, remains
  explicit opt-in experimental mode, emits paired sealed successor segments,
  retains one runtime manifest plus one authoritative receipt, and leaves
  governed transport schema `1.0` unchanged and non-default
- `TEST-UNIT-123`: run
  `tests/unit/runReviewCaptureSuccessorRuntimePacketFamilyEmissionScript.test.ts`,
  and `tests/unit/mprrTransportDocs.test.ts` and prove the successor self-test
  runtime emits real frame-start benchmark payloads, frame-end header summary
  plus payload event detail, authoritative long-packet header
  `payloadByteCount`, and governed in-band synchronization-pattern placement on
  actual successor artifacts
- `TEST-UNIT-124`: run
  `tests/unit/runReviewCaptureSuccessorRuntimeRetentionEvictionScript.test.ts`
  and `tests/unit/mprrTransportDocs.test.ts` and prove the successor self-test
  runtime applies time-based segmentation plus storage-budget-based eviction to
  actual successor artifacts, retains eviction receipts, preserves explicit
  `fresh` versus `carried-forward` benchmark semantics, and keeps retained
  successor artifacts within the governed byte budget after oldest-sealed
  eviction
- `TEST-UNIT-125`: run
  `tests/unit/runReviewCaptureSuccessorRuntimeHandshakeReaderReceiptsScript.test.ts`
  and `tests/unit/mprrTransportDocs.test.ts` and prove the real successor
  runtime retains published-readable receipts plus reader acknowledgement or
  read-position receipts for real paired sealed segments at the first
  `4-phase` writer-or-reader handshake boundary, with the retained segment
  manifests updated to `published-readable`
- `TEST-UNIT-126`: run
  `tests/unit/runReviewCaptureSuccessorRuntimePacketDerivedImageReaderScript.test.ts`
  and `tests/unit/mprrTransportDocs.test.ts` and prove the successor reader
  resolves packet timestamp to one real published-readable paired segment,
  reconstructs one byte-equivalent packet-derived image from long-packet
  payload, and cross-checks it against one same-segment screenshot fallback
  proof retained by the self-test runtime on the real retained successor
  artifacts
- `TEST-UNIT-127`: run
  `tests/unit/runReviewCaptureSuccessorRuntimeSelfTestProofScript.test.ts` and
  `tests/unit/mprrTransportDocs.test.ts` and prove the runtime self-test proof
  characterizes actual sealed feedback lag from the retained
  `published-readable` receipt to the packet-derived image proof on this
  machine, fails closed above the governed `10-second` budget, and rejects
  runtime drift from the successor contract frozen by `ADR-0041`
- `TEST-UNIT-128`: run
  `tests/unit/loadSuccessorFixtureShadowContractProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorFixtureShadowContractScript.test.ts`, and
  `tests/unit/mprrTransportDocs.test.ts` and prove the first downstream
  successor adoption remains one explicit-opt-in shadow path on
  `virtualbox-vm-guest-ready-from-zero`, retains one machine-readable shadow
  contract beneath the same attempt root, and does so without mutating
  governed transport schema `1.0` or replacing the current raw replay family
  as the authority floor
- `TEST-UNIT-129`: run
  `tests/unit/loadSuccessorFixtureShadowSegmentEmissionProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorFixtureShadowSegmentEmissionScript.test.ts`,
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`,
  and `tests/unit/mprrTransportDocs.test.ts` and prove the downstream shadow
  path emits paired sealed successor short and long artifacts under the same
  real attempt root with shared `segmentId`, published-readable receipts, the
  governed `10-second` target, and one same-segment screenshot fallback proof
  per retained shadow segment
- `TEST-UNIT-130`: run
  `tests/unit/loadSuccessorFixtureShadowAgentFeedbackReaderProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorFixtureShadowAgentFeedbackReaderScript.test.ts`,
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`,
  and `tests/unit/mprrTransportDocs.test.ts` and prove the first downstream
  shadow reader resolves real fixture packet timestamps to published-readable
  successor shadow segments, reconstructs byte-equivalent packet-derived
  images, cross-checks them against same-segment screenshot fallback proof,
  and classifies the result as advisory agent or operator assistance
- `TEST-UNIT-131`: run
  `tests/unit/loadSuccessorFixtureShadowAuthorityFloorProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorFixtureShadowAuthorityFloorGateScript.test.ts`,
  `tests/unit/runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts`,
  and `tests/unit/mprrTransportDocs.test.ts` and prove the downstream shadow
  adoption package preserves the current governed capture, raw replay family,
  and stop-path authority as the required floor while successor shadow
  outcomes are introduced and classified explicitly
- `TEST-UNIT-132`: run
  `tests/unit/loadSuccessorFixtureShadowAdoptionProofProfileScript.test.ts`,
  `tests/unit/runReviewCaptureSuccessorFixtureShadowAdoptionProofScript.test.ts`,
  `tests/unit/mprrTransportDocs.test.ts`, and
  `npm run fixture:vihs:proof:real-vm-successor-shadow-adoption` and prove the
  retained downstream proof surface can classify one real
  `virtualbox-vm-guest-ready-from-zero` attempt as authoritative only when
  successor shadow emission, `10-second` feedback-budget compliance,
  same-segment screenshot fallback cross-check, and explicit shadow authority
  classification all remain satisfied on one retained real attempt
- `TEST-UNIT-133`: run
  `tests/unit/loadSuccessorShadowDashboardDatasetProfileScript.test.ts` and
  `tests/unit/runReviewCaptureSuccessorShadowDashboardDatasetContractScript.test.ts`
  and prove the first dashboard package remains a sealed-only read-only
  Windows workstation consumer over one retained successor shadow artifact root
- `TEST-UNIT-134`: run
  `tests/unit/runReviewCaptureSuccessorShadowDashboardTimepointResolverScript.test.ts`
  and prove one operator-selected packet timestamp resolves to one retained
  successor shadow segment, one packet-derived image, one screenshot fallback,
  and the benchmark overlay state for that same sealed segment
- `TEST-UNIT-135`: run
  `tests/unit/runReviewCaptureSuccessorShadowDashboardWindowsShellScript.test.ts`
  and prove the first local dashboard shell surfaces explicit authority-floor
  classification and preserves sealed review as one read-only workstation
  activity
- `TEST-UNIT-136`: run
  `tests/unit/runReviewCaptureSuccessorShadowDashboardSynchronizedReviewSurfaceScript.test.ts`
  and prove graph navigation, packet timestamp navigation, packet-derived image
  inspection, and screenshot fallback cross-check stay synchronized on one
  sealed successor shadow segment
- `TEST-UNIT-137`: run
  `tests/unit/runReviewCaptureSuccessorShadowDashboardProofScript.test.ts`
  and prove one governed dashboard proof classifies the first sealed-only
  workstation dashboard package as authoritative only when it preserves the
  read-only boundary, explicit authority-floor classification, synchronized
  graph-and-image evidence, and the sealed-only dashboard contract
- `TEST-UNIT-138`: run `tests/unit/mprrTransportDocs.test.ts` and prove the
  first live-tail dashboard watcher remains advisory, consumes only
  `published-readable` successor shadow segments, and never reads partial or
  unpublished artifacts in place
- `TEST-UNIT-139`: run `tests/unit/mprrTransportDocs.test.ts` and prove the
  live-tail dashboard resolver incrementally integrates newly
  `published-readable` successor shadow segments into one coherent packet
  timestamp, packet-derived image, screenshot fallback, and benchmark overlay
  stream without rescanning unrelated attempts
- `TEST-UNIT-140`: run `tests/unit/mprrTransportDocs.test.ts` and prove the
  first live-tail Windows shell refreshes synchronized graph navigation,
  packet timestamp navigation, packet-derived image inspection, and screenshot
  fallback cross-check without page reload while keeping one operator-selected
  coherent timepoint and explicit authority-floor classification
- `TEST-UNIT-141`: run `tests/unit/mprrTransportDocs.test.ts` and prove the
  live-tail dashboard retains one machine-characterized refresh boundary for
  this workstation and fails closed to degraded or sealed-only mode when
  live-tail evidence becomes missing, stale, over-budget, or
  non-authoritative
- `TEST-UNIT-142`: run `tests/unit/mprrTransportDocs.test.ts` and prove one
  governed live-tail dashboard proof is required before authoritative
  successor dashboard promotion, using one real
  `virtualbox-vm-guest-ready-from-zero` attempt with explicit authority-floor
  classification and synchronized graph-and-image evidence
- `TEST-UNIT-143`: run `tests/unit/sharedContractFixture.test.ts` and prove the
  shared contract fixture validates, carries no verification bindings, agrees
  through the unpublished bindings file with the governing requirement text and
  the bound implementation sources, keeps the downstream identifiers as
  aliases of the canonical identifiers, and rejects a broken packet layout, a
  repeated identifier, a fail-open version rule, and drifted values
- `TEST-UNIT-144`: run `tests/unit/lineEndingsAttributes.test.ts` and prove every
  tracked shell or shebang script resolves to `eol=lf` through `git check-attr`,
  and no tracked text file is stored with CRLF or mixed line endings
- `TEST-UNIT-145`: run `tests/unit/rsrConsumerKit.test.ts` and prove the RSR
  consumer-kit pin names one release (semantic tag, full commit, digest-pinned
  workbench image), `.cruft.json` links the public kit at that same tag, the
  included `repo-standards-review-consumer-check` job runs in the `verify` stage
  without the npm `default:` settings (checked with line-anchored patterns, so a
  commented-out include or setting fails), the kit block above its closing line
  carries the LF rules for the kit's own files and `git check-attr` resolves them
  to `eol=lf`, and the vendored check passes offline. The CI job runs the same
  check online against the published release manifest.
