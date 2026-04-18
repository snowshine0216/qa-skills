# qa-plan-orchestrator cost tracking & GitHub-issue filing — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add per-stage/per-round timing + token tracking to qa-plan-orchestrator (`run.sh` and `run-eval.mjs`), with a char/4 estimator fallback when `## Usage` blocks are missing. After Phase 7, spawn an `improvement-suggester`, then prompt the user to file selected suggestions as GitHub issues via the shared `lib/github-issue-creator`.

**Architecture:** Three layers — (1) `lib/cost-tracker/` stays skill-agnostic and gains a pure `tokenEstimator`; (2) `lib/github-issue-creator/` gains a hoisted `stageRunner.mjs` shared between skills; (3) `skills/qa-plan-orchestrator/` gets a skill-specific `costHookBridge.mjs` (stage→file map) + `costTrackerHook.mjs` (CLI wrapper). Shell `run.sh` and Node `run-eval.mjs` both call the same hook subcommands.

**Tech Stack:** Node 22 ESM, vitest, bash, existing `lib/cost-tracker/*` (`buildStartEvent`, `aggregateEvents`), existing `lib/github-issue-creator/*` (`fileIssuesForSuggestions`, `SKIP_REASONS`).

**Spec:** [docs/superpowers/specs/2026-04-18-qa-plan-orchestrator-cost-tracking-design.md](../specs/2026-04-18-qa-plan-orchestrator-cost-tracking-design.md)

---

## File Structure

### New files

| Path | Purpose |
| --- | --- |
| `lib/cost-tracker/tokenEstimator.mjs` | Pure char/4 estimator |
| `lib/cost-tracker/tests/tokenEstimator.test.mjs` | Unit tests |
| `lib/github-issue-creator/stageRunner.mjs` | Hoisted stage orchestration |
| `lib/github-issue-creator/tests/stageRunner.test.mjs` | Unit + dry-run test |
| `skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs` | Pure stage→file map |
| `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs` | Unit tests |
| `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs` | CLI entry point |
| `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs` | Subprocess smoke test |
| `skills/qa-plan-orchestrator/scripts/test/runEvalCost.test.mjs` | Eval harness cost-report assertions |

### Modified files

| Path | Change |
| --- | --- |
| `lib/cost-tracker/usageParser.mjs` | Add `collectUsageReportsWithFallback` |
| `lib/cost-tracker/tests/usageParser.test.mjs` | Add tests for fallback path |
| `skills/qa-browser-test/scripts/lib/githubIssuesStage.mjs` | Re-export from new shared location |
| `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` | Append usage-reporting instruction |
| `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.test.mjs` | Assert instruction appears |
| `skills/qa-plan-orchestrator/scripts/run.sh` | Call hook subcommands |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs` | Same hooks, inline |

---

## Task 1: Add `tokenEstimator` to `lib/cost-tracker`

**Files:**
- Create: `lib/cost-tracker/tokenEstimator.mjs`
- Create: `lib/cost-tracker/tests/tokenEstimator.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `lib/cost-tracker/tests/tokenEstimator.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { estimateTokensFromText } from '../tokenEstimator.mjs'

describe('estimateTokensFromText', () => {
  it('returns zeros for empty input', () => {
    expect(estimateTokensFromText('')).toEqual({
      input: 0, output: 0, cache_read: 0, cache_creation: 0,
    })
  })

  it('default role="output" populates only output tokens', () => {
    expect(estimateTokensFromText('abcd')).toEqual({
      input: 0, output: 1, cache_read: 0, cache_creation: 0,
    })
  })

  it('role="input" populates only input tokens', () => {
    expect(estimateTokensFromText('abcd', { role: 'input' })).toEqual({
      input: 1, output: 0, cache_read: 0, cache_creation: 0,
    })
  })

  it('rounds chars/4 to the nearest integer', () => {
    // 10 chars ÷ 4 = 2.5 → rounds to 3
    expect(estimateTokensFromText('abcdefghij').output).toBe(3)
  })

  it('tolerates non-string input', () => {
    expect(estimateTokensFromText(null).output).toBe(0)
    expect(estimateTokensFromText(undefined).output).toBe(0)
  })

  it('handles unicode by counting JS string length (best-effort)', () => {
    // 4 CJK chars → 4 JS chars → 1 token
    expect(estimateTokensFromText('你好世界').output).toBe(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/cost-tracker/tests/tokenEstimator.test.mjs`
Expected: FAIL with "Cannot find module '../tokenEstimator.mjs'"

- [ ] **Step 3: Implement the estimator**

Create `lib/cost-tracker/tokenEstimator.mjs`:

```js
// Pure: rough token estimation for markdown files when ## Usage blocks are
// missing. Heuristic ≈ 4 chars per token; tag callers as 'estimated' so the
// report is honest about precision.

export function estimateTokensFromText(text, { role = 'output' } = {}) {
  const chars = typeof text === 'string' ? text.length : 0
  const est = Math.max(0, Math.round(chars / 4))
  return role === 'input'
    ? { input: est, output: 0, cache_read: 0, cache_creation: 0 }
    : { input: 0, output: est, cache_read: 0, cache_creation: 0 }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/cost-tracker/tests/tokenEstimator.test.mjs`
Expected: PASS (all 6 tests green)

- [ ] **Step 5: Commit**

```bash
git add lib/cost-tracker/tokenEstimator.mjs lib/cost-tracker/tests/tokenEstimator.test.mjs
git commit -m "feat(cost-tracker): add char/4 token estimator fallback"
```

---

## Task 2: Add `collectUsageReportsWithFallback` to `usageParser`

**Files:**
- Modify: `lib/cost-tracker/usageParser.mjs`
- Modify: `lib/cost-tracker/tests/usageParser.test.mjs`

- [ ] **Step 1: Write the failing test**

Append to `lib/cost-tracker/tests/usageParser.test.mjs`:

```js
import { collectUsageReportsWithFallback } from '../usageParser.mjs'
import { estimateTokensFromText } from '../tokenEstimator.mjs'

describe('collectUsageReportsWithFallback', () => {
  it('prefers ## Usage block when present (source=block)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      await writeFile(join(runDir, 'phase4a.md'),
        '# Draft\n\ncontent here\n\n## Usage\n\n- input_tokens: 100\n- output_tokens: 200\n',
        'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: 'phase4a.md' },
        estimator: estimateTokensFromText,
      })
      expect(reports).toEqual([{
        stage: 'phase4a',
        attempt: 1,
        tokens: { input: 100, output: 200, cache_read: 0, cache_creation: 0 },
        source: 'block',
      }])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('falls back to estimator when file exists but has no ## Usage block', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      // 40-char file → ~10 output tokens by estimator
      await writeFile(join(runDir, 'phase4a.md'), 'x'.repeat(40), 'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: 'phase4a.md' },
        estimator: estimateTokensFromText,
      })
      expect(reports).toEqual([{
        stage: 'phase4a',
        attempt: 1,
        tokens: { input: 0, output: 10, cache_read: 0, cache_creation: 0 },
        source: 'estimated',
      }])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('omits the stage entirely when the file is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: 'missing.md' },
        estimator: estimateTokensFromText,
      })
      expect(reports).toEqual([])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('parses .json sidecars (source=block) without calling estimator', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      await writeFile(join(runDir, 'usage_phase4a.json'),
        JSON.stringify({ input_tokens: 5, output_tokens: 7 }), 'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: 'usage_phase4a.json' },
        estimator: estimateTokensFromText,
      })
      expect(reports[0].tokens).toEqual({ input: 5, output: 7, cache_read: 0, cache_creation: 0 })
      expect(reports[0].source).toBe('usage.json')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('supports per-stage attempt override for multi-round phases', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      await writeFile(join(runDir, 'phase4a_r2.md'),
        '## Usage\n\n- input_tokens: 3\n- output_tokens: 4\n', 'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: { path: 'phase4a_r2.md', attempt: 2 } },
        estimator: estimateTokensFromText,
      })
      expect(reports[0].attempt).toBe(2)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/cost-tracker/tests/usageParser.test.mjs`
Expected: FAIL with `collectUsageReportsWithFallback is not a function`

- [ ] **Step 3: Implement the fallback**

Append to `lib/cost-tracker/usageParser.mjs`:

```js
// collectUsageReportsWithFallback extends collectUsageReports with two features:
// (1) per-stage attempt override via { path, attempt } entry shape;
// (2) estimator fallback when the file exists but has no ## Usage block.
//
// stageFiles values may be either a relative-path string (attempt defaults
// to 1) or { path, attempt } for multi-round phases.
export async function collectUsageReportsWithFallback(runDir, { stageFiles, estimator }) {
  const reports = []
  for (const [stage, entry] of Object.entries(stageFiles)) {
    const relPath = typeof entry === 'string' ? entry : entry.path
    const attempt = typeof entry === 'string' ? 1 : Number(entry.attempt || 1)
    const abs = join(runDir, relPath)
    let raw
    try { raw = await readFile(abs, 'utf8') } catch { continue }

    if (extname(relPath) === '.json') {
      const tokens = parseUsageSidecar(raw)
      if (tokens) {
        reports.push({ stage, attempt, tokens, source: 'usage.json' })
      }
      continue
    }

    const parsed = parseUsageBlock(raw)
    if (parsed) {
      reports.push({ stage, attempt, tokens: parsed, source: 'block' })
      continue
    }
    if (typeof estimator === 'function') {
      const tokens = estimator(raw, { role: 'output' })
      reports.push({ stage, attempt, tokens, source: 'estimated' })
    }
  }
  return reports
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/cost-tracker/tests/usageParser.test.mjs`
Expected: PASS (all existing + 5 new tests green)

- [ ] **Step 5: Commit**

```bash
git add lib/cost-tracker/usageParser.mjs lib/cost-tracker/tests/usageParser.test.mjs
git commit -m "feat(cost-tracker): collectUsageReportsWithFallback for round-aware + estimated usage"
```

---

## Task 3: Hoist `githubIssuesStage` to `lib/github-issue-creator/stageRunner`

**Files:**
- Create: `lib/github-issue-creator/stageRunner.mjs`
- Create: `lib/github-issue-creator/tests/stageRunner.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/githubIssuesStage.mjs` (re-export)

- [ ] **Step 1: Write the failing test**

Create `lib/github-issue-creator/tests/stageRunner.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runGithubIssuesStage } from '../stageRunner.mjs'

const suggestions = [
  '# Improvements',
  '',
  '## 1. First',
  '<!-- suggestion-meta',
  'category: performance',
  'severity: minor',
  'suggested_issue_title: Fix first',
  '-->',
  '**Finding:** f1',
  '',
].join('\n')

describe('runGithubIssuesStage (shared)', () => {
  it('writes github_issues_filed.json with selected issues (dry run)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'stage-runner-'))
    try {
      await writeFile(join(runDir, 'improvement_suggestions.md'), suggestions, 'utf8')
      await runGithubIssuesStage({
        runId: 'R1',
        runDir,
        runReportRelPath: 'output/demo/final_report.md',
        selectionInput: 'all',
        dryRun: true,
      })
      const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
      expect(filed.filed).toHaveLength(1)
      expect(filed.filed[0].dryRunCommand).toMatch(/^gh issue create/)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('writes no-suggestions skip when improvement_suggestions.md is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'stage-runner-'))
    try {
      await runGithubIssuesStage({
        runId: 'R1',
        runDir,
        runReportRelPath: 'output/demo/final_report.md',
        selectionInput: 'all',
        dryRun: true,
      })
      const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
      expect(filed.skipped).toBe('no-suggestions')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('requires runReportRelPath (no default)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'stage-runner-'))
    try {
      await expect(
        runGithubIssuesStage({ runId: 'R1', runDir, selectionInput: 'none', dryRun: true })
      ).rejects.toThrow(/runReportRelPath/)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/github-issue-creator/tests/stageRunner.test.mjs`
Expected: FAIL with "Cannot find module '../stageRunner.mjs'"

- [ ] **Step 3: Create the hoisted module**

Create `lib/github-issue-creator/stageRunner.mjs`:

```js
// I/O orchestrator lifted from skills/qa-browser-test/scripts/lib/githubIssuesStage.mjs
// so multiple skills (qa-browser-test, qa-plan-orchestrator) can reuse the flow.
// Reads improvement_suggestions.md, prompts or accepts a selection, files via
// fileIssuesForSuggestions, writes github_issues_filed.json.

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { parseSuggestions } from './suggestionsParser.mjs'
import { fileIssuesForSuggestions, isGhAvailable, SKIP_REASONS } from './index.mjs'

function shouldSkipAutoMode(envSkipVar, envForceVar) {
  if (process.env[envForceVar] === 'true') return false
  return process.env[envSkipVar] === 'true'
}

async function promptSelection(count, selectionEnvVar) {
  if (process.env[selectionEnvVar] !== undefined) {
    return process.env[selectionEnvVar]
  }
  const rl = createInterface({ input, output })
  try {
    return await rl.question(`Enter numbers to file (e.g. 1,3,5 / all / none) [1..${count}]: `)
  } finally {
    rl.close()
  }
}

// Env vars default to qa-browser-test's names for backward compat; callers
// may override via envVars arg to use their own namespace.
const DEFAULT_ENV = Object.freeze({
  skip: 'QA_BROWSER_SKIP_CONFIRM',
  force: 'QA_BROWSER_AUTO_FILE_ISSUES',
  selection: 'GH_ISSUE_SELECTION_OVERRIDE',
})

export async function runGithubIssuesStage({
  runId, runDir, selectionInput, dryRun = false, repo,
  runReportRelPath, envVars = DEFAULT_ENV,
}) {
  if (!runReportRelPath) {
    throw new Error('runGithubIssuesStage: runReportRelPath is required')
  }
  const outPath = join(runDir, 'github_issues_filed.json')
  const suggestionsPath = join(runDir, 'improvement_suggestions.md')

  let raw
  try { raw = await readFile(suggestionsPath, 'utf8') } catch {
    await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: SKIP_REASONS.NO_SUGGESTIONS }, null, 2) + '\n', 'utf8')
    return
  }

  const suggestions = parseSuggestions(raw)
  if (suggestions.length === 0) {
    await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: SKIP_REASONS.NO_SUGGESTIONS }, null, 2) + '\n', 'utf8')
    return
  }

  if (!dryRun && !isGhAvailable()) {
    console.warn('[github-issues] `gh` CLI not found on PATH — skipping issue creation')
    await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: SKIP_REASONS.GH_MISSING }, null, 2) + '\n', 'utf8')
    return
  }

  let resolvedSelection = selectionInput
  if (resolvedSelection === undefined) {
    if (shouldSkipAutoMode(envVars.skip, envVars.force)) {
      await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: SKIP_REASONS.AUTO_MODE }, null, 2) + '\n', 'utf8')
      return
    }
    console.log('\n=== Improvement suggestions ===')
    for (const s of suggestions) {
      console.log(`  ${s.number}. [${s.meta.severity}] ${s.title}`)
    }
    console.log('')
    resolvedSelection = await promptSelection(suggestions.length, envVars.selection)
  }

  const result = await fileIssuesForSuggestions(
    suggestions,
    { runId, runReportRelPath },
    { selectionInput: resolvedSelection, dryRun, repo },
  )

  const issueResult = (result.filed.length === 0 && result.failed.length === 0)
    ? { ...result, skipped: SKIP_REASONS.USER_DECLINED }
    : result

  await writeFile(outPath, JSON.stringify(issueResult, null, 2) + '\n', 'utf8')
}
```

- [ ] **Step 4: Update `skills/qa-browser-test/scripts/lib/githubIssuesStage.mjs` to re-export**

Replace the entire file contents with:

```js
// Thin re-export — implementation lives in lib/github-issue-creator/stageRunner.mjs
// so qa-plan-orchestrator can reuse the same flow without duplication.
import { runGithubIssuesStage as sharedRun } from '../../../../lib/github-issue-creator/stageRunner.mjs'

export async function runGithubIssuesStage({
  runId, runDir, selectionInput, dryRun = false, repo, runReportRelPath,
}) {
  const reportRelPath = runReportRelPath ?? `output/qa-browser-test/${runId}/final_report.md`
  return sharedRun({ runId, runDir, selectionInput, dryRun, repo, runReportRelPath: reportRelPath })
}
```

- [ ] **Step 5: Run both test suites to verify green**

Run:
```bash
npx vitest run lib/github-issue-creator/tests/stageRunner.test.mjs skills/qa-browser-test/scripts/test/githubIssuesStage.test.mjs
```
Expected: PASS for both files; qa-browser-test's existing behaviour unchanged because the default path still resolves.

- [ ] **Step 6: Commit**

```bash
git add lib/github-issue-creator/stageRunner.mjs lib/github-issue-creator/tests/stageRunner.test.mjs skills/qa-browser-test/scripts/lib/githubIssuesStage.mjs
git commit -m "refactor(github-issue-creator): hoist stageRunner to shared lib"
```

---

## Task 4: Build `costHookBridge.mjs` (pure stage→file map)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildStageFileMap } from '../lib/costHookBridge.mjs'

const featureId = 'BCIN-7289'

describe('buildStageFileMap', () => {
  it('maps single-round phases (phase0, phase2, phase7) to their primary artifact or null', () => {
    const map = buildStageFileMap({
      featureId,
      task: { requested_source_families: [], deep_research_topics: [] },
    })
    // Phase 0/2/7 are orchestrator-only; no agent file → no usage mapping
    expect(map.phase0).toBeUndefined()
    expect(map.phase2).toBeUndefined()
    expect(map.phase7).toBeUndefined()
  })

  it('maps phase1 per source family with sub-stage ids', () => {
    const map = buildStageFileMap({
      featureId,
      task: { requested_source_families: ['jira', 'confluence'], deep_research_topics: [] },
    })
    expect(map['phase1::jira']).toEqual({
      path: `context/jira_issue_${featureId}.md`,
      attempt: 1,
    })
    expect(map['phase1::confluence']).toEqual({
      path: `context/confluence_design_${featureId}.md`,
      attempt: 1,
    })
  })

  it('maps phase3 coverage ledger and per-topic research artifacts', () => {
    const map = buildStageFileMap({
      featureId,
      task: {
        requested_source_families: [],
        deep_research_topics: ['report_editor_workstation_functionality'],
      },
    })
    expect(map.phase3).toEqual({
      path: `context/coverage_ledger_${featureId}.md`,
      attempt: 1,
    })
    expect(map['phase3::research::report_editor_workstation_functionality']).toEqual({
      path: `context/deep_research_tavily_report_editor_workstation_${featureId}.md`,
      attempt: 1,
    })
  })

  it('maps phase4a/4b/5a/5b/6 with their current round number from task', () => {
    const map = buildStageFileMap({
      featureId,
      task: {
        requested_source_families: [],
        deep_research_topics: [],
        phase4a_round: 2,
        phase5a_round: 1,
      },
    })
    expect(map.phase4a).toEqual({
      path: 'drafts/qa_plan_phase4a_r2.md',
      attempt: 2,
    })
    expect(map.phase5a).toEqual({
      path: `context/review_notes_${featureId}.md`,
      attempt: 1,
    })
  })

  it('defaults round to 1 when task does not have the round key', () => {
    const map = buildStageFileMap({
      featureId,
      task: { requested_source_families: [], deep_research_topics: [] },
    })
    expect(map.phase4a.attempt).toBe(1)
    expect(map.phase4a.path).toBe('drafts/qa_plan_phase4a_r1.md')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs`
Expected: FAIL with "Cannot find module '../lib/costHookBridge.mjs'"

- [ ] **Step 3: Implement `buildStageFileMap`**

Create `skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs`:

```js
// Pure: maps each cost-tracker stage (phase + optional sub-id) to the artifact
// file whose ## Usage block should be parsed. The hook uses this map to call
// collectUsageReportsWithFallback. Multi-subagent phases produce one entry
// per subagent so each gets its own row in cost_report.md.
//
// Stage keys use `::` as a separator since cost-tracker's keyOf() uses it
// internally for (stage, attempt) — double-colons in stage names are safe.

const ROUND_TRACKED = ['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6']

function currentRound(task, phaseId) {
  const round = Number(task?.[`${phaseId}_round`] || 0)
  return round > 0 ? round : 1
}

function phase1Entry(sourceFamily, featureId) {
  switch (sourceFamily) {
    case 'jira':      return { path: `context/jira_issue_${featureId}.md`, attempt: 1 }
    case 'confluence':return { path: `context/confluence_design_${featureId}.md`, attempt: 1 }
    case 'github':    return { path: `context/github_issue_${featureId}.md`, attempt: 1 }
    case 'figma':     return { path: `context/figma_${featureId}.md`, attempt: 1 }
    default:          return null
  }
}

function phase3ResearchEntry(topic, featureId) {
  // The orchestrator maps a handful of topics to friendlier filenames; for
  // anything else the default filename is deep_research_tavily_<topic>_<id>.md
  const RENAMED = {
    report_editor_workstation_functionality: 'report_editor_workstation',
    report_editor_library_vs_workstation_gap: 'library_vs_workstation_gap',
  }
  const slug = RENAMED[topic] || topic
  return { path: `context/deep_research_tavily_${slug}_${featureId}.md`, attempt: 1 }
}

function phasePrimaryEntry(phaseId, featureId, attempt) {
  switch (phaseId) {
    case 'phase3': return { path: `context/coverage_ledger_${featureId}.md`, attempt: 1 }
    case 'phase4a':return { path: `drafts/qa_plan_phase4a_r${attempt}.md`, attempt }
    case 'phase4b':return { path: `drafts/qa_plan_phase4b_r${attempt}.md`, attempt }
    case 'phase5a':return { path: `context/review_notes_${featureId}.md`, attempt }
    case 'phase5b':return { path: `context/checkpoint_audit_${featureId}.md`, attempt }
    case 'phase6': return { path: `context/quality_delta_${featureId}.md`, attempt }
    default: return null
  }
}

export function buildStageFileMap({ featureId, task = {} }) {
  const map = {}

  for (const family of task.requested_source_families || []) {
    const entry = phase1Entry(family, featureId)
    if (entry) map[`phase1::${family}`] = entry
  }

  const primaryPhases = ['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6']
  for (const phaseId of primaryPhases) {
    const attempt = ROUND_TRACKED.includes(phaseId) ? currentRound(task, phaseId) : 1
    const entry = phasePrimaryEntry(phaseId, featureId, attempt)
    if (entry) map[phaseId] = entry
  }

  for (const topic of task.deep_research_topics || []) {
    map[`phase3::research::${topic}`] = phase3ResearchEntry(topic, featureId)
  }

  return map
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs`
Expected: PASS (all 5 tests green)

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs
git commit -m "feat(qa-plan-orchestrator): add costHookBridge stage→file map"
```

---

## Task 5: Build `costTrackerHook.mjs` CLI — `start` / `end` / `aggregate`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`

- [ ] **Step 1: Write the failing smoke test**

Create `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const HOOK = join(SKILL_ROOT, 'scripts', 'lib', 'costTrackerHook.mjs')

function runHook(args, { env = {} } = {}) {
  return spawnSync(process.execPath, [HOOK, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 15_000,
  })
}

describe('costTrackerHook subprocess', () => {
  it('start / end / aggregate round-trip writes cost_report.{json,md}', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      await writeFile(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-1',
        requested_source_families: ['jira'],
        deep_research_topics: [],
      }), 'utf8')
      // Provide one usage block so the report has non-zero tokens
      await writeFile(join(runDir, 'drafts/qa_plan_phase4a_r1.md'),
        '## Usage\n\n- input_tokens: 100\n- output_tokens: 200\n', 'utf8').catch(async (e) => {
          if (e.code !== 'ENOENT') throw e
          const { mkdir } = await import('node:fs/promises')
          await mkdir(join(runDir, 'drafts'), { recursive: true })
          await writeFile(join(runDir, 'drafts/qa_plan_phase4a_r1.md'),
            '## Usage\n\n- input_tokens: 100\n- output_tokens: 200\n', 'utf8')
        })

      expect(runHook(['start', runDir, 'phase4a', '1']).status).toBe(0)
      expect(runHook(['end',   runDir, 'phase4a', '1']).status).toBe(0)
      expect(runHook(['aggregate', runDir, '--run-id', 'BCIN-1']).status).toBe(0)

      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(reportJson.run_id).toBe('BCIN-1')
      expect(reportJson.totals.input_tokens).toBe(100)
      expect(reportJson.totals.output_tokens).toBe(200)

      const reportMd = await readFile(join(runDir, 'cost_report.md'), 'utf8')
      expect(reportMd).toContain('# Cost Report — BCIN-1')
      expect(reportMd).toContain('phase4a')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('aggregate degrades gracefully when task.json is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      // No task.json, no events — aggregate should still exit 0 and write an
      // empty-ish report (fire-and-forget contract).
      const result = runHook(['aggregate', runDir, '--run-id', 'X'])
      expect(result.status).toBe(0)
      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(reportJson.stages).toEqual([])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('missing ## Usage block triggers estimator fallback (source=estimated)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      await writeFile(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-1',
        requested_source_families: [],
        deep_research_topics: [],
        phase4a_round: 1,
      }), 'utf8')
      const { mkdir } = await import('node:fs/promises')
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      // 40 chars, no ## Usage block → estimator outputs ~10 tokens
      await writeFile(join(runDir, 'drafts/qa_plan_phase4a_r1.md'), 'x'.repeat(40), 'utf8')

      runHook(['start', runDir, 'phase4a', '1'])
      runHook(['end',   runDir, 'phase4a', '1'])
      runHook(['aggregate', runDir, '--run-id', 'BCIN-1'])

      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      const row = reportJson.stages.find((s) => s.stage === 'phase4a')
      expect(row.tokens_source).toBe('estimated')
      expect(row.tokens.output).toBe(10)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`
Expected: FAIL with `Cannot find module '...costTrackerHook.mjs'`

- [ ] **Step 3: Implement the hook with `start` / `end` / `aggregate`**

Create `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs`:

```js
#!/usr/bin/env node
// I/O CLI boundary for qa-plan-orchestrator cost tracking.
// Subcommands: start, end, aggregate, suggest, file-issues.
// Fire-and-forget: any failure logs a warning and exits 0 to never fail the
// parent run.sh flow.

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildStartEvent,
  buildEndEvent,
  aggregateEvents,
} from '../../../../lib/cost-tracker/index.mjs'
import { renderReportMarkdown } from '../../../../lib/cost-tracker/reportBuilder.mjs'
import { collectUsageReportsWithFallback } from '../../../../lib/cost-tracker/usageParser.mjs'
import { estimateTokensFromText } from '../../../../lib/cost-tracker/tokenEstimator.mjs'
import { buildStageFileMap } from './costHookBridge.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

async function readTask(runDir) {
  try {
    const raw = await readFile(join(runDir, 'task.json'), 'utf8')
    return JSON.parse(raw)
  } catch { return {} }
}

async function cmdStartEnd(kind, runDir, stage, attemptArg) {
  if (!stage) return
  const attempt = Number(attemptArg || 1) || 1
  await mkdir(runDir, { recursive: true })
  const path = join(runDir, 'cost_events.jsonl')
  const ts = new Date().toISOString()
  const builder = kind === 'start' ? buildStartEvent : buildEndEvent
  await appendFile(path, JSON.stringify(builder({ stage, attempt, timestamp: ts })) + '\n', 'utf8')
}

async function cmdAggregate(runDir, runId) {
  await mkdir(runDir, { recursive: true })
  const eventsPath = join(runDir, 'cost_events.jsonl')
  let raw = ''
  try { raw = await readFile(eventsPath, 'utf8') } catch { /* empty */ }
  const events = raw.trim().split('\n').filter(Boolean).flatMap((line, idx) => {
    try { return [JSON.parse(line)] }
    catch { console.warn(`[cost-tracker] skipping corrupt events line ${idx + 1}`); return [] }
  })
  const task = await readTask(runDir)
  const featureId = task.feature_id || runId || 'unknown'
  const stageFileMap = buildStageFileMap({ featureId, task })
  const usageReports = await collectUsageReportsWithFallback(runDir, {
    stageFiles: stageFileMap,
    estimator: estimateTokensFromText,
  })
  const report = aggregateEvents({ runId: runId || featureId, events, usageReports })
  await writeFile(join(runDir, 'cost_report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
  await writeFile(join(runDir, 'cost_report.md'), renderReportMarkdown(report), 'utf8')
}

async function main() {
  try {
    const [sub, runDir, ...rest] = process.argv.slice(2)
    if (!sub || !runDir) return
    if (sub === 'start' || sub === 'end') {
      await cmdStartEnd(sub, runDir, rest[0], rest[1])
      return
    }
    if (sub === 'aggregate') {
      const runIdIdx = rest.indexOf('--run-id')
      const runId = runIdIdx !== -1 ? rest[runIdIdx + 1] : undefined
      await cmdAggregate(runDir, runId)
      return
    }
    // suggest + file-issues are added in the next task.
  } catch (err) {
    console.warn(`[cost-tracker] non-fatal warning: ${err.message}`)
  }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main()
}

export { cmdAggregate, cmdStartEnd } // for testability if we add Node-level tests later
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`
Expected: PASS (all 3 tests green)

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs
git commit -m "feat(qa-plan-orchestrator): add cost-tracker hook with start/end/aggregate"
```

---

## Task 6: Extend hook with `suggest` + `file-issues` subcommands

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`

- [ ] **Step 1: Write failing tests for the two new subcommands**

Append to `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs` (inside the outer `describe` block):

```js
  it('suggest prints SPAWN_MANIFEST: <path> to stdout for the improvement-suggester', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      // Seed a minimal cost_report.json and final plan so the manifest builder has inputs
      await writeFile(join(runDir, 'cost_report.json'), JSON.stringify({
        run_id: 'BCIN-1', stages: [], totals: {},
      }), 'utf8')
      await writeFile(join(runDir, 'qa_plan_final.md'), '# Final', 'utf8')

      const result = runHook(['suggest', runDir, '--run-id', 'BCIN-1'])
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/^SPAWN_MANIFEST: /m)
      const manifestPath = result.stdout.match(/^SPAWN_MANIFEST: (\S+)/m)[1]
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
      expect(manifest.requests[0].openclaw.agentName).toBe('improvement-suggester')
      expect(manifest.requests[0].openclaw.args.output_file).toMatch(/improvement_suggestions\.md$/)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('file-issues writes github_issues_filed.json with no-suggestions skip when suggestions missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      const result = runHook(['file-issues', runDir, '--run-id', 'BCIN-1', '--dry-run'])
      expect(result.status).toBe(0)
      const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
      expect(filed.skipped).toBe('no-suggestions')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('file-issues honours FQPO_AUTO_SKIP_ISSUES=true and writes auto-mode skip', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-smoke-'))
    try {
      await writeFile(join(runDir, 'improvement_suggestions.md'), [
        '## 1. Fix stuff',
        '<!-- suggestion-meta',
        'category: performance',
        'severity: minor',
        'suggested_issue_title: Fix stuff',
        '-->',
        '**Finding:** f',
        '',
      ].join('\n'), 'utf8')

      const result = runHook(['file-issues', runDir, '--run-id', 'BCIN-1', '--dry-run'], {
        env: { FQPO_AUTO_SKIP_ISSUES: 'true' },
      })
      expect(result.status).toBe(0)
      const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
      expect(filed.skipped).toBe('auto-mode')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`
Expected: three new failures (manifest not found, file-issues not handled)

- [ ] **Step 3: Implement `suggest` and `file-issues`**

Edit `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs`:

Add imports near the other cost-tracker imports:

```js
import { buildSuggestionManifest } from '../../../../lib/cost-tracker/suggestionManifest.mjs'
import { runGithubIssuesStage } from '../../../../lib/github-issue-creator/stageRunner.mjs'
```

Add two new command handlers before `main`:

```js
async function cmdSuggest(runDir, runId) {
  const manifest = buildSuggestionManifest({
    runId: runId || 'unknown',
    costReportRelPath: 'cost_report.json',
    finalReportRelPath: 'qa_plan_final.md',
    lessonsRelPath: 'lessons_learned.md',
    outputRelPath: 'improvement_suggestions.md',
  })
  const manifestPath = join(runDir, 'suggestion_manifest.json')
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8')
  process.stdout.write(`SPAWN_MANIFEST: ${manifestPath}\n`)
}

async function cmdFileIssues(runDir, runId, { dryRun }) {
  const envVars = {
    skip: 'FQPO_AUTO_SKIP_ISSUES',
    force: 'FQPO_FORCE_FILE_ISSUES',
    selection: 'FQPO_GH_ISSUE_SELECTION',
  }
  await runGithubIssuesStage({
    runId: runId || 'unknown',
    runDir,
    runReportRelPath: 'qa_plan_final.md',
    dryRun,
    envVars,
    selectionInput: undefined, // use env/TTY prompt
  })
}
```

Extend the `main` switch with the two new subcommands:

```js
if (sub === 'suggest') {
  const runIdIdx = rest.indexOf('--run-id')
  const runId = runIdIdx !== -1 ? rest[runIdIdx + 1] : undefined
  await cmdSuggest(runDir, runId)
  return
}
if (sub === 'file-issues') {
  const runIdIdx = rest.indexOf('--run-id')
  const runId = runIdIdx !== -1 ? rest[runIdIdx + 1] : undefined
  const dryRun = rest.includes('--dry-run')
  await cmdFileIssues(runDir, runId, { dryRun })
  return
}
```

Also extend the module exports:

```js
export { cmdAggregate, cmdStartEnd, cmdSuggest, cmdFileIssues }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`
Expected: PASS (all 6 tests green — 3 original + 3 new)

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs
git commit -m "feat(qa-plan-orchestrator): add suggest + file-issues subcommands to cost hook"
```

---

## Task 7: Add `USAGE_REPORTING_INSTRUCTION` to `promptBuilders`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.test.mjs`

- [ ] **Step 1: Read current test file to understand pattern**

Read: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.test.mjs` — find the describe blocks for each phase's prompt builder. You will append one assertion per phase.

- [ ] **Step 2: Write failing tests (one per phase prompt builder)**

At the top of `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.test.mjs`, ensure the imports include the new symbol and the two builder fns (add any that aren't already imported):

```js
import { USAGE_REPORTING_INSTRUCTION, buildPhase1Request, buildSingleRequest } from './promptBuilders.mjs'
```

Append the new describe block:

```js
describe('usage reporting instruction is appended to every phase prompt', () => {
  const featureId = 'BCIN-999'
  const runDir = '/tmp/does-not-matter'
  const baseTask = {
    feature_id: featureId,
    primary_feature_id: featureId,
    requested_source_families: ['jira', 'confluence'],
    deep_research_topics: [],
    supporting_issue_keys: [],
  }

  it('instruction block exists and references ## Usage', () => {
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/## Usage/)
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/input_tokens/)
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/output_tokens/)
  })

  it.each(['jira', 'confluence'])('phase1 %s prompt contains the instruction', (family) => {
    const req = buildPhase1Request(family, featureId, runDir, {}, baseTask)
    expect(req.openclaw.args.task).toContain(USAGE_REPORTING_INSTRUCTION)
  })

  it.each(['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6'])(
    '%s single-phase prompt contains the instruction',
    (phaseId) => {
      const req = buildSingleRequest(phaseId, featureId, runDir, baseTask)
      expect(req.openclaw.args.task).toContain(USAGE_REPORTING_INSTRUCTION)
    }
  )
})
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/lib/promptBuilders.test.mjs`
Expected: FAIL with "USAGE_REPORTING_INSTRUCTION is not exported" and prompt-body assertions fail.

- [ ] **Step 4: Add the constant and append it to every phase task text**

In `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`, add the export near the top of the file:

```js
export const USAGE_REPORTING_INSTRUCTION = `
## Usage reporting (REQUIRED)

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

Then find every function that builds a task prompt string — `buildPhase1Task`, `buildPhaseTaskText` (called by `buildSingleRequest`), and any phase-specific builders under those. Append `USAGE_REPORTING_INSTRUCTION` to each returned string. Example for one of them:

```js
function buildPhase1Task(sourceFamily, featureId, runDir, hasSupporting, task) {
  // ... existing construction ...
  const text = /* existing result */
  return `${text}\n${USAGE_REPORTING_INSTRUCTION}`
}
```

Repeat for `buildPhaseTaskText` (covers phase3/4a/4b/5a/5b/6 via the shared path). If the code has multiple per-phase paths, add the append at the single common return point rather than in each branch — the constant is idempotent at the tail.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/lib/promptBuilders.test.mjs`
Expected: PASS for the new tests; existing tests unchanged (the constant is appended, not inserted).

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/lib/promptBuilders.test.mjs
git commit -m "feat(qa-plan-orchestrator): instruct every phase subagent to emit ## Usage block"
```

---

## Task 8: Wire hook calls into `run.sh`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/run.sh`

- [ ] **Step 1: Add helper + hook invocations**

Edit `skills/qa-plan-orchestrator/scripts/run.sh`.

Just below the `RUN_DIR=...; mkdir -p "${RUN_DIR}"` line, add the hook path and round helper:

```bash
HOOK="${SCRIPT_DIR}/lib/costTrackerHook.mjs"

# Reads task.json (if present) and returns phase<N>_round + 1 for round-tracked
# phases, else 1. Prints "1" on any parse error so tracking keeps working.
current_round_for_phase() {
  local phase="$1"
  local run_dir="$2"
  local task_file="${run_dir}/task.json"
  if [[ ! -f "${task_file}" ]]; then
    printf '1\n'
    return
  fi
  case "${phase}" in
    phase4a|phase4b|phase5a|phase5b|phase6)
      node -e '
        const fs = require("node:fs");
        try {
          const t = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
          const r = Number(t[process.argv[2] + "_round"] || 0) + 1;
          process.stdout.write(String(r));
        } catch { process.stdout.write("1"); }
      ' "${task_file}" "${phase}"
      ;;
    *)
      printf '1\n'
      ;;
  esac
}
```

Then update `run_phase` to bracket the Node call with start/end hooks:

```bash
run_phase() {
  local phase_name="$1"; shift
  local round
  round="$(current_round_for_phase "${phase_name}" "${RUN_DIR}")"
  node "${HOOK}" start "${RUN_DIR}" "${phase_name}" "${round}" || true
  local out
  out=$(node "${SCRIPT_DIR}/lib/runPhase.mjs" "${phase_name}" "${ISSUE_KEY}" "${RUN_DIR}" "$@")
  node "${HOOK}" end "${RUN_DIR}" "${phase_name}" "${round}" || true
  printf '%s\n' "${out}"
  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then
    exit 0
  fi
}
```

At the very end of the file, after the existing final `log_info ... Complete ...` line, add:

```bash
log_info "--- Cost report & improvement suggestions ---"
node "${HOOK}" aggregate   "${RUN_DIR}" --run-id "${ISSUE_KEY}"                                 || true
node "${HOOK}" suggest     "${RUN_DIR}" --run-id "${ISSUE_KEY}"                                 || true
node "${HOOK}" file-issues "${RUN_DIR}" --run-id "${ISSUE_KEY}" ${DRY_RUN_FLAG:-}               || true
```

- [ ] **Step 2: Bash-syntax sanity check**

Run: `bash -n skills/qa-plan-orchestrator/scripts/run.sh`
Expected: no output (script parses cleanly).

- [ ] **Step 3: Manual dry-run smoke check (optional, skip if no JIRA env)**

If the machine has `JIRA_*` env vars set up, run:
```bash
bash skills/qa-plan-orchestrator/scripts/run.sh --help
```
Expected: usage message prints unchanged. Any real `ISSUE_KEY` invocation is out of scope for this task.

- [ ] **Step 4: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/run.sh
git commit -m "feat(qa-plan-orchestrator): wire cost-tracker hooks into run.sh"
```

---

## Task 9: Wire hook calls into `run-eval.mjs` (benchmark)

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/runEvalCost.test.mjs`

- [ ] **Step 1: Write failing eval-cost test**

Create `skills/qa-plan-orchestrator/scripts/test/runEvalCost.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, writeFile, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const HOOK = join(SKILL_ROOT, 'scripts', 'lib', 'costTrackerHook.mjs')

// Minimal test: drive the hook directly from Node (the same way run-eval.mjs
// will call it) and verify the run-dir ends up with a cost_report.
describe('run-eval cost integration (drive via hook exports)', () => {
  it('exports cmdAggregate usable from Node with a fixture run-dir', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'eval-cost-'))
    try {
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      await writeFile(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-7289', requested_source_families: [], deep_research_topics: [],
        phase4a_round: 1,
      }), 'utf8')
      await writeFile(join(runDir, 'drafts/qa_plan_phase4a_r1.md'),
        '## Usage\n\n- input_tokens: 1\n- output_tokens: 2\n', 'utf8')

      // Seed events as run-eval would after calling cmdStartEnd around each phase
      expect(spawnSync(process.execPath, [HOOK, 'start', runDir, 'phase4a', '1']).status).toBe(0)
      expect(spawnSync(process.execPath, [HOOK, 'end',   runDir, 'phase4a', '1']).status).toBe(0)
      expect(spawnSync(process.execPath, [HOOK, 'aggregate', runDir, '--run-id', 'BCIN-7289']).status).toBe(0)

      const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(report.totals.output_tokens).toBe(2)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run test to verify it fails** (if hook not reachable from benchmark)

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runEvalCost.test.mjs`
Expected: test passes the assertions IF Task 5 is complete; if not, path resolution test fails. This acts as a regression guard for benchmark integration.

- [ ] **Step 3: Edit `run-eval.mjs` to call the hook**

Edit `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs`.

At the top of the file, alongside the other imports:

```js
import { cmdStartEnd, cmdAggregate } from '../../scripts/lib/costTrackerHook.mjs'
```

Inside `runCase`, in the for-loop over `effectivePhases`, wrap each `runPhaseAsync` call with start/end events. Before `const t0 = Date.now()`, add:

```js
// Cost tracking — round defaults to 1 for eval fixtures (fixture task.json
// already encodes rounds where applicable).
let attempt = 1
try {
  const taskJson = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
  const roundKey = `${phaseId}_round`
  if (typeof taskJson?.[roundKey] === 'number' && taskJson[roundKey] > 0) {
    attempt = taskJson[roundKey]
  }
} catch { /* default 1 */ }
await cmdStartEnd('start', runDir, phaseId, attempt)
```

After the `phaseResult.duration_ms = durationMs` line (still inside the loop):

```js
await cmdStartEnd('end', runDir, phaseId, attempt)
```

And after the loop finishes successfully (just before `return result`):

```js
try {
  await cmdAggregate(runDir, featureId)
  result.cost_report_path = join(runDir, 'cost_report.json')
} catch (err) {
  process.stderr.write(`[eval] cost aggregate failed (non-fatal): ${err.message}\n`)
}
```

Also auto-skip file-issues in eval mode — the aggregation inside the harness is enough. Near the top of `main()`, add:

```js
process.env.FQPO_AUTO_SKIP_ISSUES = process.env.FQPO_AUTO_SKIP_ISSUES || 'true'
```

- [ ] **Step 4: Run the full suite to verify everything still passes**

Run:
```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/runEvalCost.test.mjs skills/qa-plan-orchestrator/scripts/test/runEval.test.mjs
```
Expected: all tests green; existing `runEval.test.mjs` unaffected because its fixtures do not assert `cost_report.json` (the new assertion is additive in the eval test only).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs skills/qa-plan-orchestrator/scripts/test/runEvalCost.test.mjs
git commit -m "feat(qa-plan-orchestrator): emit cost events + aggregate from run-eval"
```

---

## Task 10: Final regression sweep

**Files:**
- None (verification only)

- [ ] **Step 1: Run the full test suite**

Run: `npm test`
Expected: all suites green, including preserved qa-browser-test cost-tracker + github-issues tests.

- [ ] **Step 2: Check nothing else regressed**

Run: `git status` — working tree clean (all changes committed).

- [ ] **Step 3: If anything failed, fix inline**

Root-cause the failure, add a new small task below this one with a specific fix + test, and commit. Do NOT bypass tests with `--no-verify`.

- [ ] **Step 4: Push the branch** (only if user confirms)

```bash
git push -u origin claude/mystifying-mclean-fa82aa
```

---

## Verification checklist

- [ ] `cost_report.json` / `cost_report.md` appear in the run-dir after phase 7
- [ ] At least one stage uses `tokens_source: 'block'` when the agent complied with `## Usage` instructions
- [ ] Estimator kicks in for any stage that didn't comply (`tokens_source: 'estimated'`)
- [ ] `improvement_suggestions.md` is written after `suggest`
- [ ] `github_issues_filed.json` records the user's selection (or `auto-mode` / `user-declined` / `gh-missing` / `no-suggestions`)
- [ ] Benchmark run also produces a cost report per case under the case's run-dir
- [ ] qa-browser-test's existing cost-tracking + github-issues tests still pass (re-export preserves behaviour)
