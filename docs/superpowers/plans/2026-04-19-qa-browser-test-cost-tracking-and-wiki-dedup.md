# qa-browser-test Cost Tracking Fix + Wiki Dedup/Fuse Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the all-zero `cost_report.md` in `qa-browser-test` by porting `qa-plan-orchestrator`'s dynamic-stage-map + fallback-estimator pattern and enforcing `## Usage` output on every subagent prompt; and stop `knowledge/operational/` growing a duplicate article per run by wiring a mechanical same-source + tag/title-overlap merge detector that triggers an LLM fuse pass into the existing article slug.

**Architecture:** Two independent PRs landed back-to-back in this worktree.

- **PR 1 — cost tracker.** Introduce `skills/qa-browser-test/scripts/lib/costHookBridge.mjs` (pure: builds 13-stage file map from `task.json`). Rewrite `costTrackerHook.mjs` to call `collectUsageReportsWithFallback` with `estimateTokensFromText` fallback. Hoist `USAGE_REPORTING_INSTRUCTION` into `lib/cost-tracker/usageReportingInstruction.mjs` and append it to every subagent prompt builder that lacks it. Audit agent definition files for an explicit `## Usage` rule.
- **PR 2 — wiki dedup/fuse.** Introduce `skills/strategy-knowledge/scripts/lib/mergeDetector.mjs` (pure: same-source lock + tag+title Jaccard rule). Extend `catalogBuilder.mjs` to surface `source` per entry (already does). Add `buildFuseCompilePrompt` to `compilePromptBuilder.mjs` and extend `ALLOWED_FM_FIELDS` with optional `source_history`. Wire fuse mode into `articleCompiler.mjs` (writes to existing target slug). Orchestrator two-pass shape via a second `spawn_manifest_fuse.json` + `llm_fuse_output.md` resume, mirroring `cmd-compile.mjs`. Add `fuse` subcommand to `run.sh`. Run one-shot migration against BCIN-2681 trio.

**Tech Stack:** Node 22 ESM, `vitest`, `mkdtempSync` for integration temp dirs, existing helpers in `lib/cost-tracker/` (`usageParser`, `tokenEstimator`, `reportBuilder`, `index`), existing helpers in `skills/strategy-knowledge/scripts/lib/` (`articleFrontmatter`, `catalogBuilder`, `compilePromptBuilder`, `compileManifestBuilder`, `tagRegistry`).

---

## File Structure

### PR 1 — Cost tracker (create)

- `lib/cost-tracker/usageReportingInstruction.mjs` — single exported constant `USAGE_REPORTING_INSTRUCTION`. Imported by every subagent prompt builder.
- `lib/cost-tracker/tests/usageReportingInstruction.test.mjs` — one assertion that the export is a non-empty string containing `## Usage` header and the four token keys.
- `skills/qa-browser-test/scripts/lib/costHookBridge.mjs` — pure: `buildStageFileMap({ runDir, task })` returning 13-stage (minus omitted) map plus one entry per scenario.
- `skills/qa-browser-test/scripts/test/costHookBridge.test.mjs` — pure unit tests: base map contents; scenario expansion; empty task.
- `skills/qa-browser-test/scripts/test/costTrackerHook.integration.test.mjs` — seeded `task.json` + realistic `## Usage` blocks + `scenario_result_*.json`; asserts per-stage rows and totals in `cost_report.json`.

### PR 1 — Cost tracker (modify)

- `skills/qa-browser-test/scripts/lib/costTrackerHook.mjs` — swap `STAGE_USAGE_FILES` constant for `buildStageFileMap` + `collectUsageReportsWithFallback` + `estimateTokensFromText`; load `task.json` at aggregate time.
- `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs` — stop re-declaring `USAGE_REPORTING_INSTRUCTION`; import from shared module.
- `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs` — stop re-declaring `USAGE_REPORTING_INSTRUCTION`; import from shared module.
- `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs` — append shared instruction to prompt body.
- `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs` — append shared instruction to the `qa-scenario-executor` subagent prompt.
- `skills/qa-browser-test/scripts/lib/standaloneFileCreatorBuilder.mjs` — append shared instruction to prompt body.
- `skills/qa-browser-test/scripts/lib/suggestionAgent.mjs` — append shared instruction to prompt body.
- `skills/qa-browser-test/scripts/lib/runStage.mjs` — wherever the review prompt is inlined, append shared instruction (or hoist to a pure builder if still inline).
- `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs` — append shared instruction to `buildCompilePrompt` output.
- `.claude/agents/qa-test-planner.agent.md`, `qa-scenario-executor.agent.md`, `qa-standalone-file-creator.agent.md`, `qa-test-reviewer.agent.md`, `qa-run-summarizer.agent.md`, `qa-wiki-compiler.agent.md`, `improvement-suggester.agent.md`, `qa-dep-classifier.agent.md` — audit each; add a one-line rule "Always include the `## Usage` section as instructed in the prompt" if missing.

### PR 2 — Wiki dedup/fuse (create)

- `skills/strategy-knowledge/scripts/lib/mergeDetector.mjs` — pure: `findMergeTarget({ catalogEntries, newFrontmatter })`. Rules: same-source lock, then `sharedTags ≥ 2 AND titleJaccard ≥ 0.4`.
- `skills/strategy-knowledge/scripts/lib/fusePromptBuilder.mjs` — pure: `buildFuseCompilePrompt({ existingArticle, newRawContent, target, source, runKey, nowIso })`.
- `skills/strategy-knowledge/scripts/lib/fuseManifestBuilder.mjs` — pure: `buildFuseManifest({ source, runKey, prompt, outputFile })` mirroring `compileManifestBuilder.mjs`.
- `skills/strategy-knowledge/scripts/lib/cmd-fuse.mjs` — CLI command: orchestrator emit/resume + legacy in-process for the one-shot migration.
- `skills/strategy-knowledge/scripts/test/mergeDetector.test.mjs` — pure unit tests.
- `skills/strategy-knowledge/scripts/test/fusePromptBuilder.test.mjs` — pure unit tests.
- `skills/strategy-knowledge/scripts/test/articleCompiler.fuse.integration.test.mjs` — seeded knowledge + catalog; assert target-slug write, `created_at` preserved, `updated_at` bumped, same-source duplicate does NOT create a new article.

### PR 2 — Wiki dedup/fuse (modify)

- `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs` — extend `ALLOWED_FM_FIELDS` with `source_history` (value: array of `<skill>/<runKey>` strings).
- `skills/strategy-knowledge/scripts/lib/articleCompiler.mjs` — new helper `loadCatalogEntries(knowledgeDir)` returning `{ slug, title, tags, source, type }` per entry. `compileFromLlmOutput` calls `findMergeTarget`; on match, returns a `{ needsFuse: true, target, existingArticle, newRawContent }` signal. Legacy `compile()` (in-process bridge) follows the signal to a second LLM call. Orchestrator resume (`cmd-compile.mjs`) detects the signal and emits `spawn_manifest_fuse.json` instead of writing the article.
- `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs` — on resume, if `compileFromLlmOutput` returns `needsFuse`, emit `spawn_manifest_fuse.json` and exit 0. Add `--fuse-output <file>` path: read `llm_fuse_output.md`, validate, write to target slug.
- `skills/strategy-knowledge/scripts/run.sh` — add `fuse` subcommand wired to `cmd-fuse.mjs`.

### PR 2 — Migration artefacts (modify/delete)

- `knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md` — fused article written here (oldest = target).
- `knowledge/operational/status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681.md` — renamed `…-BCIN-2681.md.archived-20260419`.
- `knowledge/operational/system-status-schedule-api-date-format-and-banner-verification-bcin-2681-sc-01-BCIN-2681.md` — renamed `…-BCIN-2681.md.archived-20260419`.
- `knowledge/_catalog.json` — regenerated via `reindex` after fuse.

---

## PR 1 — Cost Tracker

### Task 1: Extract shared `USAGE_REPORTING_INSTRUCTION`

**Files:**
- Create: `lib/cost-tracker/usageReportingInstruction.mjs`
- Create: `lib/cost-tracker/tests/usageReportingInstruction.test.mjs`

- [ ] **Step 1: Write failing test**

Create `lib/cost-tracker/tests/usageReportingInstruction.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { USAGE_REPORTING_INSTRUCTION } from '../usageReportingInstruction.mjs'

describe('USAGE_REPORTING_INSTRUCTION', () => {
  it('is a non-empty string', () => {
    expect(typeof USAGE_REPORTING_INSTRUCTION).toBe('string')
    expect(USAGE_REPORTING_INSTRUCTION.length).toBeGreaterThan(0)
  })

  it('contains the level-2 ## Usage header', () => {
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/^## Usage/m)
  })

  it('enumerates the four token keys the parser expects', () => {
    for (const key of ['input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens']) {
      expect(USAGE_REPORTING_INSTRUCTION).toContain(key)
    }
  })

  it('states that the section is required and must not be omitted', () => {
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/REQUIRED/i)
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/not omit|do not omit/i)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && npx vitest run lib/cost-tracker/tests/usageReportingInstruction.test.mjs`
Expected: FAIL with "Cannot find module '../usageReportingInstruction.mjs'".

- [ ] **Step 3: Create the module**

Create `lib/cost-tracker/usageReportingInstruction.mjs`:

```js
// Shared: the literal instruction every subagent prompt appends so the
// ## Usage block exists in the subagent's output file. collectUsageReports
// parses the block; estimateTokensFromText falls back when it's missing.

export const USAGE_REPORTING_INSTRUCTION = `## Usage reporting (REQUIRED)

At the very end of your output, append a level-2 \`## Usage\` section with your token counts. Example:

\`\`\`
## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
\`\`\`

If a number is not available, record it as 0. Do not omit the section — the cost tracker relies on it to reconcile usage.`
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/cost-tracker/tests/usageReportingInstruction.test.mjs`
Expected: 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/cost-tracker/usageReportingInstruction.mjs lib/cost-tracker/tests/usageReportingInstruction.test.mjs
git commit -m "feat(cost-tracker): extract shared USAGE_REPORTING_INSTRUCTION"
```

---

### Task 2: Import shared constant in existing prompt builders (remove duplicates)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs` (lines ~9-22, replace local declaration with import)
- Modify: `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs` (search + replace same pattern)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` (search + replace same pattern if present)

- [ ] **Step 1: Grep every current declaration of USAGE_REPORTING_INSTRUCTION**

Run: `grep -rn "export const USAGE_REPORTING_INSTRUCTION" skills lib`
Expected: three files — `depClassifierBuilder.mjs`, `finalReportBuilder.mjs`, `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`.

- [ ] **Step 2: Run the existing test suite before changes**

Run: `npm test -- --run depClassifierBuilder finalReportBuilder promptBuilders`
Expected: PASS (baseline for no-regression check).

- [ ] **Step 3: Replace the duplicate in `depClassifierBuilder.mjs`**

Open `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs`. Delete the `export const USAGE_REPORTING_INSTRUCTION = \`…\`` block (starts at line 9 and ends at line 22 in the current file). Add this import near the top imports:

```js
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'
```

Add the re-export on a single line right after the import so existing named-import sites that read from `depClassifierBuilder` do not break:

```js
export { USAGE_REPORTING_INSTRUCTION }
```

- [ ] **Step 4: Replace the duplicate in `finalReportBuilder.mjs`**

Same pattern: delete local declaration, add import + re-export.

- [ ] **Step 5: Replace the duplicate in `promptBuilders.mjs`**

Same pattern: delete local declaration, add import + re-export.

- [ ] **Step 6: Run all three builder test suites**

Run: `npm test -- --run depClassifierBuilder finalReportBuilder promptBuilders`
Expected: PASS (same as baseline — tests should still find the constant since re-exports preserve the name).

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs
git commit -m "refactor(cost-tracker): use shared USAGE_REPORTING_INSTRUCTION in existing builders"
```

---

### Task 3: Append shared instruction to `testPlanBuilder.mjs`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs`

- [ ] **Step 1: Locate the prompt-building function**

Open `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs`. Find the function that returns the subagent prompt string (typically `buildTestPlanPrompt(...)` returning a template literal ending with "Write your output to …").

- [ ] **Step 2: Write failing test**

Append this test to `skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs`:

```js
it('prompt appends the shared USAGE_REPORTING_INSTRUCTION', () => {
  const prompt = buildTestPlanPrompt('plan-text', 'TEST-1', '/tmp/run', '', null)
  expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
  expect(prompt).toMatch(/input_tokens:/)
})
```

(If the exported function name or signature differs, adjust the call site — but the assertions stay identical.)

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs`
Expected: FAIL — new assertion does not match.

- [ ] **Step 4: Import the shared constant**

Add at the top of `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs`:

```js
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'
```

- [ ] **Step 5: Append the instruction at the tail of the prompt template**

Inside the prompt template literal, right before the final closing backtick, add a blank line and then:

```
${USAGE_REPORTING_INSTRUCTION}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs
git commit -m "feat(qa-browser-test): enforce ## Usage reporting in test plan prompt"
```

---

### Task 4: Append shared instruction to `scenarioRunner.mjs`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs`
- Modify: `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`

- [ ] **Step 1: Locate the scenario-executor prompt**

Open `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs`. Find where the subagent prompt (the `task:` field given to the `qa-scenario-executor` openclaw) is built — either a template literal in-place or a `buildScenarioExecutorPrompt` helper.

- [ ] **Step 2: Write failing test**

Append to `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`:

```js
it('scenario executor prompt includes the shared USAGE_REPORTING_INSTRUCTION', () => {
  const prompt = buildScenarioExecutorPrompt(/* fill args per current signature */)
  expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
  expect(prompt).toMatch(/cache_creation_tokens:/)
})
```

If the prompt is not yet factored into an exported builder, first extract it into `export function buildScenarioExecutorPrompt(...)` as part of this task (keep the function pure — just takes scenario data + paths and returns a string). Update the call site in `scenarioRunner.mjs` to consume it.

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`
Expected: FAIL.

- [ ] **Step 4: Import and append the shared instruction**

Add at the top:

```js
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'
```

In `buildScenarioExecutorPrompt`, concatenate the instruction at the tail:

```js
return `${promptBody}\n\n${USAGE_REPORTING_INSTRUCTION}\n`
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/scenarioRunner.mjs skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
git commit -m "feat(qa-browser-test): enforce ## Usage reporting in scenario executor prompt"
```

---

### Task 5: Append shared instruction to `standaloneFileCreatorBuilder.mjs`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/standaloneFileCreatorBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs`

- [ ] **Step 1: Write failing test**

Append:

```js
it('standalone file creator prompt includes shared USAGE_REPORTING_INSTRUCTION', () => {
  const prompt = buildStandaloneFileCreatorPrompt(/* fill args per current signature */)
  expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
})
```

- [ ] **Step 2: Run test — verify failure**

Run: `npx vitest run skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Import + append**

Add import:
```js
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'
```
Append `\n\n${USAGE_REPORTING_INSTRUCTION}\n` at the tail of the prompt template.

- [ ] **Step 4: Run test — verify pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/standaloneFileCreatorBuilder.mjs skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs
git commit -m "feat(qa-browser-test): enforce ## Usage reporting in standalone file creator prompt"
```

---

### Task 6: Append shared instruction to `suggestionAgent.mjs`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/suggestionAgent.mjs`
- Modify: `skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs`

- [ ] **Step 1: Write failing test**

Append to the test file:

```js
it('suggestion agent prompt includes the shared USAGE_REPORTING_INSTRUCTION', () => {
  const prompt = buildSuggesterPrompt(/* fill args per current signature */)
  expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
})
```

- [ ] **Step 2: Run — verify FAIL**

Run: `npx vitest run skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Import + append**

```js
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'
```
Append `\n\n${USAGE_REPORTING_INSTRUCTION}\n` at the tail of the prompt.

- [ ] **Step 4: Run — verify PASS**

Run: `npx vitest run skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/suggestionAgent.mjs skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs
git commit -m "feat(qa-browser-test): enforce ## Usage reporting in improvement suggester prompt"
```

---

### Task 7: Append shared instruction to the review prompt in `runStage.mjs`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` (extract review prompt to a pure builder if still inline)
- Create or modify: `skills/qa-browser-test/scripts/lib/reviewPromptBuilder.mjs` (new pure builder if extraction needed)
- Create or modify: `skills/qa-browser-test/scripts/test/reviewPromptBuilder.test.mjs`

- [ ] **Step 1: Locate the review prompt**

Open `skills/qa-browser-test/scripts/lib/runStage.mjs`. Search for `qa-test-reviewer` or `review_result.md`. If the prompt is still a template literal inline, extract it into a pure `buildReviewPrompt({ testPlanText, scenarioResults, rubrics })` function in a new file `reviewPromptBuilder.mjs`.

- [ ] **Step 2: Write failing test**

In `skills/qa-browser-test/scripts/test/reviewPromptBuilder.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildReviewPrompt } from '../lib/reviewPromptBuilder.mjs'

describe('buildReviewPrompt', () => {
  it('includes the rubrics and the shared USAGE_REPORTING_INSTRUCTION', () => {
    const prompt = buildReviewPrompt({ testPlanText: 'plan', scenarioResults: [], rubrics: ['coverage'] })
    expect(prompt).toMatch(/coverage/)
    expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
  })
})
```

- [ ] **Step 3: Run test — verify FAIL**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reviewPromptBuilder.test.mjs`
Expected: FAIL (module does not exist or assertion fails).

- [ ] **Step 4: Implement the pure builder**

Create `skills/qa-browser-test/scripts/lib/reviewPromptBuilder.mjs`:

```js
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

export function buildReviewPrompt({ testPlanText, scenarioResults, rubrics }) {
  const rubricLines = rubrics.map(r => `- ${r}`).join('\n')
  const resultsJson = JSON.stringify(scenarioResults, null, 2)
  return `You are a QA test reviewer. Evaluate the test plan and scenario results.

## Rubrics
${rubricLines}

## Test Plan
${testPlanText}

## Scenario Results
${resultsJson}

Write review_result.md with your structured findings.

${USAGE_REPORTING_INSTRUCTION}
`
}
```

Then update `runStage.mjs` to import + call the builder where the inline template currently lives. Keep behavior identical — the only added text is the trailing instruction.

- [ ] **Step 5: Run test — verify PASS**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reviewPromptBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 6: Run the existing `runStage` review tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageReviewLoop.test.mjs`
Expected: PASS (no regression from the refactor).

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/lib/reviewPromptBuilder.mjs skills/qa-browser-test/scripts/test/reviewPromptBuilder.test.mjs
git commit -m "feat(qa-browser-test): extract review prompt builder and enforce ## Usage"
```

---

### Task 8: Append shared instruction to `qa-wiki-compiler` prompt

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs`
- Modify: `skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs` (create if missing)

- [ ] **Step 1: Check for an existing test file**

Run: `ls skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs 2>/dev/null || echo MISSING`
Expected: Either the file path or `MISSING`.

- [ ] **Step 2: Write failing test**

If file missing, create it. Otherwise append:

```js
import { describe, it, expect } from 'vitest'
import { buildCompilePrompt } from '../lib/compilePromptBuilder.mjs'

describe('buildCompilePrompt', () => {
  it('appends the shared USAGE_REPORTING_INSTRUCTION', () => {
    const prompt = buildCompilePrompt('qa-browser-test', 'BCIN-2681', 'raw body', [], '2026-04-19T00:00:00Z')
    expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
    expect(prompt).toMatch(/output_tokens:/)
  })
})
```

- [ ] **Step 3: Run test — verify FAIL**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs`
Expected: FAIL.

- [ ] **Step 4: Modify `compilePromptBuilder.mjs`**

Add import at top:

```js
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'
```

Modify the tail of the returned template in `buildCompilePrompt` (currently ends with `${rawContent}\n`) to:

```
${rawContent}

${USAGE_REPORTING_INSTRUCTION}
`
```

- [ ] **Step 5: Run test — verify PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs
git commit -m "feat(strategy-knowledge): enforce ## Usage reporting in compile prompt"
```

---

### Task 9: Audit agent definition files for `## Usage` rule

**Files:**
- Modify: `.claude/agents/qa-dep-classifier.agent.md`
- Modify: `.claude/agents/qa-test-planner.agent.md`
- Modify: `.claude/agents/qa-test-reviewer.agent.md`
- Modify: `.claude/agents/qa-scenario-executor.agent.md`
- Modify: `.claude/agents/qa-standalone-file-creator.agent.md`
- Modify: `.claude/agents/qa-run-summarizer.agent.md`
- Modify: `.claude/agents/qa-wiki-compiler.agent.md`
- Modify: `.claude/agents/improvement-suggester.agent.md`

- [ ] **Step 1: List the eight agent files and check current `## Usage` mentions**

Run: `grep -l "## Usage" .claude/agents/qa-*.agent.md .claude/agents/improvement-suggester.agent.md .claude/agents/qa-wiki-compiler.agent.md`
Expected: zero or more matches. Build a list of files that lack the rule.

- [ ] **Step 2: Add a one-line rule to each missing file**

In each missing file, under the Responsibilities / Output section, append this one-line rule (keep it literal):

```
- Always include the `## Usage` section exactly as instructed in the prompt. Do not omit it — the cost tracker relies on it.
```

If a file has a top-level system-role section but no bullet list, place the line at the end of the system-role text on its own paragraph.

- [ ] **Step 3: Verify with a fresh grep**

Run: `grep -c "Always include the \`## Usage\`" .claude/agents/qa-*.agent.md .claude/agents/improvement-suggester.agent.md .claude/agents/qa-wiki-compiler.agent.md`
Expected: every file shows a count ≥ 1.

- [ ] **Step 4: Commit**

```bash
git add .claude/agents/qa-dep-classifier.agent.md .claude/agents/qa-test-planner.agent.md .claude/agents/qa-test-reviewer.agent.md .claude/agents/qa-scenario-executor.agent.md .claude/agents/qa-standalone-file-creator.agent.md .claude/agents/qa-run-summarizer.agent.md .claude/agents/qa-wiki-compiler.agent.md .claude/agents/improvement-suggester.agent.md
git commit -m "docs(agents): require ## Usage section output in qa-browser-test subagent definitions"
```

---

### Task 10: Create pure `costHookBridge.mjs` with stage map

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/costHookBridge.mjs`
- Create: `skills/qa-browser-test/scripts/test/costHookBridge.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `skills/qa-browser-test/scripts/test/costHookBridge.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildStageFileMap } from '../lib/costHookBridge.mjs'

describe('buildStageFileMap', () => {
  it('returns the 9 base stages for an empty task (no scenarios, no wiki injection)', () => {
    const map = buildStageFileMap({ runDir: '/tmp/run', task: {} })
    // Base: dep, test_plan, review, final_report, knowledge_retrieval,
    //       knowledge_injection, suggestion_generation, learning — 8 entries minimum
    expect(Object.keys(map)).toEqual(expect.arrayContaining([
      'dependency_classification',
      'test_plan',
      'review',
      'final_report',
      'knowledge_retrieval',
      'knowledge_injection',
      'suggestion_generation',
      'learning',
    ]))
  })

  it('maps dependency_classification to dependency_classification.md', () => {
    const map = buildStageFileMap({ runDir: '/tmp/run', task: {} })
    const entry = map.dependency_classification
    expect(typeof entry === 'string' ? entry : entry.path).toBe('dependency_classification.md')
  })

  it('expands task.scenarios into per-scenario execution entries', () => {
    const map = buildStageFileMap({
      runDir: '/tmp/run',
      task: { scenarios: [{ id: 'scenario-01' }, { id: 'scenario-02' }] },
    })
    expect(map['execution::scenario-01']).toBeDefined()
    expect(map['execution::scenario-02']).toBeDefined()
    const entry = map['execution::scenario-01']
    const path = typeof entry === 'string' ? entry : entry.path
    expect(path).toBe('scenario_result_scenario-01.json')
  })

  it('omits init, user_plan_approval, object_creation, github_issues (no LLM output)', () => {
    const map = buildStageFileMap({ runDir: '/tmp/run', task: {} })
    expect(map.init).toBeUndefined()
    expect(map.user_plan_approval).toBeUndefined()
    expect(map.object_creation).toBeUndefined()
    expect(map.github_issues).toBeUndefined()
  })

  it('maps knowledge_injection to a raw-dir path derived from task.run_id + source', () => {
    const map = buildStageFileMap({
      runDir: '/tmp/run',
      task: { run_id: 'BCIN-2681' },
    })
    const entry = map.knowledge_injection
    const path = typeof entry === 'string' ? entry : entry.path
    expect(path).toContain('llm_compile_output.md')
    expect(path).toContain('BCIN-2681')
  })
})
```

- [ ] **Step 2: Run tests — verify FAIL**

Run: `npx vitest run skills/qa-browser-test/scripts/test/costHookBridge.test.mjs`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `costHookBridge.mjs`**

Create `skills/qa-browser-test/scripts/lib/costHookBridge.mjs`:

```js
// Pure: builds the stage → file map the qa-browser-test cost tracker feeds into
// collectUsageReportsWithFallback. Paths are relative to runDir unless flagged
// otherwise (knowledge_injection resolves via task.run_id to the
// strategy-knowledge raw dir which lives outside the run dir).
//
// Stages without a mapped file (init, user_plan_approval, object_creation,
// github_issues) are intentionally omitted; the aggregator reports them as
// not_reported, which is correct for non-LLM stages.

const BASE_MAP = {
  dependency_classification: 'dependency_classification.md',
  test_plan: 'test_plan_agent_output.md',
  review: 'review_result.md',
  final_report: 'final_report.md',
  knowledge_retrieval: 'context/wiki_knowledge.md',
  suggestion_generation: 'improvement_suggestions.md',
  learning: 'lessons_learned.md',
}

function knowledgeInjectionEntry(task) {
  const runId = task?.run_id || task?.issue_key
  if (!runId) return null
  const source = task?.source || 'qa-browser-test'
  return `../../knowledge/raw/${source}/${runId}/llm_compile_output.md`
}

export function buildStageFileMap({ runDir: _runDir, task = {} }) {
  const map = { ...BASE_MAP }

  const injection = knowledgeInjectionEntry(task)
  if (injection) map.knowledge_injection = injection

  const scenarios = Array.isArray(task?.scenarios) ? task.scenarios : []
  for (const s of scenarios) {
    if (s && typeof s.id === 'string') {
      map[`execution::${s.id}`] = `scenario_result_${s.id}.json`
    }
  }

  return map
}
```

(The underscore on `_runDir` silences the unused-parameter lint; we keep the arg in the signature to match `qa-plan-orchestrator`'s builder shape for future use.)

- [ ] **Step 4: Run tests — verify PASS**

Run: `npx vitest run skills/qa-browser-test/scripts/test/costHookBridge.test.mjs`
Expected: 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/costHookBridge.mjs skills/qa-browser-test/scripts/test/costHookBridge.test.mjs
git commit -m "feat(qa-browser-test): add costHookBridge with dynamic 13-stage map"
```

---

### Task 11: Rewrite `costTrackerHook.mjs` to use dynamic bridge + fallback parser

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/costTrackerHook.mjs`
- Modify: `skills/qa-browser-test/scripts/test/costTrackerHook.test.mjs` (existing file; add integration-style assertion)

- [ ] **Step 1: Write failing integration test**

Create `skills/qa-browser-test/scripts/test/costTrackerHook.integration.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = fileURLToPath(new URL('..', import.meta.url))
const HOOK = join(SKILL_ROOT, 'lib/costTrackerHook.mjs')

function runHook(args) {
  return spawnSync(process.execPath, [HOOK, ...args], { encoding: 'utf8' })
}

async function seedFinalReportWithUsage(dir) {
  const content = `# Final Report\n\nContent.\n\n## Usage\n\n- input_tokens: 100\n- output_tokens: 50\n- cache_read_tokens: 0\n- cache_creation_tokens: 0\n`
  await writeFile(join(dir, 'final_report.md'), content, 'utf8')
}

async function seedScenarioResult(dir, id) {
  const payload = { scenario_id: id, status: 'pass', input_tokens: 200, output_tokens: 80, cache_read_tokens: 0, cache_creation_tokens: 0 }
  await writeFile(join(dir, `scenario_result_${id}.json`), JSON.stringify(payload), 'utf8')
}

describe('costTrackerHook.aggregate with dynamic stage map', () => {
  it('reports non-zero tokens for final_report and each scenario', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-integ-'))
    await writeFile(join(dir, 'task.json'), JSON.stringify({
      run_id: 'TEST-1',
      scenarios: [{ id: 'scenario-01' }, { id: 'scenario-02' }],
    }), 'utf8')
    await seedFinalReportWithUsage(dir)
    await seedScenarioResult(dir, 'scenario-01')
    await seedScenarioResult(dir, 'scenario-02')

    runHook(['start', dir, 'final_report'])
    runHook(['end', dir, 'final_report'])
    const { status } = runHook(['aggregate', dir, '--run-id', 'TEST-1'])
    expect(status).toBe(0)

    const report = JSON.parse(await readFile(join(dir, 'cost_report.json'), 'utf8'))
    const finalStage = report.stages.find(s => s.stage === 'final_report')
    expect(finalStage).toBeDefined()
    expect(finalStage.tokens.input).toBe(100)
    expect(finalStage.tokens.output).toBe(50)

    const exec01 = report.stages.find(s => s.stage === 'execution::scenario-01')
    expect(exec01).toBeDefined()
    expect(exec01.tokens.input + exec01.tokens.output).toBeGreaterThan(0)

    await rm(dir, { recursive: true, force: true })
  })

  it('falls back to estimator when a mapped file exists without ## Usage block', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-integ-'))
    await writeFile(join(dir, 'task.json'), JSON.stringify({ run_id: 'TEST-2' }), 'utf8')
    await writeFile(join(dir, 'dependency_classification.md'), 'Some plain text without a Usage block. '.repeat(200), 'utf8')
    runHook(['start', dir, 'dependency_classification'])
    runHook(['end', dir, 'dependency_classification'])
    const { status } = runHook(['aggregate', dir, '--run-id', 'TEST-2'])
    expect(status).toBe(0)
    const report = JSON.parse(await readFile(join(dir, 'cost_report.json'), 'utf8'))
    const depStage = report.stages.find(s => s.stage === 'dependency_classification')
    expect(depStage).toBeDefined()
    expect(depStage.source).toBe('estimated')
    expect(depStage.tokens.output).toBeGreaterThan(0)
    await rm(dir, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run integration test — verify FAIL**

Run: `npx vitest run skills/qa-browser-test/scripts/test/costTrackerHook.integration.test.mjs`
Expected: FAIL. Likely failure modes: either `stages` has wrong shape, or tokens are zero because the hook still uses the static 4-stage map.

- [ ] **Step 3: Rewrite `costTrackerHook.mjs`**

Replace the full contents of `skills/qa-browser-test/scripts/lib/costTrackerHook.mjs` with:

```js
#!/usr/bin/env node
// I/O CLI boundary: appends start/end events to cost_events.jsonl and aggregates
// into cost_report.{json,md}. Called from run.sh as
// `node costTrackerHook.mjs {start|end|aggregate} <runDir> [stage|args]`.
// Fire-and-forget: any failure logs a warning and exits 0.

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  buildStartEvent,
  buildEndEvent,
  aggregateEvents,
} from '../../../../lib/cost-tracker/index.mjs'
import { renderReportMarkdown } from '../../../../lib/cost-tracker/reportBuilder.mjs'
import { collectUsageReportsWithFallback } from '../../../../lib/cost-tracker/usageParser.mjs'
import { estimateTokensFromText } from '../../../../lib/cost-tracker/tokenEstimator.mjs'
import { buildStageFileMap } from './costHookBridge.mjs'

async function readTask(runDir) {
  try {
    const raw = await readFile(join(runDir, 'task.json'), 'utf8')
    return JSON.parse(raw)
  } catch { return {} }
}

async function main() {
  try {
    const [sub, runDir, ...rest] = process.argv.slice(2)
    if (!sub || !runDir) return
    try {
      await mkdir(runDir, { recursive: true })
    } catch {
      return
    }

    const eventsPath = join(runDir, 'cost_events.jsonl')
    const ts = new Date().toISOString()

    if (sub === 'start') {
      const stage = rest[0]
      if (!stage) return
      await appendFile(eventsPath, JSON.stringify(buildStartEvent({ stage, attempt: 1, timestamp: ts })) + '\n', 'utf8')
      return
    }

    if (sub === 'end') {
      const stage = rest[0]
      if (!stage) return
      await appendFile(eventsPath, JSON.stringify(buildEndEvent({ stage, attempt: 1, timestamp: ts })) + '\n', 'utf8')
      return
    }

    if (sub === 'aggregate') {
      const runIdIdx = rest.indexOf('--run-id')
      const runId = (runIdIdx !== -1 ? rest[runIdIdx + 1] : undefined) || 'unknown'
      let raw = ''
      try { raw = await readFile(eventsPath, 'utf8') } catch { /* empty run */ }
      const events = raw.trim().split('\n').filter(Boolean).flatMap((l, i) => {
        try { return [JSON.parse(l)] }
        catch { console.warn(`[cost-tracker] skipping corrupt events line ${i + 1}`); return [] }
      })
      const task = await readTask(runDir)
      const stageFiles = buildStageFileMap({ runDir, task })
      const usageReports = await collectUsageReportsWithFallback(runDir, {
        stageFiles,
        estimator: estimateTokensFromText,
      })
      const report = aggregateEvents({ runId, events, usageReports })
      await writeFile(join(runDir, 'cost_report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
      await writeFile(join(runDir, 'cost_report.md'), renderReportMarkdown(report), 'utf8')
      return
    }
  } catch (err) {
    console.warn(`[cost-tracker] non-fatal warning: ${err.message}`)
  }
}

main()
```

- [ ] **Step 4: Run integration test — verify PASS**

Run: `npx vitest run skills/qa-browser-test/scripts/test/costTrackerHook.integration.test.mjs`
Expected: 2 tests pass.

- [ ] **Step 5: Run the existing CLI test for no regression**

Run: `npx vitest run skills/qa-browser-test/scripts/test/costTrackerHook.test.mjs`
Expected: 6 tests still pass.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/costTrackerHook.mjs skills/qa-browser-test/scripts/test/costTrackerHook.integration.test.mjs
git commit -m "feat(qa-browser-test): rewrite cost tracker with dynamic stage map + estimator fallback"
```

---

### Task 12: Run full qa-browser-test suite

- [ ] **Step 1: Run full skill test suite**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && npm test -- --run skills/qa-browser-test`
Expected: all tests pass, including the new ones from tasks 3-7 and 10-11.

- [ ] **Step 2: Run full strategy-knowledge test suite**

Run: `npx vitest run skills/strategy-knowledge`
Expected: PASS including the new compile prompt test.

- [ ] **Step 3: Run full repo tests**

Run: `npm test`
Expected: all green.

- [ ] **Step 4: No-op commit if step 3 surfaced a regression fix**

If any regression was fixed in-flight, stage + commit with a descriptive message. Otherwise skip.

---

## PR 2 — Wiki Dedup/Fuse

### Task 13: Create pure `mergeDetector.mjs`

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/mergeDetector.mjs`
- Create: `skills/strategy-knowledge/scripts/test/mergeDetector.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `skills/strategy-knowledge/scripts/test/mergeDetector.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { findMergeTarget } from '../lib/mergeDetector.mjs'

const entry = (overrides) => ({
  slug: 'alpha', title: 'Alpha', tags: [], type: 'operational',
  source: null, ...overrides,
})

describe('findMergeTarget', () => {
  it('returns null on an empty catalog', () => {
    const res = findMergeTarget({ catalogEntries: [], newFrontmatter: { title: 'X', tags: [], source: 'a/B-1' } })
    expect(res).toBeNull()
  })

  it('same-source wins even when another entry has higher tag overlap', () => {
    const catalog = [
      entry({ slug: 'same', source: 'qa-browser-test/BCIN-2681', title: 'Schedule banner', tags: ['banner'] }),
      entry({ slug: 'overlap', source: 'qa-plan-orchestrator/BCIN-2681', title: 'Schedule banner locale timezone patterns', tags: ['banner', 'i18n', 'schedule'] }),
    ]
    const res = findMergeTarget({
      catalogEntries: catalog,
      newFrontmatter: { title: 'Schedule banner locale timezone', tags: ['banner', 'i18n', 'schedule'], source: 'qa-browser-test/BCIN-2681' },
    })
    expect(res).not.toBeNull()
    expect(res.target.slug).toBe('same')
    expect(res.reason).toBe('same-source')
  })

  it('matches on tag+title overlap when sharedTags >= 2 and titleJaccard >= 0.4', () => {
    const catalog = [
      entry({ slug: 'x', source: 'qa-a/RUN-1', title: 'Status banner schedule behavior', tags: ['banner', 'schedule', 'i18n'] }),
    ]
    const res = findMergeTarget({
      catalogEntries: catalog,
      newFrontmatter: { title: 'Status banner schedule patterns', tags: ['banner', 'schedule'], source: 'qa-b/RUN-2' },
    })
    expect(res).not.toBeNull()
    expect(res.reason).toBe('tag-title-overlap')
  })

  it('returns null when shared tags < 2', () => {
    const catalog = [
      entry({ slug: 'x', source: 'qa-a/RUN-1', title: 'Status banner schedule behavior', tags: ['banner'] }),
    ]
    const res = findMergeTarget({
      catalogEntries: catalog,
      newFrontmatter: { title: 'Status banner schedule behavior', tags: ['banner'], source: 'qa-b/RUN-2' },
    })
    expect(res).toBeNull()
  })

  it('returns null when titleJaccard < 0.4', () => {
    const catalog = [
      entry({ slug: 'x', source: 'qa-a/RUN-1', title: 'Alpha bravo charlie', tags: ['banner', 'schedule'] }),
    ]
    const res = findMergeTarget({
      catalogEntries: catalog,
      newFrontmatter: { title: 'Zulu yankee xray', tags: ['banner', 'schedule'], source: 'qa-b/RUN-2' },
    })
    expect(res).toBeNull()
  })

  it('among multiple overlap candidates, picks the highest score (sharedTags + titleJaccard)', () => {
    const catalog = [
      entry({ slug: 'low', source: 'qa-a/RUN-1', title: 'Status banner schedule', tags: ['banner', 'schedule'] }),
      entry({ slug: 'high', source: 'qa-b/RUN-2', title: 'Status banner schedule locale', tags: ['banner', 'schedule', 'i18n'] }),
    ]
    const res = findMergeTarget({
      catalogEntries: catalog,
      newFrontmatter: { title: 'Status banner schedule locale', tags: ['banner', 'schedule', 'i18n'], source: 'qa-c/RUN-3' },
    })
    expect(res.target.slug).toBe('high')
  })
})
```

- [ ] **Step 2: Run tests — verify FAIL**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/mergeDetector.test.mjs`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `mergeDetector.mjs`**

Create `skills/strategy-knowledge/scripts/lib/mergeDetector.mjs`:

```js
// Pure: decide whether a newly-compiled article should be fused into an
// existing catalog entry. Two rules applied in order:
//   1. same-source lock — exact source string match (deterministic).
//   2. tag+title overlap — shared tag count >= 2 AND Jaccard on lowercased
//      \w+ title tokens (minus stop words) >= 0.4. Score = sharedTags +
//      titleJaccard; highest wins.
// Returns { target, reason } or null.

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'for', 'in', 'on',
  'to', 'with', 'at', 'by', 'from', 'is', 'are', 'be', 'as',
])

function tokenize(title) {
  const matches = String(title || '').toLowerCase().match(/\w+/g) || []
  return matches.filter(t => !STOP_WORDS.has(t))
}

function jaccard(a, b) {
  const setA = new Set(a)
  const setB = new Set(b)
  if (setA.size === 0 && setB.size === 0) return 0
  let intersection = 0
  for (const t of setA) if (setB.has(t)) intersection++
  const union = setA.size + setB.size - intersection
  return union === 0 ? 0 : intersection / union
}

function sharedTagCount(tagsA, tagsB) {
  const setA = new Set(tagsA || [])
  let count = 0
  for (const t of tagsB || []) if (setA.has(t)) count++
  return count
}

export function findMergeTarget({ catalogEntries, newFrontmatter }) {
  if (!Array.isArray(catalogEntries) || catalogEntries.length === 0) return null
  const newSource = newFrontmatter?.source || null

  if (newSource) {
    for (const entry of catalogEntries) {
      if (entry.source && entry.source === newSource) {
        return { target: entry, reason: 'same-source' }
      }
    }
  }

  const newTokens = tokenize(newFrontmatter?.title)
  const newTags = Array.isArray(newFrontmatter?.tags) ? newFrontmatter.tags : []

  let best = null
  let bestScore = -1
  for (const entry of catalogEntries) {
    if (entry.source && newSource && entry.source === newSource) continue
    const shared = sharedTagCount(entry.tags, newTags)
    if (shared < 2) continue
    const sim = jaccard(tokenize(entry.title), newTokens)
    if (sim < 0.4) continue
    const score = shared + sim
    if (score > bestScore) {
      bestScore = score
      best = entry
    }
  }

  return best ? { target: best, reason: 'tag-title-overlap' } : null
}
```

- [ ] **Step 4: Run tests — verify PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/mergeDetector.test.mjs`
Expected: 6 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/mergeDetector.mjs skills/strategy-knowledge/scripts/test/mergeDetector.test.mjs
git commit -m "feat(strategy-knowledge): add pure mergeDetector (same-source + tag/title overlap)"
```

---

### Task 14: Extend `ALLOWED_FM_FIELDS` with `source_history`

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs`
- Modify: `skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs`

- [ ] **Step 1: Write failing test**

Append to `skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs`:

```js
import { whitelistFrontmatter } from '../lib/compilePromptBuilder.mjs'

it('whitelistFrontmatter preserves optional source_history array', () => {
  const fm = {
    title: 'X', type: 'operational', tags: [], source: 'a/B-1',
    source_history: ['a/B-1', 'b/C-2'],
  }
  const clean = whitelistFrontmatter(fm)
  expect(clean.source_history).toEqual(['a/B-1', 'b/C-2'])
})
```

- [ ] **Step 2: Run — verify FAIL**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs`
Expected: FAIL — `source_history` stripped.

- [ ] **Step 3: Modify `compilePromptBuilder.mjs`**

Change `ALLOWED_FM_FIELDS` from:

```js
const ALLOWED_FM_FIELDS = new Set([
  'title', 'type', 'tags', 'source', 'source_files',
  'created_at', 'updated_at', 'status',
])
```

To:

```js
const ALLOWED_FM_FIELDS = new Set([
  'title', 'type', 'tags', 'source', 'source_files', 'source_history',
  'created_at', 'updated_at', 'status',
])
```

- [ ] **Step 4: Run — verify PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs
git commit -m "feat(strategy-knowledge): allow optional source_history frontmatter field"
```

---

### Task 15: Create pure `fusePromptBuilder.mjs`

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/fusePromptBuilder.mjs`
- Create: `skills/strategy-knowledge/scripts/test/fusePromptBuilder.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `skills/strategy-knowledge/scripts/test/fusePromptBuilder.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildFuseCompilePrompt } from '../lib/fusePromptBuilder.mjs'

const target = {
  slug: 'banner-patterns-BCIN-2681',
  title: 'Schedule banner patterns',
  type: 'operational',
  tags: ['banner', 'schedule'],
  source: 'qa-browser-test/BCIN-2681',
}

const existingArticle = `---
title: Schedule banner patterns
type: operational
tags: [banner, schedule]
source: qa-browser-test/BCIN-2681
created_at: 2026-04-18T00:00:00Z
updated_at: 2026-04-18T00:00:00Z
status: draft
---

Summary.

## Key Facts
- Fact 1
`

describe('buildFuseCompilePrompt', () => {
  it('includes both articles verbatim under clearly labelled sections', () => {
    const prompt = buildFuseCompilePrompt({
      existingArticle,
      newRawContent: '### File: raw.md\n\nNEW FACTS',
      target,
      source: 'qa-browser-test/BCIN-2681',
      runKey: 'BCIN-2681',
      nowIso: '2026-04-19T00:00:00Z',
    })
    expect(prompt).toContain('## Existing article')
    expect(prompt).toContain(existingArticle)
    expect(prompt).toContain('NEW FACTS')
    expect(prompt).toContain('qa-browser-test/BCIN-2681')
  })

  it('instructs the compiler to preserve created_at and bump updated_at', () => {
    const prompt = buildFuseCompilePrompt({
      existingArticle,
      newRawContent: '',
      target,
      source: 'qa-browser-test/BCIN-2681',
      runKey: 'BCIN-2681',
      nowIso: '2026-04-19T00:00:00Z',
    })
    expect(prompt).toMatch(/preserve.*created_at/i)
    expect(prompt).toMatch(/updated_at.*2026-04-19T00:00:00Z/)
  })

  it('demands the target slug/title stay stable', () => {
    const prompt = buildFuseCompilePrompt({
      existingArticle,
      newRawContent: 'x',
      target,
      source: 'qa-browser-test/BCIN-2681',
      runKey: 'BCIN-2681',
      nowIso: '2026-04-19T00:00:00Z',
    })
    expect(prompt).toContain(target.title)
  })

  it('requires source_history to list both sources on cross-source merges', () => {
    const prompt = buildFuseCompilePrompt({
      existingArticle,
      newRawContent: 'x',
      target,
      source: 'qa-plan-orchestrator/BCIN-2681',
      runKey: 'BCIN-2681',
      nowIso: '2026-04-19T00:00:00Z',
    })
    expect(prompt).toMatch(/source_history/)
    expect(prompt).toContain('qa-plan-orchestrator/BCIN-2681')
    expect(prompt).toContain('qa-browser-test/BCIN-2681')
  })

  it('explicitly forbids dropping Key Facts', () => {
    const prompt = buildFuseCompilePrompt({
      existingArticle,
      newRawContent: 'x',
      target,
      source: 'qa-browser-test/BCIN-2681',
      runKey: 'BCIN-2681',
      nowIso: '2026-04-19T00:00:00Z',
    })
    expect(prompt).toMatch(/do not drop .*key facts/i)
  })
})
```

- [ ] **Step 2: Run — verify FAIL**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/fusePromptBuilder.test.mjs`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `fusePromptBuilder.mjs`**

Create `skills/strategy-knowledge/scripts/lib/fusePromptBuilder.mjs`:

```js
// Pure: prompt template for the qa-wiki-compiler "fuse" pass. Given an existing
// article body + a new raw dump, emit one unified markdown article that
// overwrites the existing file at the target slug.

import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

export function buildFuseCompilePrompt({
  existingArticle, newRawContent, target, source, runKey, nowIso,
}) {
  const crossSource = target.source && target.source !== source
  const historyLine = crossSource
    ? `- source_history: [${JSON.stringify(target.source)}, ${JSON.stringify(source)}]`
    : `- source_history: (omit unless multiple sources contribute; retain existing if present)`

  return `You are a technical wiki editor performing a FUSE pass. There is an existing article AND new raw QA output for the same topic. Produce ONE unified markdown article that REPLACES the existing one.

## Existing article

${existingArticle}

---

## New raw material (source: ${source}/${runKey})

${newRawContent}

---

## Rules

1. Emit ONE complete markdown file (frontmatter + body). No commentary, no fences.
2. Preserve frontmatter \`created_at\` from the existing article exactly.
3. Set frontmatter \`updated_at\` to ${nowIso}.
4. Keep the existing \`title\` unless the fused content genuinely covers a broader topic — if you rewrite the title, keep it concise.
5. Keep frontmatter \`source\` as ${JSON.stringify(target.source || source)}.
6. Set \`tags\` to the UNION of both articles' tags (use the canonical tag registry values).
7. ${historyLine}
8. Body must contain: a summary paragraph, a ## Key Facts section (consolidated, deduplicated, grouped by topic), a ## Related section ([[wikilinks]]), a ## Evidence section (union of source refs).
9. Do NOT drop Key Facts from the existing article. You may rephrase, merge, or reorder — never delete distinctive information.
10. Set \`status: draft\`.
11. The target slug is ${JSON.stringify(target.slug)}. Do not change it.

${USAGE_REPORTING_INSTRUCTION}
`
}
```

- [ ] **Step 4: Run — verify PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/fusePromptBuilder.test.mjs`
Expected: 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/fusePromptBuilder.mjs skills/strategy-knowledge/scripts/test/fusePromptBuilder.test.mjs
git commit -m "feat(strategy-knowledge): add fuse compile prompt builder"
```

---

### Task 16: Create `fuseManifestBuilder.mjs`

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/fuseManifestBuilder.mjs`
- Create: `skills/strategy-knowledge/scripts/test/fuseManifestBuilder.test.mjs`

- [ ] **Step 1: Write failing test**

Create `skills/strategy-knowledge/scripts/test/fuseManifestBuilder.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildFuseManifest } from '../lib/fuseManifestBuilder.mjs'

describe('buildFuseManifest', () => {
  it('produces a single-request openclaw manifest for qa-wiki-compiler', () => {
    const manifest = buildFuseManifest({
      source: 'qa-browser-test',
      runKey: 'BCIN-2681',
      prompt: 'FUSE PROMPT',
      outputFile: '/abs/knowledge/raw/qa-browser-test/BCIN-2681/llm_fuse_output.md',
    })
    expect(manifest.requests).toHaveLength(1)
    const req = manifest.requests[0].openclaw
    expect(req.agentName).toBe('qa-wiki-compiler')
    expect(req.args.label).toBe('wiki-fuse-qa-browser-test-BCIN-2681')
    expect(req.args.task).toBe('FUSE PROMPT')
    expect(req.args.output_file).toMatch(/llm_fuse_output\.md$/)
    expect(req.args.output_format).toBe('markdown')
  })
})
```

- [ ] **Step 2: Run — verify FAIL**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/fuseManifestBuilder.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement**

Create `skills/strategy-knowledge/scripts/lib/fuseManifestBuilder.mjs`:

```js
// Pure: spawn manifest for the qa-wiki-compiler fuse pass. Mirror of
// compileManifestBuilder but writes to llm_fuse_output.md so cmd-compile
// can distinguish compile vs fuse on --resume.

export function buildFuseManifest({ source, runKey, prompt, outputFile }) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-wiki-compiler',
          args: {
            label: `wiki-fuse-${source}-${runKey}`,
            task: prompt,
            output_file: outputFile,
            output_format: 'markdown',
          },
        },
      },
    ],
  }
}
```

- [ ] **Step 4: Run — verify PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/fuseManifestBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/fuseManifestBuilder.mjs skills/strategy-knowledge/scripts/test/fuseManifestBuilder.test.mjs
git commit -m "feat(strategy-knowledge): add fuse spawn manifest builder"
```

---

### Task 17: Extend `articleCompiler.mjs` with `loadCatalogEntries` + fuse signal

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/articleCompiler.mjs`
- Create: `skills/strategy-knowledge/scripts/test/articleCompiler.mergeSignal.test.mjs`

- [ ] **Step 1: Write failing test (unit level, no orchestrator I/O)**

Create `skills/strategy-knowledge/scripts/test/articleCompiler.mergeSignal.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compileFromLlmOutput } from '../lib/articleCompiler.mjs'

function seedKnowledge(dir) {
  mkdirSync(join(dir, 'operational'), { recursive: true })
  writeFileSync(join(dir, 'operational', 'existing-BCIN-2681.md'),
    `---\ntitle: Existing\ntype: operational\ntags: [banner]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\nBody.\n`)
  writeFileSync(join(dir, '_catalog.json'), JSON.stringify({
    schema_version: 1,
    content_hash: 'x',
    entries: [{
      slug: 'existing-BCIN-2681',
      title: 'Existing',
      type: 'operational',
      tags: ['banner'],
      source: 'qa-browser-test/BCIN-2681',
    }],
  }))
}

describe('compileFromLlmOutput merge signal', () => {
  it('returns needsFuse when same-source match exists; does NOT overwrite the existing article', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'compile-merge-'))
    seedKnowledge(dir)
    const newLlm = `---\ntitle: Freshly-chosen title\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\nsource_files: []\ncreated_at: 2026-04-19T00:00:00Z\nupdated_at: 2026-04-19T00:00:00Z\nstatus: draft\n---\n\nNew body.\n\n## Key Facts\n- New fact A\n`
    const result = await compileFromLlmOutput({
      source: 'qa-browser-test', runKey: 'BCIN-2681', llmOutput: newLlm, knowledgeDir: dir,
    })
    expect(result.needsFuse).toBe(true)
    expect(result.target.slug).toBe('existing-BCIN-2681')
    expect(result.existingArticle).toContain('title: Existing')
    expect(result.proposedFrontmatter).toBeDefined()
    rmSync(dir, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run — verify FAIL**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/articleCompiler.mergeSignal.test.mjs`
Expected: FAIL (merge signal not yet implemented; article gets overwritten or written to a new slug).

- [ ] **Step 3: Modify `articleCompiler.mjs`**

Add imports at top:

```js
import { findMergeTarget } from './mergeDetector.mjs'
```

Add a new helper `loadCatalogEntries(knowledgeDir)`:

```js
function loadCatalogEntries(knowledgeDir) {
  const catalogPath = join(knowledgeDir, '_catalog.json')
  try {
    const catalog = JSON.parse(readFileSync(catalogPath, 'utf-8'))
    return (catalog.entries || []).filter(e => e && e.slug)
  } catch { return [] }
}
export { loadCatalogEntries }
```

Modify `compileFromLlmOutput` to check for merge target BEFORE writing. Replace the current body from `const warnings = []` through the final `return`. New body:

```js
const warnings = []
const rawTags = Array.isArray(cleanFm.tags) ? cleanFm.tags : []
for (const tag of rawTags) {
  if (!isValidTag(tag)) warnings.push(`Unknown tag '${tag}' — not in canonical tag registry`)
}
if (Array.isArray(cleanFm.source_files)) {
  cleanFm.source_files = cleanFm.source_files.filter(f =>
    typeof f === 'string' && !f.startsWith('/') && !f.includes('..'))
}

const catalogEntries = loadCatalogEntries(knowledgeDir)
const merge = findMergeTarget({ catalogEntries, newFrontmatter: cleanFm })
if (merge) {
  const targetPath = join(knowledgeDir, merge.target.type, `${merge.target.slug}.md`)
  let existingArticle = ''
  try { existingArticle = readFileSync(targetPath, 'utf-8') } catch { /* missing; treat as no fuse */ }
  if (existingArticle) {
    return {
      needsFuse: true,
      target: merge.target,
      targetPath,
      existingArticle,
      proposedFrontmatter: cleanFm,
      proposedBody: body,
      reason: merge.reason,
      warnings,
    }
  }
}

const articleType = cleanFm.type
const articleDir = join(knowledgeDir, articleType)
mkdirSync(articleDir, { recursive: true })
const slug = buildSlug(cleanFm.title || 'article', runKey)
const finalSlug = findAvailableSlug(articleDir, slug)
const articlePath = join(articleDir, `${finalSlug}.md`)
const finalContent = serialize(cleanFm, body)
const tmpPath = `${articlePath}.tmp`
writeFileSync(tmpPath, finalContent, 'utf-8')
renameSync(tmpPath, articlePath)
return { articlePath, warnings }
```

- [ ] **Step 4: Run — verify PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/articleCompiler.mergeSignal.test.mjs`
Expected: PASS.

- [ ] **Step 5: Run the existing articleCompiler tests**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/ -t articleCompiler`
Expected: all pass. If any existing test relied on "new article written on second run," update it to assert `needsFuse` behaviour OR to seed a catalog without a conflicting source.

- [ ] **Step 6: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/articleCompiler.mjs skills/strategy-knowledge/scripts/test/articleCompiler.mergeSignal.test.mjs
git commit -m "feat(strategy-knowledge): detect merge target in compileFromLlmOutput and return fuse signal"
```

---

### Task 18: Write `writeFusedArticle` helper + fuse-output consumer

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/articleCompiler.mjs`
- Create: `skills/strategy-knowledge/scripts/test/articleCompiler.fuseWrite.test.mjs`

- [ ] **Step 1: Write failing test**

Create `skills/strategy-knowledge/scripts/test/articleCompiler.fuseWrite.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFusedArticle } from '../lib/articleCompiler.mjs'

function seed(dir) {
  mkdirSync(join(dir, 'operational'), { recursive: true })
  writeFileSync(join(dir, 'operational', 'existing-BCIN-2681.md'),
    `---\ntitle: Existing\ntype: operational\ntags: [banner]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\nExisting body.\n`)
}

describe('writeFusedArticle', () => {
  it('replaces the target slug with fused content, preserves created_at, bumps updated_at', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fuse-write-'))
    seed(dir)
    const fused = `---\ntitle: Existing\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-19T12:00:00Z\nstatus: draft\n---\n\nFused body.\n\n## Key Facts\n- Merged fact\n`
    const target = {
      slug: 'existing-BCIN-2681', type: 'operational',
    }
    const result = await writeFusedArticle({
      knowledgeDir: dir, target, fusedLlmOutput: fused, sourcesToArchive: [],
    })
    expect(existsSync(result.articlePath)).toBe(true)
    const written = readFileSync(result.articlePath, 'utf8')
    expect(written).toContain('created_at: 2026-04-18T00:00:00Z')
    expect(written).toContain('updated_at: 2026-04-19T12:00:00Z')
    expect(written).toContain('## Key Facts')
    rmSync(dir, { recursive: true, force: true })
  })

  it('rejects fused output that drops created_at', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fuse-write-'))
    seed(dir)
    const bad = `---\ntitle: X\ntype: operational\ntags: []\nsource: qa/X\nupdated_at: 2026-04-19T12:00:00Z\nstatus: draft\n---\n\nBody.\n`
    const target = { slug: 'existing-BCIN-2681', type: 'operational' }
    const result = await writeFusedArticle({
      knowledgeDir: dir, target, fusedLlmOutput: bad, sourcesToArchive: [],
    })
    expect(result.error).toMatch(/created_at/)
    rmSync(dir, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run — verify FAIL**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/articleCompiler.fuseWrite.test.mjs`
Expected: FAIL (helper missing).

- [ ] **Step 3: Add `writeFusedArticle` to `articleCompiler.mjs`**

Append to `articleCompiler.mjs`:

```js
export async function writeFusedArticle({ knowledgeDir, target, fusedLlmOutput, sourcesToArchive = [] }) {
  const cleaned = stripCodeFences(fusedLlmOutput)
  const validation = validateAndPrepareArticle(cleaned)
  if (!validation.ok) {
    return { error: `Invalid fused article: ${validation.reason}` }
  }
  const { frontmatter, body } = validation
  if (!frontmatter.created_at) {
    return { error: 'Fused article frontmatter is missing created_at — must be preserved from existing article.' }
  }
  const cleanFm = whitelistFrontmatter(frontmatter)
  cleanFm.status = 'draft'
  const targetDir = join(knowledgeDir, target.type)
  mkdirSync(targetDir, { recursive: true })
  const articlePath = join(targetDir, `${target.slug}.md`)
  const finalContent = serialize(cleanFm, body)
  const tmpPath = `${articlePath}.tmp`
  writeFileSync(tmpPath, finalContent, 'utf-8')
  renameSync(tmpPath, articlePath)

  const archived = []
  for (const source of sourcesToArchive) {
    try {
      const src = join(knowledgeDir, source.type, `${source.slug}.md`)
      if (existsSync(src)) {
        const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
        const dest = `${src}.archived-${stamp}`
        renameSync(src, dest)
        archived.push(dest)
      }
    } catch { /* continue archiving other sources */ }
  }
  return { articlePath, archived }
}
```

- [ ] **Step 4: Run — verify PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/articleCompiler.fuseWrite.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/articleCompiler.mjs skills/strategy-knowledge/scripts/test/articleCompiler.fuseWrite.test.mjs
git commit -m "feat(strategy-knowledge): add writeFusedArticle helper with archival"
```

---

### Task 19: Wire fuse signal through `cmd-compile.mjs`

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs`
- Create: `skills/strategy-knowledge/scripts/test/cmd-compile.fuseEmit.test.mjs`

- [ ] **Step 1: Write failing test (subprocess smoke)**

Create `skills/strategy-knowledge/scripts/test/cmd-compile.fuseEmit.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CMD = fileURLToPath(new URL('../lib/cmd-compile.mjs', import.meta.url))

describe('cmd-compile orchestrator resume with merge target', () => {
  it('emits SPAWN_MANIFEST_FUSE when the LLM output matches an existing source', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-compile-fuse-'))
    const knowledgeDir = dir
    mkdirSync(join(dir, 'operational'), { recursive: true })
    writeFileSync(join(dir, 'operational', 'existing-BCIN-2681.md'),
      `---\ntitle: Existing\ntype: operational\ntags: [banner]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\nBody.\n`)
    writeFileSync(join(dir, '_catalog.json'), JSON.stringify({
      schema_version: 1, content_hash: 'x',
      entries: [{ slug: 'existing-BCIN-2681', title: 'Existing', type: 'operational', tags: ['banner'], source: 'qa-browser-test/BCIN-2681' }],
    }))
    // Simulated LLM output (orchestrator would have produced this file)
    const rawDir = join(dir, 'raw', 'qa-browser-test', 'BCIN-2681')
    mkdirSync(rawDir, { recursive: true })
    const llmOutputFile = join(rawDir, 'llm_compile_output.md')
    writeFileSync(llmOutputFile, `---\ntitle: New title\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\nsource_files: []\ncreated_at: 2026-04-19T00:00:00Z\nupdated_at: 2026-04-19T00:00:00Z\nstatus: draft\n---\n\nBody.\n`)

    const res = spawnSync(process.execPath, [
      CMD, knowledgeDir,
      '--source', 'qa-browser-test',
      '--run', 'BCIN-2681',
      '--llm-output', llmOutputFile,
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } })

    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/SPAWN_MANIFEST_FUSE:/)
    const manifestPath = res.stdout.match(/SPAWN_MANIFEST_FUSE:\s*(\S+)/)[1]
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-wiki-compiler')
    expect(manifest.requests[0].openclaw.args.output_file).toMatch(/llm_fuse_output\.md$/)
    rmSync(dir, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run — verify FAIL**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/cmd-compile.fuseEmit.test.mjs`
Expected: FAIL — current `runOrchestratorResume` writes the article directly, no `SPAWN_MANIFEST_FUSE`.

- [ ] **Step 3: Modify `cmd-compile.mjs`**

Add imports at the top:

```js
import { buildFuseManifest } from './fuseManifestBuilder.mjs'
import { buildFuseCompilePrompt } from './fusePromptBuilder.mjs'
import { writeFusedArticle } from './articleCompiler.mjs'
```

Add a new CLI flag `--fuse-output <file>` alongside `--llm-output`:

```js
let fuseOutputFile = null
// inside the parse loop
else if (args[i] === '--fuse-output' && args[i + 1]) fuseOutputFile = args[++i]
```

Replace `runOrchestratorResume` with:

```js
async function runOrchestratorResume() {
  if (fuseOutputFile) {
    if (!existsSync(fuseOutputFile)) {
      console.error(`Error: --fuse-output file not found at ${fuseOutputFile}`)
      process.exit(1)
    }
    const fuseOutput = readFileSync(fuseOutputFile, 'utf8')
    // Target resolution: read the manifest we emitted next to the output file.
    const manifestPath = join(dirname(fuseOutputFile), 'spawn_manifest_fuse.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const target = manifest._target
    const archives = manifest._archives || []
    const result = await writeFusedArticle({
      knowledgeDir, target, fusedLlmOutput: fuseOutput, sourcesToArchive: archives,
    })
    if (result.error) {
      console.error(`[compile] Fuse error: ${result.error}`)
      process.exit(1)
    }
    console.log(`[compile] Fused article written: ${result.articlePath.replace(knowledgeDir + '/', 'knowledge/')}`)
    if (result.archived?.length) {
      for (const path of result.archived) console.log(`[compile] Archived: ${path}`)
    }
    console.log('[compile] Next: bash skills/strategy-knowledge/scripts/run.sh reindex')
    return
  }
  if (!existsSync(llmOutputFile)) {
    console.error(`Error: --llm-output file not found at ${llmOutputFile}`)
    process.exit(1)
  }
  const llmOutput = readFileSync(llmOutputFile, 'utf8')
  const result = await compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir })
  if (result.warnings?.length) {
    for (const w of result.warnings) console.warn(`[compile] Warning: ${w}`)
  }
  if (result.error) {
    console.error(`[compile] Error: ${result.error}`)
    if (result.retryCommand) console.error(`[compile] Retry: ${result.retryCommand}`)
    process.exit(1)
  }
  if (result.needsFuse) {
    const nowIso = new Date().toISOString()
    const newRawContent = readFileSync(llmOutputFile, 'utf8')
    const fusePrompt = buildFuseCompilePrompt({
      existingArticle: result.existingArticle,
      newRawContent,
      target: result.target,
      source: `${source}/${runKey}`,
      runKey,
      nowIso,
    })
    const rawRunDir = join(knowledgeDir, 'raw', source, runKey)
    mkdirSync(rawRunDir, { recursive: true })
    const fuseOutFile = join(rawRunDir, 'llm_fuse_output.md')
    const fuseManifest = buildFuseManifest({ source, runKey, prompt: fusePrompt, outputFile: fuseOutFile })
    fuseManifest._target = { slug: result.target.slug, type: result.target.type }
    fuseManifest._archives = []
    const fuseManifestPath = join(rawRunDir, 'spawn_manifest_fuse.json')
    writeFileSync(fuseManifestPath, JSON.stringify(fuseManifest, null, 2))
    console.log(`SPAWN_MANIFEST_FUSE: ${fuseManifestPath}`)
    return
  }
  console.log(`[compile] Article written: ${result.articlePath.replace(knowledgeDir + '/', 'knowledge/')}`)
  console.log('[compile] Status: draft — review before promoting to reviewed')
  console.log('[compile] Next step: run reindex to update the catalog')
  console.log('  bash skills/strategy-knowledge/scripts/run.sh reindex')
}
```

- [ ] **Step 4: Run — verify PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/cmd-compile.fuseEmit.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/cmd-compile.mjs skills/strategy-knowledge/scripts/test/cmd-compile.fuseEmit.test.mjs
git commit -m "feat(strategy-knowledge): wire fuse manifest emission + --fuse-output resume in cmd-compile"
```

---

### Task 20: Add `cmd-fuse.mjs` for one-shot migration

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/cmd-fuse.mjs`
- Create: `skills/strategy-knowledge/scripts/test/cmd-fuse.test.mjs`

- [ ] **Step 1: Write failing test**

Create `skills/strategy-knowledge/scripts/test/cmd-fuse.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CMD = fileURLToPath(new URL('../lib/cmd-fuse.mjs', import.meta.url))

function seed(dir) {
  mkdirSync(join(dir, 'operational'), { recursive: true })
  const common = (title, slug, created) =>
    `---\ntitle: ${title}\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\ncreated_at: ${created}\nupdated_at: ${created}\nstatus: draft\n---\n\n## Key Facts\n- Fact ${slug}\n`
  writeFileSync(join(dir, 'operational', 'a-BCIN-2681.md'), common('A', 'a', '2026-04-18T00:00:00Z'))
  writeFileSync(join(dir, 'operational', 'b-BCIN-2681.md'), common('B', 'b', '2026-04-18T12:00:00Z'))
  writeFileSync(join(dir, 'operational', 'c-BCIN-2681.md'), common('C', 'c', '2026-04-19T00:00:00Z'))
  writeFileSync(join(dir, '_catalog.json'), JSON.stringify({
    schema_version: 1, content_hash: 'x',
    entries: [
      { slug: 'a-BCIN-2681', title: 'A', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-18T00:00:00Z' },
      { slug: 'b-BCIN-2681', title: 'B', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-18T12:00:00Z' },
      { slug: 'c-BCIN-2681', title: 'C', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-19T00:00:00Z' },
    ],
  }))
}

describe('cmd-fuse orchestrator emit', () => {
  it('identifies the oldest as target and emits a fuse manifest that lists the other two as archives', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-fuse-'))
    seed(dir)
    const res = spawnSync(process.execPath, [
      CMD, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681',
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } })
    expect(res.status).toBe(0)
    const match = res.stdout.match(/SPAWN_MANIFEST_FUSE:\s*(\S+)/)
    expect(match).not.toBeNull()
    const manifest = JSON.parse(readFileSync(match[1], 'utf8'))
    expect(manifest._target.slug).toBe('a-BCIN-2681')
    const archiveSlugs = manifest._archives.map(a => a.slug).sort()
    expect(archiveSlugs).toEqual(['b-BCIN-2681', 'c-BCIN-2681'])
    rmSync(dir, { recursive: true, force: true })
  })

  it('prints a message and exits 0 when fewer than 2 same-source articles exist', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cmd-fuse-'))
    mkdirSync(join(dir, 'operational'), { recursive: true })
    writeFileSync(join(dir, '_catalog.json'), JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
    const res = spawnSync(process.execPath, [
      CMD, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681',
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/no duplicates/i)
    rmSync(dir, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run — verify FAIL**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/cmd-fuse.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement `cmd-fuse.mjs`**

Create `skills/strategy-knowledge/scripts/lib/cmd-fuse.mjs`:

```js
#!/usr/bin/env node
// CLI command: fuse — one-shot migration that consolidates same-source
// duplicates into the oldest article at that source key.
//
// Modes:
//   SPAWN_BRIDGE=orchestrator (no --fuse-output): emit spawn_manifest_fuse.json,
//     print SPAWN_MANIFEST_FUSE: <path>, exit 0.
//   SPAWN_BRIDGE=orchestrator + --fuse-output <file>: read the fused LLM
//     output and write to the target slug; archive the other source slugs.

import { join, dirname } from 'node:path'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { buildFuseManifest } from './fuseManifestBuilder.mjs'
import { buildFuseCompilePrompt } from './fusePromptBuilder.mjs'
import { writeFusedArticle, loadCatalogEntries } from './articleCompiler.mjs'

function usage() {
  console.log('Usage: cmd-fuse.mjs <knowledge-dir> --source <skill> --run <key> [--fuse-output <file>]')
}

const knowledgeDir = process.argv[2]
if (!knowledgeDir || process.argv.includes('--help') || process.argv.includes('-h')) {
  usage()
  process.exit(process.argv.includes('--help') || process.argv.includes('-h') ? 0 : 1)
}

const args = process.argv.slice(3)
let source = null, runKey = null, fuseOutputFile = null
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--source' && args[i + 1]) source = args[++i]
  else if (args[i] === '--run' && args[i + 1]) runKey = args[++i]
  else if (args[i] === '--fuse-output' && args[i + 1]) fuseOutputFile = args[++i]
}
if (!source || !runKey) { console.error('Error: --source and --run required'); usage(); process.exit(1) }

const sourceKey = `${source}/${runKey}`
const catalog = loadCatalogEntries(knowledgeDir)
const matches = catalog
  .filter(e => e.source === sourceKey)
  .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))

if (fuseOutputFile) {
  if (!existsSync(fuseOutputFile)) { console.error(`Missing --fuse-output ${fuseOutputFile}`); process.exit(1) }
  const manifestPath = join(dirname(fuseOutputFile), 'spawn_manifest_fuse.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const fusedLlmOutput = readFileSync(fuseOutputFile, 'utf8')
  const result = await writeFusedArticle({
    knowledgeDir,
    target: manifest._target,
    fusedLlmOutput,
    sourcesToArchive: manifest._archives,
  })
  if (result.error) { console.error(`[fuse] ${result.error}`); process.exit(1) }
  console.log(`[fuse] Wrote ${result.articlePath}`)
  for (const a of result.archived) console.log(`[fuse] Archived ${a}`)
  console.log('[fuse] Next: bash skills/strategy-knowledge/scripts/run.sh reindex')
  process.exit(0)
}

if (matches.length < 2) {
  console.log(`[fuse] no duplicates for source=${sourceKey}; nothing to do.`)
  process.exit(0)
}

const target = matches[0]
const duplicates = matches.slice(1)

const readArticle = (slug, type) => readFileSync(join(knowledgeDir, type, `${slug}.md`), 'utf8')
const existingArticle = readArticle(target.slug, target.type)
const othersBlock = duplicates.map(d => `### Article: ${d.slug}\n\n${readArticle(d.slug, d.type)}`).join('\n\n---\n\n')

const nowIso = new Date().toISOString()
const fusePrompt = buildFuseCompilePrompt({
  existingArticle, newRawContent: othersBlock, target, source: sourceKey, runKey, nowIso,
})

const rawRunDir = join(knowledgeDir, 'raw', source, runKey)
mkdirSync(rawRunDir, { recursive: true })
const outFile = join(rawRunDir, 'llm_fuse_output.md')
const manifest = buildFuseManifest({ source, runKey, prompt: fusePrompt, outputFile: outFile })
manifest._target = { slug: target.slug, type: target.type }
manifest._archives = duplicates.map(d => ({ slug: d.slug, type: d.type }))
const manifestPath = join(rawRunDir, 'spawn_manifest_fuse.json')
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
console.log(`SPAWN_MANIFEST_FUSE: ${manifestPath}`)
```

- [ ] **Step 4: Run — verify PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/cmd-fuse.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/cmd-fuse.mjs skills/strategy-knowledge/scripts/test/cmd-fuse.test.mjs
git commit -m "feat(strategy-knowledge): add cmd-fuse for one-shot same-source consolidation"
```

---

### Task 21: Wire `fuse` subcommand in `run.sh`

**Files:**
- Modify: `skills/strategy-knowledge/scripts/run.sh`

- [ ] **Step 1: Add `fuse` entry to the help block and case statement**

Open `skills/strategy-knowledge/scripts/run.sh`. Under the `Commands:` block in the heredoc, add:

```
  fuse --source <skill> --run <key>   Consolidate same-source duplicate articles (LLM)
```

Under the `case "$COMMAND" in` block, before the `*)` default, add:

```bash
  fuse)
    node "$SCRIPT_DIR/lib/cmd-fuse.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
```

- [ ] **Step 2: Quick smoke of the help output**

Run: `bash skills/strategy-knowledge/scripts/run.sh --help`
Expected: the `fuse` entry appears in the Commands list.

- [ ] **Step 3: Commit**

```bash
git add skills/strategy-knowledge/scripts/run.sh
git commit -m "feat(strategy-knowledge): expose fuse subcommand via run.sh"
```

---

### Task 22: End-to-end integration test for the fuse path

**Files:**
- Create: `skills/strategy-knowledge/scripts/test/fuse.integration.test.mjs`

- [ ] **Step 1: Write failing integration test**

Create `skills/strategy-knowledge/scripts/test/fuse.integration.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CMD_FUSE = fileURLToPath(new URL('../lib/cmd-fuse.mjs', import.meta.url))

function seed(dir) {
  mkdirSync(join(dir, 'operational'), { recursive: true })
  const body = (t, c) => `---\ntitle: ${t}\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\ncreated_at: ${c}\nupdated_at: ${c}\nstatus: draft\n---\n\n## Key Facts\n- Unique ${t}\n`
  writeFileSync(join(dir, 'operational', 'a-BCIN-2681.md'), body('A', '2026-04-18T00:00:00Z'))
  writeFileSync(join(dir, 'operational', 'b-BCIN-2681.md'), body('B', '2026-04-18T12:00:00Z'))
  writeFileSync(join(dir, '_catalog.json'), JSON.stringify({
    schema_version: 1, content_hash: 'x',
    entries: [
      { slug: 'a-BCIN-2681', title: 'A', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-18T00:00:00Z' },
      { slug: 'b-BCIN-2681', title: 'B', type: 'operational', tags: ['banner', 'schedule'], source: 'qa-browser-test/BCIN-2681', created_at: '2026-04-18T12:00:00Z' },
    ],
  }))
}

describe('fuse orchestrator round-trip (emit + resume)', () => {
  it('writes the target slug, archives the other, and preserves created_at', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fuse-integ-'))
    seed(dir)

    // Emit phase
    const emit = spawnSync(process.execPath, [
      CMD_FUSE, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681',
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } })
    expect(emit.status).toBe(0)
    const manifestPath = emit.stdout.match(/SPAWN_MANIFEST_FUSE:\s*(\S+)/)[1]
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const outFile = manifest.requests[0].openclaw.args.output_file

    // Simulate the LLM: write a fused article to outFile
    mkdirSync(join(outFile, '..'), { recursive: true })
    writeFileSync(outFile, `---\ntitle: A\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-19T12:00:00Z\nstatus: draft\n---\n\n## Key Facts\n- Unique A\n- Unique B\n`)

    // Resume phase
    const resume = spawnSync(process.execPath, [
      CMD_FUSE, dir, '--source', 'qa-browser-test', '--run', 'BCIN-2681', '--fuse-output', outFile,
    ], { encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } })
    expect(resume.status).toBe(0)

    const fused = readFileSync(join(dir, 'operational', 'a-BCIN-2681.md'), 'utf8')
    expect(fused).toContain('Unique A')
    expect(fused).toContain('Unique B')
    expect(fused).toContain('created_at: 2026-04-18T00:00:00Z')
    expect(fused).toContain('updated_at: 2026-04-19T12:00:00Z')
    expect(existsSync(join(dir, 'operational', 'b-BCIN-2681.md'))).toBe(false)
    const archiveHits = readFileSync(join(dir, 'operational', 'b-BCIN-2681.md.archived-' + new Date().toISOString().slice(0, 10).replace(/-/g, '')), 'utf8')
    expect(archiveHits).toContain('title: B')

    rmSync(dir, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run — verify FAIL**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/fuse.integration.test.mjs`
Expected: If any wiring is incomplete, this surfaces it. Fix before proceeding.

- [ ] **Step 3: Iterate until PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/fuse.integration.test.mjs`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add skills/strategy-knowledge/scripts/test/fuse.integration.test.mjs
git commit -m "test(strategy-knowledge): end-to-end fuse orchestrator round-trip"
```

---

### Task 23: Full regression run

- [ ] **Step 1: Full test run**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && npm test`
Expected: green.

- [ ] **Step 2: Lint / type-check (if project uses them)**

Run: `npm run lint 2>/dev/null || true`
Expected: no regressions; if the repo lacks a lint script, skip.

---

### Task 24: One-shot migration of BCIN-2681 trio

**Files:**
- Existing: `knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md` (oldest — target)
- Existing: `knowledge/operational/status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681.md`
- Existing: `knowledge/operational/system-status-schedule-api-date-format-and-banner-verification-bcin-2681-sc-01-BCIN-2681.md`

- [ ] **Step 1: Ensure `_catalog.json` reflects current state**

Run: `bash skills/strategy-knowledge/scripts/run.sh reindex`
Expected: regenerates `_catalog.json` with all three entries.

- [ ] **Step 2: Emit the fuse manifest**

Run: `SPAWN_BRIDGE=orchestrator bash skills/strategy-knowledge/scripts/run.sh fuse --source qa-browser-test --run BCIN-2681`
Expected: prints `SPAWN_MANIFEST_FUSE: <path>`. The manifest points to `knowledge/raw/qa-browser-test/BCIN-2681/llm_fuse_output.md` and lists 2 archive entries.

- [ ] **Step 3: Hand the prompt to `qa-wiki-compiler` (orchestrator action)**

Pass the `task` field from the manifest to the `qa-wiki-compiler` subagent (via the orchestrator Agent dispatch). Subagent writes its unified article to `llm_fuse_output.md`.

- [ ] **Step 4: Inspect the fused output before committing**

Run: `head -40 knowledge/raw/qa-browser-test/BCIN-2681/llm_fuse_output.md`
Expected: a single valid frontmatter block with `created_at: 2026-04-18T03:02:58Z` (the earliest timestamp from the three originals), a new `updated_at` timestamp, and Key Facts covering banner selector + IANA timezone storage + GET-modify-PUT + ERR006.

- [ ] **Step 5: Resume to write**

Run: `SPAWN_BRIDGE=orchestrator bash skills/strategy-knowledge/scripts/run.sh fuse --source qa-browser-test --run BCIN-2681 --fuse-output knowledge/raw/qa-browser-test/BCIN-2681/llm_fuse_output.md`
Expected: prints `[fuse] Wrote knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md` and two `[fuse] Archived …archived-20260419` lines.

- [ ] **Step 6: Reindex and inspect**

Run: `bash skills/strategy-knowledge/scripts/run.sh reindex`
Expected: `_catalog.json` now has exactly one entry for `source=qa-browser-test/BCIN-2681`.

- [ ] **Step 7: Commit the migration result**

```bash
git add knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md \
       'knowledge/operational/status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681.md.archived-20260419' \
       'knowledge/operational/system-status-schedule-api-date-format-and-banner-verification-bcin-2681-sc-01-BCIN-2681.md.archived-20260419' \
       knowledge/_catalog.json knowledge/_index.md
git rm knowledge/operational/status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681.md \
       knowledge/operational/system-status-schedule-api-date-format-and-banner-verification-bcin-2681-sc-01-BCIN-2681.md
git commit -m "chore(knowledge): fuse BCIN-2681 trio into one article + archive duplicates"
```

(`git rm` removes the paths from the working tree; the renamed `.archived-20260419` files are still present and tracked.)

---

### Task 25: Verification re-run on BCIN-2681

- [ ] **Step 1: Re-run the qa-browser-test skill in resume mode**

Run: `SPAWN_BRIDGE=orchestrator bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681`
Expected: completes without creating a fourth article in `knowledge/operational/`. Stage 9 emits a `SPAWN_MANIFEST_FUSE` (not a fresh compile manifest) if the LLM chooses a new title, or overwrites the existing article in place.

- [ ] **Step 2: Inspect the regenerated cost report**

Run: `cat output/qa-browser-test/BCIN-2681/cost_report.md`
Expected: "Coverage" line shows `>= 8 / 13 stages`. Per-stage rows show `source: block` for stages that wrote `## Usage` and `source: estimated` for stages that had content but no block. Totals are non-zero.

- [ ] **Step 3: Confirm `knowledge/operational/` still has exactly one BCIN-2681 article**

Run: `ls knowledge/operational/ | grep BCIN-2681 | grep -v archived`
Expected: exactly one file.

- [ ] **Step 4: Full test suite**

Run: `npm test`
Expected: green.

---

### Task 26: Mark TODOS + close out

**Files:**
- Modify: `TODOS.md`
- Modify: `HANDOFF.md`

- [ ] **Step 1: Strike completed items in `TODOS.md`**

Under the `qa-browser-test` section, mark the parked follow-ups with their remaining status. The in-scope items (cost tracker fix, wiki dedup/fuse, one-shot migration) were DONE by this plan — move the follow-ups into an explicit "Pending" list with clear owners or bump them out of this file into a `FOLLOWUPS.md` if that pattern is already used in the repo.

- [ ] **Step 2: Update `HANDOFF.md`**

Replace the `Current Progress` → `Implementation Phase — 🔄 READY TO START` section with:

```markdown
### Implementation Phase — ✅ COMPLETED

- PR 1 (cost tracker): costHookBridge + dynamic stage map + shared USAGE_REPORTING_INSTRUCTION + fallback parser. Verified on BCIN-2681 resume: coverage > 8/13.
- PR 2 (wiki dedup/fuse): mergeDetector + fusePromptBuilder + fuseManifestBuilder + cmd-fuse + articleCompiler fuse signal + run.sh fuse subcommand.
- BCIN-2681 migration: one consolidated article; two archived.
- All new + existing tests green.
```

- [ ] **Step 3: Commit the doc updates**

```bash
git add TODOS.md HANDOFF.md
git commit -m "docs: mark cost-tracker + wiki-fuse implementation complete"
```

---

## Self-Review

**Spec coverage:**
- §3.1 cost tracker port → Tasks 10, 11 ✓
- §3.1 option C prompt enforcement → Tasks 1–9 ✓
- §3.2 mergeDetector rules → Task 13 ✓
- §3.2 fuse prompt + articleCompiler + orchestrator two-pass → Tasks 15, 17, 18, 19 ✓
- §3.2 source_history field → Task 14 ✓
- §3.3 migration CLI → Tasks 16, 20, 21, 22 ✓
- §3.3 one-shot migration execution → Task 24 ✓
- §3.4 unit + integration + subprocess tests → each task pairs implementation with the required test type ✓
- §3.5 rollout (PR 1 → PR 2 → verification) → Tasks 1-12 = PR 1; 13-23 = PR 2; 24-25 = verification ✓
- §6 acceptance criteria 1 (≥8/13 coverage) → Task 25 step 2 ✓
- §6 acceptance criteria 2 (second run does not duplicate) → implicit in Task 25 step 1 + Task 22 integration test ✓
- §6 acceptance criteria 3 (BCIN-2681 migration) → Task 24 + Task 25 step 3 ✓

**Placeholder scan:** No `TBD` / `later` / `similar to Task N`. Every code step gives full code. Command outputs are expected values, not "something like". The agent-file rule text is literal.

**Type consistency:** `buildStageFileMap({ runDir, task })` — consistent across Tasks 10, 11. `findMergeTarget({ catalogEntries, newFrontmatter })` — consistent across Tasks 13, 17. `writeFusedArticle({ knowledgeDir, target, fusedLlmOutput, sourcesToArchive })` — consistent across Tasks 18, 19, 20. `buildFuseCompilePrompt({ existingArticle, newRawContent, target, source, runKey, nowIso })` — consistent across Tasks 15, 19, 20. The fuse manifest pairs `_target` and `_archives` side-channel fields — used the same way in Tasks 19 and 20.

**Flag / file naming:** `llm_fuse_output.md` + `spawn_manifest_fuse.json` + `SPAWN_MANIFEST_FUSE:` stdout token — consistent in Tasks 16, 19, 20, 22, 24. `--fuse-output` flag on both `cmd-compile` and `cmd-fuse` — consistent.

Plan is self-contained.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-04-19-qa-browser-test-cost-tracking-and-wiki-dedup.md`. Two execution options:

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration. Start with PR 1 (Tasks 1-12), review the diff, then proceed to PR 2.

**2. Inline Execution** — I execute tasks in this session using superpowers:executing-plans, batch execution with checkpoints at Task 12 (end of PR 1) and Task 23 (end of PR 2 unit work, before migration).

Which approach?
