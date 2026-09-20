# Phase 5b Review Rubric

Derived from `references/checkpoints.md`. Treat this file as the normalized runtime contract for shipment-readiness review.

## Purpose

Run explicit shipment-readiness checkpoints after Phase 5a and before the final Phase 6 cleanup.

## Required Outputs

- `context/checkpoint_audit_<feature-id>.md`
- `context/checkpoint_delta_<feature-id>.md`
- `drafts/qa_plan_phase5b_r<round>.md`

## Required Inputs

- latest `drafts/qa_plan_phase5a_r<round>.md` or the latest draft returned from Phase 6
- `context/review_notes_<feature-id>.md`
- `context/review_delta_<feature-id>.md`
- `context/artifact_lookup_<feature-id>.md`

## Review + Refactor Behavior

- Evaluate every checkpoint in this rubric against the current draft and available evidence.
- Refactor the plan only for checkpoint-backed gaps that are fixable in the current round.
- Do not remove, defer, or move a concern to Out of Scope unless source evidence or explicit user direction requires it.
- Produce a Release Recommendation that matches the checkpoint evidence.
- Historical analogs that remain relevant must be rendered as explicit `[ANALOG-GATE]` entries in the release recommendation or developer smoke follow-up.
- Do not rewrite `artifact_lookup_<feature-id>.md`; the orchestrator regenerates new artifacts and actual read-state from trace I/O after the successful round.

## Bounded Research Rule

- Use local run artifacts first.
- When checkpoint evidence is still insufficient, do at most one bounded supplemental research pass.
- Save any new research artifact under `context/` using the `research_phase5b_<feature-id>_*.md` pattern.
- Use bounded research before shrinking scope when checkpoint evidence is insufficient.

## Pass / Return Criteria

- `checkpoint_delta_<feature-id>.md` must end with an explicit disposition:
  - `accept`
  - `return phase5b`
- `accept` means the round passes and can hand off to Phase 6.
- `return phase5b` means shipment-checkpoint fixes are still incomplete and Phase 5b must run again.
- `accept` is forbidden while any blocking checkpoint finding remains open, and unless `checkpoint_delta_<feature-id>.md` includes `## Advisory Checkpoint Resolution` entries with terminal statuses for the advisory items it records.
  Terminal statuses: `resolved`, `acknowledged` (explicit justification required), `accepted-risk` (reason required). Failing statuses: `open`, `deferred`, `not_resolved`.
- Before the first reviewer dispatch and again at post-validation, the orchestrator validates `context/foundational_readiness_<feature-id>.json` against the exact Phase 5a draft and coverage ledger digests. Missing, stale, or contradictory certification halts as `HALT_PHASE5_FOUNDATION_DRIFT`; it never edits or reopens Phase 5a.
- Every ordinary blocking finding uses the 6-column schema `finding_id | owner | evidence | required_resolution | change_summary | status`, with `owner = phase5b`. A failing `Checkpoint N` audit row uses the exact canonical ID `P5B-CP<NN>`; `supporting_context_and_gap_readiness` uses `P5B-SUPPORTING-CONTEXT`. Its `required_resolution` must exactly match the audit row's required action. While the current audit row is `fail`, the matching delta row remains `open` or `blocked` and the disposition must be `return phase5b`; only a later reviewer audit that passes the checkpoint can accept. The canonical ID stays unchanged across self-loops, and Phase 5b owns every such finding through resolution.

## Required Checkpoints

- `Checkpoint 1` Requirements Traceability
- `Checkpoint 2` Black-Box Behavior Validation — review every executable scenario, even when deterministic gaps are empty. Require a resolvable setup with the object, role, and starting state, a concrete operation, and an observable outcome. Reject generic actions such as “Exercise the source-backed change on the named product surface with the applicable fixture and supported user.” with a blocking finding. Do not fail dedicated covering pairs that match `renderExpected`; those pairs are the publication projection, not overlay stubs, and Phase 5b must not rewrite their exact action/expected bytes or authoritative coordinates.
- `Checkpoint 3` Integration Validation
- `Checkpoint 4` Environment Fidelity
- `Checkpoint 5` Regression Impact
- `Checkpoint 6` Non-Functional Quality
- `Checkpoint 7` Test Data Quality — verify every fixture or shared setup reference resolves to a named object role and starting state. Treat proposed fixtures as uncreated specifications unless inventory evidence proves they exist. Return the draft when “applicable”, “supported”, or similar placeholders hide a required input branch.
- `Checkpoint 8` Exploratory Testing
- `Checkpoint 9` Auditability
- `Checkpoint 10` AI Hallucination Check
- `Checkpoint 11` Mutation Testing
- `Checkpoint 12` Contract Testing
- `Checkpoint 13` Chaos and Resilience
- `Checkpoint 14` Shift-Right Monitoring
- `Checkpoint 15` Final Release Gate
- `Checkpoint 16` i18n Dialog Coverage
- `Checkpoint 17` Standard QA Checklist Coverage
- `supporting_context_and_gap_readiness`

## Required Sections

### `checkpoint_audit_<feature-id>.md`

- `## Checkpoint Summary`
- `## Blocking Checkpoints`
- `## Advisory Checkpoints`
- `## Release Recommendation`

The checkpoint summary must include an explicit `supporting_context_and_gap_readiness` row. A readiness failure remains a Phase 5b finding and must be resolved in a Phase 5b self-loop or halted for operator action.
The release recommendation must enumerate all `[ANALOG-GATE]` items that remain blocking before ship.
When a knowledge pack is active, analog-gate evidence and release recommendation bullets must cite the concrete `analog:<source_issue>` row ids from `coverage_ledger_<feature-id>.json`.

### `checkpoint_delta_<feature-id>.md`

- `## Blocking Checkpoint Resolution`
- `## Advisory Checkpoint Resolution`
- `## Final Disposition`

## Required Final Step — output_file

After writing all context artifacts (`checkpoint_audit_<feature-id>.md`,
`checkpoint_delta_<feature-id>.md`, and the updated draft), write a brief completion summary to
the `output_file` path specified in your task arguments. This is the signal the orchestrator reads
to confirm subagent completion.

**Without this file the orchestrator will re-spawn you on every resume cycle.**

Minimum content:
```
## Review Complete
- checkpoint_audit: context/checkpoint_audit_<feature-id>.md
- checkpoint_delta: context/checkpoint_delta_<feature-id>.md
- draft: drafts/qa_plan_phase5b_r<round>.md
- Disposition: accept   (or: return phase5b)
```
