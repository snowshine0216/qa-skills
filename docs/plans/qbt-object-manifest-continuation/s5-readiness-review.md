# Stage 5 readiness review — readable, object-resolving reports

Packet: `s5-work-items.json` (revision 1 reviewed 2026-09-17; revision 2 incorporates every
disposition below; **revision 3 records the operator's OD-S5-2 decision**, see below). Checker:
`check-readiness.mjs --root .` on rev 3 reports **`ready: false` with exactly one issue,
`OPEN_MATERIAL_DECISION` on OD-S5-3** and `reviewItems: []`. Operator confirmation of OD-S5-3 (or
an override) clears the last material flag in rev 4 and authorizes implementation; nothing is
implemented before the checker reports `ready: true` (the S3/S4 rev 2 → rev 3 pattern).

**OD-S5-2 — decided by the operator 2026-09-17** ("the reverification sidecar needn't redact, so
lab-host URLs render same as the final report -> shows a live link"): option (a) adopted, and the
CI-2 corollary is overridden — `open_url` fields are exempt from the sidecar redaction
(`preserveOpenUrls(redactEvidenceObject(sidecar), sidecar)` in `buildSidecar`; pure helper in
`testObjectsTable.mjs`), so both reports render the identical live link. Every other sidecar string
(`env.url`, observations, evidence paths) stays redacted exactly as today; the existing
`redacts authToken=... in observations and the env URL host` test must stay green. Reverification
template / repro-reporter rule: Open = `[open](<url>)` when non-null, `—` only when null. The cold implementer review was produced by an
independent subagent given only the packet, the plan and the source checkout at `bee06e9a2`
(S4 merged via PR #883); the cross-stage contract review was produced by a second independent
subagent against the same checkout plus the S1–S4 packets and reviews; every finding below was
re-verified against the source by the orchestrator before its disposition was written. Nothing
under any `output/` tree was written; the primary checkout's
`output/qa-browser-test/BCIN-9446/` was listed read-only and one historical
`reverification_report.md` was inspected read-only for its table column headers.

## Material decisions

| Id | Item | Question | Recommendation / decision |
|---|---|---|---|
| OD-S5-2 — **DECIDED 2026-09-17** | S5.2 (Test objects table / sidecar `uses[]`) | Where does the Open URL come from? No MicroStrategy project GUID exists in any qa-browser-test artifact (`environment.json.project` is the issue key — `initScaffold.mjs:38-54`; `envSummary` returns url/user only), so `<library>/app/<project>/<oid>` cannot be built from run data. Corollary (CI-2): the reverification sidecar is redacted as a whole (`reproReportBuilder.mjs:172` → `lib/redaction.mjs:25`), so a lab-host URL would appear there as `[REDACTED_HOST]`. | **(a) adopted** — resolve at report time from the env inventory store (rows carry `open_url`; QBT already calls `readInventory` from `inventoryLaneDefaults.mjs:147`), substitute the trailing oid for a clone of a base with a URL, else `—`. **Operator override on the corollary:** the sidecar does NOT redact `open_url` (`preserveOpenUrls` after `redactEvidenceObject`); the reverification report and the final_report render the same live lab-host link; all other sidecar redaction is unchanged. (b) a new project-GUID input is deterministic but adds per-environment operator input outside this stage; (c) dropping the column loses what the operator hand-added in 409eed87. Reversal cost: one resolver function + one pure helper. |
| OD-S5-3 — awaiting `confirm` | S5.3 (campaign rollup triggers / CLI) | When and how is `campaign_report.md` produced? | **(a)** best-effort regeneration inside the pipeline when a run's `final_report` completes (with the in-memory completed `{ task, run }` — XS-1) and after `--invalidate` stamps a run, PLUS an on-demand direct verb `campaign-report <featureRoot>` / `run.sh --campaign-report <KEY>` (dispatched via `feature_dir`, never `latest_run_dir`, which resolves 9446 to the invalidated `runs/strategy-test`; runs before `refuseIfInvalidated`). Adds one entry to `DIRECT_VERB_STAGES` (pin becomes twenty-two). (b) verb only leaves the report stale after every run; (c) hooks only can never report on the three existing BCIN-9446 runs. Reversal cost: one `LAZY_VERBS` entry, one `run.sh` block, two one-line hooks. |

Non-material, recommendation adopted unless overridden: OD-S5-1 (family = source scenario; block
placed before the Matrix inside the required-output template; verification-evidence section filtered
to the same `rendered` list), OD-S5-4 (row identity = family; latest = newest unit completion
instant with `meta.json` fallback; worst-of-units status; provenance = admitting segment;
`plan differs` flag), OD-S5-5 (operator's six columns + Scenario; `source` folded into Role;
sidecar `test_objects[]` covers all in-scope units).

## Cold implementer review (CI)

| Id | Items | Finding | Materiality | Disposition in rev 2 |
|---|---|---|---|---|
| CI-1 | S5.1 | Per-unit `###` blocks are rendered in TWO places: `perScenarioRows` AND `formatVerificationEvidence(scenarioResults, checkResults)` at `finalReportBuilder.mjs:232` (`verificationEvidence.mjs:109-144`, header `### <id> — <STATUS>`, `not executed ({"code":"EXECUTION_SCOPE_EXCLUDED",…<1394-char id list>})` for synthesized entries). Probe on the rev-1 RED input: 324 headings today, 197 after the rev-1 GREEN; ~190 KB of a 245 KB prompt were excluded verification blocks — contradicting R1, plan A1 and E1. Rev-1 RED `expected` ("162 received / 35 expected") was wrong. | blocker | R1 now names both sections. `sharedContracts.excludedBlock`: line 232 becomes `formatVerificationEvidence(rendered, checkResults)`; `VERIFICATION_SECTION_SPEC` gains the excluded-units sentence; `formatVerificationEvidence`'s signature is unchanged. RED asserts 35 headings per section and zero `EXECUTION_SCOPE_EXCLUDED`; `expected` corrected; the five verification pins (`finalReportBuilder.test.mjs:693-790`) added to `expectedTests`. |
| CI-2 | S5.2 | `redactEvidenceObject` (`lib/redaction.mjs:39-46`) rewrites `*.labs.microstrategy.com` and lab IPs in every nested string; the sidecar is redacted whole, so `test_objects[].open_url` / `uses[].open_url` become dead `https://[REDACTED_HOST]/…` links while the unredacted final_report prompt embeds the live host. Undecided in rev 1. | material | Rev 2 folded it into OD-S5-2 (sidecar stays redacted, Open `—` for `[REDACTED_` URLs). **Rev 3 (operator decision 2026-09-17): overridden** — `open_url` is exempt from sidecar redaction via `preserveOpenUrls(redactEvidenceObject(sidecar), sidecar)`; both reports show the live link; nothing else in the sidecar changes. RED for `runReproReport` now asserts a live lab-host `open_url` beside a still-redacted `env.url`, plus a unit RED that `preserveOpenUrls` touches only `open_url` fields. |
| CI-3 | S5.2 | Wiring line 137 to `collectReportEnrichment` introduced a NEW fail-closed objects-facade read in Stage 8 (`OBJECTS_LAYOUT_AMBIGUOUS`, corrupt store) where today `materializeObjectsSnapshot(runDir).catch(() => null)` (`finalReportSnapshots.mjs:18`) degrades. | material | `loadTestObjectsTable` takes `objects` from its caller; `collectReportEnrichment` passes `await readObjectsManifest(runDir).catch(() => null)` (fail-open); `readReportContext` keeps the repro path fail-closed as today. Recorded in `stageWiring`, `reproWiring`, S5.2 `compatibility`. |
| CI-4 | S5.1 / S5.2 | Tracked consumer contracts were outside `greenChange.files`: `.claude/agents/qa-run-summarizer.agent.md:42` mandates `## Pass / Fail / Blocked Matrix — one row per scenario` and a fixed section list; `.claude/agents/qa-repro-reporter.agent.md:18,46` documents the sidecar without `test_objects`; `.github/agents/*.agent.md` mirrors and `.codex/agents/*.toml` (generated by `scripts/generate-codex-agents.mjs`) are tracked. | material | New `sharedContracts.agentContracts`: S5.1 edits the summarizer (Matrix of SELECTED units; conditional `## Excluded by scope` item), S5.2 edits summarizer (`## Test objects`) and repro-reporter (sidecar shape, Object-under-test rule, redacted-URL rule); all six files in `greenChange.files`; clause tests `agentRunSummarizerScopeClause.test.mjs` / `agentReportersTestObjectsClause.test.mjs` (existing `agent*Clause.test.mjs` pattern) plus `node scripts/generate-codex-agents.mjs --check` in `verification.commands`. |
| CI-5 | S5.2 | `readReportContext({ unitIds: selected.map(...) })` restricted sidecar `test_objects[]` to fail/blocked units while the template section says `(all scenarios)`. | material | `reproWiring (c)`: `unitIds: reportScenarios.map((s) => s.id)` (all admitted report scenarios, `reproReportBuilder.mjs:280-282`); dossiers remain fail/blocked only. R3 and the `test_objects[]` contract field say so explicitly. |
| CI-6 | S5.3 | `buildCampaignReport` signature in `campaignModel` omitted `legacyRows` used by the RED input; `invalidated_runs` and `runs[]` ordering were asserted but unstated. | material | Signature is `buildCampaignReport({ featureKey, runs, legacyRows = [], generatedAt })`; `runs[]` = input order (collect supplies `listRuns` dir-name order); `invalidated_runs` = non-active runs in runs order, then `legacyRows` in given order; `scenarios[]` sorted by `familyKeyCompare`. |
| CI-7 | S5.2 | Arithmetic: `reproReportBuilder.mjs` has no two consecutive blank lines to fold; `rowsForUnit` was undefined; the facade comment block `311-319` and the `readObjectsManifest` import go stale once line 320 moves. | minor | Budget re-counted in `reproWiring` (envSummary relocation −8, comment block + import −10, +2 imports, seam −1 → ≈319/337; `runReproReport` 64/66); `rowsForUnit` exported from `testObjectsTable.mjs`. |
| CI-8 | S5.3 | Line drift: `invalidate` arm `directVerbs.mjs:52-55`; `refuseIfInvalidated` `stageDispatch.mjs:122`, `preparePostCompletionLifecycle` `:124`; `listRuns` `:101-113`; `buildExecutionScope` `:27-43`; `--invalidate` dispatch `run.sh:723-744`, parse arm `:620-628`; identity assert `finalReportPromptInput.test.mjs:80`. | minor | All corrected in rev 2 evidence and contracts. |
| CI-9 | S5.1 | The excluded-block intro printed the frozen `expression` — a 1.4 KB id list for an ids selector; placing the block right after `formatExecutionScopeSection` (`:188`) would reparent `### Waived Gates` and split Summary from Coverage Status; `expectedBehavior (f)` had self-correcting prose. | minor | Intro uses a selector LABEL (`all` / `priority <P…>` / `<n> explicit unit ids`, never the expression); block placed after `formatCoverageStatusSection` and before the Matrix; RED asserts `selector: 35 explicit unit ids` and `not.toContain(selectedIds.join(','))`; prose replaced by the verified 86-family figure. |
| CI-10 | S5.1 / S5.3 | v3 units carry `unit_id`/`campaign_id`, never `id`; natural-sort rule for non-`scenario-NN` keys unspecified. | minor | `families`: key from `id` (v2) / `unit_id` (v3); new `familyKeyCompare` (numeric on `scenario-NN`, `localeCompare({ numeric: true })` otherwise) used by S5.1 bullets, S5.2 rows and S5.3 scenarios. |
| CI-11 | S5.2 | Aggregate entries carry `folder_path` `Shared Reports/BCIN-9446` AND `target_location` `/Shared Reports/BCIN-9446/`; manifest rows use the slash-less form — one table would mix formats. | minor | `normalizeFolderPath` (leading `/`, no trailing `/`) applied to every row; RED asserts the normalized value from both sources. |
| CI-12 | S5.2 | `readInventory` takes the env lock and runs `recoverInventoryState` inside a report read, against `resolveRepoRoot()` (the code checkout). | minor | Accepted and documented in `openUrl` (QBT precedent `inventoryLaneDefaults.mjs:7,147`; the committed env-keyed inventory lives in the code checkout; `.inventory.lock` is gitignored). |
| CI-13 | S5.3 | `CAMPAIGN_REPORT_KEY` must be initialised in the `run.sh:479-482` defaults block under `set -Eeuo pipefail`; static test must anchor on an exact literal. | minor | `cliShape` names the default, the loop arm, the block position, the exact usage literal and the `campaign-report "$(feature_dir` anchor. |
| CI-14 | S5.3 | Hook fires before `finalized_at` is persisted (see XS-1); Runs counts dropped `out_of_scope`/other buckets. | minor | Counts use the `countScenarioStatuses` shape (every key); finalization visibility resolved by the XS-1 override. |
| CI-15 | S5.2 | "selected synthesized" undefined; `readReportContext` must choose `readJsonSafe` (swallow → `{}`) vs `lib/json-io.readJson` (throws) for `environment.json`. | minor | `unitIds` for the final report = `tally.allScenarioResults.filter(r => r.status !== 'out_of_scope')`; `readJsonSafe` semantics relocate with `envSummary` (parse failure → `{}`, as today). |
| CI-16 | S5.1 | "task projections carry title — seedPendingEntry" overstated: `materializeProjection` returns present entries verbatim; only MISSING units are seeded from `source_scenarios`. | minor | `families` contract reworded: v2 titles come from `source_scenarios`; the planned-title fallback matters only for v1 runs. |
| CI-17 | all | Verified as evidenced: fixture shape (162 browser units / 106 families / 245 checks / 35 selected / 127 excluded / 86 families), scenario-36 title, `projectScenariosToScope` + `resolvePlannedScenarios` → 127 `out_of_scope` with `EXECUTION_SCOPE_EXCLUDED`, vitest 4.1.10 missing-module text, ratchet numbers (`fn.lines > 50`, `runFinalReport` = 50 compliant and un-grandfathered, `redactEvidenceObject` facade record at `baseline.json:359`), seams at `finalReportStage.mjs:137` / `:120-121`, 21-verb pin, `dispatchDirectVerb` before `refuseIfInvalidated`, `parseArgs [stage, runDir]`, `listRuns` never throws, `--check` early return, RUN_INVALIDATED `/m` pin, `readInventory`/`emptyInventory`/`resolveRepoRoot`, all six bound aliases resolvable, `buildTestObjectManifest` signature, every existing `expectedTests` name verbatim, SKILL.md 616 lines, cli-flags.md tables. | verified-no-change | — |

## Cross-stage contract review (XS)

| Id | Scope | Finding | Materiality | Disposition in rev 2 |
|---|---|---|---|---|
| XS-1 | S5.3 hook ⇄ final_report lifecycle | `finishStageWithEvent` returns the completed task/run without persisting (`workflowState.mjs:289-301`); the dispatcher saves after the handler returns (`stageHandlerRun.mjs:46`). A hook between `finishStageWithEvent` and `closeOnceIfNeeded` that reads `task.json`/`run.json` from disk sees the just-completed run as `in_progress` with `finalized_at` null, and the completed short-circuit (`finalReportStage.mjs:100-102`) never re-fires it. | material | `campaignIo`: `collectCampaignInputs(featureRoot, { current })` takes `{ runDir, task, run }` and substitutes the in-memory state (and classifies from it) for that run dir; `closeReportedRun` passes `current: { runDir, task: state.task, run: state.run }`; `writeInvalidation` passes `applied.task` / stamped `run`. RED for `campaignReportIo` pins "prefers the in-memory current task and run … over the disk copies". |
| XS-2 | S5.2 ⇄ S3.2 `rows[].scope` / S3 deferral | Deferred clones (`scope: 'deferred'`, aggregate `status: 'out_of_scope'`, `EXECUTION_SCOPE_DEFERRED` — `scopeDeferral.mjs:31,51-53,96-119`) were unmentioned; rev-1 rules would render them `resolved:false`, indistinguishable from a clone that failed to build. | non-material | `source`/`status` gain `'deferred'` (evaluated first); R3 names it; RED includes a DEFERRED_ROW asserting `source 'deferred'`, `status 'deferred'`, not in `unresolved_aliases`. |
| XS-3 | S5.2 identity join ⇄ S1.1 candidates ⇄ S2 `applyTestObjectDecisions` | S1/S2 select the reuse candidate as decision override → first `reuse_eligible === true` → current oid (`testObjectDecisionsApply.mjs:33-45`), never `candidates[0]`. | non-material | `'inventory_candidate'` = the FIRST `reuse_eligible === true` candidate (the override is already folded onto the aggregate when applied, so `object_result` wins). |
| XS-4 | S5.2 `object_result` join ⇄ aggregate shape ⇄ `resolveUses` | Rev 1 joined `strategy_objects` only; `resolveUses` also searches `standalone_files` (`reproReportBuilder.mjs:70-84`); rows can be `kind: 'standalone_file'`. | non-material | Join over `strategy_objects ∪ standalone_files`; sub-object-v1 `{ objects }` explicitly not handled (as today). |
| XS-5 | S5.2 import direction ⇄ qbt-ratchet `cycles` | `resolveUnitUses` spreads `componentView(entry)`, which is PRIVATE in `reproReportBuilder.mjs:65-68`; importing it back from `testObjectsTable.mjs` would close a new 2-cycle. | non-material | `componentViewOf` is built inside `testObjectsTable.mjs` from `adaptLegacyEntry` (`legacyObjectAdapter.mjs:135`); R6 forbids the reverse import. |
| XS-6 | S5.3 `latest = max result.completed_at` ⇄ result contract ⇄ `meta.json` | `completed_at` is required only by prompt text (`scenarioOutputContract.mjs:104-105,128`), not enforced at commit (`atomicUnitCommit.mjs:40-44` falls back); `meta.json` carries `completed_at`/`orchestrator_completed_at` (`unitMetaBuilder.mjs:46-48`); `readUnitScenarioResults` returns `result.json` only. | non-material | Collect reads `scenarios/<unit>/meta.json` (`unitContainer.mjs:17,74`) into `unit_completed_at`; instant = `result.completed_at ?? meta.completed_at ?? orchestrator_completed_at ?? null`; RED exercises the fallback. |
| XS-7 | S5.3 provenance ⇄ S3.1 `added_ids` / `added_scenario_ids` | Attribution by `added_ids` (not `added_scenario_ids`) sidesteps the v3 id/family mismatch but means a unit re-executed in segment k>1 keeps its admitting segment; the rule was implicit. | non-material | Stated in `campaignModel` and to be documented in `reference/campaign-report.md`: provenance = the segment that first admitted the unit; `added_scenario_ids` is not consumed. |
| XS-8 | S5.2 `source` ⇄ S2.2 clone entry | Rule order "created before clone" made a built clone `source: 'created'` and a pending clone `'clone'`, mixing provenance and lifecycle. | non-material | Order is `deferred → clone → inventory → created → unresolved`; lifecycle lives in `status`. |
| XS-9 | S5.3 `expectedTests` ⇄ `directVerbs.test.mjs:67` | The twenty-two name is a RENAME of the twenty-one pin; both must not coexist. | non-material | `cliShape` says the twenty-one name no longer exists after S5.3. |

Verified compatible by the cross-stage review (no action): test_objects_manifest row shape and
clone entries (`exclusiveCloneApply.mjs:18,112`; `commitObjectManifestSync`); `checks[].{unit_id,
fixture_name, source_scenario_id}` on the fixture; scope `segments[]` field set
(`scopeSegments.mjs:17-30`); `projectScenariosToScope` marks `EXECUTION_SCOPE_EXCLUDED`;
`materializeProjection` preserves entries; v3 id grammar (`<campaign_<8-hex>>:master|canary:…`,
`executionContractV3.mjs:97,123`) so `scenarioIdOfUnitId` returns the whole id; invalidation
marker/states and `legacy-*` staying active (`runInvalidation.mjs:98-109,141-142`);
`listInvalidatedRuns` rows carry `location` so runs/ entries are not double-counted; `--check`
returns before `writeInvalidation`; continuation reopens `final_report` (`continuationState.mjs:4-5`)
so the hook fires for the union; declared outputs / `artifactCapture` / trace-ratchet never gate
feature-root writes; `vitest.config.js` has no `include` restriction; no code parses
`final_report.md` headings or the Matrix (`### scenario-` parsers target `test_progress.md`);
`coverageContractE2E.test.mjs:508-518` uses `scenarioResults: []`; `reverseDeps` are edges into
`runStage.mjs` only, so run-reporting importing run-context / `lib/run-trace` /
strategy-object-inventory creates no new reverse dependency.

## Plan-text amendments recorded

- Plan A1/E1 name `finalReportCoverage.test.mjs` and "final_report.md under 400 lines". The
  final_report.md is LLM-written; the deterministic surface is the prompt. Rev 2 puts the RED in
  `finalReportScopeRows.test.mjs` (mirrors the new module per `docs/agents/skill-layout.md`) and E1
  is the prompt slice from `## Excluded by scope` through the verification-evidence section
  (`sharedContracts.evidenceHarness`), asserted under 400 lines.
- Plan A4 names `listRunDirs`; the real API is `lib/run-trace/runRegistry.listRuns` (+
  `listInvalidatedRuns`). Plan A4 says "trigger: regenerate at `final_report` completion and on
  `--continue`"; the continuation path reaches the same `final_report` completion (reopened stage),
  so no separate `--continue` hook is added; `--invalidate` is added because it changes the rollup.
- Plan "Campaign rollup" decision row says `added_scenario_ids` ⇄ rollup; rev 2 attributes by
  `added_ids` (unit level) for the reason in XS-7.

## Checker output (rev 3)

```json
{ "ready": false, "semanticReviewRequired": true,
  "issues": [
    { "itemId": "S5.3", "code": "OPEN_MATERIAL_DECISION", "field": "openDecisions[0].material" } ],
  "reviewItems": [] }
```

(Rev 2 reported two issues — OD-S5-2 and OD-S5-3; OD-S5-2 was decided 2026-09-17 and is
`material: false` in rev 3.)

## Next step

Operator: `confirm` (adopt OD-S5-3 (a) as recommended) or override it. On confirm, rev 4 flips
`material: false` with the confirmation recorded in `revisionNote`, the checker reports
`ready: true`, and implementation proceeds S5.1 → S5.2 → S5.3 on
`fix/qbt-object-manifest-continuation-s5`, PR into `fix/qbt-object-manifest-continuation` (never
`main`).
