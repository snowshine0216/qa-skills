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

The entire canonical human Markdown must be free of known manifest checkpoint IDs,
including Setup, Notes and comments. Prose store validation and planner promotion reject
them with `CHECKPOINT_HUMAN_ID_FORBIDDEN`. Refer to the grounded action/result description
and its unit when naming another case. Unrelated product identifiers retain their exact
values. Tool-command identities belong in structured dispatch bindings outside human plan
Markdown; the manifest, presentation sidecar and journals continue to use full check IDs.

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

## Explicit presentation migration

Run the dedicated entrypoint; legacy layout migration remains a separate operation:

```sh
node skills/qa-browser-test/scripts/migrate-checkpoint-presentation.mjs preview <run-dir> --presentation <runtime-draft.json> --review-artifact <review-input.json> --output <new-sibling-run-dir>
node skills/qa-browser-test/scripts/migrate-checkpoint-presentation.mjs apply <run-dir> --candidate <sibling-run-dir>/checkpoint-migration.json
node skills/qa-browser-test/scripts/migrate-checkpoint-presentation.mjs recover <run-dir>
```

Preview never writes the source. Source, destination and input paths reject symlink
traversal; an occupied sibling is never overwritten. A required display configuration can
be selected with `--config-root <primary-checkout>` on preview/recover. Missing display
inputs yield `CHECKPOINT_MIGRATION_DISPLAY_CONTEXT_REQUIRED`; they do not authorize a
header/setup rewrite. The only mechanical header change is the prose-format marker.

`--review-artifact` accepts exactly the recorded-review conversion route
`qa-browser-checkpoint-review-conversion-input/v1`:

```json
{
  "schema": "qa-browser-checkpoint-review-conversion-input/v1",
  "review_manifest": {"file": "semantic-review-manifest.json", "sha256": "<file digest>"},
  "source_draft": {"file": "checkpoint-presentation.source-draft.json", "sha256": "<file digest>"},
  "primary_reviews": ["shard.semantic-review.json"],
  "correction_reviews": ["independent-corrections.json"]
}
```

Files resolve relative to this input, with no traversal. The manifest schema is
`qbt-checkpoint-semantic-review-manifest/v1`; the source draft is
`qbt-reviewed-checkpoint-source-draft/v1` with `runtime_supported:false`. Evidence files use
`qbt-checkpoint-semantic-review-draft/v1`, exact source/manifest bindings, per-ID text/refs,
`grounded` or `needs_change` dispositions and recorded reasons. Primary reviews must cover
every check exactly once. Each `needs_change` entry requires one independently recorded
`grounded` confirmation; confirmations cannot replace an already-grounded primary entry.
All evidence file hashes, counts, final wording and refs are verified. Generic PASS JSON,
unsupported revision mappings and unbound prose are rejected with `CHECKPOINT_REVIEW_REQUIRED`.

The historical description digest hashes `JSON.stringify(sourceDraft.entries)` in its
recorded order. The converter independently orders by manifest, validates with the runtime
presentation validator, and binds the canonical full-document digest. Its typed conversion
receipt certifies the recorded dispositions' bindings; it grants neither a new reviewer
verdict, user approval nor execution credit. Fixture blockers retain their recorded
classifications and remain separate execution-readiness gates.

For an isolated historical replay, add `--historical-originals <originals.json>`. This
catalog binds the exact source run and each historical shard's filename, byte count and
SHA-256 under its sibling `originals/` directory. Historical identities/statuses are
reported separately from live rows and byte digests; a historical preview is always
`apply_ready:false`. It cannot overwrite later exclusions, scope or unreviewed instructions.

Migration replaces human checkpoint references with the exact reviewed description and
unit label, preserving surrounding actions, fixture names and conditions. It does not
rewrite JSON identities or machine commands. A command binding embedded in human Markdown
requires separate structured placement and fails with `CHECKPOINT_HUMAN_COMMAND_BINDING_REQUIRED`.
The complete staged tree and raw human Markdown are validated, including unchanged size
ceilings, original check membership/statuses and source/history evidence fingerprints.

Apply revalidates source, live generation, candidate, semantic evidence and history under
the existing commit lock and active-owner/dispatch/authentication fences. Whole-generation
publication retains the old tree and immutable snapshots, resets current review/approval,
and leaves execution blocked. Recovery verifies input-byte fences before completing or
restoring a generation; repeated recovery is harmless and a restored old generation can
retry with a fresh retained archive. A changed input yields a typed stale rejection.
Neither apply nor recover launches a browser, resumes execution or grants PASS.
