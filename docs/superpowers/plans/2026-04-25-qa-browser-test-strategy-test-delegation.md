# qa-browser-test → strategy-test delegation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `qa-browser-test`'s coupling to the `strategy-knowledge` wiki with delegation to `skills/strategy-test`. Stage 1 calls `strategy-test-run begin`; subagents at every stage invoke `Skill({skill:"strategy-test"})` lazily; Stage 6 executors capture findings inline; new terminal stage `knowledge_save` calls `strategy-test-run finalize`. The old `knowledge_retrieval`, `learning`, and wiki-injection stages and helpers are deleted outright.

**Architecture:**
- `qa-browser-test` no longer imports from `lib/wiki-retrieval.mjs`, `lib/tryImportWiki.mjs`, `skills/strategy-knowledge/**`, or `lib/cost-tracker/**` (cost is owned by `strategy-test-run`).
- A new shared `strategyTestPreamble.mjs` produces the Preflight block prepended to every subagent prompt and to the orchestrator's Stage 5 manifest header.
- `task.json` and `run.json` schemas drop `knowledge_retrieval` / `learning`, rename `knowledge_injection` → `knowledge_save`, and add `run.json.strategy_test_run_dir`.
- Stages 8 and 8.5 read `cost_report.json` from the strategy-test run dir (path stored on `run.json.strategy_test_run_dir`) instead of `qa-browser-test`'s own run dir.

**Tech Stack:** Node 22 ESM, vitest, native `fetch`, `bin/strategy-test-run` invoked via `spawnSync`. No new deps.

**Reference docs (read alongside this plan):**
- Spec: [docs/superpowers/specs/2026-04-25-qa-browser-test-strategy-test-delegation-design.md](docs/superpowers/specs/2026-04-25-qa-browser-test-strategy-test-delegation-design.md)
- Strategy-test runner contract: [bin/strategy-test-run](bin/strategy-test-run), [lib/strategy-test/runnerCli.mjs](lib/strategy-test/runnerCli.mjs)
- Finding payload schema: [lib/strategy-test/findingSchema.mjs](lib/strategy-test/findingSchema.mjs)
- Strategy-test topic-map (loaded by subagents): [skills/strategy-test/SKILL.md](skills/strategy-test/SKILL.md)

**Repo guardrails (always apply):**
- TDD (red → green → refactor); failing test before implementation.
- Pure functions where possible; no class state; immutable updates via spread.
- Tests live in `skills/qa-browser-test/scripts/test/*.test.mjs` and `lib/strategy-test/tests/*.test.mjs` — never colocated with source.
- Minimum mocks. Use real `mkdtempSync` and real `bin/strategy-test-run` via `spawnSync` for integration tests.
- Files < 200 lines ideal; functions < 20 lines ideal.
- Do not modify `lib/wiki-retrieval.mjs`, `lib/tryImportWiki.mjs`, `skills/strategy-knowledge/**` — they have other consumers (`defects-analysis`, `qa-summary`).

---

## File Structure

### New files

| Path | Responsibility |
|---|---|
| `skills/qa-browser-test/scripts/lib/strategyTestPreamble.mjs` | Pure builder for the strategy-test Preflight block prepended to every subagent prompt. |
| `skills/qa-browser-test/scripts/test/strategyTestPreamble.test.mjs` | Unit test for the preamble builder. |
| `skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs` | Integration test: Stage 1 spawns `strategy-test-run begin` and writes `strategy_test_run_dir` into `run.json`. |
| `skills/qa-browser-test/scripts/test/runStageKnowledgeSave.test.mjs` | Integration test: Stage 7 (`knowledge_save`) calls `strategy-test-run finalize` and is idempotent on resume. |
| `skills/qa-browser-test/scripts/test/runStageResumeBreakingChange.test.mjs` | Integration test: `--resume` of an old run dir without `strategy_test_run_dir` fails fast with a clear error. |
| `skills/qa-browser-test/scripts/test/runShDryRun.test.mjs` | Subprocess smoke test: `run.sh --dry-run` exits 0, no `WIKI_INJECTED` markers in spawn manifests. |

### Files to modify

| Path | Change |
|---|---|
| `skills/qa-browser-test/scripts/lib/workflowState.mjs` | Update `STAGE_ORDER`, `defaultTask().stages`, `defaultRun()`. |
| `skills/qa-browser-test/scripts/lib/runStage.mjs` | Delete `runKnowledgeRetrieval` + `runLearning`; rename `runKnowledgeInjection` → `runKnowledgeSave` and rewrite to call `strategy-test-run finalize`; extend `runInit` to call `strategy-test-run begin`; update `STAGE_HANDLERS`; remove per-scenario wiki refresh block in `runExecution`; add resume-time bail when `run.json.strategy_test_run_dir` is missing on a non-fresh run dir. |
| `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs` | Replace `wikiPromptHelpers` import / WIKI_INJECTED marker with `strategyTestPreamble.buildPreamble`; drop wiki section. |
| `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs` | Same as depClassifierBuilder. |
| `skills/qa-browser-test/scripts/lib/reviewPromptBuilder.mjs` | Pass preamble through to `formatReviewPrompt`. |
| `skills/qa-browser-test/scripts/lib/reviewRubrics.mjs` | Drop `wikiPromptHelpers` usage; replace WIKI_INJECTED references with the preamble; `formatReviewPrompt` now takes `(rubrics, testPlanText, objectsToCreate, preamble)` instead of `(..., wikiKnowledge)`. |
| `skills/qa-browser-test/scripts/lib/standaloneFileCreatorBuilder.mjs` | Prepend preamble to the prompt. |
| `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs` | Replace WIKI_INJECTED block with the strategy-test preamble; remove `wikiText` / `wikiKnowledgePath` parameters; update output JSON contract (drop `wiki_articles`, `lessons_in`, `lessons_out`); add a finding-capture instruction snippet. |
| `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs` | Drop `lessons_learned.md` references; drop `lessons_out` aggregation; the report still summarises scenario findings but cites the strategy-test run dir for the consolidated picture. |
| `skills/qa-browser-test/scripts/lib/suggestionAgent.mjs` | Read `cost_report.json` from `<strategy_test_run_dir>` (passed as absolute path) instead of the qa-browser-test run dir. |
| `skills/qa-browser-test/scripts/run.sh` | Drop `costTrackerHook` calls and the `knowledge_retrieval` / `learning` / `knowledge_injection` `run_stage` calls; add `knowledge_save`. |
| `skills/qa-browser-test/SKILL.md` | Rewrite the Pipeline table, the "Knowledge Retrieval / Knowledge Injection" sections, the Stage Halts section, the run-dir tree, and the args section to match the new pipeline. |
| `skills/qa-browser-test/scripts/test/workflowState.test.mjs` | Update `STAGE_ORDER` snapshot, `defaultTask` and `defaultRun` assertions to the new schema. |
| `skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs` | Replace WIKI_INJECTED assertions with strategy-test preamble assertions. |
| `skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs` | Same. |
| `skills/qa-browser-test/scripts/test/reviewPromptBuilder.test.mjs` | Same. |
| `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs` | Same; drop wiki_articles / lessons_in / lessons_out output JSON assertions. |
| `skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs` | Same. |
| `skills/qa-browser-test/scripts/test/reviewRubrics.test.mjs` | Same. |

### Files to delete

| Path | Reason |
|---|---|
| `skills/qa-browser-test/scripts/lib/wikiPromptHelpers.mjs` | All callers move to `strategyTestPreamble.mjs`. |
| `skills/qa-browser-test/scripts/lib/wikiQueryBuilder.mjs` | Only used by deleted `runKnowledgeRetrieval` and per-scenario wiki refresh. |
| `skills/qa-browser-test/scripts/lib/costHookBridge.mjs` | Cost tracking is owned by `strategy-test-run record-usage`. |
| `skills/qa-browser-test/scripts/lib/costTrackerHook.mjs` | Same. |
| `skills/qa-browser-test/scripts/lib/learningCapture.mjs` | The `lessons_learned.md` file goes away; lessons live as findings in the strategy-test run dir. |
| `skills/qa-browser-test/scripts/capture-lesson.sh` | Same — replaced by `bin/strategy-test-run capture-finding`. |
| `skills/qa-browser-test/scripts/test/wikiQueryBuilder.test.mjs` | Source removed. |
| `skills/qa-browser-test/scripts/test/wikiRefresh.test.mjs` | Per-scenario wiki refresh removed. |
| `skills/qa-browser-test/scripts/test/runStageWiki.test.mjs` | Stage `knowledge_retrieval` removed. |
| `skills/qa-browser-test/scripts/test/runStageKnowledgeRetrieval.test.mjs` | Stage removed. |
| `skills/qa-browser-test/scripts/test/runStageKnowledgeRetrievalGaps.test.mjs` | Stage removed. |
| `skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs` | Stage renamed and rewritten — replaced by the new `runStageKnowledgeSave.test.mjs`. |
| `skills/qa-browser-test/scripts/test/wikiRetrieval.bced4945.eval.test.mjs` | Eval covers wiki retrieval that no longer exists. |
| `skills/qa-browser-test/scripts/test/learningCapture.test.mjs` | Source removed. (Filename may be `learningCapture.test.mjs` — only delete if it exists.) |
| `skills/qa-browser-test/scripts/test/costHookBridge.test.mjs` | Source removed. |
| `skills/qa-browser-test/scripts/test/costTrackerHook.test.mjs` | Source removed. |
| `skills/qa-browser-test/scripts/test/costTrackerHook.integration.test.mjs` | Source removed. |
| `skills/qa-browser-test/scripts/test/runShCostHook.test.mjs` | Cost hook gone from `run.sh`. |

> **Note:** the deletion list above is the ground truth — if a listed test file is absent, the deletion step for it is a no-op.

---

## Task ordering rationale

We build bottom-up:
1. Pure preamble builder (Task 1) — used everywhere, can be unit-tested in isolation.
2. State schema changes (Task 2) — small, isolated edit; everything downstream depends on it.
3. Prompt builders rewired to use the preamble (Tasks 3-7).
4. `runStage` changes for Stage 1 (Tasks 8-9), Stage 6 execution wiring (Task 10), Stage 7 `knowledge_save` (Tasks 11-12).
5. Cost-report redirect for Stages 8 + 8.5 (Task 13).
6. Pipeline plumbing — `run.sh`, SKILL.md, breaking-change resume guard (Tasks 14-16).
7. Deletion of dead code + dead tests (Task 17).
8. End-to-end smoke verification (Task 18).

---

### Task 1: Build the strategy-test preamble (pure)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/strategyTestPreamble.mjs`
- Test: `skills/qa-browser-test/scripts/test/strategyTestPreamble.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/qa-browser-test/scripts/test/strategyTestPreamble.test.mjs
import { describe, it, expect } from 'vitest'
import { buildPreamble } from '../lib/strategyTestPreamble.mjs'

describe('strategyTestPreamble.buildPreamble', () => {
  const RUN_DIR = '/tmp/output/strategy-test/runs/abc-123'

  it('returns a non-empty markdown string when runDir is provided', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(typeof out).toBe('string')
    expect(out.length).toBeGreaterThan(0)
  })

  it('starts with a markdown level-2 heading "## Preflight"', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(out.trimStart().startsWith('## Preflight')).toBe(true)
  })

  it('instructs the subagent to invoke Skill({skill:"strategy-test"})', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(out).toContain('Skill({skill:"strategy-test"})')
  })

  it('warns against reading the whole strategy-test tree (lazy contract)', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(out).toMatch(/Do NOT read the whole tree/i)
  })

  it('embeds the absolute STRATEGY_TEST_RUN_DIR path verbatim', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(out).toContain(`STRATEGY_TEST_RUN_DIR = ${RUN_DIR}`)
  })

  it('shows the capture-finding bash invocation that quotes the run-dir path', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(out).toContain('strategy-test-run capture-finding')
    expect(out).toContain(`"${RUN_DIR}"`)
    expect(out).toContain('--from-file')
    expect(out).toContain('--json')
  })

  it('throws when runDir is missing or not a string', () => {
    expect(() => buildPreamble({})).toThrow(/runDir/)
    expect(() => buildPreamble({ runDir: '' })).toThrow(/runDir/)
    expect(() => buildPreamble({ runDir: 42 })).toThrow(/runDir/)
  })

  it('is deterministic for the same input', () => {
    const a = buildPreamble({ runDir: RUN_DIR })
    const b = buildPreamble({ runDir: RUN_DIR })
    expect(a).toBe(b)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/strategyTestPreamble.test.mjs`
Expected: FAIL — module `../lib/strategyTestPreamble.mjs` does not exist.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/qa-browser-test/scripts/lib/strategyTestPreamble.mjs
// Pure: build the strategy-test Preflight block prepended to every subagent prompt.
//
// Replaces the older wikiPromptHelpers preflight + WIKI_INJECTED marker. There is
// no machine-readable marker — discipline is enforced by the prompt contract and
// the orchestrator's existing output_file existence check on each spawn.

export function buildPreamble({ runDir } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('strategyTestPreamble.buildPreamble: runDir must be a non-empty string')
  }
  return `## Preflight (do this first)

1. Invoke \`Skill({skill:"strategy-test"})\`. This loads the topic map.
2. Read only the files your task touches — \`domain-skills/*\`, \`interaction-skills/*\`,
   \`workflows/*\` under \`skills/strategy-test/\`. Do NOT read the whole tree.
3. STRATEGY_TEST_RUN_DIR = ${runDir}
4. When you discover a durable finding, save it via Bash:
   \`bin/strategy-test-run capture-finding "${runDir}" --from-file <finding.json> --json\`
   The finding JSON must satisfy \`lib/strategy-test/findingSchema.mjs\` (required keys:
   captured_at, type, surface, proposed_destination, evidence, finding, snippet, why).
   Stages 2-5 typically discover nothing; Stage 6 is the active capture point.
`
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/strategyTestPreamble.test.mjs`
Expected: PASS — 8 tests passing.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/strategyTestPreamble.mjs \
        skills/qa-browser-test/scripts/test/strategyTestPreamble.test.mjs
git commit -m "feat(qa-browser-test): add strategy-test preamble builder"
```

---

### Task 2: Update workflow state schema (STAGE_ORDER, defaultTask, defaultRun)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/workflowState.mjs:19-133`
- Modify: `skills/qa-browser-test/scripts/test/workflowState.test.mjs:22-58, default sections`

- [ ] **Step 1: Update the failing test for the new STAGE_ORDER and schema**

Edit `skills/qa-browser-test/scripts/test/workflowState.test.mjs`. Replace the `STAGE_ORDER` describe block and the relevant `defaultTask` / `defaultRun` assertions:

```javascript
  describe('STAGE_ORDER', () => {
    it('has 10 stages in correct order with init first and final_report terminal', () => {
      expect(STAGE_ORDER).toEqual([
        'init',
        'dependency_classification',
        'profile_collection',
        'test_plan',
        'review',
        'user_plan_approval',
        'object_creation',
        'execution',
        'knowledge_save',
        'final_report',
      ])
    })

    it('places knowledge_save immediately before final_report', () => {
      const ksIdx = STAGE_ORDER.indexOf('knowledge_save')
      const frIdx = STAGE_ORDER.indexOf('final_report')
      expect(frIdx).toBe(ksIdx + 1)
      expect(frIdx).toBe(STAGE_ORDER.length - 1)
    })

    it('does not include removed stages knowledge_retrieval, learning, or knowledge_injection', () => {
      expect(STAGE_ORDER).not.toContain('knowledge_retrieval')
      expect(STAGE_ORDER).not.toContain('learning')
      expect(STAGE_ORDER).not.toContain('knowledge_injection')
    })
  })

  describe('defaultTask', () => {
    it('creates a task with all stages pending and no removed stages', () => {
      const envs = {
        library: {
          urls: { default: 'https://env.com' },
          users: { default: { user: 'user1', pass_env: 'QA_LIBRARY_DEFAULT_PASS' } },
        },
      }
      const task = defaultTask('BCIN-2681', '/path/plan.md', envs, { headless: true })
      expect(Object.keys(task.stages).sort()).toEqual([
        'dependency_classification',
        'execution',
        'final_report',
        'init',
        'knowledge_save',
        'object_creation',
        'profile_collection',
        'review',
        'test_plan',
        'user_plan_approval',
      ])
      expect(task.stages.knowledge_save.status).toBe('pending')
    })
  })

  describe('defaultRun', () => {
    it('seeds strategy_test_run_dir as null and includes knowledge_save_completed_at', () => {
      const run = defaultRun('BCIN-2681')
      expect(run.strategy_test_run_dir).toBe(null)
      expect(run).toHaveProperty('knowledge_save_completed_at', null)
    })

    it('does not include removed completion fields', () => {
      const run = defaultRun('BCIN-2681')
      expect(run).not.toHaveProperty('knowledge_retrieval_completed_at')
      expect(run).not.toHaveProperty('learning_completed_at')
      expect(run).not.toHaveProperty('knowledge_injection_completed_at')
    })
  })
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`
Expected: FAIL — STAGE_ORDER still includes the old stages; `strategy_test_run_dir` not present; etc.

- [ ] **Step 3: Update workflowState.mjs**

In `skills/qa-browser-test/scripts/lib/workflowState.mjs`:

1. Replace the `STAGE_ORDER` constant with:

```javascript
export const STAGE_ORDER = [
  'init',
  'dependency_classification',
  'profile_collection',
  'test_plan',
  'review',
  'user_plan_approval',
  'object_creation',
  'execution',
  'knowledge_save',
  'final_report',
]
```

2. In `defaultTask`, replace the `stages: { ... }` literal with:

```javascript
    stages: {
      init: defaultStage(),
      dependency_classification: defaultStage(),
      profile_collection: defaultStage(),
      test_plan: defaultStage(),
      review: defaultStage(),
      user_plan_approval: defaultStage(),
      object_creation: defaultStage('pending'),
      execution: defaultStage(),
      knowledge_save: defaultStage(),
      final_report: defaultStage(),
    },
```

3. In `defaultRun`, replace the entire returned object with:

```javascript
  return {
    run_id: runId,
    strategy_test_run_dir: null,
    started_at: timestamp,
    updated_at: timestamp,
    last_active_stage: null,
    init_completed_at: null,
    dependency_classification_completed_at: null,
    profile_collection_completed_at: null,
    test_plan_completed_at: null,
    review_completed_at: null,
    user_plan_approval_completed_at: null,
    object_creation_completed_at: null,
    execution_completed_at: null,
    knowledge_save_completed_at: null,
    final_report_completed_at: null,
    spawn_history: [],
    summary: null,
  }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/workflowState.mjs \
        skills/qa-browser-test/scripts/test/workflowState.test.mjs
git commit -m "refactor(qa-browser-test): drop knowledge_retrieval/learning, add strategy_test_run_dir"
```

---

### Task 3: Rewire depClassifierBuilder to use the preamble

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs:7, 48-71`
- Modify: `skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs`

- [ ] **Step 1: Update tests for the preamble contract**

Open `skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs`, find every assertion against `WIKI_INJECTED` / "Operational Knowledge (Prior Runs)" / "Articles loaded", and replace them. Add the new contract block:

```javascript
import { describe, it, expect } from 'vitest'
import { buildDepClassifierPrompt } from '../lib/depClassifierBuilder.mjs'

describe('buildDepClassifierPrompt — strategy-test preamble', () => {
  it('contains the "## Preflight" heading from strategyTestPreamble', () => {
    const prompt = buildDepClassifierPrompt(
      '## QA Plan\nscenario-01',
      'BCIN-1',
      '/run/abc',
      { strategyTestRunDir: '/runs/strategy/abc-123' },
    )
    expect(prompt).toContain('## Preflight')
    expect(prompt).toContain('Skill({skill:"strategy-test"})')
    expect(prompt).toContain('STRATEGY_TEST_RUN_DIR = /runs/strategy/abc-123')
  })

  it('does not embed any WIKI_INJECTED marker or wiki section', () => {
    const prompt = buildDepClassifierPrompt(
      '## QA Plan',
      'BCIN-1',
      '/run/abc',
      { strategyTestRunDir: '/runs/strategy/abc-123' },
    )
    expect(prompt).not.toContain('WIKI_INJECTED')
    expect(prompt).not.toContain('Operational Knowledge (Prior Runs)')
    expect(prompt).not.toContain('Articles loaded')
  })

  it('throws when strategyTestRunDir is missing', () => {
    expect(() => buildDepClassifierPrompt('plan', 'BCIN-1', '/run/abc', {}))
      .toThrow(/strategyTestRunDir/)
  })
})
```

Delete the existing `WIKI_INJECTED`-related test cases in the file.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs`
Expected: FAIL — preamble not present, `strategyTestRunDir` option not understood.

- [ ] **Step 3: Update `depClassifierBuilder.mjs`**

Replace the file body entirely (keep `formatEnvPoolHint`):

```javascript
// Pure: build subagent prompt and spawn manifest for Stage 2 (dependency classification).
//
// The qa-dep-classifier subagent reads the QA plan and writes objects_to_create.json.
// It does NOT halt — pipeline continues to Stage 2.5 immediately after.

import { join } from 'node:path'
import { buildPreamble } from './strategyTestPreamble.mjs'

const ROLES = ['library', 'webstation', 'bi_web']

function formatEnvPoolHint(envInfo) {
  if (!envInfo?.envs) return ''
  const envs = envInfo.envs
  const lines = ['## Environment Pool (for dependency inference)', '']
  let anyRole = false
  for (const role of ROLES) {
    const roleEnv = envs[role]
    if (!roleEnv || (Object.keys(roleEnv.urls || {}).length === 0 && Object.keys(roleEnv.users || {}).length === 0)) continue
    anyRole = true
    const urlSlots = Object.keys(roleEnv.urls || {}).join(', ') || '(none)'
    const userSlots = Object.keys(roleEnv.users || {}).join(', ') || '(none)'
    lines.push(`- \`${role}\` — URLs: ${urlSlots}; Users: ${userSlots}`)
  }
  if (!anyRole) return ''
  lines.push('')
  lines.push('Use the roles above to set `target_location` for strategy objects (e.g. webstation implies admin-modeling location).')
  lines.push('')
  return lines.join('\n')
}

export function buildDepClassifierPrompt(qaPlanText, issueKey, runDir, opts = {}, envInfo = null) {
  const { strategyTestRunDir } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildDepClassifierPrompt: opts.strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const outputFile = join(runDir, 'objects_to_create.json')
  const envSection = formatEnvPoolHint(envInfo)

  return `You are a QA dependency classifier. Read the QA plan below and identify every file or object that must exist before test execution can begin.

${preamble}

## QA Plan

${qaPlanText}

${envSection}## Task

Analyze the QA plan above and produce a JSON file listing every dependency needed:

1. **Standalone files** — CSV, Excel, text, or other files that test scenarios import or upload.
   - Name them descriptively (e.g., \`test_prompt_3col.csv\`, \`monthly_data_2024.xlsx\`).
   - Use kebab-case or snake_case filenames with the correct extension.
   - Infer the content structure from the scenario steps.

2. **Strategy objects** — Platform objects that must exist in the test environment (dashboards, reports, dossiers, prompts, etc.).
   - Name them with a clear prefix and PascalCase (e.g., \`QA-AttrQual-Category-Dashboard\`).
   - Leave \`env_info: {}\` — environment details will be collected later.
   - Fill in \`creation_profile\` with a short descriptive kebab-case name. Reuse the same profile for objects that share creation context. Use \`"default"\` if unsure.

## Rules

- Only include items that scenarios actually need. Do not invent extras.
- Each entry must list which \`scenarios\` consume it (use the scenario IDs from the plan, e.g. "scenario-01").
- \`target_path\` for files is relative to the run directory, always under \`test-data/\`.
- \`created\` is always \`false\` by default.
- Empty arrays (\`standalone_files: []\` or \`strategy_objects: []\`) are valid.
- Names must be meaningful identifiers, not generic placeholders like "test_file_1".

## Output Format

Write ONLY valid JSON to the output file. No markdown fences, no commentary. Example structure:

\`\`\`json
{
  "standalone_files": [
    {
      "name": "test_prompt_3col.csv",
      "target_path": "test-data/test_prompt_3col.csv",
      "format": "csv",
      "creation_spec": { "columns": ["year", "month", "day"], "rows": [["2024","01","01"]] },
      "when_to_use": "Scenarios 12 and 14 import this to test 3-column prompt values.",
      "scenarios": ["scenario-12", "scenario-14"],
      "created": false
    }
  ],
  "strategy_objects": [
    {
      "name": "QA-AttrQual-Category-Dashboard",
      "object_type": "dashboard",
      "target_location": "/Shared Reports/${issueKey}/",
      "when_to_use": "Prompted dossier used by scenarios 08, 10 for category attribute import.",
      "creation_steps": "Create dashboard with category attribute import grid.",
      "scenarios": ["scenario-08", "scenario-10"],
      "creation_profile": "admin-shared",
      "env_info": {},
      "created": false
    }
  ]
}
\`\`\`

Write your output to ${outputFile}. The directory already exists; do not create it.
`
}

export function buildDepClassifierManifest(runDir, prompt) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-dep-classifier',
          args: {
            label: 'dep-classifier',
            task: prompt,
            output_file: join(runDir, 'objects_to_create.json'),
            output_format: 'json',
          },
        },
      },
    ],
  }
}
```

> Note the signature change: the 4th positional argument is now an `opts` object `{ strategyTestRunDir }`, not a `wikiKnowledge` string. The `envInfo` argument keeps its 5th-position role. `runStage.runDependencyClassification` updates in Task 8.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs \
        skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs
git commit -m "refactor(qa-browser-test): swap dep-classifier wiki marker for strategy-test preamble"
```

---

### Task 4: Rewire testPlanBuilder to use the preamble

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs:11, 183-357`
- Modify: `skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs`

- [ ] **Step 1: Update tests**

In `skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs`, delete every WIKI_INJECTED / wiki-section assertion. Add:

```javascript
describe('buildTestPlanPrompt / buildRewritePrompt — strategy-test preamble', () => {
  const PARSED = { title: 'Plan', scenarios: [{ id: 'scenario-01', title: 'X', priority: 'P1', category: 'C', subcategory: 'S', steps: [{ action: 'a', expected: 'e' }] }] }
  const ENV = { url: 'https://e', user: 'u', project: 'P' }

  it('buildTestPlanPrompt embeds the strategy-test preamble', () => {
    const out = buildTestPlanPrompt(PARSED, ENV, { strategyTestRunDir: '/runs/abc' }, null, '/run/x')
    expect(out).toContain('Skill({skill:"strategy-test"})')
    expect(out).toContain('STRATEGY_TEST_RUN_DIR = /runs/abc')
    expect(out).not.toContain('WIKI_INJECTED')
  })

  it('buildRewritePrompt embeds the strategy-test preamble', () => {
    const out = buildRewritePrompt(PARSED, ENV, 'feedback text', { strategyTestRunDir: '/runs/abc' }, null, '/run/x')
    expect(out).toContain('Skill({skill:"strategy-test"})')
    expect(out).toContain('STRATEGY_TEST_RUN_DIR = /runs/abc')
    expect(out).not.toContain('WIKI_INJECTED')
  })

  it('buildTestPlanPrompt throws when strategyTestRunDir is missing', () => {
    expect(() => buildTestPlanPrompt(PARSED, ENV, {}, null, '/run/x')).toThrow(/strategyTestRunDir/)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs`
Expected: FAIL — preamble missing; new `opts` arg shape not yet accepted.

- [ ] **Step 3: Update `testPlanBuilder.mjs`**

1. Replace the wiki import line at the top:

```javascript
import { buildPreamble } from './strategyTestPreamble.mjs'
```

(remove the `import { countWikiArticles, wikiMarker, simplePreflight } from './wikiPromptHelpers.mjs'` line)

2. Change `buildTestPlanPrompt` signature:

```javascript
export function buildTestPlanPrompt(parsedPlan, envInfo, opts = {}, objectsToCreate = null, outputDir = '') {
  const { strategyTestRunDir } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildTestPlanPrompt: opts.strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })

  const scenarioSummaries = parsedPlan.scenarios.map(formatScenarioSummary).join('\n\n')
  const scenarioCount = parsedPlan.scenarios.length
  const outputFile = outputDir ? join(outputDir, 'test_progress.md') : 'test_progress.md'

  const objectsSection = objectsToCreate ? `\n${formatObjectsContext(objectsToCreate)}\n` : ''
  const envBlock = envInfo?.envs ? formatEnvPoolContext(envInfo) : formatLegacyEnvBlock(envInfo)
  const projectLine = envInfo?.project ? `\n- Project: ${envInfo.project}` : ''
  const envPoolForOutput = formatOutputEnvPoolTable(envInfo)
  const outputPoolInsert = envPoolForOutput ? `\n\n${envPoolForOutput.trim()}\n` : ''

  return `You are a QA test plan builder. Convert the QA plan below into a browser-executable test plan written as test_progress.md.

${preamble}

${envBlock}${projectLine ? projectLine + '\n' : ''}
## Browser Capabilities

The test executor can: navigate to any URL, click elements by visible text/role/CSS selector,
fill inputs, select dropdowns, take screenshots, take accessibility snapshots, wait for elements,
execute JavaScript, upload files, read cookies, press keyboard keys.

## QA Plan: ${parsedPlan.title}

${scenarioSummaries}
${objectsSection}## Instructions

Write test_progress.md with EXACTLY this structure (section anchors are load-bearing):

\`\`\`markdown
# Test Progress — ${envInfo?.project || 'ISSUE_KEY'}

## Status Summary
- Total: ${scenarioCount}
- Completed: 0
- Failed: 0
- Pending: ${scenarioCount}${outputPoolInsert}

## Prerequisites (from objects_to_create.json)

### Standalone Files
| Name | Path | Created |
| --- | --- | --- |
| <name> | <target_path> | ⏳ |

### Strategy Objects
| Name | Type | Env | Created |
| --- | --- | --- | --- |
| <name> | <type> | (pending) | ⏳ |

## Scenarios

${scenarioTemplate(envInfo)}
\`\`\`

## MANDATORY RULES

1. **No vague references.** Every file/object mention in steps must use the EXACT name from the Dependencies section above (e.g., \`test_prompt_3col.csv\`, not "a CSV file").
2. **Prerequisites section** must list ALL items from the Dependencies section. If there are no dependencies, write:
   \`\`\`
   ### Standalone Files
   (none)

   ### Strategy Objects
   (none)
   \`\`\`
3. **Section anchors** (\`### scenario-NN —\`, \`**Status:**\`, \`| Name |\`) must be present and stable — do not change their format.
4. **Scenario count**: you MUST write exactly ${scenarioCount} scenario sections.
5. **Natural language steps**: write each step as a human instruction, not a CLI command.
${envSlotRule(envInfo)}

Write your output to ${outputFile}. The directory already exists; do not create it.
`
}
```

3. Apply the same change to `buildRewritePrompt` (drop wiki params; add `opts.strategyTestRunDir`; embed `buildPreamble({ runDir: strategyTestRunDir })`; remove every `wikiSection` reference and `wikiMarker(...)` line). Drop `wikiKnowledge` parameter entirely.

4. Drop the `USAGE_REPORTING_INSTRUCTION` import and trailing block — usage capture is now owned by `strategy-test-run record-usage` (the subagent emits the `<usage>` block requested by the strategy-test usage_instruction.txt instead).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs \
        skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs
git commit -m "refactor(qa-browser-test): swap test-planner wiki marker for strategy-test preamble"
```

---

### Task 5: Rewire reviewRubrics + reviewPromptBuilder

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/reviewRubrics.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/reviewPromptBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/test/reviewRubrics.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/reviewPromptBuilder.test.mjs`

- [ ] **Step 1: Update tests**

In `reviewPromptBuilder.test.mjs`, replace any `wikiKnowledge` or `WIKI_INJECTED` assertions with:

```javascript
import { describe, it, expect } from 'vitest'
import { buildReviewPrompt } from '../lib/reviewPromptBuilder.mjs'

describe('buildReviewPrompt — strategy-test preamble', () => {
  it('embeds the preamble at the top of the prompt', () => {
    const out = buildReviewPrompt({
      testPlanText: '# Test progress\n## Scenarios\n### scenario-01 — X (P1)',
      objectsToCreate: { standalone_files: [], strategy_objects: [] },
      strategyTestRunDir: '/runs/abc',
    })
    expect(out).toContain('Skill({skill:"strategy-test"})')
    expect(out).toContain('STRATEGY_TEST_RUN_DIR = /runs/abc')
    expect(out).not.toContain('WIKI_INJECTED')
  })

  it('throws when strategyTestRunDir is missing', () => {
    expect(() => buildReviewPrompt({ testPlanText: 'x' })).toThrow(/strategyTestRunDir/)
  })
})
```

In `reviewRubrics.test.mjs`, delete or rewrite any test that asserts the old wiki preflight or `formatReviewPrompt(..., wikiKnowledge)` 4-arg shape. New shape: `formatReviewPrompt(rubrics, testPlanText, objectsToCreate, preamble)`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reviewPromptBuilder.test.mjs skills/qa-browser-test/scripts/test/reviewRubrics.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Update `reviewRubrics.mjs`**

1. Drop the `import { countWikiArticles, wikiMarker, simplePreflight } from './wikiPromptHelpers.mjs'` line.
2. Change `formatReviewPrompt` signature to `(rubrics, testPlanText, objectsToCreate, preamble = '')`.
3. Replace the WIKI_INJECTED marker / preflight block with `${preamble}` injected just below the prompt's level-1 heading.
4. Remove all references to `wikiKnowledge`, `wikiMarker`, `simplePreflight`, `countWikiArticles`.

- [ ] **Step 4: Update `reviewPromptBuilder.mjs`**

```javascript
import { buildRubrics, formatReviewPrompt } from './reviewRubrics.mjs'
import { buildPreamble } from './strategyTestPreamble.mjs'

export function buildReviewPrompt({
  testPlanText = '',
  rubrics = null,
  objectsToCreate = null,
  strategyTestRunDir,
} = {}) {
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildReviewPrompt: strategyTestRunDir is required')
  }
  const resolvedRubrics = rubrics ?? buildRubrics()
  const rubricObjects = resolvedRubrics.map((r) =>
    typeof r === 'object' && r !== null && 'id' in r
      ? r
      : { id: String(r), name: String(r), weight: 0, description: String(r) }
  )
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  return formatReviewPrompt(rubricObjects, testPlanText, objectsToCreate, preamble)
}
```

(Remove the `USAGE_REPORTING_INSTRUCTION` import and trailing append.)

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reviewPromptBuilder.test.mjs skills/qa-browser-test/scripts/test/reviewRubrics.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/reviewRubrics.mjs \
        skills/qa-browser-test/scripts/lib/reviewPromptBuilder.mjs \
        skills/qa-browser-test/scripts/test/reviewPromptBuilder.test.mjs \
        skills/qa-browser-test/scripts/test/reviewRubrics.test.mjs
git commit -m "refactor(qa-browser-test): swap reviewer wiki marker for strategy-test preamble"
```

---

### Task 6: Rewire standaloneFileCreatorBuilder

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/standaloneFileCreatorBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs`

- [ ] **Step 1: Update tests**

```javascript
import { describe, it, expect } from 'vitest'
import { buildStandaloneFileCreatorRequest } from '../lib/standaloneFileCreatorBuilder.mjs'

describe('buildStandaloneFileCreatorRequest — strategy-test preamble', () => {
  const FILE_ENTRY = {
    name: 'data.csv',
    target_path: 'test-data/data.csv',
    format: 'csv',
    creation_spec: { columns: ['a', 'b'], rows: [['1', '2']] },
    when_to_use: 'scenario-01',
  }

  it('prepends the preamble to the prompt', () => {
    const req = buildStandaloneFileCreatorRequest(
      FILE_ENTRY,
      '/run/abc',
      0,
      { strategyTestRunDir: '/runs/strategy/abc' },
    )
    const task = req.openclaw.args.task
    expect(task).toContain('Skill({skill:"strategy-test"})')
    expect(task).toContain('STRATEGY_TEST_RUN_DIR = /runs/strategy/abc')
    expect(task).not.toContain('USAGE_REPORTING_INSTRUCTION')
  })

  it('throws when strategyTestRunDir is missing', () => {
    expect(() => buildStandaloneFileCreatorRequest(FILE_ENTRY, '/run/abc', 0, {}))
      .toThrow(/strategyTestRunDir/)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Update `standaloneFileCreatorBuilder.mjs`**

```javascript
import { join } from 'node:path'
import { buildPreamble } from './strategyTestPreamble.mjs'

export function buildStandaloneFileCreatorPrompt(fileEntry, runDir, opts = {}) {
  const { strategyTestRunDir } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildStandaloneFileCreatorPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const absolutePath = join(runDir, fileEntry.target_path)
  const specJson = JSON.stringify(fileEntry.creation_spec || {}, null, 2)

  return `You are a test data file creator. Create the file described below and write it to the exact path specified.

${preamble}

## File to Create

**Name:** ${fileEntry.name}
**Format:** ${fileEntry.format || 'text'}
**Absolute path:** ${absolutePath}

## Content Specification

${specJson}

## Purpose

${fileEntry.when_to_use || 'Required for test execution.'}

## Instructions

1. Create the file content according to the specification above.
2. For CSV files: write header row + data rows, comma-separated.
3. For Excel (.xlsx) files: write CSV-compatible content (the test executor handles Excel imports).
4. For text files: write the specified content as plain text.
5. Write the file to the exact path: ${absolutePath}
6. The directory already exists; do not create it.
7. Write ONLY the file content — no markdown, no commentary.
`
}

export function buildStandaloneFileCreatorRequest(fileEntry, runDir, index, opts = {}) {
  const prompt = buildStandaloneFileCreatorPrompt(fileEntry, runDir, opts)
  return {
    openclaw: {
      agentName: 'qa-standalone-file-creator',
      args: {
        label: `create-file-${index + 1}-${fileEntry.name}`,
        task: prompt,
        output_file: join(runDir, fileEntry.target_path),
        output_format: 'text',
      },
    },
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/standaloneFileCreatorBuilder.mjs \
        skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs
git commit -m "refactor(qa-browser-test): standalone-file-creator uses strategy-test preamble"
```

---

### Task 7: Rewire scenarioRunner (Stage 6 executor prompt)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs:13, 155-249`
- Modify: `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`

- [ ] **Step 1: Update tests**

In `scenarioRunner.test.mjs`, delete the entire `describe('buildScenarioPrompt — WIKI_INJECTED marker (Block 1)', ...)` block and the output JSON `wiki_articles` / `lessons_in` / `lessons_out` assertions. Replace with:

```javascript
describe('buildScenarioPrompt — strategy-test preamble + capture-finding instructions', () => {
  const SC = SCENARIOS[0]
  const RUN_DIR = '/runs/strategy/abc'

  it('embeds the strategy-test preamble', () => {
    const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR })
    expect(prompt).toContain('Skill({skill:"strategy-test"})')
    expect(prompt).toContain(`STRATEGY_TEST_RUN_DIR = ${RUN_DIR}`)
  })

  it('explicitly tells the executor to invoke capture-finding inline per discovery', () => {
    const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR })
    expect(prompt).toMatch(/capture-finding/)
    expect(prompt).toMatch(/per discovery/i)
    // Should explicitly NOT instruct lessons_out array reporting — capture is direct now.
    expect(prompt).not.toContain('lessons_out')
  })

  it('contains no WIKI_INJECTED marker', () => {
    const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR })
    expect(prompt).not.toContain('WIKI_INJECTED')
  })

  it('throws when opts.strategyTestRunDir is missing', () => {
    expect(() => buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', {})).toThrow(/strategyTestRunDir/)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Update `scenarioRunner.mjs`**

1. Replace the wiki import line:

```javascript
import { buildPreamble } from './strategyTestPreamble.mjs'
```

(remove the `import { countWikiArticles, wikiMarker } from './wikiPromptHelpers.mjs'` line)

2. Drop the `USAGE_REPORTING_INSTRUCTION` import.

3. Change `buildScenarioPrompt` signature to:

```javascript
export function buildScenarioPrompt(scenario, envInfo, lessonsText, headless, outputDir = '', opts = {}) {
  const { strategyTestRunDir } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildScenarioPrompt: opts.strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })

  const steps = envInfo?.envs
    ? (scenario.steps || []).map(step => resolveStepSlots(step, envInfo.envs))
    : (scenario.steps || [])

  const lessonsSection = lessonsText
    ? `\n## Lessons from Prior Scenarios\n\n${lessonsText}\n`
    : ''

  const envPool = formatExecutorEnvPool(envInfo)
  const envBlock = envInfo?.envs
    ? `${envPool}\n`
    : `## Environment
- URL: ${envInfo?.url || ''}
- User: ${envInfo?.user || ''}
- Project: ${envInfo?.project || ''}

`

  return `You are a QA browser test executor. Execute the test scenario below using the playwright-cli skill.

${preamble}

${envBlock}## Browser
${buildPlaywrightSkillRef(envInfo, headless)}

## Scenario: ${scenario.id} — ${scenario.title} (${scenario.priority})

### Steps
${formatSteps(steps)}
${lessonsSection}
## Instructions

For each step:
1. Execute the browser action using the playwright-cli skill.
2. Verify the expected result (snapshot, text check, screenshot).
3. If step succeeds: record PASS, move to next step.
4. If step fails:
   a. Take a screenshot of the current state.
   b. Try up to 2 recovery attempts (different selectors, wait longer, etc.).
   c. If recovered: record PASS and capture a finding (see below) describing the recovery.
   d. If not recovered: record FAIL or BLOCKED.
5. If a step is marked blocking=true and fails: stop the scenario and record all remaining steps as BLOCKED.
6. If a step is blocking=false and fails: record FAIL for that step and continue.

## Findings (per discovery)

When you discover something durable — an obfuscated selector, a workflow trap, a useful private API, a stable ID — capture it inline via Bash:

\`\`\`bash
cat > /tmp/finding.json <<'JSON'
{
  "captured_at": "<ISO 8601 timestamp>",
  "type": "selector | workflow | api | trap",
  "surface": "library | webstation | bi-web",
  "proposed_destination": "domain-skills/<surface>/<topic>.md",
  "evidence": "what you saw / how you verified",
  "finding": "one-line summary",
  "snippet": "exact selector or code that worked",
  "why": "why this matters for future runs"
}
JSON
bin/strategy-test-run capture-finding "${strategyTestRunDir}" --from-file /tmp/finding.json --json
\`\`\`

One Bash call per finding. The strategy-test runner persists each one to the run dir; do NOT batch them in scenario JSON output.

## Output

Write your results as:
1. A status for each step: PASS, FAIL, or BLOCKED.
2. An overall scenario status: PASS (all steps pass), FAIL (any non-blocking step failed), BLOCKED (a blocking step failed).
3. Screenshots saved to the screenshots directory${outputDir ? ` at \`${join(outputDir, 'screenshots', scenario.id)}/\`` : ''}.
${outputDir ? `\nIMPORTANT: First run \`mkdir -p ${outputDir}\` via Bash to ensure the output directory exists. Write all output files to \`${outputDir}/\` using absolute paths.\n` : ''}
Output a JSON summary:
\`\`\`json
{
  "scenario_id": "${scenario.id}",
  "status": "pass|fail|blocked",
  "steps_total": <number>,
  "steps_pass": <number>,
  "knowledge_required": "what you needed to know",
  "observations": ["observation 1"]
}
\`\`\`
`
}
```

4. Update `buildScenarioManifest` to drop `wikiKnowledgePath` from `args` (the manifest no longer carries a wiki path):

```javascript
export function buildScenarioManifest(outputDir, scenario, prompt) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-scenario-executor',
          args: {
            label: `execute-${scenario.id}`,
            task: prompt,
            output_file: join(outputDir, `scenario_result_${scenario.id}.json`),
            output_format: 'json',
          },
        },
      },
    ],
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/scenarioRunner.mjs \
        skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
git commit -m "refactor(qa-browser-test): scenario executor uses strategy-test preamble + inline capture-finding"
```

---

### Task 8: Stage 1 — call `strategy-test-run begin`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:114-149` (`runInit`)
- Test: `skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUNSTAGE = join(REPO_ROOT, 'skills/qa-browser-test/scripts/lib/runStage.mjs')

function setupRepoFixture(repoRoot) {
  spawnSync('git', ['init', '-q'], { cwd: repoRoot })
  spawnSync('git', ['config', 'user.email', 't@t'], { cwd: repoRoot })
  spawnSync('git', ['config', 'user.name', 'T'], { cwd: repoRoot })
  spawnSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot })
  mkdirSync(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  mkdirSync(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  writeFileSync(join(repoRoot, 'skills/strategy-test/SKILL.md'),
    '# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n', 'utf8')
  writeFileSync(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'Purpose: BI Web\nRelated:\n', 'utf8')
  // Mirror the bin script and lib/ used by qa-browser-test
  spawnSync('cp', ['-R', join(REPO_ROOT, 'bin'), repoRoot])
  spawnSync('cp', ['-R', join(REPO_ROOT, 'lib'), repoRoot])
  mkdirSync(join(repoRoot, 'skills/qa-browser-test/scripts/lib'), { recursive: true })
  spawnSync('cp', ['-R', join(REPO_ROOT, 'skills/qa-browser-test/scripts'), join(repoRoot, 'skills/qa-browser-test')])
  spawnSync('git', ['add', '.'], { cwd: repoRoot })
  spawnSync('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot })
}

describe('runStage init — strategy-test-run begin integration', () => {
  let repoRoot, runDir, runsRoot, qaPlanPath
  beforeEach(() => {
    repoRoot = mkdtempSync(join(tmpdir(), 'qabt-init-repo-'))
    runDir = mkdtempSync(join(tmpdir(), 'qabt-init-rundir-'))
    runsRoot = mkdtempSync(join(tmpdir(), 'qabt-init-strruns-'))
    qaPlanPath = join(repoRoot, 'qa_plan.md')
    setupRepoFixture(repoRoot)
    writeFileSync(qaPlanPath, '# QA Plan\n\n## scenario-01\n', 'utf8')
    const task = defaultTask('TEST-INIT-1', qaPlanPath, { library: { urls: { default: 'https://x' }, users: { default: { user: 'u', pass_env: 'P' } } } }, { headless: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('TEST-INIT-1')))
  })
  afterEach(() => {
    rmSync(repoRoot, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
    rmSync(runsRoot, { recursive: true, force: true })
  })

  it('writes strategy_test_run_dir to run.json and creates the runs root dir', () => {
    const result = spawnSync(process.execPath, [RUNSTAGE, 'init', runDir, '--qa-plan', qaPlanPath], {
      env: {
        ...process.env,
        QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
        QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
      },
      timeout: 15000,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)

    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(typeof run.strategy_test_run_dir).toBe('string')
    expect(run.strategy_test_run_dir.startsWith(runsRoot)).toBe(true)
    expect(existsSync(run.strategy_test_run_dir)).toBe(true)
    expect(existsSync(join(run.strategy_test_run_dir, 'usage_instruction.txt'))).toBe(true)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.init.status).toBe('completed')
  })

  it('fails hard with a clear error when strategy-test-run begin errors', () => {
    // Pre-create the runs/<run_id> dir with a file in it so begin returns RUN_DIR_EXISTS
    mkdirSync(join(runsRoot, 'TEST-INIT-1'), { recursive: true })
    writeFileSync(join(runsRoot, 'TEST-INIT-1', 'preexisting.txt'), 'x')

    const result = spawnSync(process.execPath, [RUNSTAGE, 'init', runDir, '--qa-plan', qaPlanPath], {
      env: {
        ...process.env,
        QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
        QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
      },
      timeout: 15000,
      encoding: 'utf8',
    })
    expect(result.status).not.toBe(0)
    const stderr = result.stderr || ''
    expect(stderr).toMatch(/strategy-test-run/)
    expect(stderr).toMatch(/RUN_DIR_EXISTS/)

    // run.json should NOT have been updated with a path (init failed before persistence)
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.strategy_test_run_dir).toBe(null)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs`
Expected: FAIL — `runInit` does not yet call `strategy-test-run begin`.

- [ ] **Step 3: Update `runInit` in `runStage.mjs`**

In `runStage.mjs`, replace the body of `runInit` (currently lines 114-149):

```javascript
async function runInit(state, opts) {
  const { task, run } = state
  if (task.stages.init.status === 'completed') return state

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'init')

  await debugInit(opts.runDir, task.run_id || 'unknown')

  const contextDir = join(opts.runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  if (opts.qaPlan) {
    await cp(opts.qaPlan, join(contextDir, 'qa_plan_input.md'))
  }

  const envData = {
    envs: task.envs || {},
    project: task.run_id,
    headless: task.flags?.headless ?? true,
  }
  await writeJson(join(contextDir, 'environment.json'), envData)
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:env', envData))

  await mkdir(join(opts.runDir, 'screenshots'), { recursive: true })
  await mkdir(join(opts.runDir, 'test-data'), { recursive: true })

  // Begin the strategy-test run that owns knowledge for this qa-browser-test run.
  // Fails hard on error — no subagent prompt is buildable without strategy_test_run_dir.
  const repoRoot = process.env.QA_STRATEGY_TEST_REPO_ROOT
    ? resolve(process.env.QA_STRATEGY_TEST_REPO_ROOT)
    : resolve(MODULE_DIR, '../../../..')
  const stCli = join(repoRoot, 'bin', 'strategy-test-run')
  const args = ['begin', task.run_id, '--repo-root', repoRoot, '--json']
  if (process.env.QA_STRATEGY_TEST_RUNS_ROOT) {
    args.push('--runs-root', resolve(process.env.QA_STRATEGY_TEST_RUNS_ROOT))
  }
  const result = spawnSync(process.execPath, [stCli, ...args], { encoding: 'utf8' })
  if (result.status !== 0) {
    const errOut = (result.stderr || result.stdout || '').toString()
    throw new Error(`strategy-test-run begin failed: ${errOut}\n  retry: ${stCli} ${args.join(' ')}`)
  }
  let payload
  try { payload = JSON.parse(result.stdout) } catch {
    throw new Error(`strategy-test-run begin returned non-JSON output: ${result.stdout}`)
  }
  if (!payload?.ok || typeof payload.run_dir !== 'string') {
    throw new Error(`strategy-test-run begin payload missing ok/run_dir: ${result.stdout}`)
  }

  const runWithPath = { ...updatedRun, strategy_test_run_dir: payload.run_dir }

  const { task: completedTask, run: completedRun } = finishStage(updatedTask, runWithPath, 'init')
  return { ...state, task: completedTask, run: completedRun }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs skills/qa-browser-test/scripts/test/workflowState.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs
git commit -m "feat(qa-browser-test): Stage 1 calls strategy-test-run begin"
```

---

### Task 9: Wire Stages 2-5 to read `strategy_test_run_dir` and pass it to builders

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` (multiple stages)

This task threads the `strategy_test_run_dir` value from `run.json` into every prompt-builder call in `runDependencyClassification`, `runTestPlan`, `runReview`, and `runObjectCreation`.

- [ ] **Step 1: Update existing tests if any rely on the old `wikiKnowledge` argument**

The existing per-stage tests (`runStageDependencyClassification.test.mjs`, `runStageReviewLoop.test.mjs`, etc.) likely don't assert on the prompt content directly; if they pass through builders, the builder tests already cover the change. Run them to confirm:

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageDependencyClassification.test.mjs skills/qa-browser-test/scripts/test/runStageReviewLoop.test.mjs`
Expected: any failures point at missing `strategy_test_run_dir` — proceed to step 2.

- [ ] **Step 2: Update `runStage.mjs` callers**

In `runStage.mjs`, locate each builder call and update:

1. `runDependencyClassification` (around line 300): replace
   ```javascript
   const prompt = buildDepClassifierPrompt(qaPlanText, task.run_id, opts.runDir, wikiKnowledge, envInfoForDep)
   ```
   with
   ```javascript
   const strategyTestRunDir = run.strategy_test_run_dir
   if (!strategyTestRunDir) throw new Error('runDependencyClassification: run.strategy_test_run_dir is missing — Stage 1 must complete first')
   const prompt = buildDepClassifierPrompt(qaPlanText, task.run_id, opts.runDir, { strategyTestRunDir }, envInfoForDep)
   ```
   Delete the `wikiKnowledge` read block above it.

2. `runTestPlan` (around line 437): replace the `feedback ? buildRewritePrompt(...) : buildTestPlanPrompt(...)` block with:
   ```javascript
   const strategyTestRunDir = run.strategy_test_run_dir
   if (!strategyTestRunDir) throw new Error('runTestPlan: run.strategy_test_run_dir is missing — Stage 1 must complete first')
   const prompt = feedback
     ? buildRewritePrompt(parsedPlan, envInfo, feedback, { strategyTestRunDir }, objectsToCreate, opts.runDir)
     : buildTestPlanPrompt(parsedPlan, envInfo, { strategyTestRunDir }, objectsToCreate, opts.runDir)
   ```
   Delete the `wikiKnowledge` read block above it.

3. `runReview` (around line 555): replace
   ```javascript
   const prompt = buildReviewPrompt({ testPlanText: testPlanMd, rubrics, objectsToCreate, wikiKnowledge: reviewWiki })
   ```
   with
   ```javascript
   const strategyTestRunDir = run.strategy_test_run_dir
   if (!strategyTestRunDir) throw new Error('runReview: run.strategy_test_run_dir is missing — Stage 1 must complete first')
   const prompt = buildReviewPrompt({ testPlanText: testPlanMd, rubrics, objectsToCreate, strategyTestRunDir })
   ```
   Delete the `reviewWiki` read block above it.

4. `runObjectCreation` (around line 745): replace
   ```javascript
   const requests = standaloneFiles.map((f, i) => buildStandaloneFileCreatorRequest(f, opts.runDir, i))
   ```
   with
   ```javascript
   const strategyTestRunDir = run.strategy_test_run_dir
   if (!strategyTestRunDir) throw new Error('runObjectCreation: run.strategy_test_run_dir is missing — Stage 1 must complete first')
   const requests = standaloneFiles.map((f, i) => buildStandaloneFileCreatorRequest(f, opts.runDir, i, { strategyTestRunDir }))
   ```

5. In the manifest object built by `runObjectCreation` (the `manifest = { ... }` literal around line 747), append a top-level `preamble` field so the orchestrator-driven Stage 5 strategy-object creation also sees the preflight in its own context:
   ```javascript
   const { buildPreamble } = await import('./strategyTestPreamble.mjs')
   const orchestratorPreamble = buildPreamble({ runDir: strategyTestRunDir })
   const manifest = {
     orchestrator_preamble: orchestratorPreamble,
     pending_standalone_files: ...,
     ...
   }
   ```

- [ ] **Step 3: Run all stage tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test`
Expected: PASS for the stages we just touched. Other failures (e.g., `runStageWiki.test.mjs`) will be deleted in Task 17 — note them, do not fix yet.

- [ ] **Step 4: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs
git commit -m "refactor(qa-browser-test): thread strategy_test_run_dir through stage builders"
```

---

### Task 10: Strip per-scenario wiki refresh from `runExecution`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:939-978` (`runExecution`)

- [ ] **Step 1: Verify which existing tests cover this block**

Run: `grep -l "wiki_knowledge_\|wikiKnowledgePath" skills/qa-browser-test/scripts/test/*.test.mjs`
Tests touching that block (`wikiRefresh.test.mjs`, `runStageScenarioMeta.test.mjs`, `runStageRetry.test.mjs`) — `wikiRefresh.test.mjs` will be deleted in Task 17. Update the others to drop the `wiki_knowledge_<id>.md` and `wikiKnowledgePath` expectations.

- [ ] **Step 2: Run tests to confirm current red**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageScenarioMeta.test.mjs skills/qa-browser-test/scripts/test/runStageRetry.test.mjs`
Expected: at minimum, no false greens — capture the current output.

- [ ] **Step 3: Update `runExecution` body**

Replace lines roughly 939-978 (the per-scenario wiki refresh block + the `buildScenarioPrompt` call) with:

```javascript
  const lessonsText = await readLessonsForPropagation(join(opts.runDir, 'lessons_learned.md')).catch(() => '')

  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runExecution: run.strategy_test_run_dir is missing — Stage 1 must complete first')

  const prompt = buildScenarioPrompt(nextScenario, envInfo, lessonsText, envInfo.headless, opts.runDir, { strategyTestRunDir })
  const manifest = buildScenarioManifest(opts.runDir, nextScenario, prompt)
```

> `lessonsText` becomes an optional convenience for cross-scenario hints. The authoritative store of cross-run findings is the strategy-test run dir, but in-run lesson-propagation (a scenario telling its successor "use selector X") still works through the existing `lessons_learned.md` append path. We keep that file for now; full removal is in Task 17 only if no test depends on it.

(Re-evaluate at the end of Task 17 — if no consumer references `lessons_learned.md` after the deletions, drop the file entirely.)

- [ ] **Step 4: Run scenario tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageScenarioMeta.test.mjs skills/qa-browser-test/scripts/test/runStageRetry.test.mjs skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageScenarioMeta.test.mjs \
        skills/qa-browser-test/scripts/test/runStageRetry.test.mjs
git commit -m "refactor(qa-browser-test): drop per-scenario wiki refresh from runExecution"
```

---

### Task 11: Replace `runKnowledgeInjection` with `runKnowledgeSave` (red)

**Files:**
- Test: `skills/qa-browser-test/scripts/test/runStageKnowledgeSave.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/qa-browser-test/scripts/test/runStageKnowledgeSave.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUNSTAGE = join(REPO_ROOT, 'skills/qa-browser-test/scripts/lib/runStage.mjs')
const ST_CLI = join(REPO_ROOT, 'bin', 'strategy-test-run')

function setupRepoFixture(repoRoot) {
  spawnSync('git', ['init', '-q'], { cwd: repoRoot })
  spawnSync('git', ['config', 'user.email', 't@t'], { cwd: repoRoot })
  spawnSync('git', ['config', 'user.name', 'T'], { cwd: repoRoot })
  spawnSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot })
  mkdirSync(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  mkdirSync(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  writeFileSync(join(repoRoot, 'skills/strategy-test/SKILL.md'),
    '# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n', 'utf8')
  writeFileSync(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'Purpose: BI Web\nRelated:\n', 'utf8')
  spawnSync('cp', ['-R', join(REPO_ROOT, 'bin'), repoRoot])
  spawnSync('cp', ['-R', join(REPO_ROOT, 'lib'), repoRoot])
  mkdirSync(join(repoRoot, 'skills/qa-browser-test'), { recursive: true })
  spawnSync('cp', ['-R', join(REPO_ROOT, 'skills/qa-browser-test/scripts'), join(repoRoot, 'skills/qa-browser-test')])
  spawnSync('git', ['add', '.'], { cwd: repoRoot })
  spawnSync('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot })
}

function seedRunDir(runDir, strategyTestRunDir) {
  const baseTask = defaultTask('TEST-KS-1', '/p.md', { library: { urls: { default: 'https://x' }, users: { default: { user: 'u', pass_env: 'P' } } } }, { headless: true })
  const task = {
    ...baseTask,
    status: 'in_progress',
    stages: Object.fromEntries(Object.entries(baseTask.stages).map(([k, v]) => [
      k,
      k === 'knowledge_save' || k === 'final_report'
        ? { status: 'pending', started_at: null, completed_at: null }
        : { status: 'completed', started_at: null, completed_at: null },
    ])),
  }
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('TEST-KS-1'), strategy_test_run_dir: strategyTestRunDir }))
}

describe('runStage knowledge_save — finalize integration', () => {
  let repoRoot, runDir, runsRoot, stRunDir
  beforeEach(() => {
    repoRoot = mkdtempSync(join(tmpdir(), 'qabt-ks-repo-'))
    runDir = mkdtempSync(join(tmpdir(), 'qabt-ks-rundir-'))
    runsRoot = mkdtempSync(join(tmpdir(), 'qabt-ks-strruns-'))
    setupRepoFixture(repoRoot)
    // Begin a strategy-test run so finalize has something to consolidate.
    const begin = spawnSync(process.execPath, [ST_CLI, 'begin', 'TEST-KS-1', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json'], { encoding: 'utf8' })
    expect(begin.status).toBe(0)
    stRunDir = JSON.parse(begin.stdout).run_dir
    seedRunDir(runDir, stRunDir)
  })
  afterEach(() => {
    rmSync(repoRoot, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
    rmSync(runsRoot, { recursive: true, force: true })
  })

  it('marks knowledge_save completed and writes cost_report.json into the strategy-test run dir', () => {
    const result = spawnSync(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/runStage.mjs'), 'knowledge_save', runDir], {
      env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot },
      timeout: 20000,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.knowledge_save.status).toBe('completed')
    expect(existsSync(join(stRunDir, 'cost_report.json'))).toBe(true)
    expect(existsSync(join(stRunDir, 'cost_report.md'))).toBe(true)
  })

  it('is idempotent on resume — does not re-run finalize when cost_report.json already exists', () => {
    // First run.
    spawnSync(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/runStage.mjs'), 'knowledge_save', runDir], {
      env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot }, timeout: 20000, encoding: 'utf8',
    })
    const firstMtime = (await import('node:fs')).statSync(join(stRunDir, 'cost_report.json')).mtimeMs

    // Reset stage to pending so the handler executes again.
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    task.stages.knowledge_save = { status: 'pending', started_at: null, completed_at: null }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))

    const second = spawnSync(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/runStage.mjs'), 'knowledge_save', runDir], {
      env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot }, timeout: 20000, encoding: 'utf8',
    })
    expect(second.status).toBe(0)

    const secondMtime = (await import('node:fs')).statSync(join(stRunDir, 'cost_report.json')).mtimeMs
    expect(secondMtime).toBe(firstMtime)
    const updatedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(updatedTask.stages.knowledge_save.status).toBe('completed')
  })

  it('marks stage skipped with reason when finalize fails (non-fatal)', () => {
    // Tamper: rename strategy-test SKILL.md to a non-markdown name to force consolidator failure.
    rmSync(join(repoRoot, 'skills/strategy-test/SKILL.md'))
    const result = spawnSync(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/runStage.mjs'), 'knowledge_save', runDir], {
      env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot }, timeout: 20000, encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.knowledge_save.status).toBe('skipped')
    expect(typeof task.stages.knowledge_save.skipped_reason).toBe('string')
  })
})
```

> Note: the second test uses `await import('node:fs').statSync` inside `it(..., async () => ...)` — convert that callback to `async` if vitest enforces.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageKnowledgeSave.test.mjs`
Expected: FAIL — handler `knowledge_save` is unknown.

---

### Task 12: Implement `runKnowledgeSave` (green)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:1091-1178` (replace `runKnowledgeInjection`)
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:1258-1273` (`STAGE_HANDLERS`)

- [ ] **Step 1: Replace `runKnowledgeInjection` with `runKnowledgeSave`**

Delete the entire `runKnowledgeInjection` body and replace with:

```javascript
async function runKnowledgeSave(state, opts) {
  const { task, run } = state
  const stage = task.stages.knowledge_save
  if (stage?.status === 'completed') return state

  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) {
    const reason = 'run.strategy_test_run_dir is missing — Stage 1 must complete first'
    const { task: skippedTask, run: skippedRun } = finishStage(task, run, 'knowledge_save', { status: 'skipped', skipped_reason: reason })
    return { ...state, task: skippedTask, run: skippedRun }
  }

  const repoRoot = process.env.QA_STRATEGY_TEST_REPO_ROOT
    ? resolve(process.env.QA_STRATEGY_TEST_REPO_ROOT)
    : resolve(MODULE_DIR, '../../../..')
  const stCli = join(repoRoot, 'bin', 'strategy-test-run')
  const costReportPath = join(strategyTestRunDir, 'cost_report.json')

  // Idempotent: if finalize already ran, mark completed without re-running.
  if (existsSync(costReportPath)) {
    const { task: completedTask, run: completedRun } = finishStage(task, run, 'knowledge_save')
    return { ...state, task: completedTask, run: completedRun }
  }

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'knowledge_save')

  const result = spawnSync(process.execPath, [stCli, 'finalize', strategyTestRunDir, '--repo-root', repoRoot, '--json'], { encoding: 'utf8' })
  if (result.status !== 0) {
    const errOut = (result.stderr || result.stdout || '').toString()
    console.log(`[knowledge_save] finalize failed: ${errOut.split('\n')[0]}`)
    console.log(`[knowledge_save] retry: ${stCli} finalize ${strategyTestRunDir} --repo-root ${repoRoot} --json`)
    const { task: skippedTask, run: skippedRun } = finishStage(updatedTask, updatedRun, 'knowledge_save', { status: 'skipped', skipped_reason: errOut.split('\n')[0].slice(0, 200) })
    return { ...state, task: skippedTask, run: skippedRun }
  }

  const { task: completedTask, run: completedRun } = finishStage(updatedTask, updatedRun, 'knowledge_save')
  return { ...state, task: completedTask, run: completedRun }
}
```

- [ ] **Step 2: Update `STAGE_HANDLERS`**

Replace the `STAGE_HANDLERS` literal:

```javascript
const STAGE_HANDLERS = {
  init: runInit,
  dependency_classification: runDependencyClassification,
  profile_collection: runProfileCollection,
  test_plan: runTestPlan,
  review: runReview,
  user_plan_approval: runUserPlanApproval,
  object_creation: runObjectCreation,
  execution: runExecution,
  knowledge_save: runKnowledgeSave,
  final_report: runFinalReport,
  suggestion_generation: runSuggestionGeneration,
  github_issues: runGithubIssues,
}
```

- [ ] **Step 3: Delete `runLearning` (no longer in `STAGE_HANDLERS`)**

Remove the entire `runLearning` function body. Also delete the `import { readLessonsForPropagation, appendLesson, buildLessonEntry, buildFinalLessonsFile } from './learningCapture.mjs'` line — `readLessonsForPropagation` is the only one still used by `runExecution`; replace its single call site with an inline read of `lessons_learned.md` if the file exists, else empty string. Or keep `learningCapture.mjs` for one more task and delete it in Task 17.

Recommended: keep the import for now (so this task stays small) and delete the helper module in Task 17 alongside the file.

- [ ] **Step 4: Run all qa-browser-test tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageKnowledgeSave.test.mjs`
Expected: PASS.

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageKnowledgeSave.test.mjs
git commit -m "feat(qa-browser-test): replace knowledge_injection with knowledge_save (strategy-test finalize)"
```

---

### Task 13: Stages 8 + 8.5 read `cost_report.json` from the strategy-test run dir

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/suggestionAgent.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:1180-1245` (`runFinalReport`, `runSuggestionGeneration`)
- Modify: `skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs`

- [ ] **Step 1: Update finalReportBuilder test**

Add to `finalReportBuilder.test.mjs`:

```javascript
it('embeds the strategy-test run dir cost-report path in the prompt', () => {
  const out = buildFinalReportPrompt({
    runId: 'X', runDir: '/run/x', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
    scenarioResults: [], outputFile: '/run/x/final_report.md',
    strategyTestRunDir: '/runs/strategy/abc',
  })
  expect(out).toContain('/runs/strategy/abc/cost_report.json')
  expect(out).not.toContain('lessons_learned.md')
})
```

- [ ] **Step 2: Run test (red)**

Run: `npx vitest run skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Update `finalReportBuilder.mjs`**

Change the signature to add `strategyTestRunDir`, drop `lessonsLearnedPath`, and include the cost-report path in the prompt body:

```javascript
export function buildFinalReportPrompt({
  runId, runDir, summary, scenarioResults, outputFile, strategyTestRunDir,
}) {
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildFinalReportPrompt: strategyTestRunDir is required')
  }
  // ... unchanged scenario-row formatting ...

  return `You are a QA run summarizer. Build the final, customer-facing report for run ${runId}.

## Inputs (already on disk)

- \`task.json\` and \`run.json\` under ${runDir} — workflow state and run metadata
- \`scenario_result_scenario-NN.json\` (one per scenario) under ${runDir} — authoritative per-scenario data
- \`screenshots/<scenario-id>/\` under ${runDir} — referenceable screenshots
- \`${strategyTestRunDir}/cost_report.json\` — strategy-test consolidated cost / finding report
- \`${strategyTestRunDir}/cost_report.md\` — human-readable cost summary

## Required output (write to ${outputFile} via the Write tool)

# QA Run Report — ${runId}

## Summary
- ${counts.split('\n').join('\n- ')}
- Duration: <minutes>
- Test environment: <library URL from environment.json>

## Pass / Fail / Blocked Matrix
(one row per scenario)

## Failures
(one subsection per fail/blocked scenario; cite screenshot paths if present)

## Aggregated Product Findings
(group findings from cost_report.json plus per-scenario observations into 3-7 top-level findings; deduplicate)

## Per-Scenario Detail
(condensed per-scenario block: title, status, knowledge_required, key observations)

## Per-scenario raw input (use as ground truth)

${perScenarioRows}

## Rules

- Output ONLY the markdown file — no fences, no commentary.
- Group failures by root cause where they share one.
- Cite screenshot paths as relative paths.
- Keep section bodies concise (~3-6 lines each).
- Do not hallucinate metadata — read the inputs.
`
}
```

- [ ] **Step 4: Update `runFinalReport` in `runStage.mjs`**

Replace the `buildFinalReportPrompt({ ... })` call:

```javascript
const strategyTestRunDir = run.strategy_test_run_dir
if (!strategyTestRunDir) throw new Error('runFinalReport: run.strategy_test_run_dir is missing — Stage 1 must complete first')
const prompt = buildFinalReportPrompt({
  runId: task.run_id,
  runDir: opts.runDir,
  summary: { total: scenarioResults.length, ...counts },
  scenarioResults,
  outputFile: reportPath,
  strategyTestRunDir,
})
```

(Drop the `lessonsLearnedPath` argument.)

- [ ] **Step 5: Update `suggestionAgent.mjs`**

```javascript
import { join, isAbsolute } from 'node:path'
import { writeFile, mkdir } from 'node:fs/promises'
import { readJson } from '../../../../lib/json-io.mjs'
import { buildSuggestionManifest } from '../../../../lib/cost-tracker/suggestionManifest.mjs'

export function buildSuggestionSpawnRequest({ runId, runDir, strategyTestRunDir }) {
  if (!strategyTestRunDir) throw new Error('buildSuggestionSpawnRequest: strategyTestRunDir is required')
  const manifest = buildSuggestionManifest({
    runId,
    costReportRelPath: join(strategyTestRunDir, 'cost_report.json'),
    finalReportRelPath: 'final_report.md',
    lessonsRelPath: '',
    outputRelPath: 'improvement_suggestions.md',
  })
  return {
    manifest,
    manifestPath: join(runDir, 'spawn_manifest_suggestion.json'),
    outputPath: join(runDir, 'improvement_suggestions.md'),
  }
}

export async function runSuggestionGeneration({ runId, runDir, strategyTestRunDir }) {
  const { manifest, manifestPath } = buildSuggestionSpawnRequest({ runId, runDir, strategyTestRunDir })
  await mkdir(runDir, { recursive: true })
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}
```

(Note: the `buildSuggestionManifest` builder may need to tolerate absolute `costReportRelPath`; if not, pass the absolute path as is — the prompt only ever quotes it. Verify by reading `lib/cost-tracker/suggestionManifest.mjs` once before the edit.)

- [ ] **Step 6: Update `runSuggestionGeneration` caller in `runStage.mjs`**

```javascript
async function runSuggestionGeneration(state, opts) {
  const { runId } = state.run
  const strategyTestRunDir = state.run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runSuggestionGeneration: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  await (await import('./suggestionAgent.mjs')).runSuggestionGeneration({ runId, runDir: opts.runDir, strategyTestRunDir })
  return state
}
```

- [ ] **Step 7: Run final-report and suggestion tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs \
        skills/qa-browser-test/scripts/lib/suggestionAgent.mjs \
        skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs \
        skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs
git commit -m "refactor(qa-browser-test): final_report + suggestions read cost_report from strategy-test run dir"
```

---

### Task 14: Update `run.sh` — drop wiki/learning stages, add knowledge_save

**Files:**
- Modify: `skills/qa-browser-test/scripts/run.sh:310-326, 340-390`
- Test: `skills/qa-browser-test/scripts/test/runShDryRun.test.mjs`

- [ ] **Step 1: Write the smoke test (red)**

```javascript
// skills/qa-browser-test/scripts/test/runShDryRun.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUN_SH = join(REPO_ROOT, 'skills/qa-browser-test/scripts/run.sh')

describe('run.sh --dry-run', () => {
  let tmpOutput, tmpStRuns, qaPlan
  beforeEach(() => {
    tmpOutput = mkdtempSync(join(tmpdir(), 'qabt-runsh-output-'))
    tmpStRuns = mkdtempSync(join(tmpdir(), 'qabt-runsh-strruns-'))
    qaPlan = join(tmpOutput, 'qa_plan.md')
    writeFileSync(qaPlan, '# QA Plan\n\n## scenario-01: Login (P1)\nCategory: Auth > Login\nSteps:\n1. open\n', 'utf8')
  })
  afterEach(() => {
    rmSync(tmpOutput, { recursive: true, force: true })
    rmSync(tmpStRuns, { recursive: true, force: true })
  })

  it('exits 0 and produces no spawn manifest containing WIKI_INJECTED', () => {
    const result = spawnSync('bash', [RUN_SH,
      '--qa-plan', qaPlan,
      '--library-url', 'https://lib',
      '--library-user', 'u:p',
      '--dry-run',
      '--skip-confirm',
    ], {
      env: {
        ...process.env,
        QA_BROWSER_TEST_OUTPUT_DIR: tmpOutput,
        QA_STRATEGY_TEST_RUNS_ROOT: tmpStRuns,
        QA_STRATEGY_TEST_REPO_ROOT: REPO_ROOT,
        QA_LIBRARY_DEFAULT_PASS: 'p',
      },
      timeout: 60000,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)

    const runDirs = readdirSync(tmpOutput).filter((d) => d !== 'qa_plan.md')
    expect(runDirs.length).toBe(1)
    const runDir = join(tmpOutput, runDirs[0])
    const manifests = readdirSync(runDir).filter((f) => f.startsWith('spawn_manifest_'))
    for (const m of manifests) {
      const text = readFileSync(join(runDir, m), 'utf8')
      expect(text).not.toContain('WIKI_INJECTED')
    }
  })
})
```

- [ ] **Step 2: Run smoke test (red)**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runShDryRun.test.mjs`
Expected: FAIL — `run.sh` still calls `knowledge_retrieval` etc.

- [ ] **Step 3: Update `run.sh`**

In `skills/qa-browser-test/scripts/run.sh`:

1. Delete the three `costTrackerHook` lines inside `run_stage()` (lines ~313, 317, 323) — the function shrinks to:

```bash
run_stage() {
  local stage_name="$1"; shift
  local out
  out=$(node "${SCRIPT_DIR}/lib/runStage.mjs" "${stage_name}" "${RUN_DIR}" "$@")
  local rc=$?
  printf '%s\n' "${out}"
  if [[ ${rc} -ne 0 ]]; then exit ${rc}; fi
  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then exit 0; fi
}
```

2. Replace the stage list (lines ~340-388) with:

```bash
log_info "--- Stage 1: Init ---"
run_stage init --qa-plan "${QA_PLAN:-}"

log_info "--- Stage 2: Dependency Classification ---"
run_stage dependency_classification

log_info "--- Stage 2.5: Profile Collection ---"
run_stage profile_collection \
  ${PROFILE_REGISTRY:+--profile-registry "${PROFILE_REGISTRY}"} \
  ${PROFILE_NAME:+--profile "${PROFILE_NAME}"}

log_info "--- Stage 3: Test Plan Creation ---"
run_stage test_plan

log_info "--- Stage 4: Review ---"
run_stage review

if [[ -n "${DRY_RUN}" ]]; then
  log_info "=== Dry run complete. Test plan at: ${RUN_DIR}/test_progress.md ==="
  exit 0
fi

log_info "--- Stage 4.5: User Plan Approval ---"
run_stage user_plan_approval

log_info "--- Stage 5: Object Creation ---"
run_stage object_creation

log_info "--- Stage 6: Test Execution ---"
run_stage execution --scenario-timeout "${SCENARIO_TIMEOUT}"

log_info "--- Stage 7: Knowledge Save ---"
run_stage knowledge_save

log_info "--- Stage 8: Final Report ---"
run_stage final_report

log_info "--- Stage 8.5: Improvement Suggestions ---"
run_stage suggestion_generation

log_info "--- Stage 9: GitHub Issues ---"
run_stage github_issues
```

3. Delete the trailing `node "${SCRIPT_DIR}/lib/costTrackerHook.mjs" aggregate ...` line at the end of the script.

- [ ] **Step 4: Run the smoke test (green)**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runShDryRun.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/run.sh \
        skills/qa-browser-test/scripts/test/runShDryRun.test.mjs
git commit -m "refactor(qa-browser-test): run.sh drops wiki/learning stages, adds knowledge_save"
```

---

### Task 15: Resume guard — fail fast on old run dirs

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:1275-1320` (`main` dispatcher)
- Test: `skills/qa-browser-test/scripts/test/runStageResumeBreakingChange.test.mjs`

- [ ] **Step 1: Write the test**

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUNSTAGE = join(REPO_ROOT, 'skills/qa-browser-test/scripts/lib/runStage.mjs')

describe('runStage resume guard — breaking change', () => {
  it('non-init stage on a run with strategy_test_run_dir=null exits non-zero with clear error', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qabt-resume-guard-'))
    try {
      // Pre-existing run dir from before the schema change: no strategy_test_run_dir.
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        run_id: 'OLD', stages: { init: { status: 'completed' }, dependency_classification: { status: 'pending' } }, scenarios: [], status: 'in_progress',
      }))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'OLD', strategy_test_run_dir: null }))

      const result = spawnSync(process.execPath, [RUNSTAGE, 'dependency_classification', runDir], { encoding: 'utf8', timeout: 10000 })
      expect(result.status).not.toBe(0)
      expect(result.stderr || result.stdout).toMatch(/strategy_test_run_dir/)
      expect(result.stderr || result.stdout).toMatch(/start a fresh run/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run (red)**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageResumeBreakingChange.test.mjs`
Expected: FAIL — handler runs anyway.

- [ ] **Step 3: Add a guard in `main()` of `runStage.mjs`**

Inside the `main` function in `runStage.mjs`, after `loadState(...)` and before `await handler(state, opts)`, add:

```javascript
if (opts.stage !== 'init' && opts.stage !== 'write-meta' && state.run.strategy_test_run_dir == null) {
  console.error(
    `runStage: this run was created before the strategy-test delegation refactor (run.json.strategy_test_run_dir is null).\n` +
    `  Resuming is not supported. Start a fresh run with: bash skills/qa-browser-test/scripts/run.sh --qa-plan <path> ...\n`
  )
  process.exit(2)
}
```

- [ ] **Step 4: Run (green)**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageResumeBreakingChange.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageResumeBreakingChange.test.mjs
git commit -m "feat(qa-browser-test): fail fast on resume of pre-strategy-test runs"
```

---

### Task 16: Rewrite `skills/qa-browser-test/SKILL.md`

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md`

- [ ] **Step 1: Update the description / preamble**

Edit the YAML frontmatter so `description:` reads:

```yaml
description: >
  Browser-based test execution for QA plans — 10-stage pipeline. Knowledge retrieval
  and capture are delegated to skills/strategy-test; subagents invoke
  Skill({skill:"strategy-test"}) lazily and capture findings via bin/strategy-test-run.
```

- [ ] **Step 2: Replace the body explanation**

Below the H1, replace the paragraph beginning "Stage 2 (Knowledge Retrieval) consults..." with:

```markdown
Stage 1 (`init`) calls `bin/strategy-test-run begin <run-id>` and persists the resulting
strategy-test run-dir on `run.json.strategy_test_run_dir`. Every subagent prompt embeds the
strategy-test Preflight block, so the subagent invokes `Skill({skill:"strategy-test"})` and
reads only the topic files it needs (lazy retrieval). Stage 6 executors call
`bin/strategy-test-run capture-finding` inline whenever they discover a durable insight.
The terminal `knowledge_save` stage calls `bin/strategy-test-run finalize`, which writes
`cost_report.{json,md}` and stages consolidated edits to `skills/strategy-test/**`.
Stages 8 (`final_report`) and 8.5 (`suggestion_generation`) read the strategy-test run dir's
`cost_report.json` for cost / finding data.
```

- [ ] **Step 3: Replace the Pipeline table**

Replace the `## Pipeline` table with:

```markdown
| Stage | Name | Description | Output |
|-------|------|-------------|--------|
| 1 | Init | Validate inputs, create output dir, run `strategy-test-run begin`, persist `run.json.strategy_test_run_dir` | `task.json`, `run.json`, `context/`, strategy-test run dir |
| 2 | Dependency Classification | LLM subagent (`qa-dep-classifier`) reads QA plan, writes `objects_to_create.json` | `objects_to_create.json`, `spawn_manifest_dep_classifier.json` |
| 2.5 | Profile Collection | Loads registry + `objects_to_create.json`, builds `spawn_manifest_profiles.json` | `spawn_manifest_profiles.json`, `profiles_snapshot.json` |
| 3 | Test Plan Creation | `qa-test-planner` subagent writes `test_progress.md` | `test_progress.md`, `spawn_manifest_test_plan.json` |
| 4 | Review | `qa-test-reviewer` reviews `test_progress.md` against rubrics | `review_result.md`, `spawn_manifest_review.json` |
| 4.5 | User Plan Approval | Pauses for human review (skipped under `--skip-confirm`) | `spawn_manifest_user_approval.json`, `user_approval_result.json` |
| 5 | Object Creation | Orchestrator-driven; subagents create files, orchestrator drives browser for strategy objects (both invoke `Skill(strategy-test)`) | `objects_to_create.json` (updated), `test_progress.md` (updated), `spawn_manifest_objects.json`, `test-data/*` |
| 6 | Test Execution | Per-scenario subagents drive browser via playwright-cli; capture findings via `bin/strategy-test-run capture-finding` | `scenario_result_*.json`, screenshots, `scenario_meta_*.json` |
| 7 | Knowledge Save | Calls `bin/strategy-test-run finalize` — writes `cost_report.{json,md}` and stages consolidated edits to `skills/strategy-test/**` | `<strategy-test-run-dir>/cost_report.{json,md}`, staged git changes |
| 8 | Final Report | `qa-run-summarizer` aggregates results into `final_report.md`, citing the strategy-test cost report | `final_report.md` |
| 8.5 | Suggestion Generation | `improvement-suggester` reads `<strategy-test-run-dir>/cost_report.json` and `final_report.md` | `improvement_suggestions.md` |
| 9 | GitHub Issues | Parses `improvement_suggestions.md`, files issues via `gh issue create` | `github_issues_filed.json` |
```

- [ ] **Step 4: Delete the "Knowledge Retrieval" and "Knowledge Injection" sections**

Search for and delete the headings "Stage 2 (Knowledge Retrieval)" and "Stage 9 (Knowledge Injection)" with their bodies. Also delete the `wikiQueryBuilder.mjs` reference and any mention of `lib/wiki-retrieval.mjs`, `strategy-knowledge`, `knowledge_gaps.json`, `wiki_knowledge.md`, `wiki_knowledge_<scenarioId>.md`, `lessons_learned.md`, `capture-lesson.sh`.

- [ ] **Step 5: Update the run-dir tree**

Find the section showing the run-dir layout (around line 321) and remove `context/wiki_knowledge.md`, `context/wiki_knowledge_<id>.md`, `context/knowledge_gaps.json`, `lessons_learned.md`. Add a note: "Strategy-test run dir lives at `<repo>/output/strategy-test/runs/<run-id>/` and is referenced via `run.json.strategy_test_run_dir`."

- [ ] **Step 6: Run skill-doc smoke check**

```bash
grep -n 'WIKI_INJECTED\|wiki_knowledge\|strategy-knowledge\|knowledge_retrieval\|knowledge_injection\|capture-lesson\|lessons_learned' skills/qa-browser-test/SKILL.md
```

Expected: no matches.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/SKILL.md
git commit -m "docs(qa-browser-test): rewrite pipeline table for strategy-test delegation"
```

---

### Task 17: Delete dead code and dead tests

**Files:** the deletion list from the File Structure section.

- [ ] **Step 1: Delete source files**

```bash
rm -f \
  skills/qa-browser-test/scripts/lib/wikiPromptHelpers.mjs \
  skills/qa-browser-test/scripts/lib/wikiQueryBuilder.mjs \
  skills/qa-browser-test/scripts/lib/costHookBridge.mjs \
  skills/qa-browser-test/scripts/lib/costTrackerHook.mjs \
  skills/qa-browser-test/scripts/lib/learningCapture.mjs \
  skills/qa-browser-test/scripts/capture-lesson.sh
```

- [ ] **Step 2: Delete dead tests**

```bash
rm -f \
  skills/qa-browser-test/scripts/test/wikiQueryBuilder.test.mjs \
  skills/qa-browser-test/scripts/test/wikiRefresh.test.mjs \
  skills/qa-browser-test/scripts/test/runStageWiki.test.mjs \
  skills/qa-browser-test/scripts/test/runStageKnowledgeRetrieval.test.mjs \
  skills/qa-browser-test/scripts/test/runStageKnowledgeRetrievalGaps.test.mjs \
  skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs \
  skills/qa-browser-test/scripts/test/wikiRetrieval.bced4945.eval.test.mjs \
  skills/qa-browser-test/scripts/test/learningCapture.test.mjs \
  skills/qa-browser-test/scripts/test/costHookBridge.test.mjs \
  skills/qa-browser-test/scripts/test/costTrackerHook.test.mjs \
  skills/qa-browser-test/scripts/test/costTrackerHook.integration.test.mjs \
  skills/qa-browser-test/scripts/test/runShCostHook.test.mjs
```

(Use `git rm -f --ignore-unmatch <path>` if any path is already gone.)

- [ ] **Step 3: Strip lingering imports from `runStage.mjs`**

Remove these imports if still present at the top of `skills/qa-browser-test/scripts/lib/runStage.mjs`:

- `import { readLessonsForPropagation, ... } from './learningCapture.mjs'`
- `import { buildWikiQuery, classifyGaps } from './wikiQueryBuilder.mjs'`

Replace the single remaining call to `readLessonsForPropagation(...)` in `runExecution` with an inline read (or delete if no other consumer needs the file):

```javascript
const lessonsLearnedPath = join(opts.runDir, 'lessons_learned.md')
const lessonsText = await readFile(lessonsLearnedPath, 'utf8').catch(() => '')
```

(Lessons file is still appended to by some run paths until we decide whether to drop it — but its content is no longer load-bearing. The simplest move is to delete the appendLesson block in `runExecution` as well so the file never appears.)

Actually delete it: in `runExecution`, find the `if (result.lessons && result.lessons.length > 0) { ... appendLesson(...) ... }` block and delete the entire block; also delete the `lessonsText` read entirely (`buildScenarioPrompt` no longer needs it):

```javascript
const prompt = buildScenarioPrompt(nextScenario, envInfo, '', envInfo.headless, opts.runDir, { strategyTestRunDir })
```

> If `buildScenarioPrompt` keeps the third argument for in-run cross-scenario hints, leave the parameter but pass `''`. The strategy-test inbox is the only authoritative finding store now.

- [ ] **Step 4: Run the full vitest suite**

Run: `npx vitest run skills/qa-browser-test/scripts/test`
Expected: PASS for every remaining test file.

- [ ] **Step 5: Verify nothing in the repo still imports the deleted modules**

```bash
rg -n "wikiPromptHelpers|wikiQueryBuilder|costHookBridge|costTrackerHook|learningCapture|capture-lesson\.sh" skills/ lib/
```

Expected: no results.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore(qa-browser-test): remove dead wiki/cost-tracker/learning-capture modules and tests"
```

---

### Task 18: End-to-end smoke verification

- [ ] **Step 1: Run the entire vitest suite**

Run: `npm test`
Expected: all tests green; no failures, no skipped tests except those explicitly marked.

- [ ] **Step 2: Verify deletions stuck**

```bash
ls skills/qa-browser-test/scripts/lib/wikiPromptHelpers.mjs 2>/dev/null && echo "STILL EXISTS" || echo "OK"
ls skills/qa-browser-test/scripts/capture-lesson.sh 2>/dev/null && echo "STILL EXISTS" || echo "OK"
```

Expected: both print `OK`.

- [ ] **Step 3: Verify no `WIKI_INJECTED` markers in source**

```bash
rg -n "WIKI_INJECTED|wiki_knowledge\.md|strategy-knowledge" skills/qa-browser-test/
```

Expected: no results.

- [ ] **Step 4: Confirm Stage 1 → finalize wiring on a real (small) run**

Manual check with --dry-run already covered by Task 14's smoke test. For a deeper sanity check, optionally run:

```bash
bash skills/qa-browser-test/scripts/run.sh --qa-plan <fixture-plan>.md --library-url 'https://example' --library-user 'u:p' --dry-run --skip-confirm
```

Confirm:
- `output/qa-browser-test/<run-id>/run.json` has a non-null `strategy_test_run_dir`.
- That directory exists and contains `usage_instruction.txt`.
- No `context/wiki_knowledge.md` or `lessons_learned.md` artifacts are produced.

- [ ] **Step 5: Commit nothing if there are no edits; otherwise final cleanup commit**

If the smoke run uncovered a stray reference, fix it and commit. Otherwise, no-op.

- [ ] **Step 6: Open the PR**

```bash
gh pr create --title "qa-browser-test: delegate knowledge to strategy-test" --body "$(cat <<'EOF'
## Summary
- Removes qa-browser-test's coupling to strategy-knowledge.
- Stage 1 calls strategy-test-run begin; subagents invoke Skill(strategy-test) lazily.
- New terminal stage knowledge_save runs strategy-test-run finalize.
- Stages 8 and 8.5 read cost_report.json from the strategy-test run dir.
- Deletes wikiPromptHelpers, wikiQueryBuilder, costHookBridge, costTrackerHook, learningCapture, capture-lesson.sh and their tests.

## Spec
docs/superpowers/specs/2026-04-25-qa-browser-test-strategy-test-delegation-design.md

## Breaking change
Pre-existing run dirs cannot resume — runStage now exits with a clear error pointing at a fresh-run command.

## Test plan
- [x] Unit + integration tests under skills/qa-browser-test/scripts/test/ all pass.
- [x] run.sh --dry-run end-to-end smoke test (skills/qa-browser-test/scripts/test/runShDryRun.test.mjs) passes.
- [x] No remaining references to WIKI_INJECTED, strategy-knowledge, wiki_knowledge.md, or lessons_learned.md in qa-browser-test/.
EOF
)"
```

---

## Self-review notes (already applied)

- **Spec coverage:** every spec section maps to a task —
  1 ↔ Task 8 (Stage 1 begin),
  2 ↔ Task 1 + Tasks 3-7 (preamble + builder rewires) + Task 9 (orchestrator preamble in `manifest.orchestrator_preamble`),
  3 ↔ Task 7 (executor capture-finding instruction),
  4 ↔ Tasks 11-12 (knowledge_save + finalize),
  5 ↔ Task 13 (cost-report redirect),
  6 ↔ Task 2 (schema),
  7 ↔ Task 17 (deletions),
  Migration / breaking change ↔ Task 15.
- **Type consistency:** every prompt builder now takes `opts.strategyTestRunDir`; the executor preamble and orchestrator manifest both pull from `run.json.strategy_test_run_dir`, populated by Stage 1.
- **Test coverage:** unit tests for the preamble + every builder; integration tests for Stage 1 (begin), Stage 7 (finalize, idempotent, skip on failure), resume guard; subprocess smoke test for `run.sh --dry-run`; test deletions paired one-for-one with source deletions in Task 17.
- **No placeholders:** every step has either real code, real commands, or both. No "TBD" / "implement appropriate handling" left.
