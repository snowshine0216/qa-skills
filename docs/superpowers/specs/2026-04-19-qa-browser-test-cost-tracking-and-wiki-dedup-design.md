# qa-browser-test: Cost Tracking Fix + Wiki Dedup/Fuse Design

**Date:** 2026-04-19
**Status:** Draft (pending user review)
**Scope:** `skills/qa-browser-test/`, `skills/strategy-knowledge/`, shared `lib/cost-tracker/`
**Related runs:** `output/qa-browser-test/BCIN-2681/` (all-zero cost report); `knowledge/operational/*BCIN-2681*.md` (three same-source duplicate articles)

---

## 1. Problem statement

### 1.1 Cost tracker shows zeros

`output/qa-browser-test/BCIN-2681/cost_report.md` reports token coverage `1 / 13 stages` and totals of `0` everywhere. Three root causes, in decreasing order of fixability:

1. **Coverage gap.** `skills/qa-browser-test/scripts/lib/costTrackerHook.mjs` carries a static `STAGE_USAGE_FILES` map that covers only four stages: `dependency_classification`, `test_plan`, `review`, `final_report`. The other nine stages (`init`, `knowledge_retrieval`, `user_plan_approval`, `object_creation`, `execution`, `learning`, `knowledge_injection`, `suggestion_generation`, `github_issues`) have no file mapped. They default to `not_reported` and contribute nothing even when subagents *do* write usage data.
2. **Copilot runtime gap.** Under `SPAWN_BRIDGE=orchestrator`, `runSubagent()` does not return an `X-MSTR-AuthToken`-style usage header or a `<usage>...</usage>` XML block back to the parent. The existing `collectUsageReports()` only looks for a `## Usage` markdown block inside the subagent's output file or a `usage_<stage>.json` sidecar — neither written by the Copilot agent runtime.
3. **Manual-patch zeros.** The BCIN-2681 `final_report.md` was written manually with `input_tokens: 0 / output_tokens: 0 / …`. The cost tracker correctly reports `source: block` but every number is 0 because the human wrote zeros. This is a human-error mode, not a code defect.

The cost tracker is structurally sound. The fix is coverage + resilience, not a rewrite.

### 1.2 Wiki articles duplicate on every run

Stage 9 (Knowledge Injection) always creates a new article file because:

- `buildSlug(title, runKey)` returns `${kebabTitle}-${runKey}`. Two runs on the same issue, with two different LLM-chosen titles, produce two different slugs — neither collides with the other.
- `findAvailableSlug()` only guards against *exact* slug collisions by appending `-2`, `-3`.
- No catalog check runs before writing. No attempt is made to detect "this article is really an update to an existing one."
- No fuse or merge pass exists. Each run's article stands alone, even when it restates the same facts.

`knowledge/operational/` currently contains three articles all sourced from `qa-browser-test/BCIN-2681`:

- `system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md` (2026-04-18 03:02:58Z)
- `status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681.md` (2026-04-18 08:57:54Z)
- `system-status-schedule-api-date-format-and-banner-verification-bcin-2681-sc-01-BCIN-2681.md` (2026-04-19 03:13:55Z)

All three are `status: draft`. Key Facts overlap heavily (banner selector, IANA timezone storage, GET-modify-PUT, ERR006 date format). Together they are the textbook dedup-and-fuse case.

## 2. Design goals

- **Goal 1.** `cost_report.md` for a clean end-to-end run reports a plausible token count per stage — `block` where subagents self-report, `estimated` for files without `## Usage` blocks, `not_reported` only for stages that genuinely have no LLM output.
- **Goal 2.** A second run on the same `(skill, runKey)` does not create a new article. The existing article is fused with the new raw output, preserving `created_at`, bumping `updated_at`, and consolidating Key Facts.
- **Goal 3.** Cross-run articles (different `runKey`s) that share ≥2 tags AND a high-similarity title are flagged as fuse candidates and merged via the same compile path.
- **Goal 4.** Ship a one-shot migration CLI that consolidates the three BCIN-2681 articles into one.
- **Goal 5.** No destabilisation of runs that already work. All new code paths are additive or behind detection checks that leave the legacy path intact when no merge target is found.

## 3. Approach

### 3.1 Cost tracker — port qa-plan-orchestrator pattern (option A + C combined)

**Port the pattern.** Replace `skills/qa-browser-test/scripts/lib/costTrackerHook.mjs` so it:

- Reads `task.json` from `runDir` at aggregation time.
- Delegates stage-file mapping to a new pure module `skills/qa-browser-test/scripts/lib/costHookBridge.mjs`, exporting `buildStageFileMap({ runDir, task })`.
- Calls `collectUsageReportsWithFallback(runDir, { stageFiles, estimator: estimateTokensFromText })` from `lib/cost-tracker/usageParser.mjs` (already exists).

The stage map shape:

| Stage key | File | Notes |
| --- | --- | --- |
| `dependency_classification` | `dependency_classification.md` | existing |
| `test_plan` | `test_plan_agent_output.md` | existing |
| `review` | `review_result.md` | existing |
| `final_report` | `final_report.md` | existing |
| `knowledge_retrieval` | `context/wiki_knowledge.md` | input-side estimator only |
| `knowledge_injection` | `knowledge/raw/qa-browser-test/<runKey>/llm_compile_output.md` | absolute path resolved from repo root |
| `suggestion_generation` | `improvement_suggestions.md` | existing |
| `learning` | `lessons_learned.md` | estimator-only — Stage 8 is assembly, not LLM |
| `execution::scenario-<id>` | `scenario_result_<id>.json` for each scenario in `task.json.scenarios` | one row per scenario |
| `init` | — | omitted; no LLM output |
| `user_plan_approval` | — | omitted; human approval only |
| `object_creation` | — | omitted; orchestrator drives playwright-cli directly |
| `github_issues` | — | omitted; `gh issue create` shell-out only |

Stages without a mapped file are silently `not_reported` — the existing aggregator already handles this correctly.

**Enforce `## Usage` on every subagent prompt (option C).** Extract the existing `USAGE_REPORTING_INSTRUCTION` constant from `depClassifierBuilder.mjs` / `finalReportBuilder.mjs` into a new shared module `lib/cost-tracker/usageReportingInstruction.mjs`. Import and append it to every subagent prompt builder that is missing it today:

- `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs` (test plan agent)
- the review-prompt builder (inline in `runStage.mjs` — refactor to a builder if needed to keep it pure)
- `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs` (`qa-scenario-executor`)
- `skills/qa-browser-test/scripts/lib/standaloneFileCreatorBuilder.mjs` (`qa-standalone-file-creator`)
- `skills/qa-browser-test/scripts/lib/suggestionAgent.mjs` (`improvement-suggester`)
- `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs` (`qa-wiki-compiler`)
- `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs` (already has it — verify)

Audit the eight `.claude/agents/*.agent.md` files touched by `qa-browser-test` (`qa-dep-classifier`, `qa-test-planner`, `qa-test-reviewer`, `qa-scenario-executor`, `qa-standalone-file-creator`, `qa-run-summarizer`, `qa-wiki-compiler`, `improvement-suggester`). Where the agent file lacks an explicit statement that the agent must append `## Usage`, add a one-line "Always include the `## Usage` section from the prompt" rule to the agent description so subagents do not treat it as optional.

**Outcome:** for any stage with a mapped file, the cost tracker will parse `## Usage` (source `block`), fall back to `<usage>` XML parsing (source `agent_usage`), then fall back to `estimateTokensFromText` (source `estimated`). `not_reported` is reserved for stages with genuinely no file to read.

### 3.2 Wiki dedup + fuse — hybrid detector + LLM fuse (option C + LLM)

**New pure module `skills/strategy-knowledge/scripts/lib/mergeDetector.mjs`** exposing:

```
findMergeTarget({ catalog, newFrontmatter }) → { target, reason } | null
```

Rules, applied in order:

1. **Same-source lock.** If any catalog entry has `source === newFrontmatter.source`, return `{ target: entry, reason: 'same-source' }`. This is deterministic and the single strongest signal — it handles the BCIN-2681 case directly.
2. **Tag+title overlap heuristic.** Else iterate remaining entries. For each:
   - `sharedTags = |newTags ∩ entryTags|`
   - `titleJaccard = |newTitleTokens ∩ entryTitleTokens| / |newTitleTokens ∪ entryTitleTokens|` using lowercased `\w+` tokens minus a small stop-word set.
   - If `sharedTags >= 2 AND titleJaccard >= 0.4`, score = `sharedTags + titleJaccard`.
   - Pick the highest-scoring candidate. Return `{ target, reason: 'tag-title-overlap' }`.
3. **No match.** Return `null`.

The module is pure and unit-testable with seeded catalogs.

**Wire into the compile flow.** In `articleCompiler.mjs::compileFromLlmOutput`, after `validateAndPrepareArticle` succeeds and `cleanFm` is built, call `findMergeTarget` against the loaded catalog.

- **No target:** proceed with today's `buildSlug` → `findAvailableSlug` → write. Unchanged.
- **Target found:** enter fuse mode. Load `${articleDir}/${target.slug}.md` as `existingArticle`. Build a new prompt via `buildFuseCompilePrompt({ existingArticle, newRawContent, target, source, runKey, nowIso })` that tells the compiler to emit one unified article with:
  - `title`: retained from `target` unless the merge genuinely covers a broader topic (the prompt lets the compiler rewrite).
  - `type`: from `target`.
  - `tags`: union of both.
  - `source`: retained from `target`. For cross-source merges, extend `ALLOWED_FM_FIELDS` in `compilePromptBuilder.mjs` to include a new optional `source_history: ["<skill>/<runKey>", …]` field so the fuse output can list every contributing source without losing the primary key.
  - `source_files`: union.
  - `created_at`: from `target`.
  - `updated_at`: `nowIso`.
  - `status: draft`.
  - Body: merged Key Facts by topic, deduplicated; consolidated Evidence section; unified Related links.
  - The final file writes to `${articleDir}/${target.slug}.md` (same path) via `renameSync` through a `.tmp` file, preserving slug stability.

**Orchestrator vs in-process handoff.** Fuse mode runs as a **second** LLM call. Under `SPAWN_BRIDGE=orchestrator`:

- First compile call: the existing `spawn_manifest_compile.json` flow produces `llm_compile_output.md` and the compiler validates it.
- If `findMergeTarget` returns a target, the compiler emits a second manifest `spawn_manifest_fuse.json` with the fuse prompt and exits. On `--resume`, it reads the fuse LLM output, validates it the same way, and writes to the target path.

Under CLI bridges (`claude`, `codex`), the fuse call is in-process via `callBridge` — same two-pass shape, no manifest emission.

**Catalog-driven detection.** `loadCatalogSlugs` already reads `knowledge/_catalog.json`. Extend to `loadCatalogEntries` so `findMergeTarget` sees `{ slug, title, tags, source, type }` per entry. `_catalog.json` already carries these fields (see `catalogBuilder.mjs`).

### 3.3 One-shot migration CLI

Add `fuse` as a new subcommand in `skills/strategy-knowledge/scripts/run.sh`:

```
bash skills/strategy-knowledge/scripts/run.sh fuse --source qa-browser-test --run BCIN-2681
```

Behaviour:

1. Lookup all catalog entries with `source === "qa-browser-test/BCIN-2681"`. If zero or one, exit with message.
2. For ≥2: pick the oldest (lowest `created_at`) as the merge target; the rest become fuse inputs.
3. Read all inputs. Build a single fuse prompt from them. Invoke the same fuse flow as Stage 9 (orchestrator manifest or in-process).
4. On success: write unified article to the target slug. Delete (or rename with `.archived-YYYYMMDD` suffix behind an `--archive-instead-of-delete` flag) the non-target files. Reindex.
5. Print a summary: `Fused N articles into <target-slug>; archived/removed: [<slug-1>, <slug-2>, …]`.

The migration runs once against the BCIN-2681 trio. Result is committed to `knowledge/operational/` and ships as part of this change.

### 3.4 Testing plan

**Unit tests (pure, no I/O):**

- `lib/cost-tracker/tests/estimateTokensFromText.test.mjs` — already exists; verify it covers the `role: 'input'` vs `role: 'output'` split.
- `skills/qa-browser-test/scripts/test/costHookBridge.test.mjs` — `buildStageFileMap`:
  - 13-stage skeleton: only stages with files return entries.
  - Scenario expansion: `task.scenarios = [{ id: 'scenario-01' }, { id: 'scenario-02' }]` → two `execution::scenario-*` entries.
  - Empty task → non-scenario stages only.
- `skills/strategy-knowledge/scripts/test/mergeDetector.test.mjs` — `findMergeTarget`:
  - Same-source wins even when a cross-source candidate has higher tag overlap.
  - Cross-source: `sharedTags >= 2 AND titleJaccard >= 0.4` → match; strict below threshold → no match.
  - Empty catalog → `null`.
- `skills/strategy-knowledge/scripts/test/fusePromptBuilder.test.mjs` — prompt structure contains both articles, names the target slug, and demands the output frontmatter fields explicitly.

**Integration tests (real temp dir via `mkdtempSync`):**

- `skills/strategy-knowledge/scripts/test/articleCompiler.integration.test.mjs`:
  - Seed two same-source articles in a temp `knowledge/operational/`. Pre-seed `_catalog.json`. Call `compileFromLlmOutput` with a fabricated fuse output. Assert: one article remains at the target slug, second input deleted or archived, `updated_at` bumped, `created_at` preserved.
- `skills/qa-browser-test/scripts/test/costTrackerHook.integration.test.mjs`:
  - Seed a run dir with `task.json`, `final_report.md` containing a valid `## Usage` block, `test_progress.md` without any block (estimator fallback path), and two `scenario_result_*.json` files. Run aggregation. Assert the generated `cost_report.json` has correct per-stage rows and totals.

**Subprocess smoke tests:**

- Invoke `node skills/qa-browser-test/scripts/lib/costTrackerHook.mjs aggregate <tmpRunDir> --run-id TEST-42` via `spawnSync` and assert exit code 0 + file writes, confirming the main guard path fires.

### 3.5 Rollout

1. **PR 1 — cost tracker.** Ship `costHookBridge.mjs`, swap the hook, add the shared `usageReportingInstruction.mjs`, update every prompt builder, land unit+integration tests. No user-facing flag gates this — the new path is strictly broader.
2. **PR 2 — wiki dedup/fuse.** Ship `mergeDetector.mjs`, extend `catalogBuilder.mjs` to surface `source` per entry if it's not already there, wire fuse mode into `articleCompiler.mjs`, add the `fuse` CLI. Land the BCIN-2681 migration run in the same PR so the test environment shows one article, not three.
3. **Verification.** Re-run `bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681` (or a fresh smoke subset) and confirm:
   - `cost_report.md` has `block`/`estimated` rows for most stages; totals > 0.
   - Stage 9 does NOT create a 4th article; it fuses into the consolidated one.

## 4. Out of scope

The following were explicitly scoped out during brainstorming. Each is tracked in `TODOS.md`:

- **Capture Copilot `<usage>` stdout in `lib/spawn-bridge.mjs`.** Requires runtime changes we don't own today. Revisit only if the A+C port leaves input-side tokens unacceptably zeroed on a real run.
- **Cross-skill article fuse** (e.g., `qa-plan-orchestrator/BCIN-2681` ↔ `qa-browser-test/BCIN-2681`). Stays per-skill for now.
- **Scheduled/watched wiki reconciliation.** The one-shot CLI is sufficient; a scanner is YAGNI until we see drift volume data.

## 5. Open risks

- **Fuse prompt fidelity.** An LLM asked to fuse two long articles may lose detail. Mitigation: the fuse prompt explicitly forbids dropping Key Facts; the integration test seeds two articles with known distinctive facts and asserts all survive.
- **Catalog freshness.** `_catalog.json` drifts if articles are edited without a `reindex`. Mitigation: the fuse CLI calls `reindex` as its last step. Stage 9 already runs `reindex` as part of `bootstrap + collect + compile`.
- **Bridge semantics for two-pass.** Under `SPAWN_BRIDGE=orchestrator`, the two-pass shape requires careful state handling across `--resume`. Mitigation: reuse the existing pattern from `knowledgeInjector.mjs` — detect existence of `llm_fuse_output.md` as the "we're in pass 2" signal; emit manifest if missing, consume file if present.
- **Migration loss.** The one-shot migration deletes two of the three BCIN-2681 articles. Mitigation: default to archive (`.archived-YYYYMMDD` rename) and require `--delete` to hard-delete. Archive files stay in-repo for one release, then get a cleanup PR.

## 6. Acceptance criteria

- Fresh `qa-browser-test` run on any ticket: `cost_report.md` shows `≥ 8 / 13` stages with non-`not_reported` sources and non-zero totals.
- Second `qa-browser-test` run on the same ticket: `knowledge/operational/` has exactly one article for that source key after Stage 9 completes, `updated_at > created_at`.
- BCIN-2681 migration: one consolidated article remains; other two are archived; catalog is valid.
- All new unit + integration tests pass; `npm test` still green.
- No destabilisation of existing passing tests (regression suite green).

---

## Appendix A — current-state references

- `skills/qa-browser-test/scripts/lib/costTrackerHook.mjs` (target of Section 3.1 replacement)
- `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs` + `costHookBridge.mjs` (reference template)
- `lib/cost-tracker/usageParser.mjs::collectUsageReportsWithFallback` (reused)
- `lib/cost-tracker/tokenEstimator.mjs::estimateTokensFromText` (reused)
- `skills/strategy-knowledge/scripts/lib/articleCompiler.mjs::compileFromLlmOutput` (target of Section 3.2 extension)
- `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs::buildCompilePrompt` (sibling to new `buildFuseCompilePrompt`)
- `knowledge/_catalog.json` (read by `mergeDetector`)
- `knowledge/operational/*BCIN-2681*.md` (migration inputs)
