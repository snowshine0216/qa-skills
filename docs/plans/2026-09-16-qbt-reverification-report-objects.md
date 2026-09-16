# Plan: reverification_report.md — exact test objects per dossier, unredacted env

**Status:** S1 approved for implementation. Index: `docs/plans/2026-09-16-qbt-reverification-report-objects.work-items.json` (`check-readiness.mjs`: `ready: true`, 0 structural issues, 2026-09-16). Cold-implementer and cross-stage reviews run 2026-09-16 in the continue session; dispositions below. Operator authorization: continue from `docs/handoffs/2026-09-16-qbt-reverification-report-objects.md`. Handoff: `docs/handoffs/2026-09-16-qbt-reverification-report-objects.md`.

## Review dispositions (2026-09-16 continue session)

- **CI-1 (cold-implementer, S1.1, resolved).** Candidate run `20260914T121556Z-409eed87` is `coverage_contract_version: 2` with sharded `test_progress/` (no monolith). Units have `**Fixture:** RPT_…` and no `**Uses:**` block; `parseTestProgress` therefore yields `uses: []` and `fixture: 'RPT_…'`. `runReproReport` takes the v2 `readProgress` branch (`isV3Run` is false), so wiring `uses` only inside `buildV3ParsedScenarios` would leave the candidate sidecar empty and fail S5.1. Authority: R1 + S5.1 expected sidecar on this run. **Amendment:** `fixtureNamesForUnit` is the resolver; `buildV3ParsedScenarios` sets `uses` from it (v3); the v2 `parsedById` construction overlays `uses` from it when `parsed.uses` is empty. Execution-unit identity is `unit.unit_id ?? unit.id` (candidate units use `id`).
- **CI-2 (cold-implementer, S1.1, resolved).** Plan RED fixture wrote `execution_units[].id`; frozen v3 tests use `unit_id`. **Amendment:** tests use `unit_id` for v3 fixtures and `id` for a v2 overlay fixture. Existing test `leaves expected and uses ABSENT` must keep `expected` absent and assert `uses` equals `[]` on `V3_MANIFEST_MINIMAL` (no `checks[].fixture_name`, no `fixture_groups`).
- **CI-3 (cold-implementer, S1.2, resolved).** `resolveUses` copies a closed key set (`name`, `object_type`, `target_location`, `object_id`, component view). Enriching the manifest does not automatically appear on sidecar `uses[]`. Authority: S1.2 expectedBehavior / R1. **Amendment:** S1.2 extends that object literal to pass through `open_url`, `folder_path`, `source_oid`, `project_id`, `role`, `identity_source` (line-neutral).
- **CS-1 (cross-stage, S1.1, resolved).** Candidate `fixture_groups[]` repeats `(Library-Report, consumption)` once per fixture (~29 groups). A naive "all groups matching surface+mode" fallback would dump every consumption fixture onto every consumption dossier and violate R1. **Amendment:** groups fallback only when the matching `(surface, mode)` set yields a **single** fixture name; otherwise `[]`. Primary path (`checks[].fixture_name` for `check.unit_id === unitId`) is what the candidate run needs.
- **CS-3 (cross-stage, S1.1, resolved).** `buildV3Manifest` / `makeV3RunDirFixture` emit `checks[]` with `fixture_name` and no `unit_id`. Join (1) alone would leave real v3 sidecars empty. **Amendment:** join (2) is `check_id ∈ unit.check_ids`. The v3 integration test that currently asserts `failEntry.uses` `[]` must then expect `['FIX_A']` (campaign fixture). `V3_MANIFEST_MINIMAL` checks have no `fixture_name`, so that unit still gets `[]`.

**Requested by:** operator, 2026-09-16, against
`output/qa-browser-test/BCIN-9446/runs/20260914T121556Z-409eed87/reverification_report.md`
(the "candidate" report). Base revision `65c2ac8c5` plus `f377612f8` (instance_state digest).

Parent stays orchestrator. Each stage is one `implementer` slice (TDD, RED before GREEN). On Grok the child inherits this session's model and thinking effort. Modules < 200 lines; functions < 50; pure core, I/O at the edge; no shared mutable state. New files go under `skills/qa-browser-test/scripts/lib/run-reporting/` with tests mirrored in `skills/qa-browser-test/scripts/test/run-reporting/`.

## Requirements (authority: operator request)

| ID | Requirement |
|---|---|
| R1 | Every fail/blocked dossier lists **all of its own test objects** (title to search, object id, folder, open URL, role) under **Setup / Preconditions**. The reader never has to scroll to a top table. |
| R2 | Header and every dossier `Env:` line show the **live Library URL, user, and password verbatim**. `reverification_data.json` and `reverification_report.md` carry **no** `[REDACTED_HOST]` / `[REDACTED]` / `[REDACTED_IP]` tokens. |
| R3 | The run-level objects table (Scn · Role · Title · Object id · Open) is **generated from structured data**, never hand-assembled from `.staging/` scratch. Save As copies and Overwrite targets appear with a **provenance** label. |
| R4 | Every other persisted artifact keeps today's redaction (defect stores, `check_journal.json`, stale reports, GitHub/Jira filings). `lib/redaction.mjs` is not changed. |
| R5 | Ratchet and quality gates hold: `reproReportBuilder.mjs` must not grow past 337 lines, `runReproReport` past 66; new modules ≤ 200 lines. |

## What is actually wrong (verified on the candidate run, not inferred)

1. **`uses` is `[]` on all 25 dossiers.** `buildV3ParsedScenarios` (`reproReportBuilder.mjs:186-203`) omits `uses` for coverage-contract v3 runs on the stated grounds that v3 has "no equivalent". It does: `coverage_execution_manifest.json` `checks[]` carries `fixture_name` keyed by `unit_id` (58 checks, every unit has ≥ 1), and `fixture_groups[]` maps `(surface, mode)` → `fixture`. The reporter agent therefore wrote the "Reports actually used" table by hand from `.staging/fixture-oids.json`.
2. **The objects manifest has no oids.** `objects_to_create/shards/strategy_objects-0{1,2}.json` entries carry `name`, `object_type`, `target_location` (`/Shared Reports/BCIN-9446/`), `when_to_use`, `result_path`, but **no** `object_id`/`open_url`. Those live only in `objects/<name>/result.json` (`object_id`, `open_url`, `folder_path`, `source_oid`). `resolveUses` (`reproReportBuilder.mjs:70-85`) reads `so.object_id` → `undefined` even when a name resolves.
3. **Save As copies / Overwrite targets have no structured record in this run.** `S38_AddRF_USA_20260915T0112` → `A7825FC4…` exists only as free text in `observations[]`, `verification[].observed`, and an executor-chosen `check_journal.json` `evidence.observed.copyOid`. 0 of 58 `result.json` files carry `instance_state` — the contract requiring `instance_state.savedOid` landed in `f377612f8` on 2026-09-16, after this run executed.
4. **Redaction is whole-sidecar.** `buildSidecar` (`reproReportBuilder.mjs:171-172`) returns `redactEvidenceObject(sidecar)`; `lib/redaction.mjs:25` rewrites `*.labs.microstrategy.com`. `envSummary` (`reproReportBuilder.mjs:264-270`) carries `{url, user}` only; the password is never read although `envs.library.users.default.pass_env` = `QA_LIBRARY_DEFAULT_PASS` names it, and `lib/env.mjs` `mergeConfig(process.env, loadDotenv())` resolves it in both the pipeline path and the `--repro-report` backfill path.
5. **Template and agent say nothing about companion objects.** `templates/reverification_report.md` and `.claude/agents/qa-repro-reporter.agent.md` render one `Object under test` line from `uses` and no source/copy/target, project id, or open URL.

Ratchet facts (`test-support/qbt-ratchet/baseline.json`): `reproReportBuilder.mjs` is an oversized module at **337** lines; `runReproReport` an oversized function at **66** lines; the `redactEvidenceObject` import from `defectFingerprint.mjs` is a recorded facade-routed import. Any net growth in that file fails `npm run ratchet:qbt`. Consequence: **every new behaviour is a new module; edits to `reproReportBuilder.mjs` must be line-neutral or shrinking.**

## Stages

### S1 — Deterministic object identity in the sidecar (R1, R3, R5)

**S1.1 `unitFixtureResolver.mjs` — units get `uses` from the coverage manifest (v3 and empty-uses v2).**
Pure `fixtureNamesForUnit({ manifest, unitId })` → ordered, de-duplicated non-empty fixture names from:
1. `checks[]` where `check.unit_id === unitId` (v2 candidate manifests),
2. else `checks[]` whose `check_id` is in the execution unit's `check_ids` (v3 `buildV3Manifest` / `makeV3RunDirFixture` checks have `fixture_name` but no `unit_id`; unit lookup is `unit.unit_id ?? unit.id === unitId`),
3. else `fixture_groups[]` whose `(surface, mode)` equals the unit's **only if those groups share exactly one fixture name**.
Otherwise `[]`. Missing arrays / unit → `[]`, never throws. Skip empty `fixture_name`.
`buildV3ParsedScenarios` adds `uses: fixtureNamesForUnit({ manifest, unitId: unit.unit_id })` (replacing the "deliberately ABSENT" comment block so the file shrinks). The v2 `parsedById` Map construction overlays the same list when `parsed.uses` is empty (`withManifestUses`), line-neutral. Non-empty markdown `Uses` stay untouched. RED: v3 manifest fixture with two checks on one unit → `parsedById.get(unit).uses` equals `['RPT_S36_AddRF']`; today the property is `undefined`.

**S1.2 `objectRecordEnrichment.mjs` — follow `result_path` to get oids.**
Pure `mergeObjectRecord({ entry, record })` → entry plus `object_id`, `open_url`, `folder_path`, `source_oid`, `project_id` (32-hex parsed from `open_url` `/app/<project>/<object>`), `role` (= `entry.when_to_use ?? null`), `identity_source: 'object_result' | 'manifest_only'`. I/O `enrichObjectsManifest({ runDir, objects })` reads each `strategy_objects[].result_path` as JSON; missing/unreadable → the entry passes through with `identity_source: 'manifest_only'`, never throws (a missing creator result is a report degradation, not a build failure). `runReproReport` line 320 becomes `const objects = await enrichObjectsManifest({ runDir, objects: (await readObjectsManifest(runDir)) ?? EMPTY })` — line-neutral. `resolveUses` keeps the same signature and still copies a closed key set — S1.2 **must** add `open_url`, `folder_path`, `source_oid`, `project_id`, `role`, `identity_source` to that literal (review CI-3); enrichment of the manifest alone does not appear on sidecar `uses[]`. RED: shard-shaped entry with `result_path` + a result.json fixture → resolved `uses[0].object_id === 'CE96279168440DB5893D4AA70911AEEA'` and `open_url` present; today `object_id` is `undefined`.

Consumers of the new fields: `buildJoinRecord.uses[]` → sidecar → `qa-repro-reporter` (S4.1) renders them; `finalReportBuilder.mjs` does not read `uses` and is untouched.

### S2 — Unredacted env with password (R2, R4, R5)

**S2.1 `reproEnvSummary.mjs` — env carries URL, user, password, project.**
Pure `summarizeEnv({ envJson, config })` → `{ url, user, pass_env, password, project_id }` where `password = config[pass_env] ?? null` and `project_id` is `null` here (filled by `buildSidecar` from the first enriched object's `project_id`). I/O caller in `runReproReport` supplies `config = mergeConfig(process.env, loadDotenv())` from `lib/env.mjs` (mandatory library — works in the pipeline **and** in `run.sh --repro-report`, which never sources the env exports). `envSummary` is deleted from `reproReportBuilder.mjs` (−7 lines). When the password is unresolvable the sidecar field is `null` and the agent renders `(password env QA_LIBRARY_DEFAULT_PASS not set)`; it never renders an empty string as if it were the password.

**S2.2 `buildSidecar` stops redacting.** Remove the `redactEvidenceObject(sidecar)` wrap and its import (this also clears the recorded facade-routed import). Invert the existing test `buildSidecar › redacts authToken=... in observations and the env URL host` into `buildSidecar › carries the env host, password and observation text verbatim (no redaction)`: asserts `toContain('labs.microstrategy.com')`, `not.toContain('[REDACTED_HOST]')`, `not.toContain('[REDACTED]')`, `environment.password === 'pw-fixture'`. `lib/redaction.mjs`, `defectTriage`, `checkJournal`, `staleReport` are not touched (R4).

Operator-visible consequence, stated once in the plan and in `SKILL.md`: `reverification_data.json` / `reverification_report.md` now contain a live lab password on disk under `output/` (gitignored: `.gitignore:16`). Stage 9 issue filing reads `final_report.md` and the defect stores, not this file, so nothing leaves the machine through the pipeline. Do not paste this report into Jira/GitHub/Teams as-is.

### S3 — Derived objects: Save As copies and Overwrite targets (R1, R3)

**S3.1 Extend the `instance_state` executor contract.** `executorInstanceStateContractProse` and `resultShapeJson` in `scenarioOutputContract.mjs` gain `savedName` (the exact title the executor typed or saw after save) and `saveKind` ∈ `save | save_as | overwrite`. `digestInstanceState` (`producerIdentity.mjs:18-25`) canonicalises only `viewFilterChips`, `promptAnswers`, `instanceId|savedOid`, so extra fields do not perturb producer identity — verified, non-material. `scenarioResultShape.mjs` is unchanged (`instance_state` is an object, not an array field). RED: `executorResultContract.test.mjs` new test `executor prompt requires instance_state.savedName and saveKind beside savedOid` → prompt text contains both tokens; today it does not.

**S3.2 `derivedObjects.mjs` — three provenance tiers, never invented.**
Pure `derivedObjectsForUnit({ result, siblingResults, operatorPins, unitId })` returns `[{ name, object_id, kind, source_object_id, open_url, provenance }]`:
- `provenance: 'recorded'` — from `result.instance_state` (`savedOid`, `savedName`, `saveKind`). Primary path for every run after S3.1.
- `provenance: 'operator'` — from an optional run-root `derived_objects.json` (`{ "<name>": { object_id, source_oid?, folder_path?, kind? } }`), the durable home for what `.staging/fixture-oids.json` did by hand. Read via `readJsonSafe`, absent → `{}`.
- `provenance: 'inferred'` — backfill for pre-S3.1 runs: pairs `check_results[].evidence.observed` keys matching `/oid$/i` with a sibling key matching `/name$/i` (this is exactly the `copyOid`/`copyName` shape in scenario-10 consumption's `check_journal.json`); and `verification[].observed` matching `name (\S+); .*instances/saveAs => 201` with a 32-hex oid in the same entry. Anything inferred is rendered with the suffix `(inferred from evidence)`.
A consumption unit inherits its authoring sibling's derived objects (same `source_scenario_id`) so both dossiers of a pair list the copy. `buildJoinRecord` output gains `derived_objects: []` (line-neutral by folding into the existing object literal). Unknown → empty array, and the agent writes "No Save As copy / overwrite target was recorded for this scenario" rather than a blank.

### S4 — Template, reporter agent, SKILL.md (R1, R2, R3)

**S4.1** `templates/reverification_report.md`: header becomes
`**Environment:** <url> · **User:** <user> · **Password:** <password> · **Project:** <project_id>`.
Add a generated **Test objects (all scenarios)** table `| Scn | Role | Title (search Reports tab) | Object id | Folder | Open |` sourced from `uses[]` + `derived_objects[]`. Replace the single `Object under test` line with an **Objects for this scenario** table (same columns minus Scn, plus a `Do not touch` row for `source_oid` when present). Remove "redacted" wording. `.claude/agents/qa-repro-reporter.agent.md` gets the same shape plus rules: never emit `[REDACTED_HOST]`/`[REDACTED]`; every dossier lists its own objects; `provenance: inferred` renders the suffix; `password === null` renders the not-set notice. Regenerate `.codex/agents/qa-repro-reporter.toml` with `node scripts/generate-codex-agents.mjs`; copy the `.claude` file to `.github/agents/` (they are byte-identical today, `diff -q` empty). `SKILL.md:217` drops "(redacted)" and gains one sentence on the password-on-disk consequence. RED: new `reproReportTemplate.test.mjs` asserts the template contains `Objects for this scenario` and `**Password:**` and does not contain `redacted`; today all three fail.

### S5 — Live verification on the candidate run (all)

Not a code item; the acceptance gate for the stage set.
`bash skills/qa-browser-test/scripts/run.sh --repro-report BCIN-9446` regenerates `reverification_data.json` + `reverification_report.md` for `20260914T121556Z-409eed87`. Expected on the regenerated sidecar: 25 scenarios; every `uses[]` non-empty with `object_id` (32-hex) and `open_url`; `environment.password` non-null; `JSON.stringify(sidecar)` contains no `[REDACTED`; scenarios 10–27 carry ≥ 1 `derived_objects[]` entry (all `provenance: 'inferred'` on this pre-S3.1 run). Diff the regenerated report's top table against the hand-made one in the candidate (47 rows) — every hand-typed oid must reappear from structured data or be explicitly listed as `not recorded`.

## Order and hand-off

S1.1 → S1.2 → S2.1 → S2.2 → S4.1 is the shortest path to a report that meets R1/R2 for every clone fixture (29 of 47 objects). S3.1 and S3.2 are independent of S4.1's prose but S4.1 must render `derived_objects[]`, so land S3.2 before S4.1 or accept a second prose pass. S5 runs once after S4.1.

Every RED test is a vitest file run with `npx vitest run <path>`; the ratchet gate is `npm run ratchet:qbt`; the whole suite is `npm test`.

## Dropped / not done

- No change to `final_report.md`, `lib/redaction.mjs`, or any GitHub/Jira filing path (R4).
- No attempt to re-execute scenarios or re-create objects; `--repro-report` is read-only over a settled run.
- `.staging/fixture-oids.json` is not promoted or read by code; if the operator wants those 18 Save As/Overwrite oids pinned durably for this run, copy them into run-root `derived_objects.json` (S3.2 operator tier).
