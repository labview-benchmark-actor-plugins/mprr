# ADR-0040: Real VM Guest Preparation Automation For Docker, Repo Target, And Right-Click Proof

## Status

Accepted

## Context

ADR-0017 established the governed guest-preparation lane between kickoff and
guest-ready proof. That lane was strong enough to govern the basic
Marketplace-backed VS Code install, but the live attempt on April 12, 2026
showed the next gap clearly:

- guest-control was still unavailable while the Ubuntu desktop was already
  visible and usable
- the operator had to recover through ad hoc desktop driving instead of one
  governed automation surface
- the guest still needed `git` and Docker in addition to VS Code and the
  published `svelderrainruiz.vi-history-suite` extension
- package installation alone was not enough; the extension still reported
  `docker-provider-unavailable` until the daemon and the VS Code execution
  context were both corrected
- the right-click proof target for `vi-history-suite` was not governed, so the
  operator had to name the real repo and VI target in chat
- operator `Stop` remained important during preparation, so any stronger
  automation must still yield cleanly into the existing sealing and cleanup
  path instead of normalizing one half-prepared desktop state

Without one explicit correction:

- future sessions will keep rediscovering the same dependency and context
  setup work by hand
- the public guest-ready lane will over-claim readiness before Docker-backed
  execution and the `VI History` right-click proof are actually live
- the repo will keep depending on chat memory for the real repo target and VI
  target used to prove the installed-user surface

## Decision

`mprr` shall harden the real VM guest-preparation lane into one governed
automation surface that can complete the installed-user setup even when
guest-control is not yet available but the desktop is already visible.

- the strengthened preparation contract shall include `git`, VS Code, the
  published `svelderrainruiz.vi-history-suite` extension, Docker CLI, Docker
  daemon, and the governed user-context refresh needed after Docker group
  membership changes
- preparation shall retain which actuator path executed each preparation step,
  classifying at least `guest-control` and `desktop-replay`
- when the Ubuntu desktop is visible but guest-control is still unavailable,
  preparation may continue through the governed desktop-replay path instead of
  blocking indefinitely, but it shall retain that fallback explicitly
- privileged guest actions shall use one governed helper boundary that resolves
  the retained local secret source, avoids visible password-entry as the
  intended path, and clears guest-shell command history before right-click
  proof is treated as authoritative
- the governed right-click proof target repo for this fixture shall be
  `https://github.com/ni/labview-icon-editor.git`, cloned or refreshed at
  `~/labview-icon-editor`
- preparation shall open VS Code on that governed repo and retain one visible
  Explorer-context proof that the `VI History` command is available on one
  governed VI target, initially `resource/plugins/lv_icon.vi`
- Docker readiness shall not be treated as satisfied by package installation
  alone; preparation shall require the daemon to be active and reachable from
  the same VS Code execution context used for the governed `vi-history-suite`
  surface
- operator `Stop` and `Abort` shall remain authoritative while automated
  preparation is running, and the lane shall interrupt the current preparation
  action, retain partial proof, and hand off into the governed sealing and
  cleanup path instead of finishing the automation sequence after operator
  cancellation

## Consequences

The real VM preparation boundary becomes closer to the actual installed-user
surface the fixture is trying to prove. The repo no longer stops at “VS Code
plus extension installed” and instead has one governed path toward Docker
reachability, the real target repo, and the real `VI History` Explorer
surface.

This also turns the desktop-visible-but-guest-control-unavailable state from
one improvisation trap into one governed fallback path. That does not replace
the existing guest-control path; it gives `mprr` one explicit answer for the
live recovery mode that the April 12, 2026 attempt exposed.
