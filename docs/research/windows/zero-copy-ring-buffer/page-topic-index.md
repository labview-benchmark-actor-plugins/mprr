# Windows Zero-Copy Ring Buffer Page-Topic And Diagram Index

This index is the quick-jump companion for the authoritative PDFs and their
rendered page images. Use it to find the likely page before relying on
`*.txt` search results alone.

Authority reminder:

- PDFs are authoritative
- rendered page images preserve diagrams and layout
- extracted text is for search only

## Diagram-Priority Pages

These are the first pages to inspect when layout or visuals matter:

- `blueprint.pdf`: pages `04`, `09`, `10`, `12`, `13`, `14`, `18`, `20`
- `implementation blueprint.pdf`: pages `03`, `04`, `06`, `08`, `09`, `11`,
  `13`, `17`, `18`, `19`, `20`

## Windows 11 Zero-Copy Ring Buffer Blueprint

- Page `01`. Type: narrative overview. Topic: executive summary, pagefile-backed section, mapped views. `mprr`: anchors why the ring-buffer feature belongs beneath the current dual-packet path instead of beside it.
- Page `02`. Type: narrative guidance. Topic: security, namespaces, privileges, global objects, large-page privileges. `mprr`: bounds what is safe for a Windows-first slice and why privileged options should stay optional.
- Page `03`. Type: narrative guidance. Topic: page size, allocation granularity, mapping alignment. `mprr`: governs capacity alignment and placeholder mapping preconditions.
- Page `04`. Type: API table. Topic: Win32 calls, required parameters, failure notes. `mprr`: useful when defining one implementation phase and one validation checklist.
- Page `05`. Type: narrative plus code sketch. Topic: fallback mapping and condensed placeholder double-map code. `mprr`: supports the decision to prefer placeholder double mapping while keeping a documented fallback.
- Page `06`. Type: code continuation. Topic: placeholder split, `CreateFileMapping`, adjacent remap sequence. `mprr`: informs the exact mapping order for the future Windows substrate.
- Page `07`. Type: narrative guidance. Topic: `WaitOnAddress`, `WakeByAddress`, kernel-object waits, runtime choice. `mprr`: reinforces that intra-process waits and cross-process waits are different contracts.
- Page `08`. Type: narrative guidance. Topic: semaphores and quantity-style coordination. `mprr`: useful if later inter-process persistence or trigger coordination needs named kernel objects.
- Page `09`. Type: decision matrix. Topic: synchronization primitive tradeoffs by scenario. `mprr`: supports the current bias toward `SPSC` before `MPSC` or `MPMC`.
- Page `10`. Type: record-format guidance plus pseudocode. Topic: record header fields, alignment, `SPSC` pseudocode. `mprr`: relevant to how block-spool records can sit beneath current packet contracts.
- Page `11`. Type: code sketch. Topic: minimal intra-process wait helper using `WaitOnAddress`. `mprr`: informs the first-slice producer/consumer coordination boundary.
- Page `12`. Type: pseudocode. Topic: two-phase reserve and publish for `MPSC`. `mprr`: marks the complexity line that should stay out of the first slice unless evidence forces it.
- Page `13`. Type: pseudocode and cache guidance. Topic: false sharing, padding, Vyukov `MPMC` outline. `mprr`: useful for later escalation only, not the first implementation slice.
- Page `14`. Type: sequence diagrams. Topic: data flow and synchronization timing. `mprr`: the main visual page for explaining producer/consumer and wait behavior to future sessions.
- Page `15`. Type: narrative guidance. Topic: NUMA placement and first-touch behavior. `mprr`: useful for later performance tuning, not the first promotion boundary.
- Page `16`. Type: narrative guidance. Topic: `VirtualLock`, large pages, residency tradeoffs. `mprr`: supports keeping page-locking and large pages out of the initial governed slice.
- Page `17`. Type: narrative guidance. Topic: DACLs, SDDL, default ACL behavior. `mprr`: relevant if later inter-process shared-memory or named-object control planes are added.
- Page `18`. Type: checklist. Topic: correctness tests and benchmarking plan. `mprr`: directly useful for shaping the future verification plan for the Windows ring-buffer slice.
- Page `19`. Type: narrative guidance. Topic: control-block versioning, feature bits, naming, isolation. `mprr`: supports versioned control mappings and fail-fast attach behavior.
- Page `20`. Type: decision matrix. Topic: topology and fallback tradeoffs. `mprr`: useful when arguing why the first slice remains `SPSC`.
- Page `21`. Type: references. Topic: source citations for Windows APIs. `mprr`: use when validating quoted API expectations against the cited material.
- Page `22`. Type: references. Topic: ETW, WPR, WPA, timing references. `mprr`: useful for later diagnostics and performance checkpoints.

## Windows 11 Zero-Copy Ring Buffer Implementation Blueprint

- Page `01`. Type: narrative overview. Topic: implementation-level executive summary, pagefile-backed sections, mapped views. `mprr`: keeps the implementation slice grounded in the same Windows-first substrate as ADR-0031.
- Page `02`. Type: narrative guidance. Topic: `MPSC` and `MPMC` summary, security and permissions. `mprr`: reinforces that stronger topologies are later escalation paths.
- Page `03`. Type: implementation narrative. Topic: memory-mapping blueprint, double-mapping procedure, paging-file-backed rationale. `mprr`: one of the best pages for concrete implementation ordering.
- Page `04`. Type: procedure walkthrough. Topic: full working sample, scenario 1 steps. `mprr`: useful when turning the roadmap into a first implementation slice and validation harness.
- Page `05`. Type: cleanup guidance. Topic: unmap, handle close, placeholder restoration, teardown rules. `mprr`: directly relevant to crash-safe cleanup and fail-closed error handling.
- Page `06`. Type: API constraint table. Topic: ring-buffer-specific parameters and pitfalls. `mprr`: useful for mapping preflight validation and startup rejection rules.
- Page `07`. Type: narrative guidance. Topic: cache-line separation and runtime cache-line discovery. `mprr`: feeds control-block layout and telemetry placement decisions.
- Page `08`. Type: recommendation table. Topic: sync primitives, qualitative latency, use-case fit. `mprr`: supports `SPSC` plus `WaitOnAddress` for the first slice.
- Page `09`. Type: record-format guidance plus algorithm sketch. Topic: `SPSC` variable-sized records. `mprr`: informs how live packet bytes or spool records can be framed in one continuous ring.
- Page `10`. Type: code plus wait semantics. Topic: release/store sequence, `WaitOnAddress` semantics, same-process limitation. `mprr`: reinforces the first-slice intra-process boundary.
- Page `11`. Type: mapping and topology note. Topic: where Windows APIs appear, inter-process wait alternatives, `MPMC` handoff. `mprr`: useful for separating same-process and cross-process control contracts.
- Page `12`. Type: pseudocode. Topic: bounded queue dequeue and fixed-slot logic. `mprr`: a future reference if `MPMC` ever becomes necessary.
- Page `13`. Type: sequence and narrative guidance. Topic: thread wait vs process wait, named object rules. `mprr`: a high-value visual page for explaining why `WaitOnAddress` cannot be used across processes.
- Page `14`. Type: security guidance. Topic: privilege enablement, security descriptors, access rights. `mprr`: useful if later cross-process control objects are introduced.
- Page `15`. Type: code pattern. Topic: SEH and guarded memory probing. `mprr`: useful for a future hardening pass, not mandatory for the first slice.
- Page `16`. Type: narrative guidance. Topic: NUMA placement and first-touch policy. `mprr`: later optimization input, not a first-slice blocker.
- Page `17`. Type: benchmark plan. Topic: waiting modes, topology comparisons, ETW-based profiling. `mprr`: directly useful for the later verification and optimization phases.
- Page `18`. Type: observability and tradeoff table. Topic: counters, stalls, retries, comparative tuning. `mprr`: aligns with the repo’s current optimization-telemetry posture.
- Page `19`. Type: checklist. Topic: local verification checklist, granularity checks, alias proof. `mprr`: one of the strongest pages for first-slice exit criteria.
- Page `20`. Type: troubleshooting guide. Topic: targeted follow-up research when local behavior diverges. `mprr`: useful for future-session debugging discipline.
- Page `21`. Type: references. Topic: API citations for wake and map primitives. `mprr`: use when validating implementation details against the cited sources.
- Page `22`. Type: references. Topic: `VirtualLock`, `QueryPerformanceCounter`, high-resolution timing. `mprr`: supports the timing-source and diagnostics sections of the roadmap.
