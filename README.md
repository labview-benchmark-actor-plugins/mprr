# MPRR

Manual Procedure Record and Replay (`mprr`) is the authority repo for the
governed record/replay transport, fixture-repo boundary, and lower-level
writer/reader resilience proofs used to reproduce operator-led manual test
procedures inside virtual machines.

`mprr` is intentionally decoupled from `vi-history-suite`. The
`vi-history-suite` repo is the first governed fixture repo consumed by `mprr`,
not the authority implementation repo for record/replay itself.

The current TDMS-compatible transport schema remains the frozen governed `1.0`
replay contract. Future schema changes require a successor ADR plus an explicit
compatibility and migration plan before the frozen contract can move.

`mprr` will also own a repo-native self-test surface for lower-layer transport
iteration. That self-test direction moves the fiducial, stopwatch, controlled
targets, and ground-truth ledger out of the `vi-history-suite` fixture lane so
writer and reader improvements can be characterized against one faster,
controlled `mprr`-owned surface before spending operator time on long fixture
procedures. That lower-layer self-test is also intended to become one
fail-closed gate before downstream live fixture work is treated as the next
defect-discovery surface.

## Fixture Boundary

- `mprr` owns the reusable TDMS-compatible packet transport, the C# writer and
  reader, the fixture-manifest contract, and the resilience test surface.
- A fixture repo contributes one real procedure-under-test lane plus its own
  governed artifact/output root.
- The first governed fixture repo is `vi-history-suite`.
- The canonical output root for the `vi-history-suite` fixture is
  `${MPRR_VHS_ROOT}`: `MPRR_VHS_ROOT` when set, else the WSL form of
  `MPRR_VHS_WINDOWS_ROOT` when set, else `os.tmpdir()/vi-history-suite`. No
  drive letter is baked in.
- `${MPRR_VHS_ROOT}` is the single source of truth. When only
  `MPRR_VHS_WINDOWS_ROOT` is set, `${MPRR_VHS_ROOT}` is its WSL form
  (`D:\x` is `/mnt/d/x`, else `wslpath -u`); when both are set they must name
  the same directory. The Windows form of `${MPRR_VHS_ROOT}` (`/mnt/d/x` is
  `D:\x`) is what the Windows-host stopwatch and calibration surfaces receive
  as `MPRR_VHS_WINDOWS_ROOT` from their launchers, which fail closed when the
  root has no Windows form. Run directly, those surfaces fall back to
  `Path.GetTempPath()/vi-history-suite`.
- The `mprr` self-test surface root is `${MPRR_SELF_TEST_SURFACE_ROOT}`:
  `MPRR_SELF_TEST_SURFACE_ROOT` when set, else
  `os.tmpdir()/mprr-self-test-surface`. The fixture profile and the
  `profiles/review-capture` profiles name both roots with these `${...}`
  placeholders, which their loaders expand; an unknown placeholder fails
  closed.
- The VM bootstrap basefolder is the first existing of `D:\VirtualBox VMs` and
  `C:\VirtualBox VMs` (VMware: `D:\VMware VMs`, `C:\VMware VMs`), and the
  governed shared folder is `vm\shared` on the chosen basefolder's drive, so a
  C:-only host uses `C:\vm\shared`. An existing `shared` mapping must match it.
  The VirtualBox replay bridge reads the VM's actual `shared` mapping from
  `VBoxManage showvminfo` and fails closed without one.
- Both VM bootstraps read the governed ISO from
  `C:\ubuntu-24.04.4-desktop-amd64.iso`.
- The guest kickoff and ready-from-zero procedure profiles name the guest
  password file `${MPRR_GUEST_PASSWORD_FILE}`: `MPRR_GUEST_PASSWORD_FILE` when
  set, else `.codex/.sandbox-secrets/vihs-linux-vm-rebuild-password.txt` under
  the current Windows user's profile (`powershell.exe -NoProfile -Command
  $env:USERPROFILE`, then `wslpath -u`). No user name is baked in. Without
  either, and without `--guest-password-file`, those lanes fail closed before
  kickoff.
- The canonical VM review-capture output root for the `vi-history-suite`
  fixture is `${MPRR_VHS_ROOT}/vm-review-capture`.
- The canonical VM guest kickoff attempt root for the `vi-history-suite`
  fixture is `${MPRR_VHS_ROOT}/vm-review-capture/guest-kickoff-attempts`.
- The canonical VM guest preparation attempt root for the `vi-history-suite`
  fixture is `${MPRR_VHS_ROOT}/vm-review-capture/guest-preparation-attempts`.
- The canonical VM guest-ready receipt root for the `vi-history-suite`
  fixture is `${MPRR_VHS_ROOT}/vm-review-capture/guest-ready-receipts`.
- The first fixture lane now has one retained machine-readable fixture profile
  at `fixtures/vi-history-suite.fixture-profile.json`.
- The first replay procedure lane now also has one retained machine-readable
  procedure profile at
  `procedures/vi-history-suite/windows-host-primary-monitor-replay.procedure-profile.json`.
- The first Windows-host capture procedure lane now also has one retained
  machine-readable procedure profile at
  `procedures/vi-history-suite/windows-host-review-capture.procedure-profile.json`.
- The first explicit VirtualBox VM guest capture procedure lane now also has
  one retained machine-readable procedure profile at
  `procedures/vi-history-suite/virtualbox-vm-guest-review-capture.procedure-profile.json`.
- The first explicit VirtualBox VM guest kickoff lane now also has one
  retained machine-readable procedure profile at
  `procedures/vi-history-suite/virtualbox-vm-guest-kickoff.procedure-profile.json`.
- The first explicit VirtualBox VM guest preparation lane now also has one
  retained machine-readable procedure profile at
  `procedures/vi-history-suite/virtualbox-vm-guest-preparation.procedure-profile.json`.
- The first explicit VirtualBox VM guest ready-from-zero lane now also has one
  retained machine-readable procedure profile at
  `procedures/vi-history-suite/virtualbox-vm-guest-ready-from-zero.procedure-profile.json`.
- The zero-lineage VirtualBox VM guest lanes now also retain one shared
  attempt-scoped `vm-live-progress-state.json` plus one governed
  `live-progress-surface` session receipt under the same attempt root.
- The first fixture's `mprr`-owned runtime artifact families under that root
  include `vm-review-capture`, `review-capture-stopwatch-surface`,
  `review-capture-calibration-surface`, `review-capture-benchmark`, and
  retained validator diagnostics under `docker-diagnostics`.

## VM Runtime Ownership

`mprr` also owns the host-side VM review-capture, stopwatch and calibration
surfaces, benchmark orchestration, validator container path, and VirtualBox
operator runtime that produced the existing retained artifacts under
`E:\VI History Suite`. That keeps VM manipulation and attempt-scoped
review-capture orchestration out of the `vi-history-suite` fixture repo.

The migrated initial baseline now includes:

- the host-side review-capture engine, calibration surface, and validator
- the Windows host stopwatch surface and governed stopwatch benchmark runner
- attempt-scoped review-capture start/stop entrypoints
- setup-profile and authoritative-screenshot capture helpers
- the containerized validation choke-point wrapper
- the first governed VirtualBox bootstrap and Ubuntu autoinstall seed helpers

## Current Baseline

The initial migrated baseline carries forward the transport work already proven
in the `vi-history-suite` tranche:

- fixed-width TDMS-compatible segment, packet-header, and footer rules
- one governed C# transport core, C# writer, and C# reader
- writer-only packet-catalog proof from raw bytes
- writer-only finite-resource pressure proof with backlog and overflow receipts
- bounded-resource soak proof with watermark and late-window memory-slope evidence
- reader-only fail-closed binary fixture proof
- multi-segment interrupted-write and non-clean-seal resilience proof
- forced-threshold rollover proof for the governed `4 GiB` split logic
- reader-driven normalized replay timeline projection with replay-oriented
  cursor-path, click, keyboard, label, trigger, and frame-reference views
- synthetic VirtualBox-target replay proof with one retained action ledger and
  proof receipt under the governed `vi-history-suite` fixture lane
- VirtualBox shared-folder replay bridge that revalidates the synthetic proof
  ledger and stages one governed replay envelope plus bridge action ledger into
  the VM shared-folder boundary
- VirtualBox guest replay adapter that consumes the staged bridge artifacts,
  validates them, and maps actuation actions into guest-side command dispatch
  while retaining markers as no-op evidence entries
- host-governed replay controller with explicit VM, Windows-host planning,
  and Windows-host actuation sinks so replay governance stays on the host
  while dispatch methods remain target-specific and one explicit target monitor
  can be selected when the host lane should avoid the session display
- Windows host primary-monitor actuator that consumes the retained dry-run
  plan, revalidates the plan and action digests plus single-monitor target
  facts, defaults to dry-run, and only injects real host input behind
  execute mode, countdown, stop-file, and independent pre/post safety-screenshot
  gates on the selected target monitor
- Windows host primary-monitor replay attempt runner that captures one
  attempt-scoped setup profile, accepts retained synthetic proof or proof-
  generating fixture inputs, routes them through the host-governed actuator
  sink, retains explicit source-monitor and target-monitor selection facts,
  and retains one attempt receipt linking proof, controller, actuator, and
  stop-file lineage
- governed replay defaults that are now resolved from one retained
  `vi-history-suite` fixture profile instead of duplicated hard-coded replay
  output roots, while replay receipts and bridge envelopes retain fixture
  lineage for future sessions
- one machine-readable `vi-history-suite` Windows-host replay procedure profile
  plus one top-level procedure-lane runner so the first real replay lane no
  longer depends on remembered flag bundles
- one machine-readable `vi-history-suite` Windows-host review-capture
  procedure profile plus one dedicated Windows-host capture procedure runner
  so the real `${MPRR_VHS_ROOT}/vm-review-capture/attempts` start/stop
  lane no longer depends on remembered start/stop flag bundles and keeps
  calibration-oracle plus independent-witness evidence under one governed
  procedure boundary
- one explicit `vi-history-suite` VirtualBox VM guest review-capture
  procedure profile plus one dedicated VM guest procedure runner that fails
  closed until one authoritative guest-ready receipt proves the governed
  Ubuntu VM and installed `vi-history-suite` extension are ready
- one explicit `vi-history-suite` VirtualBox VM guest kickoff procedure
  profile plus one dedicated zero-lineage kickoff runner that creates a fresh
  governed VM shell, starts review capture plus one companion operator-event
  recorder before GUI launch, starts one governed live progress surface on the
  secondary monitor when available, retains host-visible GRUB proof boundaries
  plus expected operator-event transport lineage, and destroys poisoned VM
  attempts instead of leaving them available for reuse
- one dedicated VirtualBox VM guest-ready receipt probe that resolves the
  governed guest procedure profile, retains one machine-readable readiness
  receipt plus raw probe logs under the fixture-governed guest-ready root,
  and keeps authority only when the governed VM name, running VM state,
  guest-control access, base-ready marker, Guest Additions marker, and
  installed `vi-history-suite` extension all hold
- one dedicated VirtualBox VM guest preparation procedure lane that waits for
  guest control and governed base readiness, installs VS Code in the Ubuntu
  guest, installs the published Marketplace item
  `svelderrainruiz.vi-history-suite`, can continue through one governed
  `desktop-replay` fallback when the desktop is visible but guest-control is
  still unavailable, and then hands off to the same guest-ready receipt probe
  under `${MPRR_VHS_ROOT}/vm-review-capture/guest-preparation-attempts`
- one attempt-scoped host operator-event recorder companion plus one governed
  C# operator-event transport packager so the authoritative Windows-host
  capture lane can retain replay-ready cursor, click, replay-compatible
  keyboard, and automatic governed start/stop trigger transport lineage
  alongside the authoritative screen-evidence lane
- one streaming-safe real-attempt dual-packet export boundary so the
  Windows-host capture stop lane, VM guest capture stop lane, and real
  zero-lineage supporting-runtime cleanup path retain `short.tdms`,
  `long.tdms`, and the raw dual-packet replay family under the real attempt
  root instead of stopping at screen evidence plus operator-event transport
- VM review-capture runtime and VirtualBox bootstrap proof surfaces

The current Windows-host replay script and artifact names keep the
`primary-monitor` wording for continuity with earlier retained evidence, but
the governed plan, actuator, and attempt receipts now describe one explicit
target monitor and default to the primary monitor only when no other target is
selected.

For live Windows-host replay, the canonical target monitor is the laptop
screen, treated here as the Windows primary monitor. Secondary or other non-
primary monitors remain explicit override targets for proof, diagnostics, or
special workflow cases, but they are not the default replay target. Instead,
the governed operator workflow expects a secondary monitor to remain available
as an observation surface for Task Manager review and agent instructions while
the laptop/primary screen is used as the canonical live replay target.

The replay stack now binds those artifact-root and monitor-policy defaults
through `fixtures/vi-history-suite.fixture-profile.json`, with the shared
resolver in `scripts/loadFixtureProfile.js`. That profile governs the default
replay proof, bridge, controller, plan, actuator, and attempt output roots for
the first fixture lane. It also retains the governed guest-preparation artifact
root and the published Marketplace source for the installed
`svelderrainruiz.vi-history-suite` extension.

The first real `vi-history-suite` Windows-host replay lane is now also bound
through
`procedures/vi-history-suite/windows-host-primary-monitor-replay.procedure-profile.json`,
loaded by `scripts/loadProcedureProfile.js` and executed by
`scripts/runProcedureLane.js`.

The first real `vi-history-suite` Windows-host capture procedure lane is now
bound through
`procedures/vi-history-suite/windows-host-review-capture.procedure-profile.json`,
loaded by `scripts/loadProcedureProfile.js` and executed by
`scripts/runWindowsHostCaptureProcedureLane.js`. That lane wraps the governed
`startVmAttemptReviewCapture` and `stopVmAttemptReviewCapture` surfaces so the
retained capture attempts and session receipts under
`${MPRR_VHS_ROOT}/vm-review-capture` stay machine-readable and keep
calibration-oracle preflight plus independent-witness authority in the same
procedure lineage. The current governed full-screen live-capture envelope for
that first fixture lane now defaults to `12 fps` rather than `18 fps`,
because the earlier `18 fps` operator attempts exceeded the bounded-resource
envelope on the observed host.

That Windows-host capture lane now also starts one companion operator-event
recorder and seals it through one governed C# transport packager. The
companion recorder retains pointer activity only while the cursor is on the
canonical laptop screen, retains keyboard transitions only while the
foreground window remains on that canonical monitor, limits the first
keyboard slice to replay-compatible keyboard input, and packages the retained raw
operator-event log into one TDMS-compatible `operator-event-transport`
surface with automatic governed `capture-start` and `capture-stop` triggers
plus one composite procedure-lane receipt. The host polling surface is
implemented in `scripts/recordWindowsHostOperatorEvents.ps1`.

The first explicit `vi-history-suite` VirtualBox VM guest capture procedure
lane is now separated from that Windows-host lane through
`procedures/vi-history-suite/virtualbox-vm-guest-review-capture.procedure-profile.json`,
loaded by `scripts/loadProcedureProfile.js` and executed by
`scripts/runVirtualBoxVmGuestCaptureProcedureLane.js`. That guest lane does
not pretend the current Windows-host capture surface is already guest-native.
Instead, it fails closed until one authoritative guest-ready receipt proves
the governed Ubuntu VM, VirtualBox guest surface, and installed
`vi-history-suite` extension are ready before a guest-scoped procedure starts.
The zero-lineage kickoff live progress now also surfaces one explicit `mprr`
lower-layer gate-passed boundary before the real downstream VM surface is
treated as the next operator handoff, so the fiducial and timing proof remains
visibly owned by `mprr` instead of being inferred from hidden gate receipts or
mistakenly attributed to `vi-history-suite`.
The public `vm-guest-ready` lane now also launches one separate
attempt-scoped VM operator-control surface before kickoff begins, requires one
governed operator start acceptance plus the five-second countdown there, and
keeps stop or abort control on that same retained surface through kickoff and
preparation instead of asking the operator to stop the real VM lane through
chat.
That operator-control-first boundary is necessary but not sufficient for trust.
The next governed correction now lives in
`docs/architecture/adr/ADR-0034-live-attempt-scoped-fiducial-stopwatch-gate-before-real-vm-kickoff.md`
and
`docs/architecture/roadmaps/real-vm-live-self-test-gate-roadmap.md`. For the
public real VM lane, prior retained self-test receipts are no longer the
intended promotion boundary on their own; after operator start acceptance,
`mprr` must run one live attempt-scoped fiducial immediately followed by the
`mprr` stopwatch surface and retain durable `start`, `stop`, and `abort`
action evidence before zero-lineage kickoff is treated as trustworthy.
The first visible gate is also no longer allowed to rely on one launch receipt
alone. The follow-on correction in
`docs/architecture/adr/ADR-0035-real-vm-operator-control-ready-heartbeat-and-crash-receipts.md`
requires one explicit operator-control `ready` receipt, one live heartbeat,
and one crash receipt so `mprr` cannot tell the operator to press `Start`
unless that surface is currently alive.
The next trust-boundary correction now lives in
`docs/architecture/adr/ADR-0036-real-vm-stopwatch-timing-validation-and-post-stop-seal-visibility.md`
and
`docs/architecture/roadmaps/real-vm-stopwatch-timing-and-seal-visibility-roadmap.md`.
That follow-on slice strengthens the real VM stopwatch from one brief
sequence-health marker into one attempt-scoped timing-validation gate with a
governed `10` second minimum visible window, `12` second target, and `15`
second upper budget before kickoff, and it also requires the visible
`MPRR Live Progress` surface to stay explicitly in sealing and cleanup after
operator `Stop` until review-capture sealing, operator-event transport
sealing, and cleanup are actually complete.
Its first three implementation slices now live in
`scripts/vmLiveSelfTestState.js`,
`scripts/vmLiveStopwatchTimingValidation.js`,
`scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`,
`scripts/runVirtualBoxVmGuestPreparationProcedureLane.js`, and
`scripts/stopVmAttemptOperatorEventRecorder.js`. The completed follow-on proof
slice now lives in
`scripts/runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof.js`. The real VM
lane now retains one authoritative same-attempt stopwatch timing-validation
receipt, fails closed before kickoff when that receipt is too short, over
budget, or non-authoritative, keeps the visible stop path in explicit sealing
and cleanup with wait-budget detail and ETA until review-capture sealing,
operator-event transport sealing, and cleanup actually finish, and now
retains one combined proof receipt through
`npm run fixture:vihs:proof:real-vm-stopwatch-seal`.
The first zero-lineage kickoff step for that guest lane now lives at
`procedures/vi-history-suite/virtualbox-vm-guest-kickoff.procedure-profile.json`,
loaded by `scripts/loadProcedureProfile.js` and executed by
`scripts/runVirtualBoxVmGuestKickoffProcedureLane.js`. That kickoff runner
starts from zero reusable VM lineage, creates one fresh governed shell,
starts autoinstall seed delivery, review capture, and one companion
operator-event recorder before GUI launch, and retains host-window plus GRUB
proof boundaries under
`${MPRR_VHS_ROOT}/vm-review-capture/guest-kickoff-attempts`. When one
kickoff becomes poisoned, the runner destroys that VM lineage instead of
repairing it in place, and it seals the companion operator-event recorder
when cleanup can still reach the retained review-capture final receipt. The
next governed step after kickoff is now the
Marketplace-based guest-preparation lane at
`procedures/vi-history-suite/virtualbox-vm-guest-preparation.procedure-profile.json`,
loaded by `scripts/loadProcedureProfile.js` and executed by
`scripts/runVirtualBoxVmGuestPreparationProcedureLane.js`. That lane waits for
guest control within one governed operator-install window, detaches the ISO
and relaunches the VM from disk if the installer restart powers the VM off,
installs VS Code through the governed `snap-classic` channel, installs the
published Marketplace item `svelderrainruiz.vi-history-suite`, and retains
preparation receipts under
`${MPRR_VHS_ROOT}/vm-review-capture/guest-preparation-attempts`, but it now
requires one authoritative kickoff receipt and is treated as an internal
helper in the zero-lineage control plane rather than the public live entry
surface. That preparation lane now updates the same attempt-scoped
`vm-live-progress-state.json` used by kickoff so the operator-visible C# live
progress surface can show guest-control wait state, base-bootstrap state,
guest provisioning, and guest-ready proof state without forcing log
inspection. The first zero-lineage watchdog supervision slice now launches
`scripts/runZeroLineageStartupWatchdog.js` during kickoff, retains one
independent supervisory receipt under `watchdog-supervisor`, and poisons the
attempt if `bootstrap-shell` does not complete before its governed deadline.
That same shared state contract now retains per-stage `startedAt`,
`lastAdvancedAt`, `deadlineAt`, `stalledAfterMilliseconds`, and `failureClass`
facts so future sessions can distinguish one active stage from one stale or
failed stage without reverse-engineering timestamps from raw logs.
When one managed startup or sealing stage becomes late or failed, the retained
operator action now switches from passive `wait` to one explicit `restart` or
`blocked` recovery instruction that names the offending stage, the lateness
budget, and the next advised action.
When one zero-lineage kickoff or ready-from-zero attempt poisons before
guest-ready completion, the retained receipt now also includes one
`poisonedAttemptClassification` block that records the last completed stage,
the first missing or failed stage, the missing or late evidence boundary, and
the cleanup outcome for that lineage.
The retained roadmap at
`docs/architecture/roadmaps/zero-lineage-watchdog-supervision-roadmap.md`
now also points at the retained combined stalled-kickoff proof in
`tests/unit/zeroLineageStalledKickoffProof.test.ts`, and the live progress
plus retained receipt surfaces no longer leave the operator or future sessions
at one silent `wait` or generic poison state when the retained stage facts
already show a late or stalled boundary. The public live guest-ready path now
runs through
`procedures/vi-history-suite/virtualbox-vm-guest-ready-from-zero.procedure-profile.json`,
loaded by `scripts/loadProcedureProfile.js` and executed by
`scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`, which creates one
fresh governed VM lineage, runs kickoff, preparation, and guest-ready proof in
one chain, cleans up the kickoff seed-server plus review-capture and
operator-event-recorder support surfaces when the chain completes or poisons,
updates the same live progress surface during cleanup and review-capture
sealing, and retains one combined
ready-from-zero receipt under
`${MPRR_VHS_ROOT}/vm-review-capture/guest-ready-receipts`. The direct
downstream readiness proof is still produced by
`scripts/runVirtualBoxVmGuestReadyProbe.js`, which retains receipts under
`${MPRR_VHS_ROOT}/vm-review-capture/guest-ready-receipts` and defaults the
guest credential source to
`~/.codex/.sandbox-secrets/vihs-linux-vm-rebuild-password.txt`, else the same
file under the current Windows user's profile, unless the operator overrides
it with `--guest-password-file` or `MPRR_GUEST_PASSWORD_FILE`. That direct
probe remains a diagnostic proof
surface, not the public zero-lineage live entrypoint. When the retained receipt is
non-authoritative, that same probe can destroy the failed VM lineage through
`--destroy-on-non-authoritative` so the next session does not reuse it.
When one review-capture attempt is sealed, the stop path now emits operator-
visible wait-budget progress with an ETA bound during derived-video and
summary post-processing so the operator is not left guessing whether the lane
is still draining. The retained implementation roadmap for the proactive
zero-lineage supervision slice now lives at
`docs/architecture/roadmaps/zero-lineage-watchdog-supervision-roadmap.md`.

## Repo-Owned Self-Test Direction

`mprr` is now also the planned authority boundary for one repo-owned self-test
surface that is not specific to `vi-history-suite`. The self-test direction
keeps the real `vi-history-suite` fixture lane as the downstream real-procedure
gate, but it adds one faster lower-layer proof surface for continuous
writer/reader iteration. That proof surface is also planned as one fail-closed
lower-layer gate so missing or non-authoritative self-test evidence blocks
promotion into long downstream fixture work.

The planned self-test capability includes:

- one `mprr`-owned fiducial and stopwatch screen with controlled click targets,
  labels, and triggers
- one machine-readable ground-truth ledger for rendered timing and event facts
- one conformance harness that compares the ground-truth ledger, image-derived
  stopwatch timing, TDMS short-packet timing slots, and reader projection while
  retaining jitter and skew metrics
- one short-run plus burst/soak/pressure profile set so lower-layer
  optimization can happen without waiting on long operator-driven Ubuntu or
  fixture procedures
- one fail-closed lower-layer gate that blocks downstream live fixture
  promotion when the governed self-test evidence is missing, stale, or
  non-authoritative

The first implemented slice of that roadmap now lives at
`tools/review-capture-self-test-surface/Program.cs` and is launched through
`npm run review:capture:self-test:host`. It retains the first repo-owned
surface metadata at
`${MPRR_SELF_TEST_SURFACE_ROOT}/dual-packet-live-inputs/surface-metadata.json`.

The second implemented slice now also retains one machine-readable
ground-truth ledger at
`${MPRR_SELF_TEST_SURFACE_ROOT}/dual-packet-live-inputs/ground-truth-ledger.json`.
That ledger captures the periodic stopwatch timing authority, binary-strip
encoding contract, input-driven click/trigger event ids, and status/highlight
timing contract without depending on OCR alone.

The third implemented slice now adds one governed conformance harness at
`scripts/runReviewCaptureSelfTestTransportConformance.js`, exposed through
`npm run review:capture:self-test:conformance`. It compares the retained
ground-truth ledger, one retained image-derived timing receipt, the TDMS short
packet timing slots from `capture-bus.jsonl`, and the reader replay plan while
retaining jitter and skew metrics in one conformance receipt.

The fourth implemented slice now adds one governed stress-profile runner at
`scripts/runReviewCaptureSelfTestStressProfiles.js`, exposed through
`npm run review:capture:self-test:stress-profiles`. It retains short-run and
burst conformance profiles plus soak and resource-pressure writer/reader
profiles in one aggregate receipt under
`${MPRR_SELF_TEST_SURFACE_ROOT}/stress-profiles`, so lower-layer
optimization can exercise the real recorder, writer, and reader stack without
waiting on long operator-driven Ubuntu or fixture procedures.

The fifth implemented slice now adds one fail-closed lower-layer gate at
`scripts/runReviewCaptureSelfTestFailClosedGate.js`, exposed through
`npm run review:capture:self-test:gate`. It evaluates the latest retained
self-test stress receipt and blocks downstream promotion when the evidence is
missing, stale, non-authoritative, or missing one of the governed profile
results.

The sixth implemented slice now binds that lower-layer gate into the first
real `vi-history-suite` fixture lane. The retained `vi-history-suite` fixture
profile now carries the governed self-test evidence root plus fixture-scoped
gate-receipt root, and the public `vi-history-suite` replay, Windows-host
capture start, and zero-lineage VM kickoff/guest-capture start lanes now
enforce the self-test gate before they spend downstream fixture or operator
time.

The current dual-packet self-test phase is one `mprr`-owned dual-packet-stream
TDMS architecture. That phase keeps the work inside `mprr` instead of moving
it into the `vi-history-suite` fixture lane, and it adds:

- one short-packet TDMS stream as the primary agent-analysis surface
- one long-packet TDMS stream for correlated frame or image payloads
- one independent timing authority for the shared 64-bit packet time base
  with one retained heartbeat or supervisory receipt
- one independent trigger coordinator with a retained `ready-for-trigger`
  handshake, per-writer acknowledgement facts, and measured start skew
- one explicit bounded-RAM ring-buffer policy with separate short-packet and
  long-packet byte and packet budgets and short-packet priority under pressure
- one retained per-stream RAM telemetry surface for pending bytes, pending
  packets, overflows, spill lag, and memory watermarks so optimization can be
  driven by evidence instead of guesswork
- one post-seal C# consolidator that preserves raw short-packet and
  long-packet streams while emitting one portable merged TDMS artifact plus
  verification evidence and one explicit authoritative/non-authoritative merge
  classification
- one operator-owned target-monitor start control with one five-second
  countdown, one separate off-target stop control, and one emergency abort
  hotkey backup
- one separate operator-control surface and control-session receipt so status
  observation on the live progress surface does not become one ambiguous mixed
  control channel
- one consolidation phase on the live progress surface so long post-seal merge
  work is visible instead of looking stalled
- one explicit rule that any needed packet-structure change beyond the frozen
  governed `1.0` transport schema must be captured in one separate packet-
  structure ADR before implementation
- one self-test optimization loop that uses those retained buffering findings
  before the downstream fixture lane is allowed to absorb first-discovery drift
- one enumerated fail-closed proof set so gate failures identify which exact
  prerequisite artifact is missing, stale, or non-authoritative

That planned work is governed by
`docs/architecture/adr/ADR-0020-mprr-owned-self-test-fiducial-stopwatch-and-ground-truth-ledger.md`
and the feature-branch roadmap at
`docs/architecture/roadmaps/mprr-self-test-surface-roadmap.md`.
The next-phase dual-packet-stream plan is governed by
`docs/architecture/adr/ADR-0021-dual-packet-stream-tdms-timing-trigger-and-post-seal-consolidation.md`
and the feature-branch roadmap at
`docs/architecture/roadmaps/mprr-dual-packet-stream-self-test-roadmap.md`.
The first packet-structure ADR for that phase now lives at
`docs/architecture/adr/ADR-0022-dual-packet-stream-v2-packet-header-footer-structure.md`.
The raw `short.tdms` / `long.tdms` artifact model, shared manifest contract,
packet-stream responsibility table, and cross-stream correlation receipt shape
now live in
`docs/architecture/adr/ADR-0023-dual-packet-stream-raw-artifact-manifest-and-correlation-contract.md`
and can be retained through
`npm run review:capture:self-test:dual-packet-contract`.
The governed bounded-RAM ring-buffer policy, starting per-stream byte and
packet budgets, and the per-stream buffering telemetry contract now live in
`docs/architecture/adr/ADR-0024-dual-packet-stream-buffering-policy-and-telemetry-contract.md`
and can be retained through
`npm run review:capture:self-test:dual-packet-buffering-policy`.
The governed timing-authority interface, low-overhead access mode, heartbeat
shape, and timing fault classes now live in
`docs/architecture/adr/ADR-0025-dual-packet-stream-timing-authority-interface-and-heartbeat-contract.md`
and can be retained through
`npm run review:capture:self-test:dual-packet-timing-authority`.
The governed trigger-coordinator readiness contract, trigger-handshake receipt
shape, and start-skew classifications now live in
`docs/architecture/adr/ADR-0026-dual-packet-stream-trigger-coordinator-and-handshake-contract.md`
and can be retained through
`npm run review:capture:self-test:dual-packet-trigger-handshake`.
The governed target-monitor start control, five-second countdown, off-target
stop control, emergency abort hotkey backup, and operator-control session
contract now live in
`docs/architecture/adr/ADR-0027-dual-packet-operator-control-session-and-start-stop-contract.md`
and can be retained through
`npm run review:capture:self-test:dual-packet-operator-control`.
The real VM operator-control-first boundary now lives in
`docs/architecture/adr/ADR-0033-real-vm-operator-control-first-gate-before-zero-lineage-kickoff.md`,
and the governed host launcher for that surface is
`scripts/startVmAttemptOperatorControlSurface.js`, exposed as
`npm run review:capture:vm-operator-control:host`.
The next real VM trust-boundary correction now lives in
`docs/architecture/adr/ADR-0034-live-attempt-scoped-fiducial-stopwatch-gate-before-real-vm-kickoff.md`
and
`docs/architecture/roadmaps/real-vm-live-self-test-gate-roadmap.md`. That
planned slice requires one live attempt-scoped `mprr` fiducial immediately
followed by one live attempt-scoped `mprr` stopwatch surface before real VM
kickoff, rejects stale-proof-only promotion for that lane, and adds durable
operator-action evidence instead of relying only on the consumed request files
or the state timeline.
The current corrective slice for that same boundary now lives in
`docs/architecture/adr/ADR-0035-real-vm-operator-control-ready-heartbeat-and-crash-receipts.md`.
It makes the real VM lane prove the operator-control surface is actually ready
and still alive before `mprr` ever prompts the operator to press `Start`.
The next follow-on roadmap for that same real VM trust boundary now lives in
`docs/architecture/adr/ADR-0036-real-vm-stopwatch-timing-validation-and-post-stop-seal-visibility.md`
and
`docs/architecture/roadmaps/real-vm-stopwatch-timing-and-seal-visibility-roadmap.md`.
Its first three slices are now retained in
`scripts/vmLiveSelfTestState.js`,
`scripts/vmLiveStopwatchTimingValidation.js`,
`scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`,
`scripts/runVirtualBoxVmGuestPreparationProcedureLane.js`, and
`scripts/stopVmAttemptOperatorEventRecorder.js`. The completed follow-on proof
slice now lives in
`scripts/runVirtualBoxVmGuestReadyFromZeroStopwatchSealProof.js`. The real VM
lane now retains one authoritative same-attempt stopwatch timing-validation
receipt, compares image-derived stopwatch progression against same-attempt
short-packet and long-packet timing evidence, fails closed before kickoff
when that receipt is too short, over budget, or non-authoritative, keeps the
visible live progress surface in explicit sealing and cleanup after `Stop`,
and now retains one combined proof receipt through
`npm run fixture:vihs:proof:real-vm-stopwatch-seal`.
The next replay-boundary correction now lives in
`docs/architecture/adr/ADR-0037-real-attempt-raw-dual-packet-export-integration-for-replay-capable-capture-lanes.md`
and
`docs/architecture/roadmaps/real-vm-dual-packet-export-integration-roadmap.md`.
That slice adds one streaming-safe raw exporter in
`tools/review-capture-real-attempt-dual-packet-exporter/Program.cs` and the
wrapper `scripts/runReviewCaptureRealAttemptDualPacketExport.js` so real
Windows-host stop, real VM guest stop, and real zero-lineage supporting-
runtime cleanup now retain `short.tdms`, `long.tdms`,
`dual-packet-manifest.json`, `dual-packet-correlation-receipt.json`,
`short-packet-analysis-summary.json`, and
`real-attempt-dual-packet-export-receipt.json` under the same attempt root.
This correction intentionally stops at the raw export family. It preserves the
current raw artifact names and transport schema `1.0`, classifies
authoritative versus non-authoritative export outcome instead of omitting the
files, and does not yet promise `consolidated.tdms` for large real-attempt
long-packet streams.
The next portability correction now lives in
`docs/architecture/adr/ADR-0038-real-attempt-streaming-post-seal-consolidation-for-portable-replay.md`
and
`docs/architecture/roadmaps/real-attempt-streaming-consolidation-roadmap.md`.
That follow-on slice keeps the raw replay family as the minimum replay
boundary, but it adds one governed plan for a streaming-safe real-attempt
`consolidated.tdms` path so large `long.tdms` inputs do not depend on the
current in-memory `DualPacketStreamReader`. It also makes the next boundary
explicit: real stop and cleanup lanes should eventually classify portable
replay as authoritative, non-authoritative, failed, or deferred instead of
silently skipping it.
The bounded-memory verification precursor is now implemented in
`tools/review-capture-real-attempt-sequential-dual-packet-reader/Program.cs`
and `tools/review-capture-transport-core/DualPacketTransport.cs`. It adds one
sequential verifier for `short.tdms` plus `long.tdms` that retains input-size,
chunk-budget, verification-duration, and failure-stage evidence without
materializing the full long-packet stream in memory. That branch does not yet
emit `consolidated.tdms`; it exists so the later streaming consolidator can
reuse one governed bounded-memory verification path instead of reopening the
old in-memory reader.
That streaming consolidator runtime is now implemented in
`tools/review-capture-dual-packet-consolidator/Program.cs` and
`scripts/runReviewCaptureRealAttemptStreamingConsolidation.js`. It consumes
one retained raw real-attempt replay family, emits `consolidated.tdms`,
`dual-packet-consolidation-receipt.json`, and
`dual-packet-verification-receipt.json`, and retains
`sequential-bounded-memory` verification evidence instead of materializing the
entire `long.tdms` stream in memory.
That stop-lane and cleanup integration is now implemented in
`scripts/runWindowsHostCaptureProcedureLane.js`,
`scripts/runVirtualBoxVmGuestCaptureProcedureLane.js`, and
`scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js`. Those lanes now
retain explicit `postSealConsolidation` outcome and artifact paths, keep the
raw replay family as the minimum authority boundary, classify deferred
portability explicitly instead of silently omitting it, and drive the visible
real-attempt `post-seal-consolidation` phase through the governed live
progress surface when supporting-runtime cleanup performs portable replay
work.
That proof slice is now implemented in
`scripts/runReviewCaptureRealAttemptStreamingConsolidationProof.js` and the
command `npm run fixture:vihs:proof:real-attempt-streaming-consolidation`.
It packages the preserved raw replay boundary, the portable replay outcome,
and the ready-from-zero visibility evidence into one retained portability
proof receipt under the attempt root.
The next live-operator trust correction now lives in
`docs/architecture/adr/ADR-0039-real-vm-live-progress-surface-hard-gate-and-published-binary-boundary.md`
and
`docs/architecture/roadmaps/real-vm-live-progress-surface-hard-gate-roadmap.md`.
That slice responds to the real attempt where Windows application control
blocked `ReviewCaptureLiveProgressSurface.dll` from the repo-local debug
output while the lane still continued. The governed follow-on is now split
into four branches: fail-closed live-progress gating, blocked-launch evidence,
published Windows binary launch boundary, and proof or gate-promotion.
The blocked-launch detection branch is now implemented: the kickoff,
preparation, and ready-from-zero lanes fail closed when the live progress
surface never becomes ready, is blocked, or loses liveness, and the retained
receipt family now includes `vm-live-progress-surface-launch-boundary.json`
and `vm-live-progress-surface-failure.json` with Windows event evidence when
available. The published Windows binary boundary is now implemented too: the
public launcher publishes one `win-x64` single-file
`ReviewCaptureLiveProgressSurface.exe` under the attempt-scoped
`live-progress-surface/published-binary/` directory, retains one
machine-readable provenance manifest with version identity and source
revision, and treats the repo-local
`bin/Debug/net8.0-windows/ReviewCaptureLiveProgressSurface.dll` launch as
diagnostic-only. The combined live-progress proof and gate-promotion surface
is now implemented too: `npm run fixture:vihs:proof:real-vm-live-progress-surface`
retains one governed proof receipt that pairs retained blocked-launch
classification with the healthy published-binary path through the same
launcher and ready or liveness contract that the public ready-from-zero lane
uses.
The next guest-preparation hardening now lives in
`docs/architecture/adr/ADR-0040-real-vm-guest-preparation-automation-for-docker-repo-target-and-right-click-proof.md`
and
`docs/architecture/roadmaps/real-vm-guest-preparation-automation-roadmap.md`.
That follow-on slice strengthens preparation from one VS Code plus extension
install helper into one governed automation surface that can continue when the
desktop is visible but guest-control is unavailable, install `git` and Docker,
refresh VS Code into one Docker-reachable execution context, target the
governed `ni/labview-icon-editor` repo, retain one visible `VI History`
Explorer right-click proof, and still honor operator `Stop` or `Abort` while
automation is running. The first implementation branch is now landed in
`scripts/runVirtualBoxVmGuestPreparationProcedureLane.js`: preparation retains
`guest-preparation-dependency-contract.json` and
`guest-preparation-privileged-helper-receipt.json`, installs the governed
dependency contract through the guest-control path, and fails closed if that
contract is not satisfied. The governed desktop-fallback actuator is now
landed too through
`scripts/runVirtualBoxVmGuestPreparationDesktopFallbackActuator.js`, so the
lane can continue when the desktop is visible but guest-control is still
unavailable while still yielding to operator `Stop` or `Abort`. The Docker
readiness gate is now landed in
`scripts/runVirtualBoxVmGuestPreparationProcedureLane.js` as well:
preparation retains `guest-preparation-docker-readiness-receipt.json`, proves
daemon reachability plus one Docker-reachable VS Code execution context, and
fails closed when that same-context proof still classifies
`docker-provider-unavailable`. The governed repo-target and right-click-proof
branch in that roadmap is now implemented too. The next pressure package in
that line is live-attempt evidence refresh on the current LabVIEW 2026 32-bit
and 64-bit host setup, plus explicit cross-repo CLI provider-selection proof
for `vi-history-suite` (`docker` versus `host`) so the unresolved provider
selection gap stays visible until source-backed proof is retained.
Run `npm run fixture:vihs:proof:cli-provider-selection-source` to classify
that source-proof boundary as an explicit fail-closed gate.
Run `npm run fixture:vihs:proof:cli-provider-selection-local-refresh` to
retain one local host-plus-docker provider-switch receipt on this host.
Run `npm run fixture:vihs:proof:cli-provider-selection-local` to fail closed
until one retained local host-plus-docker provider-switch receipt is present.
These proofs read the `vi-history-suite` checkout from `--source-root` or
`MPRR_VIHS_SOURCE_ROOT` and fail closed without one. The local proof receipt is
`--local-proof-receipt` (`--output-path` for the refresh), else
`MPRR_VIHS_LOCAL_PROVIDER_PROOF_RECEIPT`, else
`AppData/Local/VI History Suite/acceptance/runtime-provider-cli-proof/latest.json`
under the current Windows user's profile; without any of them the proof fails
closed.
The next proposed successor feedback package now lives in
`docs/architecture/adr/ADR-0041-successor-schema-paired-sealed-segments-and-deterministic-agent-feedback.md`
and `docs/architecture/roadmaps/successor-schema-feedback-roadmap.md`. That
package does not reopen governed transport schema `1.0`; it defines one
successor experimental-mode path with explicit opt-in activation for
deterministic packet-derived agent feedback with paired sealed short and long
segments, one `10-second` sealed publication target, one in-band
synchronization-pattern family, one
authoritative long-packet header payload-size field, one `1 Hz`
Windows-host-plus-capture-volume benchmark overlay, packet timestamp as the
primary lookup key, and screenshot fallback proof once per sealed segment.
The first implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-schema-contract`, which retains
the governed successor experimental-mode activation, authority-surface split,
and migration-boundary contract from
`profiles/review-capture/successor-feedback.experimental.profile.json`.
The next implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-paired-sealed-segment-contract`,
which retains the governed sealed-only paired publication unit with one shared
`segmentId`, one `10-second` target segment duration, packet timestamp as the
primary external lookup key, and frame ordinal plus segment offset as the
secondary indexes.
The next implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-packet-families-contract`, which
retains the governed frame-start general payload capability, frame-end header
event summary plus authoritative payload event detail, long-packet header
payload-size field, byte-equivalent packet-derived image reconstruction
boundary, and in-band synchronization-pattern placement for both streams.
The next implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-benchmark-overlay-retention-contract`,
which retains the first `1 Hz` benchmark overlay contract, authority limited
to Windows-host CPU and RAM plus the governed active capture-volume, explicit
`fresh` versus `carried-forward` semantics, and time-based segmentation plus
storage-budget-based eviction for continuous measurement retention.
The next implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-sealed-publication-handshake-contract`,
which retains the governed separation between the in-band
`synchronization-pattern` family and sealed publication authority, plus the
first `4-phase` writer-or-reader handshake for published-readable paired
segments and retained acknowledgement or read-position evidence.
The next implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-agent-feedback-reader-proof`,
which proves the sealed-only successor agent-feedback path can resolve a
packet timestamp to one published-readable paired segment, reconstruct one
byte-equivalent packet-derived image from long-packet payload, cross-check it
against one same-segment screenshot fallback proof, and stay within the
governed `10-second` sealed feedback target for this machine's characterized
capability.
The first roadmap stops at the capture or storage substrate and deterministic
agent-feedback reader path; the dashboard remains a planned consumer rather
than part of the first implementation slice.
The next proposed successor runtime package now lives in
`docs/architecture/adr/ADR-0042-successor-runtime-implementation-beneath-sealed-proof-substrate.md`
and `docs/architecture/roadmaps/successor-runtime-implementation-roadmap.md`.
That package turns the sealed-only successor proof substrate into one actual
successor experimental self-test runtime beneath the governed `mprr`
self-test surface, keeps governed transport schema `1.0` unchanged, retains
published-readable receipts plus reader acknowledgement or read-position
receipts, and requires one machine-characterized fail-closed proof if actual
sealed feedback exceeds the governed `10-second` budget. It is still not the
dashboard UI and it still does not authorize real fixture-lane adoption yet.
The first implemented branch in that runtime roadmap is now
`npm run review:capture:self-test:successor-runtime-writer`, which retains one
explicit-opt-in successor runtime self-test writer foundation from
`profiles/review-capture/successor-runtime.self-test-writer.profile.json` and
`scripts/runReviewCaptureSuccessorRuntimeSelfTestWriter.js`. That branch emits
one paired sealed successor segment root beneath the governed self-test
surface, retains one runtime manifest plus one authoritative receipt, and
keeps governed transport schema `1.0` unchanged and non-default. The next
implemented branch in that runtime roadmap is now
`npm run review:capture:self-test:successor-runtime-packet-family-emission`,
which proves the emitted successor artifacts now carry real frame-start
benchmark payloads, frame-end header summary plus payload event detail, one
authoritative long-packet header `payloadByteCount`, and the governed in-band
`synchronization-pattern` placement across the short and long streams. The next
implemented branch in that runtime roadmap is now
`npm run review:capture:self-test:successor-runtime-retention-eviction`, which
proves the runtime emits three `10-second` successor segments, preserves
explicit `fresh` versus `carried-forward` benchmark state on the retained
short artifacts, and evicts the oldest sealed segment under a governed byte
budget with one retained eviction receipt. The next implemented branch in that
runtime roadmap is now
`npm run review:capture:self-test:successor-runtime-handshake-reader-receipts`,
which proves the real successor self-test runtime retains published-readable
writer receipts plus per-segment reader read-position evidence under the
governed `4-phase` handshake and updates the retained segment manifests to
`published-readable`. The next implemented branch in that runtime roadmap is
now `npm run review:capture:self-test:successor-runtime-packet-derived-image-reader`,
which proves the real successor self-test runtime resolves a retained packet
timestamp to one published-readable paired segment, reconstructs one
byte-equivalent image from the long-packet payload bytes, and cross-checks it
against one same-segment screenshot fallback retained by that same runtime.
The final implemented branch in that runtime roadmap is now
`npm run review:capture:self-test:successor-runtime-self-test-proof`, which
characterizes actual sealed feedback lag from the retained
`published-readable` receipt to the packet-derived image proof on this
machine, fails closed above the governed `10-second` budget, and rejects
runtime contract drift on retained successor artifacts.
The next proposed successor package now lives in
`docs/architecture/adr/ADR-0043-successor-runtime-shadow-adoption-on-real-vm-fixture-lane.md`
and `docs/architecture/roadmaps/successor-runtime-fixture-adoption-roadmap.md`.
That package adopts the proven successor runtime into the public
`virtualbox-vm-guest-ready-from-zero` lane only as an explicit-opt-in shadow
path for real agent feedback, keeps governed transport schema `1.0`, the raw
replay family, and the current stop-path authority as the floor, and defers
the dashboard until one real downstream shadow proof exists.
The first implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-fixture-shadow-contract`, which
retains one machine-readable successor shadow boundary under one real-attempt-
root-shaped fixture layout, keeps the public lane explicit-opt-in only, and
preserves the current governed capture plus raw replay family as the authority
floor.
The next implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-fixture-shadow-segment-emission`,
which emits one real paired sealed successor shadow segment beneath the same
real attempt root, retains the shared `segmentId` plus published-readable and
reader-evidence receipts, and wires that explicit-opt-in shadow emission into
`runVirtualBoxVmGuestReadyFromZeroProcedureLane.js` immediately after
`capture-live`.
The next implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-fixture-shadow-agent-feedback-reader`,
which resolves one real shadow packet timestamp to one published-readable
segment, reconstructs one byte-equivalent packet-derived image from the
long-packet payload, cross-checks it against the same-segment screenshot
fallback, and retains that result as advisory agent or operator assistance on
the real VM ready-from-zero lane.
The next implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-fixture-shadow-authority-floor-gate`,
which retains one explicit authority-floor classification even when the shadow
path is disabled, missing, or non-authoritative, and keeps only the current
governed capture floor authoritative on the real VM ready-from-zero lane.
The final implemented branch in that roadmap is now
`npm run fixture:vihs:proof:real-vm-successor-shadow-adoption`, which
evaluates one retained real `virtualbox-vm-guest-ready-from-zero` attempt,
computes shadow feedback lag from retained published-readable receipts to the
advisory shadow feedback receipt, and retains one blocked or authoritative
downstream proof receipt without promoting successor shadow feedback above the
current governed capture floor. That proof is now retained authoritatively on
one real attempt, so the next proposed successor package now lives in
`docs/architecture/adr/ADR-0044-successor-shadow-sealed-review-dashboard-on-windows-workstation.md`
and
`docs/architecture/roadmaps/successor-shadow-sealed-review-dashboard-roadmap.md`.
That package builds the first sealed-only local Windows dashboard over the
retained successor shadow artifacts, keeps review read-only, synchronizes graph
and image navigation on one retained timepoint, and preserves the current
governed capture floor as explicit authority throughout the dashboard surface.
The first implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-shadow-dashboard-dataset-contract`,
which freezes the sealed-only Windows workstation dataset contract, resolves
one retained attempt or artifact root into one canonical successor shadow
dataset boundary, surfaces the current governed capture floor classification
explicitly, and keeps the retained attempt artifacts read-only.
The next implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-shadow-dashboard-timepoint-resolver`,
which resolves one operator-selected packet timestamp to one retained successor
shadow segment, reconstructs one byte-equivalent packet-derived image, retains
one same-segment screenshot fallback proof, and resolves the benchmark overlay
state from the same sealed segment without mutating retained artifacts.
The next implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-shadow-dashboard-windows-shell`,
which packages one local static Windows-review shell over the retained sealed
dataset, surfaces the governed capture authority floor beside the successor
shadow evidence, and preserves sealed review as one read-only workstation
activity.
The next implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-shadow-dashboard-synchronized-review-surface`,
which synchronizes benchmark graph navigation, packet timestamp navigation,
packet-derived image inspection, and same-segment screenshot fallback
cross-check so one operator action selects one coherent sealed timepoint.
The final implemented branch in that roadmap is now
`npm run fixture:vihs:proof:real-vm-successor-shadow-dashboard`, which
evaluates one retained real `virtualbox-vm-guest-ready-from-zero` attempt,
requires the retained successor shadow adoption proof first, retains one
sealed-only synchronized dashboard package under the attempt receipt root, and
keeps the proof authoritative only while the package remains read-only,
preserves explicit authority-floor classification, and resolves one packet
timestamp to synchronized graph and image evidence.
With that sealed-only dashboard proof complete, the next proposed successor
package now lives in
`docs/architecture/adr/ADR-0045-successor-shadow-live-tail-dashboard-on-windows-workstation.md`
and
`docs/architecture/roadmaps/successor-shadow-live-tail-dashboard-roadmap.md`.
That package keeps successor shadow advisory, watches only
`published-readable` segments beneath one real attempt root, incrementally
refreshes synchronized graph and image review on the Windows workstation, and
must fail closed into degraded or sealed-only mode when live-tail evidence is
missing, stale, over-budget, or non-authoritative.
The first implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-shadow-live-tail-dataset-watcher-contract`,
which freezes the advisory live-tail watcher boundary on the Windows
workstation, consumes only handshake-complete `published-readable` successor
shadow segments from one attempt root, and retains explicit ignored-segment
classification instead of reading partial or unpublished artifacts in place.
The second implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-shadow-live-tail-timepoint-stream-resolver`,
which incrementally integrates each newly eligible successor shadow segment
into one coherent packet timestamp stream, retains packet-derived images plus
same-segment screenshot fallback and benchmark overlay state, and resolves
that stream from the canonical runtime manifest under the same attempt root
instead of rescanning unrelated attempts.
The third implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-shadow-live-tail-windows-shell`,
which packages one Windows-local live-tail review shell over the retained
stream, keeps the governed capture floor explicit, and lets the operator move
one coherent timepoint across graph navigation, packet timestamp controls,
packet-derived image inspection, and screenshot fallback cross-check without
page reload.
The fourth implemented branch in that roadmap is now
`npm run review:capture:self-test:successor-shadow-live-tail-lag-gate`, which
retains one machine-characterized refresh boundary for this workstation,
classifies the advisory live-tail package as healthy, degraded, or
sealed-only fallback, and fails closed honestly when published-readable
successor shadow evidence, screenshot fallback, synchronized review state, or
authority-floor classification becomes missing, stale, over-budget, or
non-authoritative.
The fifth roadmap branch has groundwork only:
`npm run fixture:vihs:proof:real-vm-successor-shadow-live-tail-dashboard`
evaluates one retained ready-from-zero attempt-output directory against the
live-tail dashboard proof profile. It blocks unless the directory holds a
`virtualbox-vm-guest-ready-from-zero-receipt.json` with an attempt id. It also
requires an authoritative, non-fail-closed live-tail lag gate in healthy or
degraded mode, explicit governed-capture-floor-only authority classification,
synchronized graph and image evidence, and disabled shadow promotion. The
receipt check cannot tell a real VM attempt from a synthetic fixture, so the
operator must point the script at a real attempt. No governed live Windows
workstation proof has been retained yet, so `MPRR-REQ-181` remains planned and
authoritative successor dashboard promotion stays blocked.
The first implemented dual-packet live-capture slice now lives in
`tools/review-capture-dual-packet-self-test-writer/Program.cs` and
`scripts/runReviewCaptureSelfTestDualPacketLiveCapture.js`, and it retains one
governed self-test run with `short.tdms`, `long.tdms`,
`dual-packet-manifest.json`, `dual-packet-correlation-receipt.json`, and one
`short-packet-analysis-summary.json` that keeps the short-packet stream as the
primary agent-analysis surface.
The comparative optimization branch now lives in
`docs/architecture/adr/ADR-0028-dual-packet-optimization-telemetry-and-comparative-tuning-receipts.md`
and `scripts/runReviewCaptureDualPacketOptimizationTelemetry.js`, and it
retains governed burst, soak, and resource-pressure profile receipts with
baseline-versus-tuned per-stream buffering telemetry before the post-seal
consolidation branch starts.
The post-seal consolidation branch now lives in
`docs/architecture/adr/ADR-0029-dual-packet-post-seal-consolidation-artifact-and-verification-contract.md`,
`tools/review-capture-dual-packet-consolidator/Program.cs`, and
`scripts/runReviewCaptureDualPacketPostSealConsolidation.js`. It preserves
`short.tdms` and `long.tdms`, emits `consolidated.tdms`,
`dual-packet-consolidation-receipt.json`, and
`dual-packet-verification-receipt.json`, and publishes one visible
`post-seal-consolidation` phase with merge status and ETA through
`vm-live-progress-state.json`.
The fail-closed promotion branch now lives in
`docs/architecture/adr/ADR-0030-dual-packet-fail-closed-gate-and-fixture-enforcement.md`
and `scripts/runReviewCaptureDualPacketFailClosedGate.js`. It evaluates the
authoritative dual-packet proof set through
`npm run review:capture:self-test:dual-packet-gate`, retains one receipt that
classifies missing, stale, or non-authoritative prerequisites, and blocks the
`vi-history-suite` fixture lanes until the lower-layer proof set is fresh
enough to trust.
That roadmap now makes branch dependencies and required retained artifacts
explicit so later timing, trigger, live-capture, and consolidation work cannot
bypass the earlier packet-contract and bounded-RAM proof surfaces.

The next proposed Windows-first zero-copy ring-buffer phase is governed by
`docs/architecture/adr/ADR-0031-windows-first-zero-copy-rolling-block-substrate-beneath-dual-packet-path.md`
and the packet-harness companion decision at
`docs/architecture/adr/ADR-0032-windows-zero-copy-packet-harness-cli-boundary.md`,
plus the implementation roadmap at
`docs/architecture/roadmaps/mprr-windows-zero-copy-ring-buffer-roadmap.md`.
That design keeps one Windows-first bounded-memory rolling-block substrate
beneath the current dual-packet short-packet and long-packet export path
instead of inventing one parallel capture system. The copied research inputs,
searchable text companions, and tooling note for that phase now live under
`docs/research/windows/zero-copy-ring-buffer/`. That research package now also
includes one machine-readable provenance manifest, one page-topic and diagram
index, one `mprr` concept crosswalk, one design-risk and migration matrix, and
one future-session workflow note so later sessions can preserve PDF authority
instead of flattening the material into search text alone. The first slice stays
intra-process, uses pagefile-backed
`CreateFileMapping(INVALID_HANDLE_VALUE, ...)` sections with the Windows 11
placeholder pattern through `VirtualAlloc2` and `MapViewOfFile3`, keeps three
logical `45-second` block windows over continuous byte rings, pins the current
block plus the next chronological block on governed operator or automation
events, uses `CRC32C`-protected staged block artifacts during background
persistence, and preserves the current governed transport schema `1.0` and
dual-packet artifact contracts unless one later successor ADR explicitly
changes them.
The first implemented slice of that roadmap now lives in
`tools/review-capture-windows-zero-copy-ring/Program.cs` and
`scripts/runReviewCaptureWindowsZeroCopyShortRing.js`. It proves one
Windows-hosted short-packet `SPSC` ring over one pagefile-backed placeholder
double map, retains three logical block descriptors over the continuous ring,
pins the current block plus the next chronological block on one synthetic
governed event, writes background journaled block artifacts with `CRC32C`
footers, and keeps the retained proof beneath the current dual-packet export
contracts. Run it with
`npm run review:capture:self-test:windows-zero-copy-short-ring`.
The current retained lifecycle scenarios are
`warmup-current-plus-next`, `steady-state-current-plus-next`, and
`boundary-crossing-current-plus-next`, and each run now retains
`control/block-clock-summary.json` alongside the receipt and journals so later
sessions can inspect rollover count, steady-state attainment, reclaim
eligibility, and near-boundary trigger placement directly.
The next implemented slice adds
`scripts/reviewCaptureWindowsZeroCopyEventWindowClassifier.js` and recorder
path integration so the raw Windows operator log now retains
`event-window-journal.jsonl`, `action-log.jsonl`,
`persisted-range-intents.json`, and `event-window-classifier-receipt.json`.
That slice proves sustained hold, drag, and drag-with-keystrokes
classification using the governed thresholds and proves overlap at the shared
current-plus-next persisted-range intent identity, while leaving the later
artifact-index and long-packet bridge work to subsequent Windows zero-copy
branches.
The current persistence-journal slice keeps that same short-ring proof path
and extends it with `control/persistence-journal.jsonl` plus
`control/recovery-classification.json`. Each persisted block now retains
explicit `persist-begin`, `partial-written`, and `promoted-final` lifecycle
entries, and the retained recovery classifier distinguishes complete,
incomplete, and orphaned block artifacts without changing the governed
current-plus-next event resolution or the downstream dual-packet export
contracts.
The current long-packet bridge slice keeps the same governed receipt family
and now exports `short.tdms`, `long.tdms`, `dual-packet-manifest.json`,
`dual-packet-correlation-receipt.json`, and
`short-packet-analysis-summary.json` directly from the Windows zero-copy proof
path while retaining shared per-block bridge artifacts under
`dual-packet-bridge/`. That slice proves one shared block clock across the
short-packet and long-packet bridge streams without mutating the frozen
transport schema `1.0` or the current dual-packet artifact contracts.
The replay-index and export-lineage slice now closes that gap in the same
Windows zero-copy proof path. Each authoritative export now retains
`control/action-log.jsonl` plus an enriched
`control/persisted-range-index.json` that links governed event windows and
persisted block spans to the exported `short.tdms`, `long.tdms`,
`dual-packet-manifest.json`, `dual-packet-correlation-receipt.json`,
`short-packet-analysis-summary.json`, and `dual-packet-bridge-receipt.json`
surfaces. That retained lineage is the branch that promotes `MPRR-REQ-113`
from planned to implemented.
The current pressure-and-gate slice keeps the same short-ring proof path and
adds one explicit pressure harness plus one downstream zero-copy gate.
`scripts/runReviewCaptureWindowsZeroCopyPressureProfiles.js` now retains one
governed receipt set with four profiles: admission-control blocking before
capture when the configured byte budget cannot hold the governed three-block
horizon, deterministic reclaim-pressure classification through one explicit
persistence-lag harness that protects short-packet continuity and downgrades
the run before pinned bytes are silently overwritten, one `live-long-pressure`
profile that delays paired long-packet block persistence until long-packet
incompleteness is classified before any pinned short-packet bytes could be
reclaimed, and crash-recovery classification that still validates incomplete
and orphaned artifact handling without requiring the recovery run itself to
remain fully authoritative on pressure. `scripts/runReviewCaptureWindowsZeroCopyFailClosedGate.js` now
treats the latest authoritative short-ring receipt plus the latest
authoritative pressure receipt set as one lower-layer prerequisite, and
`scripts/enforceFixtureSelfTestGate.js` binds that prerequisite into the
`vi-history-suite` fixture gate. Run the new retained proofs with
`npm run review:capture:self-test:windows-zero-copy-pressure` and
`npm run review:capture:self-test:windows-zero-copy-gate`. This slice closes
`MPRR-REQ-110`. The later packet-harness refoundation is now also in place,
and the live long-packet pressure slice closes `MPRR-REQ-111` by keeping the
same bounded-memory short-ring substrate while retaining
`long-packet/live-blocks/`, `LongPacketLagObserved`,
`LongPacketIncompleteBlockIds`, `LongPacketLiveBlockPaths`, and
`PinnedShortOverwritePrevented` inside the governed pressure proof set. The
harness package
also now reserves one dedicated real-`E:` storage-pressure target, named by
`--storage-root` or `MPRR_STORAGE_PRESSURE_ROOT` with no default and refused on
the `os.tmpdir()` filesystem,
with one `100 GB` remaining near-full threshold, one `150 MB/s` benchmark
profile, and one reclaimable reserve-file strategy so real `E:` exhaustion
behavior is characterized before a live VM capture depends on it. The first
implemented harness branch is now
`npm run review:capture:self-test:windows-zero-copy-packet-harness-contract`,
which retains the governed manifest, schedule, payload-corpus, and rate-
profile contract package. The next implemented branch is
`npm run review:capture:self-test:windows-zero-copy-packet-harness-generator`,
which emits real `source-short.tdms`, `source-long.tdms`,
`packet-harness-schedule.json`, and `packet-harness-manifest.json` for
`warmup-current-plus-next`, `steady-state-current-plus-next`,
`late-steady-state-current-plus-next`, and
`boundary-crossing-current-plus-next`. The next implemented branch is
`npm run review:capture:self-test:windows-zero-copy-packet-harness-playback-corpus`,
which switches the same governed generator path onto the repo corpus root at
`fixtures/windows-zero-copy-packet-harness-playback-corpora/governed-prerecorded-pointer-sequence-v1`,
retains the prerecorded corpus verification facts inside
`packet-harness-manifest.json`, and fails closed when the referenced corpus is
missing, byte-drifted, hash-drifted, or not fully described by
`corpus-manifest.json`. The next implemented branch is
`npm run review:capture:self-test:windows-zero-copy-packet-harness-rate-profiles`,
which retains governed `steady`, `burst`, `jittered`,
`boundary-crossing`, `reclaim-pressure`, and `asymmetric-short-vs-long`
profile receipts with realized timing and per-stream byte-rate facts, plus a
delegated storage-pressure helper at
`npm run review:capture:self-test:windows-zero-copy-packet-harness-real-e-storage`.
That branch closes `MPRR-REQ-118`. The follow-on promotion for
`MPRR-REQ-120` is now complete through one retained authoritative run against
the governed
`E:\MPRR\review-capture-self-test-surface\packet-harness-storage-pressure`
target using the default `100 GB` remaining threshold and the governed
`150 MB/s` benchmark profile. The real full-disk boundary on this
WSL/Windows `E:` path surfaced as `failureErrorCode = EIO`, so the governed
storage-pressure runner now retains the observed failure code instead of
assuming `ENOSPC` only. The next implemented branch keeps the public
entry point at `npm run review:capture:self-test:windows-zero-copy-short-ring`
but moves the ring proof tool fully behind the packet-harness boundary. The
ring executable now consumes one staged `packet-harness-manifest.json`,
`packet-harness-schedule.json`, `source-short.tdms`, and `source-long.tdms`
instead of synthesizing packet schedules internally. The default public
short-ring proof remains authoritative by provisioning a governed
legacy-compatibility harness plan through the generator CLI, while direct
governed generator manifests remain lighter non-authoritative proof surfaces
that still verify manifest consumption, export-lineage preservation, and
pressure-package compatibility. That branch closes `MPRR-REQ-119`. The next
implemented slice keeps the same public pressure-package entry point but adds
one governed `live-long-pressure` profile and one live long-packet spool
beneath the same bounded-memory substrate. That slice closes `MPRR-REQ-111`
without reopening the current dual-packet artifact contract.

## Shared Capture Contract

`contracts/mprr-shared-contract.v1.json` is the upstream contract that
downstream projects such as `labview-benchmark-actor` and `vi-history-suite`
vendor at a tagged `mprr` release and gate against (`ADR-0046`,
`MPRR-REQ-182`). It carries:

- the governed constants (timing tick rate, block duration and horizon,
  block-boundary limits, the `1.10` admission capacity safety factor, ring
  capacities), each with its unit and governing requirement;
- the canonical identifiers of the shared capture-ring packet, launch-capture
  record, and boot-benchmark record, with the downstream identifiers already
  in use accepted as aliases, so sealed records stay valid. Those three
  contracts are implemented downstream, so this repository checks only their
  internal consistency.

Downstream projects vendor only that file. The bindings to requirement wording
and implementation sources stay in the unpublished
`contracts/mprr-shared-contract.bindings.json`, and
`npm run contract:shared:check` fails when the contract disagrees with them.

## Agent-Operated Workflow

- `develop` is the forward-progress integration trunk for normal `mprr` work.
- Successful local validation is the authoritative gate for branching from and
  landing onto `develop`.
- Merge requests are retained evidence packets for future sessions. Each one
  uses the default merge request template and captures the slice objective,
  the exact local validation commands that passed, the affected requirements,
  ADR, and test-plan rows, any residual risks, and the next intended gate.
- Merged feature branches are deleted by default after merge unless a human
  intentionally retains one documented long-running experiment or parked lane.
- Local validation remains the primary engineering loop, but `develop` now
  enforces one remote pipeline-success gate before merge. Keep merge-request CI
  green; treat CI failures as merge blockers.

## Commands

```bash
dotnet build tools/review-capture-transport-writer/ReviewCaptureTransportWriter.csproj -nologo
dotnet build tools/review-capture-transport-reader/ReviewCaptureTransportReader.csproj -nologo
dotnet build tools/review-capture-transport-recorder/ReviewCaptureTransportRecorder.csproj -nologo
dotnet run --project tools/review-capture-transport-reader/ReviewCaptureTransportReader.csproj -- --fixture-manifest <path> --replay-plan --json
dotnet run --project tools/review-capture-transport-recorder/ReviewCaptureTransportRecorder.csproj -- --event-log-path <path> --output-dir <path> --attempt-id <id> --target-fps 12 --captured-frame-count <n> --source-monitor-bounds-json '{"x":0,"y":0,"width":1280,"height":800}'
node scripts/runSyntheticVmReplayProof.js --fixture-manifest <path> --output-dir <path> --json
node scripts/runVirtualBoxVmReplayBridge.js --synthetic-proof-receipt <path> --json
node scripts/runVirtualBoxGuestReplayAdapter.js --bridge-envelope <path> --mode dry-run --json
node scripts/runHostGovernedReplayController.js --synthetic-proof-receipt <path> --sink windows-host-primary-monitor-plan --json
node scripts/runHostGovernedReplayController.js --synthetic-proof-receipt <path> --sink windows-host-primary-monitor-actuator --mode dry-run --json
node scripts/runHostGovernedReplayController.js --synthetic-proof-receipt <path> --sink windows-host-primary-monitor-actuator --source-monitor-bounds-json '{"x":0,"y":0,"width":1280,"height":800}' --target-monitor-index 1 --mode dry-run --json
node scripts/runWindowsHostPrimaryMonitorReplayActuator.js --plan-receipt <path> --mode dry-run --json
node scripts/runWindowsHostPrimaryMonitorReplayAttempt.js --attempt-id <id> --fixture-manifest <path> --mode dry-run --json
node scripts/runWindowsHostPrimaryMonitorReplayAttempt.js --attempt-id <id> --fixture-manifest <path> --source-monitor-bounds-json '{"x":0,"y":0,"width":1280,"height":800}' --target-monitor-index 1 --mode dry-run --json
npm run fixture:vihs:procedure:windows-host-replay -- --fixture-manifest <path> --mode dry-run --json
npm run fixture:vihs:procedure:windows-host-capture -- --phase start --attempt-id <id> --json
npm run fixture:vihs:procedure:windows-host-capture -- --phase stop --session-receipt-path <path> --json
npm run review:capture:live-progress:host -- --attempt-id <id> --state-path <path> --json
npm run review:capture:vm-operator-control:host -- --attempt-id <id> --state-path <path> --start-request-path <path> --stop-request-path <path> --abort-request-path <path> --json
npm run fixture:vihs:procedure:vm-guest-kickoff -- --json
npm run fixture:vihs:procedure:vm-guest-ready -- --json
npm run fixture:vihs:proof:real-vm-stopwatch-seal -- --attempt-id <id> --json
npm run review:capture:real-attempt:dual-packet-export -- --review-capture-final-receipt-path <path> --operator-event-final-receipt-path <path> --output-dir <path> --json
npm run review:capture:real-attempt:streaming-consolidate -- --input-dir <path> --output-dir <path> --json
npm run fixture:vihs:procedure:vm-guest-ready-probe -- --json
npm run fixture:vihs:procedure:vm-guest-ready-probe -- --destroy-on-non-authoritative --json
npm run fixture:vihs:procedure:vm-guest-ready-probe -- --vm-name <name> --json
npm run fixture:vihs:procedure:vm-guest-capture -- --phase start --guest-ready-receipt-path <path> --json
npm run fixture:vihs:procedure:vm-guest-capture -- --phase stop --session-receipt-path <path> --json
npm run contract:shared:check
npm run review:capture:self-test:dual-packet-contract
npm run review:capture:self-test:dual-packet-buffering-policy
npm run review:capture:self-test:dual-packet-timing-authority
npm run review:capture:self-test:dual-packet-trigger-handshake
npm run review:capture:self-test:dual-packet-operator-control
npm run review:capture:self-test:dual-packet-live
npm run review:capture:self-test:dual-packet-optimization
npm run review:capture:self-test:dual-packet-consolidate
npm run review:capture:self-test:dual-packet-gate
node scripts/startVmAttemptOperatorEventRecorder.js --attempt-id <id> --output-directory <path> --capture-session-receipt-path <path> --source-monitor-bounds-json '{"x":0,"y":0,"width":1280,"height":800}' --json
node scripts/stopVmAttemptOperatorEventRecorder.js --session-receipt-path <path> --capture-final-receipt-path <path> --json
npm run test:transport
npm run test:vm-runtime
npm run review:capture:stopwatch:host
npm run fixture:vihs:benchmark:windows-host-stopwatch
```
