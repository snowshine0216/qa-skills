---
title: Library SQL View Save Plan Recovery
type: operational
tags: [report, library, authoring, save, regression, environment]
source: qa-plan-orchestrator/BCIN-9122
source_files: []
created_at: 2026-08-12T10:55:24.761Z
updated_at: 2026-08-12T10:55:24.761Z
status: draft
---


QA planning for saving a Library report as an SQL view depends on accessible UX evidence, a provenance-valid coverage spine, and scenario wording framed around user-observable actions and outcomes. Recovery must address the specific halted artifact rather than relying on a resume alone.

## Key Facts

- UX preflight requires a readable, authenticated Figma session; after access is restored, resume the run, or explicitly allow provisional UX only when a provisional plan is acceptable.
- A coverage spine that fails capability provenance validation is reused by `--resume`; delete the invalid `coverage_spine.json` so the spine resolver can generate a corrected version.
- Keep test steps implementation-neutral: describe the user action, visible state, and precise observable result rather than internal cache keys, refs, component names, or state flags.
- Cover the core Library contract separately: Save Report exposes Grid and SQL with Grid as the default; a saved SQL report reopens in edit mode with SQL View active; the top-right control returns it to editable Grid.
- Preserve distinct recovery and parity coverage when refactoring: cancellation, failed-save retry, client choice availability, Workstation persistence/dataset behavior, and Developer baseline have different triggers and oracles.
- Treat multi-environment smoke coverage as an evidence-backed execution matrix, with explicit outcomes for Grid-default save and SQL save/reopen rather than a generic statement that the editor remains usable.

## Related

- [[capability-matrix-cili-1-analysis-developer-parity-gaps-in-41423269]]
- [[capability-matrix-advanced-sort]]

## Evidence

- `halt_phase0_5.md` — UX preflight halt and authenticated-Figma recovery paths.
- `halt_phase2_5.md` — invalid capability-provenance spine and required deletion before rerun.
- `halt_phase4a.md` and `context/validator_feedback_phase4a_BCIN-9122.md` — implementation-heavy wording and observable-result validation feedback.
- `context/validator_feedback_phase5a_BCIN-9122.md` — required preservation of prior journey and client-parity coverage.
- Raw review audit — acceptance criteria for Grid default, SQL reopen, and return to Grid; distinct-risk and environment-matrix guidance.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0