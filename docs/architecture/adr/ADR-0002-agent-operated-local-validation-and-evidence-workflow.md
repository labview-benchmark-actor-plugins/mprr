# ADR-0002: Agent-Operated Local Validation And Evidence Workflow

## Status

Accepted

## Context

`mprr` is operated atypically. The agent performs the implementation and the
focused validation locally in-session, while the human primarily provides
operator access when a fixture lane needs it. That makes GitLab merge requests
and CI useful retained evidence, but poor pacing gates for normal progress.
Blocking the next branch on remote CI or MR churn would slow the agent without
improving the local proof surface that already governs this repo.

## Decision

- `develop` is the forward-progress integration trunk for normal
  agent-operated `mprr` work.
- Successful governed local validation is the authoritative gate for branching
  from and landing onto `develop`.
- Feature branches may continue from `develop` immediately after the local
  slice is validated and landed. The agent does not need to poll GitLab CI
  before taking the next branch.
- Merge requests are retained evidence packets for future sessions rather than
  permission gates. Each governed merge request uses the default project template
  and records the slice objective, the exact local validation commands that
  passed, the affected requirements, ADR, and test-plan rows, any residual
  risks, and the next intended gate.
- Merged feature branches are deleted by default after merge so `develop`
  remains the live integration history and stale evidence branches do not
  accumulate. A human may intentionally retain a documented long-running
  experiment or parked lane when cleanup would hide an active boundary.
- GitLab CI remains non-blocking for normal agent-operated progress and serves
  as asynchronous audit, publication, or environment-drift evidence unless a
  human explicitly asks for a remote-side gate.

## Consequences

`mprr` moves at the speed of its governed local proof surface rather than at
the speed of remote pipeline churn. Future sessions can still reconstruct why a
slice landed because the merge requests retain the evidence packet, but the
agent stays free to resolve issues locally and continue iterating from
`develop` without unnecessary waiting. The default merge request template keeps
that evidence packet shape stable across sessions, and merged-branch cleanup
keeps the ref space focused on live work rather than already-landed slices.
