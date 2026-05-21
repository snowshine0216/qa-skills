# Item 004 — Phase 5a rubric overhaul + round-1 tiering (QPO-9, 10, 11, 12, 16)

## Goal

Lock the phase 5a review-output schemas so the agent cannot drift into format ambiguity, and tier the "blocker vs advisory" verdict so round-1 reviews don't escalate recoverable findings as blockers.

## Acceptance criteria

1. **QPO-9 — Audit row granularity**: phase 5a prompt explicitly states that `## Context Artifact Coverage Audit` requires one row per `(artifact_path, ## section)`. The rubric reference already documents this; the prompt now echoes it with a one-line summary. The Artifact Inventory block at the top of `review_notes_<feature-id>.md` makes the (artifact, section) pairs enumerable so the per-row count is obvious before audit rows are written.
2. **QPO-10 — Coverage Preservation Audit column unambiguity**: the rubric documents the exact 6-column header verbatim plus a worked example. A new validator helper (`validateCoveragePreservationAuditHeader`) emits a clear error when the column header is missing or has the wrong column names, instead of silently picking the wrong column.
3. **QPO-11 — Section Review Checklist checkpoint tokens**: the rubric documents the full 5-column header (`section | checkpoint | status | evidence | required_action`), the allowed checkpoint tokens per canonical section, and provides a fully worked example. The phase 5a prompt links to this section explicitly.
4. **QPO-12 — Blocking Findings ↔ Rewrite Requests pairing**: the rubric locks the format with a worked example showing how a `BF-N` id in `## Blocking Findings` is paired to a corresponding entry in `## Rewrite Requests` either (a) by a row whose first cell is the same `BF-N` id, or (b) by a row whose text contains the required-action verbatim. The validator already accepts (b); we add support for (a) so the cleaner format with `BF-N` as the row id is also valid.
5. **QPO-16 — Round-1 tiering** (lightweight): rubric defines three tiers (round-1 hard blockers, round-1 advisory / promote-to-blocker-on-round-2, round-3-only blockers) and documents how reviewers should use the existing `## Advisory Findings` section for tier-2 findings. No new validator branches are added in this item — the tiering is editorial guidance backed by the existing advisory-vs-blocking dichotomy.
6. `npm test` is green; phaseDescriptions snapshot regenerated; new unit tests cover the BF-id pairing path and the Coverage Preservation Audit header check.

## Non-goals

- Restructuring the canonical finding-id schema.
- Adding a separate validator switch keyed on `round` (deferred to a follow-up if needed; current tiering relies on advisory-vs-blocking which already exists).
- Touching phase 5b or phase 6 review rubrics.
