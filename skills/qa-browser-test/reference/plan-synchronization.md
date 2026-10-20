# Preparation-only plan synchronization

For frozen prose Checks and description review failures, use the staged authoring path in
[checkpoint presentation](checkpoint-presentation.md). Source amendments invalidate description
binding and require new descriptions, semantic review and approval; sync never silently drops
a prose sidecar or converts its rows to legacy IDs.

After hand-editing a canonical coverage-v2 plan, run:

```bash
bash skills/qa-browser-test/scripts/run.sh sync-plan <absolute-runDir> --dry-run
bash skills/qa-browser-test/scripts/run.sh sync-plan <absolute-runDir>
```

Both forms validate a temporary candidate through the fragment, parser, scaffold parity,
fixture and coverage gates. Dry-run writes nothing under the named run. The command
returns JSON containing status, diagnostic codes, paths, hashes and counts. `valid` means
preparation validity; it grants no review PASS, user approval, authentication or execution.
The command enters before ordinary pipeline initialization and dispatches no agents.

Synchronization supports canonical coverage-v2 runs whose object creation and execution
have not started. Legacy/coexisting progress layouts, v3, unknown structural files,
executed/in-flight runs, conflicting anchors, ambiguous footers, fenced/unknown unit
headings, and changed or ID-less acceptance without explicit adoption are blockers.
Diagnostic output never includes authored lines, passwords or the runtime `planAccess`.

## Mechanical repairs

Missing `<!-- unit: <exact-id> -->` anchors are inserted immediately before the matching
outside-fence H3, only when descriptor and coverage identity/order agree exactly.
Every existing Markdown byte survives. Headers and descriptors are never reformatted.
Ordinary strict reads retain their existing validation rules.

Only regular, nonsymlink `test-plan-shard-<declared-shard-id>.usage.json` sidecars with
valid usage data are recognized in `test_progress/shards/`. Apply archives their original
bytes under `archive/sync-plan/<operation-id>/test_progress/shards/` before removing
them from the consumable layout. Unknown files require operator correction.

## Explicit semantic adoption

Use `--adopt <packet.json>` for an approved source/check/fixture/scope change. Schema 1:

```json
{
  "schema_version": 1,
  "previous_manifest_hash": "<current coverage content_hash>",
  "input_hashes": { "context/qa_plan_input.md": "<sha256>", "coverage_execution_manifest.json": "<sha256>", "test_progress/shards/library-01.md": "<sha256>" },
  "source_plan": { "path": "adopted-source.md", "sha256": "<sha256>" },
  "objects": { "path": "adopted-objects.json", "sha256": "<sha256>" },
  "excluded_units": [{ "unit_id": "scenario-01--Library-Report--authoring", "shard_file": "library-01.md", "evidence_sha256": "<sha256>" }],
  "check_bindings": [{ "unit_id": "scenario-01--Library-Report--authoring", "shard_file": "library-01.md", "authored_line_sha256": "<sha256>", "check_id": "<new manifest check ID>" }]
}
```

`source_plan` is required; `objects`, `excluded_units` and `check_bindings` are optional.
External input paths resolve relative to the packet. `input_hashes` uses run-relative
paths and must bind every existing file the operation changes or archives, including
affected task/scope/review/control files and object shards/metadata. Extra entries must
also match current captured inputs. File hashes bind raw bytes. Authored-line and
exclusion evidence hashes bind the exact UTF-8 line without its line terminator.

Each binding must uniquely name a check that the newly built manifest owns in that
unit and match the exact authored Checks line. Sync changes only check ID metadata;
it preserves action/oracle/fixture text. The resulting complete shard must still match
the generated contract/scaffold. Arbitrary prose incompatible with that projection
remains unsupported and is reported by safe unit/file/line/hash/violation diagnostics.
IDs are never inferred from similar acceptance text.

Exclusions bind exact authored exclusion lines within their declared units. All units
and checks remain in coverage; the selected complement becomes the execution scope.
Absent exclusions retain existing scope/exclusions. Adopted objects use the locked
canonical objects repository; legacy objects require explicit migration first.
Adoption never marks a previously unready fixture created.

## Required Library pool

For an existing mandatory-pool header without a recorded marker, explicitly add
`--require-library-pool` (or use the explicit runtime policy opt-in until upgrade):

```bash
bash skills/qa-browser-test/scripts/run.sh sync-plan <absolute-runDir> --dry-run --require-library-pool
```

Apply stamps `library_execution_policy: required-five-ai-admin-v1` in the credential-free
environment JSON. Dry-run performs the same checks without stamping. The shared
configuration loader merges runtime values and validates exactly five lane accounts:
`QA_LANE_k_USER=ai-admin-k` and a nonempty `QA_LANE_k_PASS`, for k=1..5.
`QA_BROWSER_LANES` must be 5; serial overrides block preparation. This performs no login.

The environment is part of frozen coverage identity. Sync rebuilds with the existing
schema-specific manifest builder and requires every field except `env_build_identity`
and `content_hash` to remain equal. Contract drift blocks before publication. Scope
adopts the new digest; unchanged header/descriptor/shard projections retain exact bytes.

Required execution subsequently authenticates all five accounts before any scenario
launch, including singleton/partial batches, while retaining active reserved sessions.
Inventory users, default credentials and serial fallback cannot substitute for this
pool. V1/v2 source-scenario ordinal determines lane; v3 uses frozen campaign order.
Dependencies and shared-fixture mutexes still limit concurrency. Restricted-role
branches retain their separately declared accounts; unavailable roles/capabilities or
per-user fixture visibility block setup, without substituting an administrator or
reporting a product failure. Mixed surfaces drain one surface partition before switching,
prioritize eligible Library work when idle, and retain nonLibrary slots/sessions; all-five
validation/authentication still gates the run. Historical runs without this policy keep
legacy semantics.

## Publication, reviews and recovery

Apply stages and validates before acquiring the commit lock. Under the lock it rechecks
captured file/directory hashes and adoption inputs, archives originals, writes
`sync_plan_recovery.json`, then publishes through repository boundaries. A changed
plan produces a hash-named snapshot through `materializeProgressSnapshot`; existing
historical snapshots remain. Repeating an unchanged successful sync is a no-op.

Review fingerprints come from the existing target request builders. Matching canonical
and staged reviews survive byte-for-byte. Stale results and affected control artifacts
are archived; only a stale aggregate resets review. Stale or digest-less approvals and
their control artifacts are archived, the stale approved digest is cleared, and approval
resets through `resetStage`. Validated `test_plan` stays completed; unrelated stages survive.

An interrupted publication retains its journal and blocks normal reads, pipeline
resume/mutation and launch/authentication effects with `SYNC_RECOVERY_REQUIRED`.
Recovery is an explicit operator action: inspect the matching archive `journal.json`,
restore archived originals (including the whole original progress/object directories),
remove newly created replacement paths absent from `input_hashes`, and verify every
original file/directory hash before removing the recovery marker. Preserve the journal
and immutable snapshots as evidence. Sync does not guess a recovery winner or clear
the marker automatically. Resume only after a fresh successful dry-run and normal
review/approval gates.
