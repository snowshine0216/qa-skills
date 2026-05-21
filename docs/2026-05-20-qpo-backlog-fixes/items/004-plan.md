# Item 004 — Implementation plan

## Files touched

- `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md` — add explicit table headers + worked examples for Context Artifact Coverage Audit, Coverage Preservation Audit, Section Review Checklist, Blocking Findings, Rewrite Requests. Document the three-tier finding policy.
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs` — echo row-granularity rule, link to rubric sections, document checkpoint tokens at a high level.
- `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` — (a) accept `BF-N` row-id in `## Rewrite Requests` as a valid pairing for a `## Blocking Findings` entry with the same id, in addition to the existing required-action substring match; (b) extend `validateCoveragePreservationAudit` to emit a header-mismatch failure when the column header is wrong/missing.
- `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs` — new tests for both validator changes.
- `skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` — regenerate.

## Steps

1. **review-rubric-phase5a.md edits**:
   - Add a "Required column header" callout under each of the four table sections (Context Artifact Coverage Audit, Coverage Preservation Audit, Section Review Checklist, Blocking Findings/Rewrite Requests).
   - Provide a worked example for Coverage Preservation Audit:
     ```
     | rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |
     | --- | --- | --- | --- | --- | --- |
     | Functional > Sign-in > Happy path | preserved | preserved | jira.md §AC1 | pass | unchanged |
     | EndToEnd > Author copies group | preserved | drift | confluence.md §Free-form | rewrite_required | scenario title diverged from journey synthesis chain |
     ```
   - Provide a worked example for Section Review Checklist:
     ```
     | section | checkpoint | status | evidence | required_action |
     | --- | --- | --- | --- | --- |
     | EndToEnd | Checkpoint 1 | pass | jira.md §AC1 | none |
     | Compatibility | Checkpoint 2 | pass | references/standard-qa-checklist.md | none |
     ```
   - Provide a worked example showing the BF/Rewrite Request pairing (row-id form):
     ```
     ## Blocking Findings

     | finding_id | section | issue | why_blocking | required_action |
     | --- | --- | --- | --- | --- |
     | BF-1 | Compatibility | Compatibility layer is empty | hard validator failure on canonical-layer completeness | add a release-version stub scenario citing references/standard-qa-checklist.md |

     ## Rewrite Requests

     | finding_id | rewrite_summary |
     | --- | --- |
     | BF-1 | Append a release-version Compatibility stub scenario to the Compatibility section per standard-qa-checklist.md |
     ```
   - Add a "Round-1 vs Round-2 finding tiering" section (lightweight policy):
     - **Round-1 hard blockers**: missing AC mappings, empty Pre-Requisites tables, missing canonical layers, banned tokens at leaf depth, stale Journey Synthesis chain references.
     - **Round-1 advisory (promote to blocker on round ≥ 2)**: section taxonomy drift, fixture rename suggestions, missing Out-of-Scope rationale rows, prose-style improvements.
     - **Round-3 blocker only**: stylistic preferences, optional checklist sub-items, low-confidence regression hints.
2. **phase5a.mjs**:
   - Add a paragraph after the Artifact Inventory block reminding the agent that every `##` heading enumerated in inventory MUST appear as either a Context Artifact Coverage Audit row or in the Excluded Artifacts list.
   - Add: "Coverage Preservation Audit column header MUST be `| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |` (see references/review-rubric-phase5a.md for full worked example)."
   - Add: "Section Review Checklist row format: `| section | checkpoint | status | evidence | required_action |` — one row per canonical section."
   - Add: "Each `BF-N` blocking finding MUST be paired in `## Rewrite Requests` either as a row whose first cell is the same `BF-N` id (recommended) or as a row whose text contains the blocking finding's `required_action`."
   - Add: "Tier findings using the rubric's Round-1/Round-2 policy — recoverable taxonomy drift goes in `## Advisory Findings`, not `## Blocking Findings`, on the first round."
3. **qaPlanValidators.mjs**:
   - In `validateSectionReviewChecklist`, extend the rewrite-request pairing loop to also pass if any rewrite-request row's first cell equals the `BF-N` finding-id. Keep the existing substring-on-required-action fallback for backward compat.
   - Add a header validation step at the start of `validateCoveragePreservationAudit` that emits a clear `Coverage Preservation Audit column header mismatch` failure if the first non-separator pipe row has cells that don't match the expected names (case-insensitive, underscore-tolerant — accept `rendered plan path` ≡ `rendered_plan_path`).
4. **Tests**:
   - New test: a `## Blocking Findings` table with `BF-1` paired by `BF-1` row-id in `## Rewrite Requests` passes the pairing check (no required_action substring match needed).
   - New test: a Coverage Preservation Audit with the wrong header column names produces the new header-mismatch failure.
5. **Snapshot**: regenerate.

## Verification

- `npm test` exits 0.

## Adversarial check

Construct a review_notes with the recommended `BF-N`-row-id pairing — no required_action substring overlap between BF and rewrite — and confirm `validateSectionReviewChecklist` passes.
