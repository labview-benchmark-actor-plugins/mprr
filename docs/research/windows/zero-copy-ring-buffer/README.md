# Windows Zero-Copy Ring Buffer Research Index

This directory is the durable repo-local source for the Windows zero-copy ring
buffer references used by the next `mprr` capture and persistence roadmap.
Future sessions should cite these repo-local copies and extracted companions
instead of reaching back to the original Downloads paths.

Authority rule:

- the PDFs remain the authoritative source
- the extracted `*.txt` files are search aids only
- when layout, diagrams, callouts, or page composition matters, consult the
  PDF or the rendered page images instead of relying on extracted text alone

## Research Governance Package

Supporting authority files in this directory:

- `research-manifest.json`
  Purpose:
  provenance, hashes, page counts, rendered-page directories, and authority
  roles for the copied PDFs and companions
- `page-topic-index.md`
  Purpose:
  quick page lookup for topics, diagrams, tables, pseudocode, and why each
  page matters to `mprr`
- `mprr-concept-crosswalk.md`
  Purpose:
  repo-coupled mapping from PDF concepts into current `mprr` ADRs, modules,
  and likely implementation surfaces
- `design-risk-and-migration-matrix.md`
  Purpose:
  fit classification for which PDF ideas can sit beneath the current
  dual-packet path unchanged, which need new lower-layer artifacts, and which
  require one later governed change
- `future-session-research-workflow.md`
  Purpose:
  citation hierarchy, drift handling, and fail-closed rules for future
  sessions

## Source PDFs

- `Windows 11 zero-copy ring buffer blueprint.pdf`
  Purpose:
  architecture-level reference for Windows pagefile-backed sections,
  placeholder double mapping, queue-topology choices, `WaitOnAddress`
  constraints, and Windows-specific tradeoffs
- `Windows 11 zero-copy ring buffer implementation blueprint.pdf`
  Purpose:
  implementation-focused reference for concrete placeholder mapping order,
  control-block layout, synchronization strategy, cleanup rules, and
  verification guidance

## Searchable Companions

- `Windows 11 zero-copy ring buffer blueprint.txt`
- `Windows 11 zero-copy ring buffer implementation blueprint.txt`
- `Windows 11 zero-copy ring buffer blueprint.pdfinfo.txt`
- `Windows 11 zero-copy ring buffer implementation blueprint.pdfinfo.txt`

The `*.txt` files were extracted with `pdftotext -layout` so future sessions
can use `rg` against stable repo-local text instead of reparsing the PDFs by
hand.

## Layout-Preserving Page Companions

- `windows-11-zero-copy-ring-buffer-blueprint-pages/`
- `windows-11-zero-copy-ring-buffer-implementation-blueprint-pages/`

These directories contain one rendered PNG per PDF page, generated with
`pdftoppm`, so diagrams, page-level callouts, and layout-sensitive material
remain inspectable in-repo even when extracted text loses fidelity.

## Tooling

Verified local tools:

- `pdftotext`
- `pdfinfo`
- `pdftoppm`
- `rg`

Installed package:

- `poppler-utils`

## Verification Commands

Run these from the repo root when future sessions need to confirm the research
tooling or the repo-local copies:

```bash
command -v pdftotext
command -v pdfinfo
command -v pdftoppm
command -v rg
pdfinfo "docs/research/windows/zero-copy-ring-buffer/Windows 11 zero-copy ring buffer blueprint.pdf"
pdfinfo "docs/research/windows/zero-copy-ring-buffer/Windows 11 zero-copy ring buffer implementation blueprint.pdf"
rg "VirtualAlloc2|MapViewOfFile3|CreateFileMapping|WaitOnAddress|SPSC|MPSC|MPMC|Vyukov" docs/research/windows/zero-copy-ring-buffer
ls "docs/research/windows/zero-copy-ring-buffer/windows-11-zero-copy-ring-buffer-blueprint-pages" | wc -l
ls "docs/research/windows/zero-copy-ring-buffer/windows-11-zero-copy-ring-buffer-implementation-blueprint-pages" | wc -l
```

## Citation Guidance

For roadmap, ADR, or requirement work:

- cite the repo-local PDF path when the claim depends on layout, diagrams, or
  visual sequencing
- cite the rendered page-image directories when future sessions need quick
  visual inspection without reopening the original Downloads copy
- use the `*.txt` companions for searchable discovery only
- treat the PDFs as the authority for the Windows memory-mapping and
  queue-topology guidance
- use `research-manifest.json` to verify hashes and artifact roles before
  relying on cached local assumptions
