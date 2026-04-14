# Real VM Guest Preparation Automation Roadmap

## Scope

This roadmap covers the guest-preparation automation hardening defined by:

- `MPRR-REQ-148`
- `MPRR-REQ-149`
- `MPRR-REQ-150`
- `MPRR-REQ-151`
- `MPRR-REQ-152`
- `MPRR-REQ-153`
- `MPRR-REQ-154`

It is anchored to:

- `docs/architecture/adr/ADR-0017-virtualbox-vm-guest-preparation-lane-for-marketplace-install.md`
- `docs/architecture/adr/ADR-0018-zero-lineage-vm-guest-ready-control-plane.md`
- `docs/architecture/adr/ADR-0033-real-vm-operator-control-first-gate-before-zero-lineage-kickoff.md`
- `docs/architecture/adr/ADR-0036-real-vm-stopwatch-timing-validation-and-post-stop-seal-visibility.md`
- `docs/architecture/adr/ADR-0040-real-vm-guest-preparation-automation-for-docker-repo-target-and-right-click-proof.md`

## Outcome

The public real `vi-history-suite` VM lane should no longer depend on ad hoc
desktop driving to finish guest preparation. The governed preparation surface
should be able to:

- install `git`, VS Code, the published `svelderrainruiz.vi-history-suite`
  extension, and Docker
- continue through one governed desktop-replay path when the desktop is
  visible but guest-control is still unavailable
- relaunch VS Code into one Docker-reachable execution context
- clone or refresh the governed `ni/labview-icon-editor` repo
- retain one visible Explorer right-click proof that `VI History` is available
  on the governed VI target
- honor operator `Stop` and `Abort` cleanly while that automation is still
  running

## Delivery Order

1. `feature/real-vm-guest-preparation-dependency-contract`
   Status:
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-148`
   `MPRR-REQ-153`
   Goal:
   Freeze the machine-readable dependency and privileged-helper contract for
   guest preparation.
   Exit criteria:
   The governed package defines one retained dependency evidence family for
   `git`, VS Code, Marketplace extension install, Docker packages, Docker
   daemon activation, Docker group membership, VS Code execution-context
   refresh, and secret-sourced privileged execution without visible password
   entry as the intended path.

2. `feature/real-vm-guest-preparation-desktop-fallback-actuator`
   Status:
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-149`
   `MPRR-REQ-154`
   Goal:
   Add the governed desktop-replay fallback when the desktop is visible but
   guest-control is still unavailable, while keeping operator `Stop` and
   `Abort` authoritative.
   Exit criteria:
   Preparation retains per-step actuator-path evidence, classifies
   `guest-control` versus `desktop-replay`, and interrupts the active
   automation step cleanly when operator cancellation arrives.

3. `feature/real-vm-guest-preparation-docker-readiness-gate`
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-152`
   Goal:
   Turn Docker from one package-install side effect into one governed readiness
   gate for the same VS Code execution context used by `vi-history-suite`.
   Exit criteria:
   Preparation retains authoritative proof that the daemon is active, the
   effective guest user can reach it, VS Code has been relaunched or refreshed
   into that reachable context, and the extension no longer reports
   `docker-provider-unavailable` for the governed Docker-only execution path.

4. `feature/real-vm-guest-preparation-repo-target-and-right-click-proof`
   Status:
   Implemented on `develop`.
   Requirements:
   `MPRR-REQ-150`
   `MPRR-REQ-151`
   Goal:
   Govern the real target repo and the visible `VI History` Explorer proof.
   Exit criteria:
   Preparation clones or refreshes `https://github.com/ni/labview-icon-editor.git`,
   opens VS Code on `~/labview-icon-editor`, focuses the governed VI target,
   and retains one visible proof that the Explorer context menu includes
   `VI History`.

5. `feature/real-vm-guest-preparation-automation-proof`
   Status:
   Implemented on `develop`.
   Requirements:
   `TEST-UNIT-109` through `TEST-UNIT-115`
   Goal:
   Prove the strengthened preparation surface end to end.
   Exit criteria:
   The retained proof package explains which actuator path ran, proves Docker
   readiness and the governed right-click surface, and classifies stop or abort
   behavior cleanly when cancellation occurs during automation.

## Notes

- This roadmap is a follow-on to
  `docs/architecture/roadmaps/real-vm-stopwatch-timing-and-seal-visibility-roadmap.md`,
  not a replacement for it.
- The live attempt on April 12, 2026 already proved one important control:
  after operator `Stop`, the visible progress surface stayed in explicit
  sealing and cleanup while review-capture sealing continued. This roadmap
  builds on that boundary instead of reopening it.
- The governed repo target is intentionally explicit. For this fixture, the
  target installed-user surface is not “any repo with any VI,” it is the real
  `labview-icon-editor` right-click surface the operator asked to verify.
- Branches 1 through 5 are now implemented on `develop`.
- The next pressure package is live-attempt evidence refresh against the
  governed `labview-icon-editor` repo-target and right-click proof boundary on
  the current LabVIEW 2026 32-bit and 64-bit host setup.
- The same pressure package now also tracks one explicit cross-repo CLI
  provider-selection proof boundary for `vi-history-suite`: current preparation
  evidence proves `docker-provider` readiness, and this repo now carries one
  fail-closed source-proof gate for `docker` versus `host` CLI-provider
  selection plus one stricter local-proof-required gate.
- Until one retained local host-plus-docker provider-switch receipt is present,
  that stricter local-proof-required gate remains intentionally failed to keep
  pressure visible.
