# Checkpoint descriptions and identity

## New v2 authoring

A fresh coverage-contract v2 run defaults to `prose-v1`, including before cache selection.
It rejects legacy source reuse and falls through to JSON authoring; a valid reviewed prose
source may reuse its actual presentation digest when every existing fingerprint fence matches. The frozen coverage manifest
still owns every unit/check ID, fixture, required/conditional distinction and dependency.
Before canonical progress initialization, `qa-test-planner` receives bounded whole-unit
source/check packets and writes JSON description drafts to the exact staged output path.
The existing orchestrator dispatches the spawn manifest and resumes the stage; scripts
never call a model service. Description requests have `output_format: json`; the ordinary
Setup wave has `output_format: markdown`.

Draft schema: `qa-browser-checkpoint-description-draft/v1`, with exactly
`schema`, `coverage_manifest_content_hash`, `source_plan_sha256`, `entries`. Each entry has
`unit_id`, `check_id`, one-line `text`, and `source_refs: [{scenario_id, step_index}]`.
Indices are zero-based in the original Common Setup-resolved scenario steps. Security
projection may omit authentication steps from the packet; retained indices stay unchanged.
Never put credentials, environment copies, statuses, usage blocks or identity comments in
description JSON. Each check needs an expected-bearing source reference. Acceptance refs
must match its manifest action/expected pair; iteration/parity wording must retain the exact
value/fixture and observable source oracle. Null dimensions never become `null = null` prose.

The structural gate rejects missing/extra/reordered/duplicate IDs, ambiguous same-unit text,
stale source/manifest digests and invalid refs. It does not certify meaning. A real reviewer
judges every acceptance, iteration, parity, conditional and negative check for
`checkpoint_actionability` and `checkpoint_semantic_fidelity` within the existing
`step_specificity` and `iteration_execution_quality` scores.

Valid digest-bound packet drafts survive partial resume. Missing/invalid outputs consume
at most three packet-specific attempts, independently of Setup attempts. Packets bind source,
manifest, ordered owned IDs and typed rewrite identity. An atomic unit over the 64 KiB
prompt limit fails; no source/oracle truncation or larger policy is permitted. Description
JSON is also capped at 64 KiB. Complete prose determines final partition: 40 units/shard,
24 KiB target, 32 KiB atomic unit ceiling; staged Markdown remains capped at 64 KiB.

## Frozen presentation and runtime

Canonical `test_progress/manifest.json` explicitly selects `prose-v1` and binds
`checkpoints.json` by SHA-256 of canonical lean JSON (including LF). The sidecar schema is
`qa-browser-checkpoint-presentation/v1`; it binds the unchanged manifest content hash and
exact source-plan digest. Markdown includes `<!-- checkpoint_presentation_format: prose-v1 -->`.
Rows are exactly `- [<glyph>] <description>` with no check hash, hidden ID or legend.
Unit anchors remain stable. The repository resolves exact unit+text to the manifest check ID;
order is validated after resolution and never assigns identity. Same text across units is
legal; duplicate text within one unit is ambiguous.

Setup planners edit only Setup/Notes in a staged shard. Canonical Checks wording is frozen;
runtime can change only glyphs through the ID-targeted repository API. Parsers, snapshots,
review, approval and execution need validated presentation+manifest context. A standalone
prose snapshot without that context fails closed. Executor tool bindings retain IDs and
mark-check commands separately from human checklist labels. Current wording never supplies
provenance to an old verdict: T1's admitted-attempt authority and current credit rules apply.

## Review-driven description repair

A prose shard finding about wording includes `rewrite_target: "description"` and exact
owned `check_ids`, alongside its normal rubric/message/shard/unit fields. Setup-only findings
keep their historical shape. Description FAIL becomes a durable typed
`review_rewrite_requested` event with original origin/round, owned checks and base
presentation digest; an absent target on historical events means Setup. The description
request hash is distinct from the established five-field Setup request hash. A Setup edit
cannot satisfy a description failure. Source/manifest/presentation drift makes old requests
stale; unchanged description drafts consume the bounded retry budget.

A complete rewrite preserves each unit's Setup, Notes, status and check glyphs by identity,
rerenders Checks and repartitions the whole generation. A digest-bound
`checkpoint_description_settled` event freezes the candidate, packet/output digests and base.
Only the fully settled owned authoring wave may release test_plan to pending under the commit
lock. This is a phase handoff, never a completed-plan claim. Foreign/unsettled owners remain
blocked. Publication then runs outside that lock through the strict generation publisher.
It invalidates review/approval pointers; the stage reloads persisted task state before any
subsequent save. Review and user approval must run again, including source-ref-only changes.

A restart after release retries the exact frozen candidate, ignoring late obsolete drafts.
If the generation publisher left `checkpoint_generation_recovery.json`, use its existing
explicit recovery boundary before ordinary state reads/resume. Recovery validates a complete
old/new tree and finishes pointer invalidation; journals/results/evidence remain untouched.

## Compatibility and migration

Existing stores select their own format. A descriptor without a presentation remains
`legacy-id-v1`, indefinitely readable/resumable with its historical ID-bearing rows.
Defaults never silently convert an existing run. V1 remains historical. V3 remains a direct
manifest projection: descriptions derive from its action and oracle without a v2 store or
sidecar. Migration of an already-executed run is a separate controlled preview/apply/recover
operation requiring exact source/identity/evidence preservation, semantic review and the
publisher's no-active-owner fence. New authoring does not authorize migration or execution.
