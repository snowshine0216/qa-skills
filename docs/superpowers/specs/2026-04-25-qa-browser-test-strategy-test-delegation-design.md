# qa-browser-test → strategy-test delegation

**Date:** 2026-04-25
**Status:** Approved (brainstorming gate)
**Scope:** `skills/qa-browser-test/`, `bin/strategy-test-run`, supporting libs

## Goal

Replace `qa-browser-test`'s coupling to the `strategy-knowledge` wiki (the
`/knowledge/` retrieve + compile pipeline) with delegation to the
`strategy-test` knowledge skill. After this change, `strategy-test` is the
single source of operational knowledge for browser testing — both at read time
(scenario authoring + execution) and at write time (capturing what was learned
during a run).

## Decisions (from brainstorming, locked)

1. **Full replacement.** All `strategy-knowledge` calls in `qa-browser-test`
   are removed. The `lib/wiki-retrieval.mjs` module stays in the repo (other
   skills consume it), but `qa-browser-test` no longer imports it.
2. **Lazy execution.** Subagents at every stage that previously received
   pre-injected wiki text now invoke `Skill({skill:"strategy-test"})`
   themselves and read only the topic files relevant to their task.
3. **Lifecycle wrap.** Stage 1 calls `strategy-test-run begin`. The new
   terminal stage `knowledge_save` calls `strategy-test-run finalize`. Per
   discovery, scenario subagents call `strategy-test-run capture-finding`
   directly via `Bash` while they execute.
4. **No pre-injection at any stage.** Old Stage 2 (Knowledge Retrieval) and
   old Stage 8 (Learning Capture) are deleted outright.
5. **Stage 6 also delegates.** Object-creator and standalone-file-creator
   subagents run under the same delegation contract as the test executors.

## New stage map

| New # | Name | Status of stage |
|---|---|---|
| 1 | `init` | Extended — also runs `strategy-test-run begin <run-id>` |
| 2 | `dependency_classification` | Subagent invokes `Skill(strategy-test)` |
| 2.5 | `profile_collection` | Unchanged |
| 3 | `test_plan` | Subagent invokes `Skill(strategy-test)` |
| 4 | `review` | Subagent invokes `Skill(strategy-test)` |
| 4.5 | `user_plan_approval` | Unchanged |
| 5 | `object_creation` | `qa-standalone-file-creator` subagents invoke `Skill(strategy-test)`. Orchestrator (which drives the browser for strategy objects directly) also invokes `Skill(strategy-test)` before any object creation step in its own context. |
| 6 | `execution` | Executor invokes `Skill(strategy-test)` + calls `capture-finding` per discovery |
| 7 | `knowledge_save` | NEW — runs `strategy-test-run finalize`. Replaces old `knowledge_injection` |
| 8 | `final_report` | Reads cost report from strategy-test run dir |
| 8.5 | `suggestion_generation` | Reads cost report from strategy-test run dir |
| 9 | `github_issues` | Unchanged |

**Removed stages:** `knowledge_retrieval` (old #2) and `learning` (old #8).

## Architecture

```text
qa-browser-test run
├── Stage 1 (init)            ──► strategy-test-run begin <run-id>
│                                   └─► output/strategy-test/runs/<run-id>/
│                                       (run.json.strategy_test_run_dir captures path)
├── Stage 2 (dep classify)    ──► subagent: Skill(strategy-test) + classify
├── Stage 2.5 (profiles)        unchanged
├── Stage 3 (test plan)       ──► subagent: Skill(strategy-test) + plan
├── Stage 4 (review)          ──► subagent: Skill(strategy-test) + review
├── Stage 4.5 (approval)        unchanged
├── Stage 5 (object creation) ──► subagents: Skill(strategy-test) + create
├── Stage 6 (execution)       ──► subagent: Skill(strategy-test) + drive browser
│                                   + capture-finding inline per discovery
├── Stage 7 (knowledge_save)  ──► strategy-test-run finalize
│                                   └─► cost_report.{json,md}
│                                       staged edits to skills/strategy-test/**
├── Stage 8 (final report)      reads <strategy-test-run-dir>/cost_report.json
├── Stage 8.5 (suggestions)     reads <strategy-test-run-dir>/cost_report.json
└── Stage 9 (gh issues)         unchanged
```

## Components

### 1. Run-dir wiring

Stage 1 runs `strategy-test-run begin <qa-run-id> --json`, parses the returned
run-dir path, and persists it on `run.json` as
`run.json.strategy_test_run_dir`. Same value is exported to all spawned
subagents through env `QA_STRATEGY_TEST_RUN_DIR` and embedded in the manifest
prompt text so the subagent can read it without trusting env propagation.

If `begin` fails, Stage 1 fails hard with a clear error pointing at
`bin/strategy-test-run`. No subagent prompt is buildable without this path.

### 2. Universal subagent preamble

New shared builder: `skills/qa-browser-test/scripts/lib/strategyTestPreamble.mjs`.

```text
## Preflight

1. Invoke `Skill({skill:"strategy-test"})`. This loads the topic map.
2. Read only the files your task touches — domain-skills/*, interaction-skills/*,
   workflows/* under skills/strategy-test/. Do NOT read the whole tree.
3. STRATEGY_TEST_RUN_DIR = <absolute path>
4. When you discover a durable finding, save it via Bash:
   `bin/strategy-test-run capture-finding "<STRATEGY_TEST_RUN_DIR>" --from-file <finding.json> --json`
   The finding JSON must match strategy-test's findingSchema.
   (Stages 2-5 typically discover nothing; Stage 6 is the active capture point.)
```

This preamble is prepended to every subagent prompt produced by
`depClassifierBuilder.mjs`, `testPlanBuilder.mjs`, `reviewPromptBuilder.mjs`,
`standaloneFileCreatorBuilder.mjs`, and `scenarioRunner.mjs`. Stage 5 strategy
object creation is orchestrator-driven (no subagent) — the orchestrator's own
emit prompt (`spawn_manifest_objects.json` instructions) gains the same
preflight block so the main session also invokes `Skill(strategy-test)` before
driving the browser.

It replaces the old `WIKI_INJECTED: N articles` marker block. There is no
generated content marker — discipline is enforced by the prompt contract and
output verification (the orchestrator's existing `output_file` check on each
spawn).

### 3. Finding capture path (Stage 6)

The scenario executor calls `capture-finding` inline via Bash whenever it
discovers a durable insight. One Bash call per finding. Findings still appear
in the scenario's output JSON `lessons_out` field so `final_report.md` can
surface them, but the strategy-test run dir is the authoritative store.

The orchestrator does NOT post-process `lessons_out` into capture-finding
calls. Capture is the subagent's responsibility while it has live context.
This avoids the schema-translation layer between the qa-browser-test JSON
shape and the strategy-test finding schema.

### 4. Stage 7 — `knowledge_save`

```text
strategy-test-run finalize <strategy-test-run-dir> --json
```

On success: writes `cost_report.{json,md}` into the run dir and stages
consolidated edits to `skills/strategy-test/**` for the user's next PR review.
Stage marks `completed`.

On failure: stage marks `skipped` with `reason` field. Pipeline continues
(non-fatal — mirrors current `knowledge_injection` behavior). The error
message and a copy-pasteable retry command are printed.

Idempotent on `--resume`: if `cost_report.json` already exists in the run dir,
the stage marks `completed` without re-running finalize.

### 5. Cost report redirect

Stages 8 (`final_report`) and 8.5 (`suggestion_generation`) currently read
`output/qa-browser-test/<run-id>/cost_report.json` written by
`costTrackerHook.mjs`. They are redirected to read from
`<strategy-test-run-dir>/cost_report.json` (the artifact written by
`strategy-test-run finalize`).

`costTrackerHook.mjs` and `costHookBridge.mjs` are deleted from
`qa-browser-test`. Cost accumulation is owned by `strategy-test-run record-usage`,
which subagents already feed via the `<usage>` block contract documented in
`skills/strategy-test/SKILL.md`.

### 6. task.json + run.json schema updates

**`task.json`** (`workflowState.mjs::defaultTask`):

`stages` map drops two entries and renames one:
- Remove `knowledge_retrieval`
- Remove `learning`
- Rename `knowledge_injection` → `knowledge_save`

New stages map (in order, matches `STAGE_ORDER`):

```json
{
  "init": {...},
  "dependency_classification": {...},
  "profile_collection": {...},
  "test_plan": {...},
  "review": {...},
  "user_plan_approval": {...},
  "object_creation": {...},
  "execution": {...},
  "knowledge_save": {...},
  "final_report": {...}
}
```

`STAGE_ORDER` constant updated to match.

Note: `suggestion_generation` and `github_issues` are not part of
`STAGE_ORDER` today (they live outside `defaultTask`). Keep that pattern
unchanged.

**`run.json`** (`workflowState.mjs::defaultRun`):

- Add `strategy_test_run_dir: null` (populated by Stage 1).
- Remove `knowledge_retrieval_completed_at`.
- Remove `learning_completed_at`.
- Rename `knowledge_injection_completed_at` → `knowledge_save_completed_at`.
- Keep all other fields.

Resulting `defaultRun` shape:

```json
{
  "run_id": "...",
  "strategy_test_run_dir": null,
  "started_at": "...",
  "updated_at": "...",
  "last_active_stage": null,
  "init_completed_at": null,
  "dependency_classification_completed_at": null,
  "profile_collection_completed_at": null,
  "test_plan_completed_at": null,
  "review_completed_at": null,
  "user_plan_approval_completed_at": null,
  "object_creation_completed_at": null,
  "execution_completed_at": null,
  "knowledge_save_completed_at": null,
  "final_report_completed_at": null,
  "spawn_history": [],
  "summary": null
}
```

### 7. Deletions (qa-browser-test scope)

- `scripts/lib/wikiPromptHelpers.mjs`
- `scripts/lib/wikiQueryBuilder.mjs`
- `scripts/lib/costHookBridge.mjs`
- `scripts/lib/costTrackerHook.mjs`
- `scripts/lib/learningCapture.mjs`
- `scripts/capture-lesson.sh`
- `runStage.mjs::runKnowledgeRetrieval` and `runStage.mjs::runLearningCapture`
  functions, plus their entries in `STAGE_HANDLERS`
- Stage-7 per-scenario wiki refresh block in `runStage.mjs` (the
  `wiki_knowledge_<id>.md` snapshot writer)
- All `WIKI_INJECTED` preflight text in remaining prompt builders
- Run artifacts: `context/wiki_knowledge.md`, `context/knowledge_gaps.json`,
  `context/wiki_knowledge_<id>.md`, `lessons_learned.md`

Files that stay (used by other consumers): `lib/wiki-retrieval.mjs`,
`lib/tryImportWiki.mjs`. `qa-browser-test` simply stops importing them.

## Data flow (happy path)

```text
Stage 1 ──► strategy-test-run begin
              │
              └─► run.json.strategy_test_run_dir
                    │
All subagent prompts ◄─ env QA_STRATEGY_TEST_RUN_DIR + inline path
                    │
Stage 6 subagent ──► capture-finding (per discovery, inline Bash)
                    │
                    └─► (strategy-test internal layout — not coupled to qa-browser-test)
                          │
Stage 7 ──► strategy-test-run finalize
              │
              ├─► <strategy-test-run-dir>/cost_report.{json,md}
              └─► staged edits to skills/strategy-test/**
                    │
Stage 8 / 8.5 ──► read <strategy-test-run-dir>/cost_report.json
```

## Error handling

| Failure | Handling |
|---|---|
| `strategy-test-run begin` fails in Stage 1 | Stage 1 fails hard. Error points at `bin/strategy-test-run`. No retry (the run cannot proceed). |
| Subagent can't find strategy-test via `Skill()` | Subagent emits `ABORT: strategy-test skill not available`. Mirrors today's `ABORT: Missing WIKI_INJECTED marker` contract. The orchestrator's existing retry guard (max 3 attempts) re-spawns. |
| Subagent silently skips the preflight | No content marker is generated. Discipline enforced via prompt contract + the existing `output_file` existence check on each spawn. |
| `capture-finding` fails mid-scenario | Subagent logs the error, continues testing. Findings remain in scenario JSON `lessons_out` field. Orchestrator surfaces these in `final_report.md` so they are not lost — re-capture is left as a manual follow-up. |
| `strategy-test-run finalize` fails | Stage 7 marks `skipped` with `reason`. Non-fatal. Advisory retry command printed. Pipeline continues to Stage 8. |
| `cost_report.json` missing when Stage 8/8.5 reads it | Degrade gracefully: skip cost-related sections, continue with final report / suggestions. |
| Parallel qa-browser-test runs finalize concurrently | Findings are isolated per run-dir, so capture is safe. The consolidator's git staging could conflict on `skills/strategy-test/**`. Documented as a known limitation in v1; recommend serializing finalize in CI by acquiring a file lock at the repo root. |

## Testing

Per repo CLAUDE.md: TDD, tests live in dedicated `test/` subfolders, minimum
mocks. All new tests written before the corresponding implementation.

**Unit (no mocks)**

- `strategyTestPreamble.buildPreamble({ runDir })` — pure string builder.
  Verifies the path appears, the `Skill({skill:"strategy-test"})` instruction
  is present, and the `capture-finding` snippet quotes the path correctly.
- `workflowState.defaultTask` — verifies the new `stages` map (order, names,
  no orphan `knowledge_retrieval` / `learning`, `knowledge_save` present).
- `workflowState.defaultRun` — verifies presence of
  `strategy_test_run_dir: null` and the renamed
  `knowledge_save_completed_at`.
- `STAGE_ORDER` constant — frozen array snapshot test.

**Integration (real `mkdtempSync`, real `bin/strategy-test-run` via spawnSync)**

- Stage 1 against a fresh temp dir: assert `output/strategy-test/runs/<id>/`
  is created, `usage_instruction.txt` exists, and
  `run.json.strategy_test_run_dir` is populated.
- Stage 6 finding capture: stub one scenario subagent's output JSON with a
  finding, run capture-finding via Bash inside the test, assert the strategy-
  test run dir contains the finding artifact.
- Stage 7 finalize: real finalize against a test run dir with one captured
  finding, assert `cost_report.json` is written. Re-run with `--resume`,
  assert idempotency (no second finalize call).

**Subprocess smoke test**

- `run.sh --dry-run` exits 0 with the new pipeline. No strategy-knowledge
  imports or `WIKI_INJECTED` markers in any spawn manifest.

**Removed tests**

- All `wiki*.test.mjs`, `learningCapture.test.mjs`, `costHookBridge.test.mjs`
  in `skills/qa-browser-test/scripts/test/`. Wiki-related fixtures.

**Migration**

- This is a breaking change. Old runs cannot resume on the new release.
  `run.sh --resume` of a pre-existing run dir without
  `strategy_test_run_dir` set must fail fast with a clear error pointing at
  starting a fresh run.

## Out of scope

- Touching the `lib/wiki-retrieval.mjs` module itself or any other consumer
  of `strategy-knowledge` (defects-analysis, qa-summary, etc.).
- Replacing `strategy-knowledge` globally across the repo.
- A v1 lock for parallel `finalize` calls — documented as a limitation; can
  be added if it bites in practice.
- Per-step finding capture inside playwright-cli — only scenario-level
  findings are captured; finer granularity stays a future improvement.
- Replaying old runs: explicitly not supported; clear error on attempt.
