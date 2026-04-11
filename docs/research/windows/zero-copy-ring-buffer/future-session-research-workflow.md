# Future-Session Research Workflow For Windows Zero-Copy Ring Buffer Work

This note defines how future sessions should use the repo-local research
package without losing diagram fidelity or drifting from the authoritative
source.

## Authority Order

1. PDF copy under `docs/research/windows/zero-copy-ring-buffer/`
2. rendered page images under the corresponding `*-pages/` directory
3. extracted `*.txt` and `*.pdfinfo.txt` companions

Rules:

- use the PDF for any claim that depends on layout, diagrams, figure ordering,
  or page composition
- use rendered page images when quick visual inspection is enough and reopening
  the PDF is unnecessary
- use extracted text only to find terms, not to settle layout-sensitive claims

## Session Startup Checklist

1. Read `research-manifest.json` first.
2. Verify the PDF hashes if the repo-local copies may have changed.
3. Read `page-topic-index.md` before jumping into raw page text.
4. Read `mprr-concept-crosswalk.md` before proposing repo architecture
   changes.
5. Read `design-risk-and-migration-matrix.md` before suggesting any contract
   change above the substrate.

## Citation Rules

- cite the repo-local PDF path when the claim depends on authoritative content
- cite the rendered page directory when you are directing a human to a visual
  page without needing the original Downloads path
- cite the extracted text only for search provenance, not as the final
  authority
- if a claim would reopen the frozen transport schema `1.0`, cite the current
  packet ADRs and the migration matrix in the same review

## Drift And Update Rules

- if either PDF hash changes, update `research-manifest.json` first
- if page counts or rendered-page directories change, regenerate the page
  images and update the page index
- if new repo ADRs change where the ring-buffer substrate fits, update the
  concept crosswalk and the migration matrix in the same slice
- if any future session adds new research aids, document them in the manifest
  and the research index

## Fail-Closed Rules

Stop and classify the research package as incomplete if any of these are true:

- a repo-local PDF is missing
- the manifest hash does not match the repo-local PDF
- a claim relies on diagrams or layout but cites only extracted text
- a proposed implementation would mutate the frozen transport schema `1.0`
  without one successor ADR

## Minimal Verification Commands

Run these from the repo root when validating the research package:

```bash
command -v pdftotext
command -v pdfinfo
command -v pdftoppm
command -v rg
pdfinfo "docs/research/windows/zero-copy-ring-buffer/Windows 11 zero-copy ring buffer blueprint.pdf"
pdfinfo "docs/research/windows/zero-copy-ring-buffer/Windows 11 zero-copy ring buffer implementation blueprint.pdf"
rg "VirtualAlloc2|MapViewOfFile3|CreateFileMapping|WaitOnAddress|SPSC|MPSC|MPMC|Vyukov" docs/research/windows/zero-copy-ring-buffer
```
