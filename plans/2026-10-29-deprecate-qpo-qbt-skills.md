# Plan: Deprecate qa-plan-orchestrator, qa-browser-test and companion skills

Date: 2026-10-29 · Branch: `claude/deprecate-qa-ci-skills-de3819` · Status: DRAFT (awaiting decisions D1–D4)

## 1. Scope

Remove these skills, their tests, their owned agents and the infrastructure that exists only to serve them:

| Skill | Tracked files | Test files | Notes |
|---|---:|---:|---|
| `qa-plan-orchestrator` (qpo) | 3,689 | 900 | Has its own `package.json` and vitest config |
| `qa-browser-test` (qbt) | 1,504 | 677 | |
| `qa-plan-gap-miner` | 71 | 33 | Own `package.json` |
| `qa-artifact-map` | 70 | 29 | No `.claude/skills` symlink |
| `android-jobs-analyze` | 14 | 6 | |
| `ci-batch-report` | 0 | 0 | **Already deleted** in `d8a69d816`. Nothing to do except check for stray references |

That is about 5,350 files and 1,645 test files. Commit `d8a69d816` ("drop unused skills") already did this kind of removal, so this plan follows its layout: delete the skill dirs, symlinks and agents in all three runtimes, fix `.codex/claude-agent-migration.json`, the agent-definition tests, `package.json`, `README.md` and `CLAUDE.md`.

The six skills are not standalone. Surviving code imports from them. Sections 2 and 3 cover those links. They are the real work.

## 2. Hard couplings (surviving code imports deprecated code)

| # | Consumer | What it imports | Proposed handling |
|---|---|---|---|
| C1 | `skills/qa-wdio-author` (8 prod files) | 8 qpo modules, about 466 lines: `structuredHalt`, `automationRequirements/schema`, `clarification/{closure,consumerGate}`, `risk/semanticId`, `qaPlanGrammar/*`, `renderAutomationSuggestions` | **D1.** Recommended: move them into `lib/qa-plan-contract/` with their tests. Then repoint the imports |
| C1b | `qa-wdio-author/.../latestQaPlanHint.mjs` | Reads `output/qa-plan-orchestrator/<key>/runs/*/qa_plan_final.md` | Keep it as a fallback that only reads, or require an explicit `--plan` path (part of D1) |
| C2 | `tools/run-dashboard` (`skillRegistry.mjs`, `server.mjs`, `artifactOwnership.mjs`) | qpo phase pipeline, generator env, legend notes, ablation/v5/v6 benchmark pipelines; qbt stage pipeline, legend, live progress | **D2.** Recommended: drop the qpo/qbt registry entries and the plan-quality-trial views. Keep the dashboard for the skills that remain |
| C3 | `tools/knowledge-dashboard/lib/evaluation*.mjs`, `reviewBundles.mjs` | `qpo/benchmarks/knowledge-corpus/lib/*` (160 files: case definitions, suite runner, reference-plan validator) | **D3.** Recommended: move `benchmarks/knowledge-corpus` to `skills/strategy-knowledge/benchmarks/knowledge-corpus`. It evaluates the knowledge corpus, not plan generation. `cmd-evaluate-corpus.mjs` already calls it |
| C4 | `skills/strategy-knowledge/.../feedbackEvidenceValidator.mjs` | `qbt/.../coverage-contract/feedbackRecorder.mjs` | Move the pure validator pieces into strategy-knowledge, or delete the qbt-feedback ingest path (it has no producer once qbt is gone) |
| C5 | `lib/eval-harness/run-eval.mjs` | qpo `qa-plan-v2` and qbt benchmark adapters | Remove both adapter entries. Keep `retrieval-self-citation` |
| C6 | `lib/run-trace/planQualityTrialSource.mjs` (+ `migrate.mjs`) | `qpo/benchmarks/plan-quality/campaigns` | Delete plan-quality-trial support (it depends on D2) |

## 3. Soft couplings (data or naming only, no imports)

- **qa-summary**: by default it reads `output/qa-plan-orchestrator` (`runtime-sources.json`, `phase0.mjs`, `phase1.mjs`). `PLANNER_PLAN_PATH` already lets you point it at another plan. Change the default and the error text to "bring your own plan". Keep parsing the qpo header format so old plans still work.
- **strategy-knowledge**: `rawCollector` / `cmd-collect` list `qa-plan-orchestrator` and `qa-browser-test` as sources. Drop them from the list of valid sources. Articles already compiled in `knowledge/` stay.
- **strategy-object-inventory** `sync-run` (`resultToInventory.mjs`, `inventoryLock.mjs`): it only takes qbt run results. Remove the `sync-run` verb (and its tests and SKILL.md section).
- **lib/strategy-test** (`runBinding.mjs`, `runnerCli.mjs`, `sessionRunner.mjs`): has repair and binding code for qbt runs. Remove the qbt-only branches and keep the standalone strategy-test path.
- **Shared lib that only these skills used**: `lib/fixture-capabilities.mjs`, `lib/inventorySeedBlock.mjs`, `lib/inventoryMatchPlan.mjs`, `lib/cost-tracker/suggestionManifest.mjs`, the qpo/qbt parts of `lib/run-trace` (phase/stage registries, `agentRegistry`), `lib/github-issue-creator` (lifted from qbt). Before deleting each one, confirm it has no importer left (see step 5).
- **defects-analysis / single-defects-analysis / qa-summary** use `qa-reviewer`. Only comments mention qpo. Update those comments only.
- `.env.example`: remove the qbt Stage 6 and qpo XF-audit blocks.

## 4. Agents

**Delete** (in `.claude/agents`, `.github/agents`, `.codex/agents/*.toml`, and in `.codex/claude-agent-migration.json`):
`android-console-log-analyzer`, `android-image-comparison-reviewer`, `qa-artifact-map-summarizer`, `qa-capability-draft-resolver`, `qa-capability-summarizer`, `qa-clarification-analyzer`, `qa-compress`, `qa-coverage-mapper`, `qa-dep-classifier`, `qa-evidence-{confluence,figma,github,jira}`, `qa-frozen-evidence-capture`, `qa-gap-analyzer`, `qa-object-creator`, `qa-outline-section-drafter`, `qa-plan-comparator`, `qa-plan-eval-case-runner`, `qa-quality-refactor`, `qa-refactor`, `qa-refine-diff`, `qa-repro-reporter`, `qa-run-summarizer`, `qa-scenario-executor`, `qa-spine-resolver`, `qa-standalone-file-creator`, `qa-subcategory-drafter`, `qa-test-planner`, `qa-test-reviewer`, `qa-topcategory-drafter`, `qa-xf-auditor`, `improvement-suggester` (only `lib/cost-tracker` and `lib/run-trace` use it, for qbt).

**Keep** (other skills still use them): `implementer`, `qa-reviewer`, `qa-wiki-compiler`, `image-comparison-reviewer` (jenkins), `testing-plan-generator` (single-defects-analysis), `qa-summary-refactor`, `qa-wdio-planner`, `rca-writer`, `explain-defect-writer`, `locale-*`.

Also fix `lib/codex-agents` and `lib/tests/{agentDefinitions,codexAgentDefinitions}.test.mjs`.

## 5. Test infrastructure

- Delete `test-support/qpo-ratchet/`, `test-support/qbt-ratchet/`, `test-support/qbt-environment/` and their tests in `test-support/tests/qpoRatchet*.test.mjs` (about 15 files).
- `test-support/trace-ratchet/baseline.json`: remove the 19 qpo/qbt entries.
- `test-support/isolationGate.mjs`: remove the qpo/qbt test paths and the `output/qa-plan-orchestrator` checks. Keep the knowledge-catalog checks.
- `test-support/testRoots.mjs`, `childTimeouts.mjs`, `spawnBudgetExemptions.json`, `unboundedExecAllowlist.json`, `classFloorAllowlist.json`, `knowledge-corpus-doc-sync.mjs`: remove qpo/qbt entries (the last one moves with D3).
- `test-setup/{parity-map,capability-fetch,npm-prefix}-isolation.mjs`: delete them if only qpo used them.
- Bash tests: `tests/qpo_refine.sh`, `tests/qa_plan_refine_arm_flag.sh`, `tests/qa_browser_run_boundary.sh`, `tests/qa_browser_repro_report.sh`, `tests/bash/qa-plan-phase4c-gate.bats`, `tests/bash/orchestrator-paths.bats`. Remove qpo/qbt cases from `run-sh-help-no-nvm.bats`, `run-sh-usage-exec-budget.bats`, `capture-lesson.sh`, `run_trace_main_root.sh`.
- `lib/run-trace/tests/fixtures/bcin8194-phase4a/` and the run-trace tests that only exist for qpo/qbt layouts.
- `lib/tests/qaSkillDocumentationLinks.test.mjs`, `qaSkillDocumentationDiagrams.test.mjs`, `noWorktreeLocalOutputRoot.test.mjs`: remove the qpo/qbt rows.
- `package.json`: remove the 13 `eval:*`, `canary:*`, `check:fixtures` and `ratchet:qpo|qbt*` scripts. Move `eval:wiki-retrieval` and `eval:capability-article` only if D3 moves their benchmark. Delete `skills/{qpo,gap-miner,artifact-map}/package*.json` and `vitest.config.js`.
- `.githooks/`: check for a qpo-ratchet hook and remove it.

To find anything left, run this after each step:
```bash
git grep -nE 'qa-plan-orchestrator|qa-browser-test|qa-plan-gap-miner|qa-artifact-map|android-jobs-analyze|ci-batch-report' -- ':!docs' ':!plans' ':!knowledge' ':!.scratch' ':!.superpowers' ':!CHANGELOG.md'
```

## 6. Docs

- **Update** the live docs: `README.md`, `CLAUDE.md` (Spawn Bridge section names qpo/qbt), `AGENTS.md`, `CONTEXT.md`, `TODOS.md`, `docs/reference/*`, `docs/agents/*`, `docs/qa-plan-testing-lifecycle.md`, `skills/strategy-test` and `skills/strategy-knowledge` SKILL.md/README, and `tools/qa-plan-portal` (it publishes qpo plans; decide keep or remove with D2).
- **Leave as history**: dated design folders (`docs/2026-*`, `docs/superpowers`, `docs/handoffs`, `docs/plans`, `plans/*`, `.scratch`, `.superpowers`). They describe past work. If they show up in doc-link tests, exclude them.
- **ADR**: add `docs/adr/00NN-retire-qpo-qbt.md` saying what was removed, why, and the last commit SHA that still has the code (the restore point).
- `CHANGELOG.md` + `VERSION`: minor bump (this removes features).
- `knowledge/` articles that qpo/qbt produced stay. They are still valid knowledge for strategy-knowledge.

## 7. Decisions needed

| ID | Question | Recommendation |
|---|---|---|
| D0 | Hard delete or soft deprecate (mark deprecated + `disable-model-invocation`, delete later)? | **Hard delete**, as in `d8a69d816`. Git history plus a tagged restore point (`pre-qpo-qbt-retirement`) keeps everything recoverable |
| D1 | qa-wdio-author: move the qpo contract modules into `lib/`, or deprecate qa-wdio-author as well? | **Move to `lib/qa-plan-contract/`.** The modules are small (466 lines, almost no imports) and qa-wdio-author is still active (last change 2026-10-27) |
| D2 | run-dashboard / qa-plan-portal: keep them for the remaining skills, or remove them? | **Keep run-dashboard** and remove its qpo/qbt entries. Remove qa-plan-portal if qpo was its only producer |
| D3 | Knowledge-dashboard evaluation: move `knowledge-corpus` into strategy-knowledge, or drop the evaluation feature? | **Move.** strategy-knowledge already owns the CLI that runs it |
| D4 | strategy-object-inventory `sync-run`: remove it, or keep it as a generic importer? | **Remove.** qbt was its only producer |

## 8. Execution order (one PR, a few reviewable commits)

1. **Restore point.** Tag `pre-qpo-qbt-retirement` on `main` (local; push only on approval).
2. **Extract, before deleting** (TDD: move the tests with the code and confirm they pass in the new place):
   a. D1: qpo contract modules → `lib/qa-plan-contract/` + repoint qa-wdio-author.
   b. D3: `knowledge-corpus` → strategy-knowledge + repoint knowledge-dashboard and `cmd-evaluate-corpus`.
   c. C4: move the feedback validator pieces into strategy-knowledge.
   Run the full suite here. Everything must pass before anything is deleted.
3. **Cut the consumers.** Run-dashboard registry (D2), eval-harness adapters, run-trace plan-quality and qpo/qbt registries, strategy-test qbt branches, inventory `sync-run`, qa-summary default path, strategy-knowledge source list.
4. **Delete** the six skill dirs, the 4 `.claude/skills` symlinks, the 34 agents in all 3 runtimes, and the qpo/qbt tests under `test-support`, `test-setup`, `tests` and `lib`.
5. **Prune orphan shared lib code.** For each candidate in section 3, confirm it has no importer left, then delete it.
6. **Docs, ADR, CHANGELOG, VERSION.**
7. **Verify** (next section), then open a draft PR.

Commits 2a–2c can run as separate subagent slices (each one only touches its own files). Steps 3–5 depend on 2 and must run in order.

## 9. Verification

| Check | Command | Pass condition |
|---|---|---|
| Unit + integration | `npm test` | Green, except the reds already present at HEAD (`reference_qa_skills_false_test_failures`). Prove those against a detached worktree of HEAD |
| Bash | `npm run test:bash` and `bash tests/*.sh` | Green |
| Isolation | `npm run test:isolation` | Green |
| Trace ratchet | `npm run ratchet:trace` | Green, with the baseline pruned |
| Residual refs | the `git grep` in section 5 | Only intentional hits (qa-summary legacy header parser, history) |
| Dangling imports | `node --check` plus a vitest import-graph run over `lib/ skills/ tools/` | No `ERR_MODULE_NOT_FOUND` |
| Agent defs | `lib/tests/agentDefinitions.test.mjs`, `codexAgentDefinitions.test.mjs` | Green, three-runtime parity holds |
| Dashboards | Playwright on run-dashboard and knowledge-dashboard (desktop + mobile), evidence in `output/playwright/` | They load. Evaluation tab works from its new path |
| qa-wdio-author smoke | its `scripts/test` suite + one `--help` subprocess run | Green |

## 10. Risks

- **Deleting 5,000+ files makes review hard.** Keep the extract commits (step 2) separate and small. Make the delete commit purely mechanical.
- **Someone still needs qpo/qbt output.** `output/` is not tracked and is not touched. The old runs stay readable, and qa-summary still parses old plans.
- **CI or Jenkins jobs call the removed scripts.** `Jenkinsfile` and `jenkins/` have no direct references, but check external Jenkins jobs for `skills/qa-browser-test` and `skills/qa-plan-orchestrator` paths before merging.
- **The memory index has many qpo/qbt reference notes.** After merge, mark them historical or prune them.
