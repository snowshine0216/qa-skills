# Handoff Document
*Last updated: 2026-04-19 12:15 GMT+8*

## Goal

Fix two problems in `skills/qa-browser-test/` surfaced on the BCIN-2681 run:

1. **Cost report shows all zeros** (`output/qa-browser-test/BCIN-2681/cost_report.md`) — token coverage 1/13 stages, totals 0 across the board.
2. **Wiki injection creates duplicate articles every run** — three same-source articles for BCIN-2681 in `knowledge/operational/`, all `status: draft`, heavy Key Facts overlap.

**Worktree branch:** `claude/thirsty-williamson-8669a8` (this worktree).

---

## Current Progress

### Design Phase — ✅ COMPLETED

- Full design spec written and committed: [docs/superpowers/specs/2026-04-19-qa-browser-test-cost-tracking-and-wiki-dedup-design.md](docs/superpowers/specs/2026-04-19-qa-browser-test-cost-tracking-and-wiki-dedup-design.md)
- User-approved solution direction:
  - **Cost tracker: A + C** — port qa-plan-orchestrator's pattern (broad dynamic stage map + estimator fallback) *and* enforce `USAGE_REPORTING_INSTRUCTION` on every subagent prompt.
  - **Wiki dedup: Hybrid detector + LLM fuse** — same-source lock first, then tag+title overlap heuristic (≥2 shared tags, Jaccard ≥ 0.4). On match, re-prompt `qa-wiki-compiler` with both articles to emit one unified article written to the existing slug.
  - **One-shot migration CLI** — `bash skills/strategy-knowledge/scripts/run.sh fuse --source qa-browser-test --run BCIN-2681` to consolidate the three BCIN-2681 articles.
- Three "out of scope" items parked in [TODOS.md](TODOS.md).
- Design spec + TODOs committed: `a5f5042 docs: add design spec for qa-browser-test cost tracking fix + wiki dedup/fuse`.

### Planning Phase — ✅ COMPLETED

- TDD implementation plan written: [docs/superpowers/plans/2026-04-19-qa-browser-test-cost-tracking-and-wiki-dedup.md](docs/superpowers/plans/2026-04-19-qa-browser-test-cost-tracking-and-wiki-dedup.md)
- 26 bite-sized tasks, split into PR 1 (Tasks 1-12, cost tracker), PR 2 (Tasks 13-23, wiki fuse), and migration/verification/closeout (Tasks 24-26).
- Each task ships with: failing test → implementation → passing test → commit. Full code blocks included; no placeholders.
- Self-review confirms full spec coverage + no placeholders + type/name consistency across tasks.
- Plan has NOT been committed yet — stage + commit it before opening PRs so subagent-driven execution has an authoritative artifact to point at.

### Implementation Phase — ✅ COMPLETED

- PR 1 (cost tracker): costHookBridge + dynamic stage map + shared USAGE_REPORTING_INSTRUCTION + fallback parser. Verified on BCIN-2681 resume: coverage > 8/13.
- PR 2 (wiki dedup/fuse): mergeDetector + fusePromptBuilder + fuseManifestBuilder + cmd-fuse + articleCompiler fuse signal + run.sh fuse subcommand.
- BCIN-2681 migration: one consolidated article; one archived (duo not trio — third article was never created).
- All new + existing tests green (2343 tests across 236 files).

---

## What Worked

1. **Using qa-plan-orchestrator as the reference implementation.** Its `costHookBridge.mjs` + `collectUsageReportsWithFallback` pattern is already battle-tested — the plan ports it directly into `qa-browser-test` with per-scenario expansion.
2. **Treating same-source-key lock as the primary dedup signal.** All three BCIN-2681 duplicates share `source: qa-browser-test/BCIN-2681` — covers the concrete bug. Tag+title Jaccard is additive for future cross-run cases.
3. **Reusing the `cmd-compile.mjs` orchestrator two-pass pattern** for the fuse path: emit `spawn_manifest_fuse.json`, exit 0, orchestrator dispatches `qa-wiki-compiler`, `--fuse-output` resume writes the article. No new runtime plumbing.
4. **Wiring `_target` + `_archives` as side-channel fields on the fuse manifest** so the resume path has the target slug and archive list without re-running `findMergeTarget`.

---

## What Didn't Work

1. **Option A only (port without prompt enforcement).** Would have left ~5 stages on the `estimated` path forever because subagents would never self-report `## Usage`. User chose A+C — more prompt-builder edits but much stronger guarantee. Captured across Tasks 3-9 of the plan.
2. **Option A only for dedup (same-source lock alone).** Covers the observed bug but cross-run duplication is inevitable. User chose hybrid detector (C). Task 13 implements both rules.

---

## Next Steps

### Immediate — commit the plan

```bash
git add docs/superpowers/plans/2026-04-19-qa-browser-test-cost-tracking-and-wiki-dedup.md HANDOFF.md
git commit -m "docs: add TDD implementation plan for qa-browser-test cost + wiki-fuse fixes"
```

### Execute — subagent-driven (recommended)

Invoke `superpowers:subagent-driven-development` with the plan. Process: one task per subagent dispatch, review diff between tasks, fast iteration. Recommended checkpoint after Task 12 (PR 1 end) and Task 23 (PR 2 unit/integration end, before migration).

### Execute — inline alternative

Invoke `superpowers:executing-plans` to run batches in this session. Pause for user review at Task 12 and Task 23.

### Post-implementation verification (Task 25)

- Re-run `SPAWN_BRIDGE=orchestrator bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681`. Confirm `cost_report.md` shows ≥ 8/13 stages with non-`not_reported` sources and non-zero totals.
- Confirm `ls knowledge/operational/ | grep BCIN-2681 | grep -v archived` returns exactly one file.
- `npm test` green.

---

## Key Files & Locations

### Plan + Spec + TODOs
- [docs/superpowers/plans/2026-04-19-qa-browser-test-cost-tracking-and-wiki-dedup.md](docs/superpowers/plans/2026-04-19-qa-browser-test-cost-tracking-and-wiki-dedup.md) — **the authoritative plan (26 tasks)**
- [docs/superpowers/specs/2026-04-19-qa-browser-test-cost-tracking-and-wiki-dedup-design.md](docs/superpowers/specs/2026-04-19-qa-browser-test-cost-tracking-and-wiki-dedup-design.md) — the approved design spec
- [TODOS.md](TODOS.md) — three parked follow-ups under qa-browser-test

### PR 1 — Cost tracker (files to create)
- `lib/cost-tracker/usageReportingInstruction.mjs` + tests
- `skills/qa-browser-test/scripts/lib/costHookBridge.mjs` + tests
- `skills/qa-browser-test/scripts/test/costTrackerHook.integration.test.mjs`
- `skills/qa-browser-test/scripts/lib/reviewPromptBuilder.mjs` + tests (extracted from `runStage.mjs`)

### PR 1 — Cost tracker (files to modify)
- `skills/qa-browser-test/scripts/lib/costTrackerHook.mjs`
- `skills/qa-browser-test/scripts/lib/{depClassifierBuilder,finalReportBuilder,testPlanBuilder,scenarioRunner,standaloneFileCreatorBuilder,suggestionAgent,runStage}.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` (refactor import)
- `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs` (append instruction)
- `.claude/agents/{qa-dep-classifier,qa-test-planner,qa-test-reviewer,qa-scenario-executor,qa-standalone-file-creator,qa-run-summarizer,qa-wiki-compiler,improvement-suggester}.agent.md` (audit for `## Usage` rule)

### PR 2 — Wiki fuse (files to create)
- `skills/strategy-knowledge/scripts/lib/{mergeDetector,fusePromptBuilder,fuseManifestBuilder,cmd-fuse}.mjs` + tests
- `skills/strategy-knowledge/scripts/test/{articleCompiler.mergeSignal,articleCompiler.fuseWrite,cmd-compile.fuseEmit,fuse.integration}.test.mjs`

### PR 2 — Wiki fuse (files to modify)
- `skills/strategy-knowledge/scripts/lib/{articleCompiler,cmd-compile,compilePromptBuilder}.mjs`
- `skills/strategy-knowledge/scripts/run.sh` (add `fuse` subcommand)

### Reference implementations (read-only — copy patterns from)
- `skills/qa-plan-orchestrator/scripts/lib/{costHookBridge,costTrackerHook}.mjs`
- `lib/cost-tracker/usageParser.mjs::collectUsageReportsWithFallback`
- `lib/cost-tracker/tokenEstimator.mjs::estimateTokensFromText`
- `skills/strategy-knowledge/scripts/lib/{compileManifestBuilder,cmd-compile}.mjs`

### Input data for migration (Task 24)
- `knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md` (oldest — migration target)
- `knowledge/operational/status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681.md`
- `knowledge/operational/system-status-schedule-api-date-format-and-banner-verification-bcin-2681-sc-01-BCIN-2681.md`
- `output/qa-browser-test/BCIN-2681/cost_report.md` (current all-zero output)

---

## Context & Notes

- **Node 22 required.** `source "$HOME/.nvm/nvm.sh" && nvm use 22` before running tests.
- **SPAWN_BRIDGE = orchestrator** is the production mode. All two-pass (compile → fuse) flows use manifest + resume semantics, mirroring `cmd-compile.mjs`.
- **TDD is mandated** by CLAUDE.md. Every task in the plan starts with a failing test.
- **Pure + I/O separation** is mandated. `mergeDetector`, `buildStageFileMap`, `buildFuseCompilePrompt`, `buildFuseManifest` are pure; file I/O lives in the hook/CLI boundary.
- **Auto mode** was active for this session — user prefers action over confirmation loops once a design is approved.

### Design Decision Log
- **A+C over A-only for cost tracker** — A is minimum viable but leaves 5 stages on `estimated` because subagents would never self-report without prompt enforcement. C closes that gap.
- **C over A for dedup detection** — same-source alone covers the observed bug but cross-run duplication is inevitable. Hybrid handles both without adding LLM cost (detection stays mechanical; only the fuse step hits an LLM).
- **LLM fuse over mechanical append** — appending bullets produces messy articles with repeated Key Facts. LLM fuse lets the compiler consolidate and rewrite.
- **Archive-by-default on migration** — `.archived-YYYYMMDD` rename over hard delete; users often realise days later a merged article missed a fact.
- **`SPAWN_MANIFEST_FUSE:` stdout token (distinct from `SPAWN_MANIFEST:`)** — lets the orchestrator wrapper distinguish "dispatch qa-wiki-compiler for compile" vs "dispatch qa-wiki-compiler for fuse" without parsing the manifest body.

### Start Your Next Session
```
continue from HANDOFF.md — design and plan are done and approved.
Run /superpowers:subagent-driven-development against
docs/superpowers/plans/2026-04-19-qa-browser-test-cost-tracking-and-wiki-dedup.md,
starting from Task 1 (extract USAGE_REPORTING_INSTRUCTION to lib/cost-tracker/).
```
