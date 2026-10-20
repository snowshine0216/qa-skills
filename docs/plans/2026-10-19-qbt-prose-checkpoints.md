# Make every browser-test checkpoint understandable

Status: approved scope for implementation. The user subsequently requested implementation, Ship and merge to main. This document retains the originating design and historical example-edit evidence; current implementation and exact verification are recorded in the release handoff.

## Outcome

Every checkpoint in a generated browser test plan should tell a tester what to do and what observable result proves success. Replace hash-prefixed and dimension-only checklist entries with complete prose. Keep stable machine identities in JSON metadata so execution, evidence, and coverage accounting remain reliable.

This applies to every checkpoint, not just the first shard or iteration checks. Cover acceptance checks, iteration checks, secondary parity checks, assembled plans, executor instructions, and checkpoint descriptions in reports. Actual product object names remain when they help the tester find the right object.

## Evidence and cause

Inspected run:

`/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9416/runs/20261019T024433Z-9127c8be`

| Artifact | Hash-prefixed checkpoints |
| --- | ---: |
| `test_progress/shards/library-01.md` | 65 |
| `test_progress/shards/library-02.md` | 52 |
| `test_progress/shards/library-03.md` | 29 |
| Total | 146 |

The coverage manifest declares contract version 2, manifest schema 2, 44 execution units, and 146 checks: 72 iteration checks and 74 acceptance checks. Iteration lines give a dimension/value and fixture, but omit the action and oracle. Acceptance lines already contain action/expected text, yet still lead with a 64-character SHA-256 identifier. These identifiers are hashes rather than GUIDs; the readability problem is the same.

The problem is generated deliberately:

- `skills/qa-browser-test/scripts/lib/test-plan/progressScaffold.mjs` formats checks as a backtick-quoted `check_id`, followed by either `dimension = value` or `action → expected`.
- `test-plan/shardContext.mjs` and the planner agent forbid changing any Checks line; improving the prompt alone cannot fix the output.
- `progress-tracking/parseTestProgress.mjs` and `progressMdWriter.mjs` parse and update checks using the visible identifier. Deleting it from Markdown today would break tracking.
- ADRs 0024 and 0027 require manifest authority, journal-derived status, canonical sharded storage, and readable legacy runs. Preserve those contracts.

## What the tester should read

Current checkpoint shape:

```text
- [ ] <64-character hash> report-type = normal report (fixture: RPT_FilterShortcut__x01)
```

Proposed checkpoints for the first scenario, based on its existing instructions:

```markdown
**Checks:**
- [ ] In the normal-report branch of RPT_FilterShortcut__x01, edit the shared filter qualification, choose Save, and reopen both reports. Verify both reports still link to FLT_SourceA and show its saved qualification.
- [ ] Restore the filter baseline and repeat the edit, Save, and reopen flow in the subset-report branch. Verify both reports still link to FLT_SourceA and show its saved qualification.
- [ ] Use direct Save after editing the shared filter. Reopen FLT_SourceA and both reports, and verify the saved qualification appears in all three places without a temporary editor-only filter remaining.
```

These remain three existing checks, with three existing identities. They do not create new coverage or require a Cartesian product of report types and save commands. Shared execution may support multiple checks when its evidence proves each assertion separately.

Writing rules:

1. Start with an action and name the relevant product state, variation, or object.
2. State the visible result that determines pass or fail. “Verify it works,” “test normal report,” and a dimension/value label are insufficient.
3. Keep each checkpoint independently understandable within its scenario. Put navigation and common preparation in Setup; include enough action context in Checks to understand what is being proved.
4. Explain every declared value in product language. Keep exact fixture names and UI labels when needed; move internal IDs, source pointers, and coverage bookkeeping to metadata.
5. Preserve the source meaning, negative expectations, exclusions, and prerequisites. Do not invent expected behavior or replace a concrete oracle with the scenario title.
6. Cover all check kinds, including legacy null-dimension parity cases. Never display `null = null` as an executable instruction.
7. If the source does not establish an action or observable result, identify the missing information and block that checkpoint's readiness. Do not fill it with generic prose.

## Proposed contract

### Prose in Markdown; stable identities in metadata

New-format Markdown check lines contain only checkbox status and prose. Do not move hashes into hidden Markdown comments: users also read the raw files, and asked for all-prose checkpoints.

Add a versioned presentation artifact under the canonical `test_progress/` repository, proposed name `checkpoints.json`. Its entries bind the existing `check_id` to `unit_id`, exact approved checkpoint text, and source references. Bind the artifact to the coverage manifest's content hash and source-plan digest. Record its own digest and explicit presentation-format version in the progress repository metadata and frozen review snapshot.

The coverage manifest remains authoritative for membership, fixture binding, coverage depth, required/conditional status, dependencies, and check count. The presentation artifact supplies descriptions, not new coverage. Existing check IDs and manifest hashes must not be regenerated merely to change wording.

Use explicit presentation context when parsing a new-format document. Resolve each line within its execution unit against the exact frozen prose-to-ID binding; do not match by list position, approximate text, a shortened hash, or “first N checks.” Identical prose in different units is legal; ambiguous prose within a unit must be rejected and rewritten to describe the distinguishing case. Unknown, missing, duplicated, or tampered checkpoint lines fail validation rather than disappearing from coverage. Preserve manifest ordering as a separate validation rule; order is never the source of identity.

Runtime updates accept the existing check ID, resolve its approved description, and change only that line's checkbox within its unit. Check journals and result JSON retain their existing IDs. Reports use the approved description for human-readable checkpoint text and retain identity in structured evidence.

### Authoring and ownership

Give the planner bounded source steps, resolved Common Setup, fixture bindings, and the exact check set for its shard. Have it author a staged description entry for each supplied check identity. Validate membership and source references mechanically; have the reviewer assess actionability and semantic fidelity against the source steps. Simple text heuristics cannot prove an oracle is correct.

After review, freeze the descriptions and render Checks mechanically from the presentation artifact. The planner may revise staged descriptions during planning, but execution may only change status. Setup remains planner-authored. Update the existing “manifest owns check text” rule narrowly: manifest owns check semantics and identity; reviewed presentation owns immutable wording. Record this clarification in the owning contracts and ADR follow-up without weakening manifest authority.

Promote descriptions, rendered shards, index digests, and freeze references as one coherent repository update. A failed or interrupted promotion must leave either the old valid generation or the new valid generation, never mixed metadata and Markdown. Changed prose after freeze requires re-review and a new snapshot.

### Compatibility and reuse

- Existing v1 documents and old v2 hash-prefixed plans remain readable and resumable through their current parser. Select the new presentation format explicitly; never infer it from a coincidental sentence or use a missing sidecar as permission to drop checks.
- New v2 plans use prose by default. Audit v3's direct manifest-to-task projection separately: it bypasses v2 progress shards, so supply the same readable action/oracle descriptions wherever v3 presents checkpoints. Do not force v3 to create a v2 progress store.
- Include presentation format, generator contract version, and presentation digest in applicable reuse/freeze checks. Copy the presentation artifact with its shards; an old cache must not silently restore hash-only checkpoints into a new-format plan.
- Bind cross-run PASS carry-forward to presentation compatibility as well as the existing identity/fixture/environment/build checks. Changed descriptions require review of semantic equivalence; a matching old check ID alone must not carry a PASS across changed test meaning. Preserve historical journal records rather than rewriting them to fit a new description.
- Preserve current sharding and prompt size ceilings. Measure the full prose before partitioning, retain bounded shard context, and reject an oversized atomic unit explicitly. Do not truncate assertions or increase limits to hide the expansion.

## Delivery slices and dependencies

Use separate owned temporary checkouts for implementation; preserve current unrelated work. Each slice starts with failing tests and returns its executed RED/GREEN evidence. The accepted execution contract and T1/T2/T3 backlog refine this scope into implementation-ready sequential tickets.

| Slice | Work | Depends on | Acceptance boundary |
| --- | --- | --- | --- |
| 1. Define presentation and identity resolution | Versioned metadata, source bindings, pure resolver, legacy/new format routing, ambiguity and integrity validation | None | Every original check resolves exactly once; unsupported/missing metadata fails explicitly; legacy round-trip passes |
| 2. Author and render readable checkpoints | Planner/reviewer contracts, staged prose entries, deterministic rendering, semantic review, bounded context and partitioning | 1 | All check kinds have grounded action/result prose; no checkpoint hash appears even in raw Markdown |
| 3. Integrate execution and persistence | Parser, ID-targeted status writer, journals, actor edit policy, atomic promotion, freeze/snapshot, reuse, task projection and reports | 1, 2 | Existing IDs drive exact status updates; frozen text cannot drift; all consumers accept the new format |
| 4. Replay and repair the example run | Non-destructive conversion preview for all three BCIN-9416 shards, complete semantic review, explicit controlled migration path | 3 | 146 prose checks map to the same original 146 identities and preserve statuses, evidence, and accounting |

Likely implementation homes (confirm against the implementation base):

- New focused presentation modules: `scripts/lib/test-plan/`, with mirrored `scripts/test/test-plan/` tests.
- Scaffold and planner context: `progressScaffold.mjs`, `shardContext.mjs`, `testPlanBuilder.mjs`, and v2/v3 dispatch paths.
- Parser, status writer, reconciliation, edit policy, storage, snapshots: `scripts/lib/progress-tracking/`.
- Coverage validation and execution consumers: `scripts/lib/coverage-contract/`, `scenario-execution/`, `unit-commit/`, and `run-reporting/`.
- Review and reuse: `scripts/lib/review/` and `test-plan/planReuse*.mjs`.
- Instructions: skill/reference contracts and the active planner/reviewer/executor agent definitions, including their maintained runtime mirrors.

The consumer audit specifically includes `templates/test_progress.md`, `coverage-contract/coverageValidator.mjs`, `progress-tracking/progressStore.mjs`, `scenario-execution/scenarioRunner.mjs`, and `run-reporting/verificationEvidence.mjs`. Executor tools still receive internal IDs through structured bindings; their readable checklist remains prose. Do not remove the IDs required by journal commands.

## Verification and acceptance evidence

| Claim | Required proof |
| --- | --- |
| All checkpoints are prose | Inspect raw and rendered Markdown across every shard, assembled plan, and human-facing execution/report projection; no hash-prefixed checklist or dimension-only substitute |
| Checkpoints explain the test | Review every BCIN-9416 checkpoint against source action, expected result, declared value, and fixture; retain before/after descriptions and source references |
| No coverage is lost or invented | Exact original/new ID-set comparison, per-unit and required/conditional counts, unchanged manifest identity/hash, no new cross-product |
| Status updates remain exact | Tests for pass/fail/blocked/pending, identical prose in different units, reordered lines, prefix-like text, and one result updating only its bound checkbox |
| Ambiguity cannot hide coverage | Missing, duplicate, unknown, blank, tampered, and same-unit ambiguous text fail closed; old and new syntax cannot be mixed silently |
| Ownership and integrity hold | Planner/runtime edit tests, frozen-text tampering, mismatched manifest/source digests, interrupted promotion, stale snapshot, and missing-sidecar tests |
| Resume and reuse work | Legacy v1/v2 round-trips, new-format resume, copied sidecar, cache invalidation across presentation versions, and v3 projection regression |
| Prose stays bounded | Large realistic shard test exercises partition and prompt ceilings without truncating descriptions |

Run focused tests for each slice, then the affected QBT suite and size/layout ratchet. Before committing implementation, run `npm test`; record exact failures and baseline comparisons rather than claiming a nonclean suite passed. Complete independent Standards and Spec reviews at the integrated candidate. Planning-only work does not require executing browser feature tests; this change does require real parser/store/dispatch replay, not only prompt snapshots.

## Existing-run repair and rollback

First generate a conversion preview for this exact run under a new sibling run directory below the primary checkout's `output/qa-browser-test/BCIN-9416/runs/`. Leave the original run and its immutable `derived/` snapshots intact. Preserve the source manifest, journals, result evidence, and all existing statuses; record a conversion receipt linking original and new presentation generations.

Test fixtures and tracked before/after evidence must be sanitized and limited to the relevant source steps, manifest fields, checkpoint text, and status data. Do not copy environment files or credential-bearing Setup lines into tracked examples.

Apply any in-place conversion only through an explicit migration operation after detecting run state, checking supported format, acquiring the existing repository write authority, and confirming no active executor owns the run. Conversion changes plan presentation and review state, never rewrites historical test outcomes or grants pass credit. If live execution is active, defer that mutation and keep the readable preview available.

Rollback restores the previous whole presentation generation and its metadata/snapshot pointers. Preserve journals and new evidence; never roll back test execution history as part of reverting prose. Historical runs elsewhere remain readable and are not bulk-rewritten by default.

## Scope and current state

The requested scope is readable checkpoints for all generated browser test plans, with BCIN-9416 as the acceptance replay. It does not redesign source QA coverage, rename real test objects, or change check counts. Broader QPO or WDIO prose improvements are separate work unless the consumer audit finds this generator directly controls those outputs.

The current checkout already contains unrelated QBT progress-store/context changes and QPO evidence edits. Treat them as protected existing work; select the implementation base and integration ownership before assigning code.

This originating plan records the inspected defect, target output, compatibility design, implementation slices and acceptance evidence. Statements about unchanged runtime code below describe the initial document-only revision.

## Requested example-shard revision

On 2026-10-19 the user explicitly requested updates to all three example shards. All 146 checkpoint descriptions were rewritten as action/result prose, and 40 hash references in Setup became readable case labels. Original files and the full ID-to-prose mapping are preserved under the run's `work/checkpoint-prose-20261019T064111Z/`. The existing task state, coverage manifest, fixture decisions, and historical derived snapshots remain unchanged.

This is a document-only edit, not completion of the compatibility slices above. The current parser recognizes zero prose-only Checks rows. Before the edit, the local canonical validator already reported `PROGRESS_HEADER_MISMATCH`. The run handoff records that execution must not resume on the new files with the old runner, and gives the exact original-file restoration path. Existing fixture preparation blockers remain in place.

## Later live-run edits

A read on2026-10-20 found subsequent edits to the first live shard: ten scenarios are marked skipped, corresponding Checks rows are absent, and scenarios03–09 include Design-mode and Save-target requirements. The live execution scope still selects all44 original units. Preserve these later edits; the original146-check acceptance replay must be isolated and cannot authorize overwriting the current live plan. Migration must report source/scope/instruction drift until reconciled through supported contracts. The source-grounded descriptions and unchanged original IDs remain the historical replay target. Fixture-preparation blockers remain separate execution-readiness constraints.
