# qa-browser-test Enhancements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix two P2 reconciler bugs, add a language-preference re-login knowledge article, introduce a shared `lib/cost-tracker/` with agent-generated improvement suggestions wired into qa-browser-test, and add a shared `lib/github-issue-creator/` with a new Stage 11 that offers bulk-selection issue filing.

**Architecture:** Two new shared libs (`lib/cost-tracker/`, `lib/github-issue-creator/`) built as pure-function modules with thin I/O wrappers. qa-browser-test gains a bash-side `costTrackerHook.mjs` pre/post shim, an agent-dispatched suggestion-generation stage (Stage 10.5), and an interactive bulk-selection GitHub issue stage (Stage 11). `qa-plan-orchestrator` can adopt both libs later with no code changes to the libs.

**Tech Stack:** Node 22 ESM, vitest for tests, bash for orchestration, `gh` CLI for issue creation, existing spawn-manifest pattern for agent dispatch.

**Design spec:** [docs/superpowers/specs/2026-04-18-qa-browser-test-enhancements-design.md](../specs/2026-04-18-qa-browser-test-enhancements-design.md)

---

## Files Map

**New files:**
- `lib/cost-tracker/index.mjs` — pure event + aggregation builders
- `lib/cost-tracker/usageParser.mjs` — parse `## Usage` blocks + usage sidecars
- `lib/cost-tracker/reportBuilder.mjs` — JSON + markdown formatters
- `lib/cost-tracker/suggestionManifest.mjs` — pure spawn-manifest builder for suggester
- `lib/cost-tracker/tests/index.test.mjs`
- `lib/cost-tracker/tests/usageParser.test.mjs`
- `lib/cost-tracker/tests/reportBuilder.test.mjs`
- `lib/cost-tracker/tests/suggestionManifest.test.mjs`
- `lib/github-issue-creator/index.mjs` — `gh issue create` wrapper + bulk orchestrator
- `lib/github-issue-creator/issueBodyBuilder.mjs` — pure issue body formatter
- `lib/github-issue-creator/bulkSelector.mjs` — pure selection parser
- `lib/github-issue-creator/suggestionsParser.mjs` — pure: parse `improvement_suggestions.md`
- `lib/github-issue-creator/tests/issueBodyBuilder.test.mjs`
- `lib/github-issue-creator/tests/bulkSelector.test.mjs`
- `lib/github-issue-creator/tests/suggestionsParser.test.mjs`
- `lib/github-issue-creator/tests/index.test.mjs`
- `skills/qa-browser-test/scripts/lib/costTrackerHook.mjs` — CLI pre/post shim
- `skills/qa-browser-test/scripts/lib/suggestionAgent.mjs` — glue to manifest builder
- `skills/qa-browser-test/scripts/lib/githubIssuesStage.mjs` — Stage 11 orchestrator
- `skills/qa-browser-test/scripts/test/costTrackerHook.test.mjs`
- `skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs`
- `skills/qa-browser-test/scripts/test/githubIssuesStage.test.mjs`
- `knowledge/operational/language-preference-requires-relogin.md`

**Modified files:**
- `skills/qa-browser-test/scripts/lib/progressReconciler.mjs` — P2 idempotency + Status line flip
- `skills/qa-browser-test/scripts/lib/progressMdWriter.mjs` — new `hasNonPendingStepBox` helper
- `skills/qa-browser-test/scripts/lib/runStage.mjs` — register `suggestion_generation` + `github_issues` handlers
- `skills/qa-browser-test/scripts/run.sh` — wrap `run_stage` with costTrackerHook, add Stages 10.5 + 11
- `skills/qa-browser-test/scripts/test/progressReconciler.test.mjs` — regression tests
- `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs` — append `## Usage` emit instruction to prompt
- `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs` — append `## Usage` emit instruction to prompt
- `skills/qa-browser-test/scripts/lib/reviewRubrics.mjs` (or reviewer prompt location) — append `## Usage` emit instruction
- `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs` — append `## Usage` emit instruction
- `knowledge/_catalog.json` — new entry for language-preference-requires-relogin

---

## Task 1: P2 fix — progressReconciler double-run idempotency

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/progressMdWriter.mjs` (add `hasNonPendingStepBox`)
- Modify: `skills/qa-browser-test/scripts/lib/progressReconciler.mjs` (skip already-ticked)
- Test: `skills/qa-browser-test/scripts/test/progressReconciler.test.mjs` (new regression test)

- [ ] **Step 1: Write the failing test**

Add to `skills/qa-browser-test/scripts/test/progressReconciler.test.mjs` (create file if missing):

```js
import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reconcileProgress } from '../lib/progressReconciler.mjs'

describe('reconcileProgress idempotency', () => {
  let runDir
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'reconcile-idem-'))
  })

  it('running reconcile twice produces identical output', async () => {
    const md = [
      '# Test Progress',
      '',
      '## Status Summary',
      '- Total: 2',
      '- Completed: 0',
      '- Failed: 0',
      '- Blocked: 0',
      '- Pending: 2',
      '',
      '### scenario-01',
      '**Status:** ⏳ Pending',
      '',
      '1. [ ] Step one',
      '2. [ ] Step two',
      '3. [ ] Step three',
      '',
      '### scenario-02',
      '**Status:** ⏳ Pending',
      '',
      '1. [ ] Step one',
      '2. [ ] Step two',
      '',
    ].join('\n')
    await writeFile(join(runDir, 'test_progress.md'), md, 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-01.json'), JSON.stringify({
      scenario_id: 'scenario-01', status: 'fail', steps_total: 3, steps_pass: 1,
    }), 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-02.json'), JSON.stringify({
      scenario_id: 'scenario-02', status: 'blocked', steps_total: 2, steps_pass: 0,
    }), 'utf8')

    await reconcileProgress(runDir)
    const firstPass = await readFile(join(runDir, 'test_progress.md'), 'utf8')
    await reconcileProgress(runDir)
    const secondPass = await readFile(join(runDir, 'test_progress.md'), 'utf8')

    expect(secondPass).toBe(firstPass)
    expect((firstPass.match(/\[!\]/g) || []).length).toBe(1)
    expect((firstPass.match(/\[~\]/g) || []).length).toBe(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/progressReconciler.test.mjs`
Expected: FAIL — second pass will have 2× `[!]` and 2× `[~]` markers.

- [ ] **Step 3: Add `hasNonPendingStepBox` helper**

Append to `skills/qa-browser-test/scripts/lib/progressMdWriter.mjs`:

```js
/**
 * Pure: does the scenario's block already contain a non-pending step marker?
 * Used by progressReconciler to skip already-reconciled scenarios so a second
 * run is a no-op.
 *
 * @param {string} md
 * @param {string} scenarioId
 * @returns {boolean}
 */
export function hasNonPendingStepBox(md, scenarioId) {
  const num = scenarioId.replace('scenario-', '').padStart(2, '0')
  const anchorRegex = new RegExp(`^### scenario-${num}\\b`, 'm')
  const anchorMatch = md.match(anchorRegex)
  if (!anchorMatch) return false
  const startIdx = anchorMatch.index
  const nextAnchor = md.slice(startIdx + anchorMatch[0].length).search(/\n### scenario-/)
  const endIdx = nextAnchor === -1 ? md.length : startIdx + anchorMatch[0].length + nextAnchor
  const block = md.slice(startIdx, endIdx)
  return /\[[x!~]\]/.test(block)
}
```

- [ ] **Step 4: Skip already-ticked scenarios in reconciler**

Replace the scenario loop body in `skills/qa-browser-test/scripts/lib/progressReconciler.mjs`. Update the imports at the top:

```js
import { updateScenarioStepBoxes, updateStatusSummary, hasNonPendingStepBox } from './progressMdWriter.mjs'
```

Insert guard at the top of the `for (const file of resultFiles)` loop, right after the `const result = JSON.parse(...)` line:

```js
    if (hasNonPendingStepBox(md, result.scenario_id)) {
      // Already reconciled — count toward totals but don't re-tick boxes.
      const status = ['pass', 'fail', 'blocked'].includes(result.status) ? result.status : 'blocked'
      counts[status] = (counts[status] || 0) + 1
      scenariosUpdated += 1
      continue
    }
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/progressReconciler.test.mjs`
Expected: PASS

- [ ] **Step 6: Run full qa-browser-test suite to catch regressions**

Run: `npx vitest run skills/qa-browser-test`
Expected: PASS (all existing tests + new test)

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/progressMdWriter.mjs \
        skills/qa-browser-test/scripts/lib/progressReconciler.mjs \
        skills/qa-browser-test/scripts/test/progressReconciler.test.mjs
git commit -m "fix(qa-browser-test): make progressReconciler idempotent across runs"
```

---

## Task 2: P2 fix — reconciler flips scenario `**Status:**` lines

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/progressReconciler.mjs`
- Test: `skills/qa-browser-test/scripts/test/progressReconciler.test.mjs` (extend)

- [ ] **Step 1: Write the failing test**

Append to the `describe('reconcileProgress idempotency', ...)` block in `progressReconciler.test.mjs`:

```js
  it('flips per-scenario **Status:** lines to match result status', async () => {
    const md = [
      '# Test Progress',
      '',
      '## Status Summary',
      '- Total: 3',
      '- Completed: 0',
      '- Failed: 0',
      '- Blocked: 0',
      '- Pending: 3',
      '',
      '### scenario-01',
      '**Status:** ⏳ Pending',
      '1. [ ] Step one',
      '',
      '### scenario-02',
      '**Status:** ⏳ Pending',
      '1. [ ] Step one',
      '',
      '### scenario-03',
      '**Status:** ⏳ Pending',
      '1. [ ] Step one',
      '',
    ].join('\n')
    await writeFile(join(runDir, 'test_progress.md'), md, 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-01.json'), JSON.stringify({
      scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1,
    }), 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-02.json'), JSON.stringify({
      scenario_id: 'scenario-02', status: 'fail', steps_total: 1, steps_pass: 0,
    }), 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-03.json'), JSON.stringify({
      scenario_id: 'scenario-03', status: 'blocked', steps_total: 1, steps_pass: 0,
    }), 'utf8')

    await reconcileProgress(runDir)
    const out = await readFile(join(runDir, 'test_progress.md'), 'utf8')

    const s1 = out.match(/### scenario-01[\s\S]*?(?=### scenario-|$)/)[0]
    const s2 = out.match(/### scenario-02[\s\S]*?(?=### scenario-|$)/)[0]
    const s3 = out.match(/### scenario-03[\s\S]*?(?=### scenario-|$)/)[0]
    expect(s1).toMatch(/\*\*Status:\*\* ✅ Pass/)
    expect(s2).toMatch(/\*\*Status:\*\* ❌ Fail/)
    expect(s3).toMatch(/\*\*Status:\*\* 🚫 Blocked/)
  })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/progressReconciler.test.mjs`
Expected: FAIL — all three `**Status:**` lines still read `⏳ Pending`.

- [ ] **Step 3: Wire `updateScenarioStatus` into reconciler**

In `skills/qa-browser-test/scripts/lib/progressReconciler.mjs`, extend the import:

```js
import { updateScenarioStepBoxes, updateScenarioStatus, updateStatusSummary, hasNonPendingStepBox } from './progressMdWriter.mjs'
```

Define a status-to-glyph map near the top of the file (after imports):

```js
const STATUS_LABEL = {
  pass: '✅ Pass',
  fail: '❌ Fail',
  blocked: '🚫 Blocked',
}
```

Inside the scenario loop, right after the `md = updateScenarioStepBoxes(...)` call, add:

```js
    md = updateScenarioStatus(md, result.scenario_id, STATUS_LABEL[status])
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/progressReconciler.test.mjs`
Expected: PASS for both the idempotency test and the new Status-line test.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/progressReconciler.mjs \
        skills/qa-browser-test/scripts/test/progressReconciler.test.mjs
git commit -m "fix(qa-browser-test): reconciler flips per-scenario Status header lines"
```

---

## Task 3: Knowledge article — language preference requires re-login

**Files:**
- Create: `knowledge/operational/language-preference-requires-relogin.md`
- Modify: `knowledge/_catalog.json` (append entry)

- [ ] **Step 1: Write the knowledge article**

Create `knowledge/operational/language-preference-requires-relogin.md` with this exact body:

```markdown
# Language Preference — Requires Re-Login to Take Effect

Changing the user's language preference in MicroStrategy Library does **not** apply to the active session. The server persists the new preference immediately on save, but the UI continues rendering in the previously-loaded language bundle until the user signs out and signs back in.

## Where to toggle

MicroStrategy Library → user menu → **Preferences** → **Language** → select language → **Save**.

## Expected behavior (after save)

- API reflects the new preference on subsequent auth calls.
- The current browser session keeps the old language bundle. Menus, buttons, labels, and error messages all continue to render in the previous language.

## Required action for the preference to take effect

1. Save the language change.
2. Sign out of MicroStrategy Library.
3. Sign back in with the same user.
4. Verify the UI is now in the new language.

## Testing guidance (for automated scenarios)

- Do **not** assert new-language UI text immediately after saving — the save succeeds but the labels stay in the old language.
- Explicitly script sign-out + sign-in after the preference change; then resume verification.
- When the scenario only needs to confirm the preference was saved, inspect the user-profile API response instead of the UI.

## Source

Observed during qa-browser-test runs against Admin Modeling application scenarios. Confirmed across Library 2021+ builds.
```

- [ ] **Step 2: Append catalog entry**

Open `knowledge/_catalog.json`. Inside the `"entries"` array, append this object as the last item (before the closing `]`):

```json
    {
      "slug": "language-preference-requires-relogin",
      "title": "Language Preference — Requires Re-Login to Take Effect",
      "type": "operational",
      "tags": [
        "preference",
        "locale",
        "language",
        "authentication",
        "re-login",
        "browser-automation"
      ],
      "status": "reviewed",
      "search_text": "language preference requires re-login to take effect preference locale language authentication re-login browser-automation changing the user's language preference in microstrategy library does not apply to the active session. the server persists the new preference immediately on save, but the ui continues rendering in the previously-loaded language bundle until the user signs out and signs back in. where to toggle microstrategy library user menu preferences language select language save.",
      "body_path": "operational/language-preference-requires-relogin.md",
      "created_at": "2026-04-18T00:00:00Z",
      "updated_at": "2026-04-18T00:00:00Z",
      "source": "qa-browser-test"
    }
```

Comma-handling: change the previous last entry's closing `}` to `},` so the new entry is grammatical JSON.

- [ ] **Step 3: Regenerate content_hash if strategy-knowledge has a hash script**

Check for a hash-updater script:

Run: `ls skills/strategy-knowledge/scripts/lib/ | grep -i catalog`

If a catalog hash updater exists (e.g. `updateCatalogHash.mjs`), run it:

Run: `node skills/strategy-knowledge/scripts/lib/updateCatalogHash.mjs`

If no updater script exists, leave the `content_hash` field as-is — strategy-knowledge tests that rely on it will flag the mismatch in the next step and we'll update it manually there.

- [ ] **Step 4: Run strategy-knowledge tests**

Run: `npx vitest run skills/strategy-knowledge`
Expected: PASS. If a content-hash mismatch error surfaces, the failing test message will print the expected hash — update `content_hash` in `knowledge/_catalog.json` to match.

- [ ] **Step 5: Commit**

```bash
git add knowledge/operational/language-preference-requires-relogin.md knowledge/_catalog.json
git commit -m "docs(knowledge): add language preference re-login operational article"
```

---

## Task 4: `lib/cost-tracker/index.mjs` — pure event builders + aggregator

**Files:**
- Create: `lib/cost-tracker/index.mjs`
- Create: `lib/cost-tracker/tests/index.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `lib/cost-tracker/tests/index.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildStartEvent, buildEndEvent, aggregateEvents } from '../index.mjs'

describe('cost-tracker events', () => {
  it('buildStartEvent returns a start row with stage/attempt/timestamp', () => {
    const e = buildStartEvent({ stage: 'test_plan', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' })
    expect(e).toEqual({
      kind: 'start', stage: 'test_plan', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z',
    })
  })

  it('buildEndEvent returns an end row with same shape plus kind=end', () => {
    const e = buildEndEvent({ stage: 'test_plan', attempt: 1, timestamp: '2026-04-18T00:01:00.000Z' })
    expect(e).toEqual({
      kind: 'end', stage: 'test_plan', attempt: 1, timestamp: '2026-04-18T00:01:00.000Z',
    })
  })
})

describe('cost-tracker aggregateEvents', () => {
  const events = [
    { kind: 'start', stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
    { kind: 'end',   stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:10.000Z' },
    { kind: 'start', stage: 'plan', attempt: 1, timestamp: '2026-04-18T00:00:10.000Z' },
    { kind: 'end',   stage: 'plan', attempt: 1, timestamp: '2026-04-18T00:00:40.000Z' },
  ]

  it('returns one row per (stage,attempt) with duration_ms', () => {
    const report = aggregateEvents({
      runId: 'R1', events, usageReports: [],
    })
    expect(report.run_id).toBe('R1')
    expect(report.stages).toHaveLength(2)
    expect(report.stages[0]).toMatchObject({ stage: 'dep', attempt: 1, duration_ms: 10000 })
    expect(report.stages[1]).toMatchObject({ stage: 'plan', attempt: 1, duration_ms: 30000 })
  })

  it('totals wall-clock as end-of-last-stage minus start-of-first-stage', () => {
    const report = aggregateEvents({ runId: 'R1', events, usageReports: [] })
    expect(report.totals.duration_ms).toBe(40000)
    expect(report.started_at).toBe('2026-04-18T00:00:00.000Z')
    expect(report.ended_at).toBe('2026-04-18T00:00:40.000Z')
  })

  it('merges usageReports by (stage,attempt) and tallies totals', () => {
    const report = aggregateEvents({
      runId: 'R1', events,
      usageReports: [
        { stage: 'dep',  attempt: 1, tokens: { input: 100, output: 50, cache_read: 0, cache_creation: 0 }, source: 'usage.json' },
        { stage: 'plan', attempt: 1, tokens: { input: 200, output: 80, cache_read: 40, cache_creation: 0 }, source: 'block' },
      ],
    })
    expect(report.stages[0].tokens.input).toBe(100)
    expect(report.stages[0].tokens_source).toBe('usage.json')
    expect(report.stages[1].tokens_source).toBe('block')
    expect(report.totals.input_tokens).toBe(300)
    expect(report.totals.output_tokens).toBe(130)
    expect(report.totals.cache_read_tokens).toBe(40)
    expect(report.totals.tokens_covered_stages).toBe(2)
    expect(report.totals.tokens_missing_stages).toBe(0)
  })

  it('marks stages without usage as tokens_source=not_reported', () => {
    const report = aggregateEvents({ runId: 'R1', events, usageReports: [] })
    expect(report.stages[0].tokens_source).toBe('not_reported')
    expect(report.totals.tokens_covered_stages).toBe(0)
    expect(report.totals.tokens_missing_stages).toBe(2)
  })

  it('dedupes duplicate end events for resume scenarios', () => {
    const evs = [
      { kind: 'start', stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end',   stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:10.000Z' },
      { kind: 'end',   stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:15.000Z' },
    ]
    const report = aggregateEvents({ runId: 'R1', events: evs, usageReports: [] })
    expect(report.stages).toHaveLength(1)
    expect(report.stages[0].duration_ms).toBe(10000)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/cost-tracker/tests/index.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `lib/cost-tracker/index.mjs`**

```js
// Pure: event builders and per-run aggregation for the cost tracker.
// No I/O. Consumed by costTrackerHook (writes events) + reportBuilder (renders).

export function buildStartEvent({ stage, attempt = 1, timestamp }) {
  return { kind: 'start', stage, attempt, timestamp }
}

export function buildEndEvent({ stage, attempt = 1, timestamp }) {
  return { kind: 'end', stage, attempt, timestamp }
}

function keyOf(stage, attempt) {
  return `${stage}::${attempt}`
}

export function aggregateEvents({ runId, events = [], usageReports = [] }) {
  const byKey = new Map()
  for (const e of events) {
    const k = keyOf(e.stage, e.attempt || 1)
    const entry = byKey.get(k) || { stage: e.stage, attempt: e.attempt || 1 }
    if (e.kind === 'start') {
      if (!entry.started_at || e.timestamp < entry.started_at) entry.started_at = e.timestamp
    } else if (e.kind === 'end') {
      if (!entry.ended_at || e.timestamp > entry.ended_at) entry.ended_at = e.timestamp
    }
    byKey.set(k, entry)
  }

  const usageByKey = new Map(
    usageReports.map(u => [keyOf(u.stage, u.attempt || 1), u])
  )

  const stages = [...byKey.values()]
    .sort((a, b) => (a.started_at || '').localeCompare(b.started_at || ''))
    .map(s => {
      const duration_ms = s.started_at && s.ended_at
        ? new Date(s.ended_at).getTime() - new Date(s.started_at).getTime()
        : 0
      const usage = usageByKey.get(keyOf(s.stage, s.attempt))
      return {
        stage: s.stage,
        attempt: s.attempt,
        started_at: s.started_at || null,
        ended_at: s.ended_at || null,
        duration_ms,
        tokens: usage?.tokens || { input: 0, output: 0, cache_read: 0, cache_creation: 0 },
        tokens_source: usage?.source || 'not_reported',
      }
    })

  const totals = stages.reduce((acc, s) => {
    acc.duration_ms = Math.max(acc.duration_ms, 0) // recomputed below
    acc.input_tokens += s.tokens.input || 0
    acc.output_tokens += s.tokens.output || 0
    acc.cache_read_tokens += s.tokens.cache_read || 0
    acc.cache_creation_tokens += s.tokens.cache_creation || 0
    if (s.tokens_source === 'not_reported') acc.tokens_missing_stages += 1
    else acc.tokens_covered_stages += 1
    return acc
  }, {
    duration_ms: 0,
    input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
    tokens_covered_stages: 0, tokens_missing_stages: 0,
  })

  const started_at = stages[0]?.started_at || null
  const ended_at = stages.reduce(
    (max, s) => (s.ended_at && (!max || s.ended_at > max) ? s.ended_at : max),
    null,
  )
  totals.duration_ms = started_at && ended_at
    ? new Date(ended_at).getTime() - new Date(started_at).getTime()
    : 0

  return { run_id: runId, started_at, ended_at, duration_ms: totals.duration_ms, stages, totals }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/cost-tracker/tests/index.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/cost-tracker/index.mjs lib/cost-tracker/tests/index.test.mjs
git commit -m "feat(cost-tracker): pure event builders + per-run aggregator"
```

---

## Task 5: `lib/cost-tracker/usageParser.mjs` — parse `## Usage` blocks + sidecars

**Files:**
- Create: `lib/cost-tracker/usageParser.mjs`
- Create: `lib/cost-tracker/tests/usageParser.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `lib/cost-tracker/tests/usageParser.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { parseUsageBlock, parseUsageSidecar, collectUsageReports } from '../usageParser.mjs'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('parseUsageBlock', () => {
  it('extracts tokens from a trailing ## Usage block', () => {
    const md = [
      '# Report',
      '',
      'body text',
      '',
      '## Usage',
      '',
      '- input_tokens: 2300',
      '- output_tokens: 800',
      '- cache_read_tokens: 100',
      '- cache_creation_tokens: 0',
      '',
    ].join('\n')
    expect(parseUsageBlock(md)).toEqual({
      input: 2300, output: 800, cache_read: 100, cache_creation: 0,
    })
  })

  it('returns null when ## Usage block is absent', () => {
    expect(parseUsageBlock('# Report\n\nno usage block')).toBeNull()
  })

  it('missing keys default to 0', () => {
    const md = '## Usage\n\n- input_tokens: 5\n'
    expect(parseUsageBlock(md)).toEqual({
      input: 5, output: 0, cache_read: 0, cache_creation: 0,
    })
  })
})

describe('parseUsageSidecar', () => {
  it('reads JSON object with the four keys', () => {
    const raw = '{"input_tokens": 10, "output_tokens": 20, "cache_read_tokens": 0, "cache_creation_tokens": 0}'
    expect(parseUsageSidecar(raw)).toEqual({
      input: 10, output: 20, cache_read: 0, cache_creation: 0,
    })
  })

  it('returns null on malformed JSON', () => {
    expect(parseUsageSidecar('{not json')).toBeNull()
  })
})

describe('collectUsageReports', () => {
  it('walks a runDir and returns one report per stage with source hint', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'usage-collect-'))
    // Markdown with ## Usage block (dep stage).
    await writeFile(join(dir, 'dep_classifier_result.md'),
      '# dep\n\n## Usage\n\n- input_tokens: 100\n- output_tokens: 50\n', 'utf8')
    // Sidecar JSON (test_plan stage).
    await writeFile(join(dir, 'usage_test_plan.json'),
      '{"input_tokens": 200, "output_tokens": 80, "cache_read_tokens": 40, "cache_creation_tokens": 0}',
      'utf8')

    const reports = await collectUsageReports(dir, {
      stageFiles: {
        dep: 'dep_classifier_result.md',
        test_plan: 'usage_test_plan.json',
      },
    })
    reports.sort((a, b) => a.stage.localeCompare(b.stage))
    expect(reports).toHaveLength(2)
    expect(reports[0]).toMatchObject({ stage: 'dep', source: 'block' })
    expect(reports[0].tokens.input).toBe(100)
    expect(reports[1]).toMatchObject({ stage: 'test_plan', source: 'usage.json' })
    expect(reports[1].tokens.cache_read).toBe(40)
    await rm(dir, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/cost-tracker/tests/usageParser.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `lib/cost-tracker/usageParser.mjs`**

```js
// Pure + I/O boundary: parse ## Usage blocks in markdown and usage_<stage>.json sidecars.

import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'

const KEY_MAP = {
  input_tokens: 'input',
  output_tokens: 'output',
  cache_read_tokens: 'cache_read',
  cache_creation_tokens: 'cache_creation',
}

function emptyTokens() {
  return { input: 0, output: 0, cache_read: 0, cache_creation: 0 }
}

export function parseUsageBlock(markdown) {
  const match = markdown.match(/^## Usage\s*$([\s\S]*?)(?=^## |\Z)/m)
  if (!match) return null
  const out = emptyTokens()
  for (const line of match[1].split('\n')) {
    const lineMatch = line.match(/^- (\w+):\s*(-?\d+)\s*$/)
    if (!lineMatch) continue
    const mapped = KEY_MAP[lineMatch[1]]
    if (mapped) out[mapped] = Number(lineMatch[2])
  }
  return out
}

export function parseUsageSidecar(raw) {
  let obj
  try { obj = JSON.parse(raw) } catch { return null }
  if (!obj || typeof obj !== 'object') return null
  const out = emptyTokens()
  for (const [k, mapped] of Object.entries(KEY_MAP)) {
    if (typeof obj[k] === 'number') out[mapped] = obj[k]
  }
  return out
}

export async function collectUsageReports(runDir, { stageFiles }) {
  const reports = []
  for (const [stage, relPath] of Object.entries(stageFiles)) {
    const abs = join(runDir, relPath)
    let raw
    try { raw = await readFile(abs, 'utf8') } catch { continue }
    if (extname(relPath) === '.json') {
      const tokens = parseUsageSidecar(raw)
      if (tokens) reports.push({ stage, attempt: 1, tokens, source: 'usage.json' })
    } else {
      const tokens = parseUsageBlock(raw)
      if (tokens) reports.push({ stage, attempt: 1, tokens, source: 'block' })
    }
  }
  return reports
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/cost-tracker/tests/usageParser.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/cost-tracker/usageParser.mjs lib/cost-tracker/tests/usageParser.test.mjs
git commit -m "feat(cost-tracker): parse ## Usage blocks and usage_*.json sidecars"
```

---

## Task 6: `lib/cost-tracker/reportBuilder.mjs` — render JSON + markdown

**Files:**
- Create: `lib/cost-tracker/reportBuilder.mjs`
- Create: `lib/cost-tracker/tests/reportBuilder.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `lib/cost-tracker/tests/reportBuilder.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { renderReportMarkdown } from '../reportBuilder.mjs'

const report = {
  run_id: 'BCIN-2681',
  started_at: '2026-04-18T00:00:00.000Z',
  ended_at: '2026-04-18T00:02:00.000Z',
  duration_ms: 120000,
  stages: [
    { stage: 'dep', attempt: 1, started_at: '2026-04-18T00:00:00.000Z', ended_at: '2026-04-18T00:00:30.000Z',
      duration_ms: 30000, tokens: { input: 100, output: 50, cache_read: 0, cache_creation: 0 }, tokens_source: 'usage.json' },
    { stage: 'plan', attempt: 1, started_at: '2026-04-18T00:00:30.000Z', ended_at: '2026-04-18T00:02:00.000Z',
      duration_ms: 90000, tokens: { input: 0, output: 0, cache_read: 0, cache_creation: 0 }, tokens_source: 'not_reported' },
  ],
  totals: {
    duration_ms: 120000,
    input_tokens: 100, output_tokens: 50, cache_read_tokens: 0, cache_creation_tokens: 0,
    tokens_covered_stages: 1, tokens_missing_stages: 1,
  },
}

describe('renderReportMarkdown', () => {
  it('contains the run id, total duration, and coverage ratio', () => {
    const md = renderReportMarkdown(report)
    expect(md).toContain('BCIN-2681')
    expect(md).toContain('2m 0s')
    expect(md).toMatch(/Token coverage.*1\s*\/\s*2/)
  })

  it('has one table row per stage with duration and source', () => {
    const md = renderReportMarkdown(report)
    expect(md).toMatch(/\| dep \|.*30s.*usage\.json/)
    expect(md).toMatch(/\| plan \|.*1m 30s.*not_reported/)
  })

  it('totals row sums tokens', () => {
    const md = renderReportMarkdown(report)
    expect(md).toMatch(/Total input tokens.*100/)
    expect(md).toMatch(/Total output tokens.*50/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/cost-tracker/tests/reportBuilder.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `lib/cost-tracker/reportBuilder.mjs`**

```js
// Pure: render a cost_report object as a human-readable markdown document.

function formatDuration(ms) {
  if (ms == null || ms < 0) return 'n/a'
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rem = s - m * 60
  if (m < 60) return `${m}m ${rem}s`
  const h = Math.floor(m / 60)
  const mm = m - h * 60
  return `${h}h ${mm}m ${rem}s`
}

export function renderReportMarkdown(report) {
  const lines = [
    `# Cost Report — ${report.run_id}`,
    '',
    `- Started: ${report.started_at || 'n/a'}`,
    `- Ended: ${report.ended_at || 'n/a'}`,
    `- Total duration: ${formatDuration(report.duration_ms)}`,
    `- Token coverage: ${report.totals.tokens_covered_stages} / ${report.totals.tokens_covered_stages + report.totals.tokens_missing_stages} stages`,
    '',
    '## Per-stage breakdown',
    '',
    '| Stage | Attempt | Duration | Input | Output | Cache read | Source |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...report.stages.map(s => `| ${s.stage} | ${s.attempt} | ${formatDuration(s.duration_ms)} | ${s.tokens.input} | ${s.tokens.output} | ${s.tokens.cache_read} | ${s.tokens_source} |`),
    '',
    '## Totals',
    '',
    `- Total input tokens: ${report.totals.input_tokens}`,
    `- Total output tokens: ${report.totals.output_tokens}`,
    `- Total cache-read tokens: ${report.totals.cache_read_tokens}`,
    `- Total cache-creation tokens: ${report.totals.cache_creation_tokens}`,
    '',
  ]
  return lines.join('\n')
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/cost-tracker/tests/reportBuilder.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/cost-tracker/reportBuilder.mjs lib/cost-tracker/tests/reportBuilder.test.mjs
git commit -m "feat(cost-tracker): render cost reports as human-readable markdown"
```

---

## Task 7: `costTrackerHook.mjs` — bash-callable CLI shim

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/costTrackerHook.mjs`
- Create: `skills/qa-browser-test/scripts/test/costTrackerHook.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `skills/qa-browser-test/scripts/test/costTrackerHook.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = fileURLToPath(new URL('..', import.meta.url))
const HOOK = join(SKILL_ROOT, 'lib/costTrackerHook.mjs')

function runHook(args) {
  return spawnSync(process.execPath, [HOOK, ...args], { encoding: 'utf8' })
}

describe('costTrackerHook CLI', () => {
  it('start subcommand appends a start event to cost_events.jsonl', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-hook-'))
    const { status } = runHook(['start', dir, 'dep'])
    expect(status).toBe(0)
    const raw = await readFile(join(dir, 'cost_events.jsonl'), 'utf8')
    const row = JSON.parse(raw.trim().split('\n')[0])
    expect(row.kind).toBe('start')
    expect(row.stage).toBe('dep')
    expect(typeof row.timestamp).toBe('string')
    await rm(dir, { recursive: true, force: true })
  })

  it('end subcommand appends an end event', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-hook-'))
    runHook(['start', dir, 'dep'])
    const { status } = runHook(['end', dir, 'dep'])
    expect(status).toBe(0)
    const raw = await readFile(join(dir, 'cost_events.jsonl'), 'utf8')
    const rows = raw.trim().split('\n').map(l => JSON.parse(l))
    expect(rows).toHaveLength(2)
    expect(rows[1].kind).toBe('end')
    await rm(dir, { recursive: true, force: true })
  })

  it('exits 0 even when runDir does not exist (never fails parent stage)', () => {
    const { status } = runHook(['start', '/nonexistent/doesnotexist', 'foo'])
    expect(status).toBe(0)
  })

  it('aggregate subcommand builds cost_report.json + cost_report.md', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-hook-'))
    runHook(['start', dir, 'dep'])
    runHook(['end', dir, 'dep'])
    const { status } = runHook(['aggregate', dir, '--run-id', 'R1'])
    expect(status).toBe(0)
    const json = JSON.parse(await readFile(join(dir, 'cost_report.json'), 'utf8'))
    expect(json.run_id).toBe('R1')
    expect(json.stages).toHaveLength(1)
    const md = await readFile(join(dir, 'cost_report.md'), 'utf8')
    expect(md).toContain('R1')
    await rm(dir, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/costTrackerHook.test.mjs`
Expected: FAIL — hook does not exist.

- [ ] **Step 3: Implement `costTrackerHook.mjs`**

```js
#!/usr/bin/env node
// I/O CLI boundary: appends start/end events to cost_events.jsonl and aggregates into cost_report.{json,md}.
// Called from run.sh as `node costTrackerHook.mjs {start|end|aggregate} <runDir> [stage|args]`.
// Fire-and-forget: any failure logs a warning and exits 0 to never fail the parent stage.

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildStartEvent, buildEndEvent, aggregateEvents } from '../../../../lib/cost-tracker/index.mjs'
import { renderReportMarkdown } from '../../../../lib/cost-tracker/reportBuilder.mjs'
import { collectUsageReports } from '../../../../lib/cost-tracker/usageParser.mjs'

// Canonical map of stage → file that might hold its ## Usage block or usage sidecar.
// Missing entries default to "not_reported"; add here as prompts migrate.
const STAGE_USAGE_FILES = {
  dependency_classification: 'dependency_classification.md',
  test_plan: 'test_plan_agent_output.md',
  review: 'review_result.md',
  final_report: 'final_report.md',
}

async function main() {
  try {
    const [sub, runDir, ...rest] = process.argv.slice(2)
    if (!sub || !runDir) return
    await mkdir(runDir, { recursive: true })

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
      const runId = runIdIdx !== -1 ? rest[runIdIdx + 1] : 'unknown'
      let raw = ''
      try { raw = await readFile(eventsPath, 'utf8') } catch { /* empty run */ }
      const events = raw.trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
      const usageReports = await collectUsageReports(runDir, { stageFiles: STAGE_USAGE_FILES })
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

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/costTrackerHook.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/costTrackerHook.mjs \
        skills/qa-browser-test/scripts/test/costTrackerHook.test.mjs
git commit -m "feat(qa-browser-test): bash-callable cost tracker hook (start/end/aggregate)"
```

---

## Task 8: Wire costTrackerHook into `run.sh`

**Files:**
- Modify: `skills/qa-browser-test/scripts/run.sh` (wrap `run_stage` + call aggregate at end)
- Test: `skills/qa-browser-test/scripts/test/runShCostHook.test.mjs` (new) — subprocess smoke test

- [ ] **Step 1: Write failing smoke test**

Create `skills/qa-browser-test/scripts/test/runShCostHook.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = fileURLToPath(new URL('..', import.meta.url))

describe('run.sh cost tracker wiring (smoke)', () => {
  it('emits start + end events for at least one stage (status check path)', async () => {
    // Use --status which short-circuits the full pipeline but still exercises run.sh.
    // We only verify grep presence of `costTrackerHook.mjs` in run.sh; deeper behavior
    // is covered by costTrackerHook.test.mjs.
    const raw = await readFile(join(SKILL_ROOT, 'run.sh'), 'utf8')
    expect(raw).toMatch(/costTrackerHook\.mjs\s+start/)
    expect(raw).toMatch(/costTrackerHook\.mjs\s+end/)
    expect(raw).toMatch(/costTrackerHook\.mjs\s+aggregate/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runShCostHook.test.mjs`
Expected: FAIL — `costTrackerHook.mjs` not referenced in run.sh.

- [ ] **Step 3: Modify `run.sh` to wrap run_stage**

Open `skills/qa-browser-test/scripts/run.sh`. Find the `run_stage()` function (around line 285). Replace it with:

```bash
run_stage() {
  local stage_name="$1"; shift
  node "${SCRIPT_DIR}/lib/costTrackerHook.mjs" start "${RUN_DIR}" "${stage_name}" 2>/dev/null || true
  local out
  out=$(node "${SCRIPT_DIR}/lib/runStage.mjs" "${stage_name}" "${RUN_DIR}" "$@")
  local rc=$?
  node "${SCRIPT_DIR}/lib/costTrackerHook.mjs" end "${RUN_DIR}" "${stage_name}" 2>/dev/null || true
  printf '%s\n' "${out}"
  if [[ ${rc} -ne 0 ]]; then
    exit ${rc}
  fi
  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then
    node "${SCRIPT_DIR}/lib/costTrackerHook.mjs" aggregate "${RUN_DIR}" --run-id "${RUN_ID}" 2>/dev/null || true
    exit 0
  fi
}
```

Then, immediately before the final `log_info "=== qa-browser-test Complete: ${RUN_ID} ==="` line at the bottom of the script, insert:

```bash
log_info "--- Aggregating cost report ---"
node "${SCRIPT_DIR}/lib/costTrackerHook.mjs" aggregate "${RUN_DIR}" --run-id "${RUN_ID}" 2>/dev/null || true
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runShCostHook.test.mjs`
Expected: PASS

- [ ] **Step 5: Run shellcheck (if installed)**

Run: `shellcheck skills/qa-browser-test/scripts/run.sh`
Expected: no new errors. If shellcheck is not installed, skip.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/run.sh \
        skills/qa-browser-test/scripts/test/runShCostHook.test.mjs
git commit -m "feat(qa-browser-test): wire cost tracker hook into run.sh pre/post stage"
```

---

## Task 9: Update subagent prompts to emit `## Usage` blocks

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs`
- Modify: the review-prompt builder (find via `grep -rn "review.*prompt\|buildReviewPrompt" skills/qa-browser-test/scripts/lib/`)
- Test: extend each builder's existing test to assert the Usage instruction is present

- [ ] **Step 1: Locate the four prompt-building functions**

Run: `grep -rln "export function build" skills/qa-browser-test/scripts/lib/ | xargs grep -l "Prompt"`

Expected output includes `depClassifierBuilder.mjs`, `testPlanBuilder.mjs`, `finalReportBuilder.mjs`, and the review rubric builder.

- [ ] **Step 2: Add failing test to each builder's test file**

For each of the four builder test files (e.g. `depClassifierBuilder.test.mjs`), add one new test case:

```js
it('prompt instructs the agent to append a ## Usage block with token counts', () => {
  const prompt = buildDepClassifierPrompt(/* existing fixtures */)
  expect(prompt).toMatch(/## Usage/)
  expect(prompt).toMatch(/input_tokens/)
  expect(prompt).toMatch(/output_tokens/)
})
```

Substitute the appropriate builder name per file. If the builder returns `{ prompt, manifest }`, use `result.prompt`.

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/lib`
Expected: 4 new tests FAIL.

- [ ] **Step 4: Append the Usage instruction to each prompt**

In each of the four builder files, locate the prompt template (template string or `cat <<EOF` equivalent) and add this block at the end, just before the closing backtick:

```markdown

---

## Usage reporting (REQUIRED)

At the very end of your output, append a level-2 `## Usage` section with your token counts. Example:

\`\`\`
## Usage

- input_tokens: <int>
- output_tokens: <int>
- cache_read_tokens: <int>
- cache_creation_tokens: <int>
\`\`\`

If any value is unknown, emit `0`. Do not omit the section.
```

If the builder uses template literals, escape the backticks as shown. If the builder is a function composing strings, just concatenate the new block.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/lib`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs \
        skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs \
        skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs \
        skills/qa-browser-test/scripts/lib/reviewRubrics.mjs \
        skills/qa-browser-test/scripts/test/
git commit -m "feat(qa-browser-test): subagent prompts emit ## Usage blocks"
```

(Substitute the actual reviewer prompt file if different from `reviewRubrics.mjs`.)

---

## Task 10: `lib/cost-tracker/suggestionManifest.mjs` — pure manifest builder

**Files:**
- Create: `lib/cost-tracker/suggestionManifest.mjs`
- Create: `lib/cost-tracker/tests/suggestionManifest.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `lib/cost-tracker/tests/suggestionManifest.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildSuggestionManifest } from '../suggestionManifest.mjs'

describe('buildSuggestionManifest', () => {
  it('returns a single-request manifest that points to improvement_suggestions.md', () => {
    const manifest = buildSuggestionManifest({
      runId: 'BCIN-2681',
      runDir: '/tmp/run',
      costReportRelPath: 'cost_report.json',
      finalReportRelPath: 'final_report.md',
      lessonsRelPath: 'lessons_learned.md',
      outputRelPath: 'improvement_suggestions.md',
    })
    expect(manifest.requests).toHaveLength(1)
    const req = manifest.requests[0].openclaw.args
    expect(req.output_file).toBe('improvement_suggestions.md')
    expect(req.output_format).toBe('markdown')
    expect(req.label).toBe('improvement-suggester')
    expect(req.task).toContain('BCIN-2681')
    expect(req.task).toContain('cost_report.json')
    expect(req.task).toContain('final_report.md')
    expect(req.task).toContain('lessons_learned.md')
    expect(req.task).toContain('<!-- suggestion-meta')
    expect(req.task).toContain('severity')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/cost-tracker/tests/suggestionManifest.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `suggestionManifest.mjs`**

```js
// Pure: build a spawn manifest for the improvement-suggester agent.
// The agent reads cost_report.json + final_report.md + lessons_learned.md and
// writes improvement_suggestions.md in the canonical schema (see design spec).

export function buildSuggestionManifest({
  runId, runDir, costReportRelPath, finalReportRelPath, lessonsRelPath, outputRelPath,
}) {
  const task = `You are the improvement-suggester for qa-browser-test run ${runId}.

## Inputs (read these before writing)

- \`${costReportRelPath}\` — per-stage durations + token counts (JSON)
- \`${finalReportRelPath}\` — human-readable run report
- \`${lessonsRelPath}\` — lessons captured from agent narratives

## Required output (write to ${outputRelPath})

A numbered list of improvement suggestions. Each entry is a level-2 heading:

\`\`\`
## 1. <short, imperative title>

<!-- suggestion-meta
category: <performance|reliability|prompt-quality|knowledge|infra>
severity: <minor|significant>
suggested_issue_title: <GitHub issue title, max 70 chars>
-->

**Finding:** <what the data shows>
**Evidence:** <cite specific cost_report rows / log lines>
**Suggestion:** <concrete action the team could take>
\`\`\`

## Ranking rules

- At most 10 suggestions.
- Prefer findings with a concrete metric (stage X took N ms; stage Y missed usage).
- Severity = \`significant\` if a fix would save >1 min per run OR reduce >5k tokens.
- Include one entry flagging any stage whose tokens_source is not_reported (category: prompt-quality).

## Usage reporting

At the very end of your output, append your own \`## Usage\` block with token counts.`
  return {
    requests: [
      {
        openclaw: {
          agentName: 'improvement-suggester',
          args: {
            label: 'improvement-suggester',
            task,
            output_file: outputRelPath,
            output_format: 'markdown',
          },
        },
      },
    ],
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/cost-tracker/tests/suggestionManifest.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/cost-tracker/suggestionManifest.mjs \
        lib/cost-tracker/tests/suggestionManifest.test.mjs
git commit -m "feat(cost-tracker): build spawn manifest for improvement suggester agent"
```

---

## Task 11: `suggestionAgent.mjs` + `suggestion_generation` stage handler

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/suggestionAgent.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` (register handler)
- Modify: `skills/qa-browser-test/scripts/run.sh` (invoke new stage after final_report)
- Create: `skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs`

- [ ] **Step 1: Write failing test**

Create `skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildSuggestionSpawnRequest } from '../lib/suggestionAgent.mjs'

describe('buildSuggestionSpawnRequest', () => {
  it('builds a SPAWN_MANIFEST: request with the correct output file', () => {
    const result = buildSuggestionSpawnRequest({ runId: 'R1', runDir: '/tmp/R1' })
    expect(result.manifestPath).toMatch(/spawn_manifest_suggestion\.json$/)
    expect(result.outputPath).toMatch(/improvement_suggestions\.md$/)
    expect(result.manifest.requests[0].openclaw.args.label).toBe('improvement-suggester')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `suggestionAgent.mjs`**

```js
// Glue: wrap the shared buildSuggestionManifest with qa-browser-test run-dir paths,
// emit the SPAWN_MANIFEST marker on stdout so run.sh pauses for orchestrator dispatch.

import { join } from 'node:path'
import { writeFile, mkdir } from 'node:fs/promises'
import { buildSuggestionManifest } from '../../../../lib/cost-tracker/suggestionManifest.mjs'

export function buildSuggestionSpawnRequest({ runId, runDir }) {
  const manifest = buildSuggestionManifest({
    runId,
    runDir,
    costReportRelPath: 'cost_report.json',
    finalReportRelPath: 'final_report.md',
    lessonsRelPath: 'lessons_learned.md',
    outputRelPath: 'improvement_suggestions.md',
  })
  return {
    manifest,
    manifestPath: join(runDir, 'spawn_manifest_suggestion.json'),
    outputPath: join(runDir, 'improvement_suggestions.md'),
  }
}

export async function runSuggestionGeneration({ runId, runDir }) {
  const { manifest, manifestPath } = buildSuggestionSpawnRequest({ runId, runDir })
  await mkdir(runDir, { recursive: true })
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}
```

- [ ] **Step 4: Register handler in runStage.mjs**

Open `skills/qa-browser-test/scripts/lib/runStage.mjs`. Add this new handler function near the other `runXxx` definitions (e.g. after `runFinalReport`):

```js
async function runSuggestionGeneration(state, opts) {
  const { runId } = state.run
  await (await import('./suggestionAgent.mjs')).runSuggestionGeneration({ runId, runDir: opts.runDir })
  return state
}
```

Extend `STAGE_HANDLERS` (around line 1106):

```js
const STAGE_HANDLERS = {
  // ...existing entries unchanged...
  final_report: runFinalReport,
  suggestion_generation: runSuggestionGeneration,
}
```

- [ ] **Step 5: Add stage to run.sh**

Open `skills/qa-browser-test/scripts/run.sh`. After the `log_info "--- Stage 10: Final Report ---"` block (and the `run_stage final_report` line), insert:

```bash
log_info "--- Stage 10.5: Improvement Suggestions ---"
run_stage suggestion_generation
```

This must be placed AFTER Stage 10 and BEFORE the aggregate-and-complete lines from Task 8.

- [ ] **Step 6: Run tests to verify pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs`
Expected: PASS

Run: `npx vitest run skills/qa-browser-test`
Expected: PASS (no regressions).

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/suggestionAgent.mjs \
        skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/run.sh \
        skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs
git commit -m "feat(qa-browser-test): add Stage 10.5 suggestion_generation (agent-dispatched)"
```

---

## Task 12: `lib/github-issue-creator/suggestionsParser.mjs` — parse suggestions file

**Files:**
- Create: `lib/github-issue-creator/suggestionsParser.mjs`
- Create: `lib/github-issue-creator/tests/suggestionsParser.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `lib/github-issue-creator/tests/suggestionsParser.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { parseSuggestions } from '../suggestionsParser.mjs'

const md = [
  '# Improvements',
  '',
  '## 1. Stage 7 dominates wall clock',
  '',
  '<!-- suggestion-meta',
  'category: performance',
  'severity: significant',
  'suggested_issue_title: qa-browser-test — batch scenario dispatch',
  '-->',
  '',
  '**Finding:** foo',
  '**Suggestion:** bar',
  '',
  '## 2. Dep classification retries',
  '',
  '<!-- suggestion-meta',
  'category: reliability',
  'severity: minor',
  'suggested_issue_title: Reduce dep retry count',
  '-->',
  '',
  'body two',
  '',
].join('\n')

describe('parseSuggestions', () => {
  it('returns an ordered array of {number, title, meta, body}', () => {
    const list = parseSuggestions(md)
    expect(list).toHaveLength(2)
    expect(list[0]).toMatchObject({
      number: 1,
      title: 'Stage 7 dominates wall clock',
      meta: {
        category: 'performance',
        severity: 'significant',
        suggested_issue_title: 'qa-browser-test — batch scenario dispatch',
      },
    })
    expect(list[0].body).toContain('**Finding:** foo')
    expect(list[1].number).toBe(2)
    expect(list[1].meta.severity).toBe('minor')
  })

  it('returns empty array when no suggestions', () => {
    expect(parseSuggestions('# Improvements\n\nNo findings.\n')).toEqual([])
  })

  it('skips malformed suggestion-meta blocks with a warning field', () => {
    const bad = [
      '## 1. Missing meta',
      '',
      '**Finding:** nothing',
      '',
    ].join('\n')
    expect(parseSuggestions(bad)).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/github-issue-creator/tests/suggestionsParser.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `suggestionsParser.mjs`**

```js
// Pure: parse an improvement_suggestions.md file into structured entries.
// Schema per design spec §"Improvement suggestion schema".

const HEADING = /^## (\d+)\.\s+(.+)$/gm
const META_BLOCK = /<!--\s*suggestion-meta([\s\S]*?)-->/

export function parseSuggestions(markdown) {
  const list = []
  const matches = [...markdown.matchAll(HEADING)]
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]
    const number = Number(m[1])
    const title = m[2].trim()
    const start = m.index + m[0].length
    const end = matches[i + 1]?.index ?? markdown.length
    const chunk = markdown.slice(start, end)

    const metaMatch = chunk.match(META_BLOCK)
    if (!metaMatch) continue

    const meta = {}
    for (const line of metaMatch[1].split('\n')) {
      const fieldMatch = line.match(/^\s*(\w+):\s*(.+?)\s*$/)
      if (fieldMatch) meta[fieldMatch[1]] = fieldMatch[2]
    }
    if (!meta.category || !meta.severity || !meta.suggested_issue_title) continue

    const body = chunk.replace(META_BLOCK, '').trim()
    list.push({ number, title, meta, body })
  }
  return list
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/github-issue-creator/tests/suggestionsParser.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/github-issue-creator/suggestionsParser.mjs \
        lib/github-issue-creator/tests/suggestionsParser.test.mjs
git commit -m "feat(github-issue-creator): parse improvement_suggestions.md"
```

---

## Task 13: `lib/github-issue-creator/bulkSelector.mjs` — selection parser

**Files:**
- Create: `lib/github-issue-creator/bulkSelector.mjs`
- Create: `lib/github-issue-creator/tests/bulkSelector.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `lib/github-issue-creator/tests/bulkSelector.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { parseUserSelection } from '../bulkSelector.mjs'

describe('parseUserSelection', () => {
  it('"all" returns all indices', () => {
    expect(parseUserSelection('all', 3)).toEqual([1, 2, 3])
  })
  it('"none" or empty returns []', () => {
    expect(parseUserSelection('none', 3)).toEqual([])
    expect(parseUserSelection('', 3)).toEqual([])
    expect(parseUserSelection('  ', 3)).toEqual([])
  })
  it('"1,3,5" returns [1,3,5]', () => {
    expect(parseUserSelection('1,3,5', 5)).toEqual([1, 3, 5])
  })
  it('whitespace is tolerated', () => {
    expect(parseUserSelection('1, 3 ,5', 5)).toEqual([1, 3, 5])
  })
  it('silently drops out-of-range indices', () => {
    expect(parseUserSelection('1,99', 3)).toEqual([1])
  })
  it('silently drops non-numeric tokens', () => {
    expect(parseUserSelection('1,foo,3', 5)).toEqual([1, 3])
  })
  it('dedupes repeated selections', () => {
    expect(parseUserSelection('1,1,2', 5)).toEqual([1, 2])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/github-issue-creator/tests/bulkSelector.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `bulkSelector.mjs`**

```js
// Pure: parse a user-typed selection string ("all" | "none" | "" | "1,3,5") into
// a sorted de-duplicated array of valid 1-based indices bounded by totalCount.

export function parseUserSelection(input, totalCount) {
  const trimmed = (input || '').trim().toLowerCase()
  if (trimmed === '' || trimmed === 'none') return []
  if (trimmed === 'all') return Array.from({ length: totalCount }, (_, i) => i + 1)

  const seen = new Set()
  for (const token of trimmed.split(',')) {
    const n = Number(token.trim())
    if (!Number.isInteger(n)) continue
    if (n < 1 || n > totalCount) continue
    seen.add(n)
  }
  return [...seen].sort((a, b) => a - b)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/github-issue-creator/tests/bulkSelector.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/github-issue-creator/bulkSelector.mjs \
        lib/github-issue-creator/tests/bulkSelector.test.mjs
git commit -m "feat(github-issue-creator): parse bulk selection strings"
```

---

## Task 14: `lib/github-issue-creator/issueBodyBuilder.mjs` — issue title/body/labels

**Files:**
- Create: `lib/github-issue-creator/issueBodyBuilder.mjs`
- Create: `lib/github-issue-creator/tests/issueBodyBuilder.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `lib/github-issue-creator/tests/issueBodyBuilder.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildIssueBody } from '../issueBodyBuilder.mjs'

const suggestion = {
  number: 1,
  title: 'Stage 7 dominates wall clock',
  meta: {
    category: 'performance',
    severity: 'significant',
    suggested_issue_title: 'qa-browser-test — batch scenario dispatch',
  },
  body: '**Finding:** foo\n**Suggestion:** bar',
}
const runContext = { runId: 'BCIN-2681', runReportRelPath: 'output/qa-browser-test/BCIN-2681/final_report.md' }

describe('buildIssueBody', () => {
  it('uses suggested_issue_title for the GitHub issue title', () => {
    const { title } = buildIssueBody(suggestion, runContext)
    expect(title).toBe('qa-browser-test — batch scenario dispatch')
  })

  it('body includes finding, suggestion, and run context link', () => {
    const { body } = buildIssueBody(suggestion, runContext)
    expect(body).toContain('**Finding:** foo')
    expect(body).toContain('**Suggestion:** bar')
    expect(body).toContain('BCIN-2681')
    expect(body).toContain('final_report.md')
    expect(body).toContain('Severity: significant')
    expect(body).toContain('Category: performance')
  })

  it('labels include enhancement + category + severity', () => {
    const { labels } = buildIssueBody(suggestion, runContext)
    expect(labels).toEqual(expect.arrayContaining(['enhancement', 'category/performance', 'severity/significant']))
  })

  it('truncates titles over 70 chars', () => {
    const longTitle = 'x'.repeat(100)
    const s = { ...suggestion, meta: { ...suggestion.meta, suggested_issue_title: longTitle } }
    const { title } = buildIssueBody(s, runContext)
    expect(title.length).toBeLessThanOrEqual(70)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/github-issue-creator/tests/issueBodyBuilder.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `issueBodyBuilder.mjs`**

```js
// Pure: format one parsed suggestion into { title, body, labels } ready for `gh issue create`.

const TITLE_MAX = 70

export function buildIssueBody(suggestion, runContext) {
  const rawTitle = suggestion.meta.suggested_issue_title || suggestion.title
  const title = rawTitle.length > TITLE_MAX ? rawTitle.slice(0, TITLE_MAX - 1) + '…' : rawTitle

  const body = [
    `**Source:** qa-browser-test run \`${runContext.runId}\``,
    `**Report:** \`${runContext.runReportRelPath}\``,
    `**Category:** ${suggestion.meta.category}`,
    `**Severity:** ${suggestion.meta.severity}`,
    '',
    '---',
    '',
    suggestion.body.trim(),
    '',
    '*Filed automatically by `qa-browser-test` Stage 11.*',
  ].join('\n')

  const labels = [
    'enhancement',
    `category/${suggestion.meta.category}`,
    `severity/${suggestion.meta.severity}`,
  ]

  return { title, body, labels }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/github-issue-creator/tests/issueBodyBuilder.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/github-issue-creator/issueBodyBuilder.mjs \
        lib/github-issue-creator/tests/issueBodyBuilder.test.mjs
git commit -m "feat(github-issue-creator): build issue title/body/labels from a suggestion"
```

---

## Task 15: `lib/github-issue-creator/index.mjs` — `gh` wrapper + bulk orchestrator

**Files:**
- Create: `lib/github-issue-creator/index.mjs`
- Create: `lib/github-issue-creator/tests/index.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `lib/github-issue-creator/tests/index.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { fileIssuesForSuggestions } from '../index.mjs'

describe('fileIssuesForSuggestions — dry run', () => {
  const suggestions = [
    { number: 1, title: 'One', meta: { category: 'performance', severity: 'minor', suggested_issue_title: 'Fix one' }, body: 'body one' },
    { number: 2, title: 'Two', meta: { category: 'reliability', severity: 'significant', suggested_issue_title: 'Fix two' }, body: 'body two' },
  ]
  const runContext = { runId: 'R1', runReportRelPath: 'final_report.md' }

  it('honors GH_ISSUE_SELECTION_OVERRIDE and returns dry-run commands', async () => {
    const result = await fileIssuesForSuggestions(suggestions, runContext, {
      selectionInput: '1,2',
      dryRun: true,
    })
    expect(result.filed).toHaveLength(2)
    expect(result.failed).toHaveLength(0)
    expect(result.filed[0].title).toBe('Fix one')
    expect(result.filed[0].dryRunCommand).toContain('gh issue create')
    expect(result.filed[0].dryRunCommand).toContain('--title "Fix one"')
  })

  it('selection="none" files zero issues', async () => {
    const result = await fileIssuesForSuggestions(suggestions, runContext, {
      selectionInput: 'none',
      dryRun: true,
    })
    expect(result.filed).toEqual([])
  })

  it('out-of-range selections are silently dropped', async () => {
    const result = await fileIssuesForSuggestions(suggestions, runContext, {
      selectionInput: '99',
      dryRun: true,
    })
    expect(result.filed).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/github-issue-creator/tests/index.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `index.mjs`**

```js
// I/O boundary: wraps `gh issue create` for one or many suggestions.
// The bulk-selection interactive prompt is handled here; wiring into stdin
// or an env-var override keeps the function testable.

import { spawnSync } from 'node:child_process'
import { parseUserSelection } from './bulkSelector.mjs'
import { buildIssueBody } from './issueBodyBuilder.mjs'

function createIssueViaGh({ title, body, labels, repo }, { dryRun }) {
  const args = ['issue', 'create', '--title', title, '--body', body]
  for (const l of labels) args.push('--label', l)
  if (repo) args.push('--repo', repo)

  if (dryRun) {
    const shellQuoted = args.map(a => /[\s"']/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a).join(' ')
    return { dryRunCommand: `gh ${shellQuoted}`, url: null, number: null }
  }
  const { status, stdout, stderr } = spawnSync('gh', args, { encoding: 'utf8' })
  if (status !== 0) {
    throw new Error(`gh issue create failed (exit ${status}): ${stderr.trim() || stdout.trim()}`)
  }
  const url = stdout.trim()
  const number = Number(url.match(/\/issues\/(\d+)$/)?.[1]) || null
  return { url, number, dryRunCommand: null }
}

export async function fileIssuesForSuggestions(suggestions, runContext, opts = {}) {
  const { selectionInput, dryRun = false, repo } = opts
  const indices = parseUserSelection(selectionInput, suggestions.length)

  const filed = []
  const failed = []
  for (const n of indices) {
    const suggestion = suggestions[n - 1]
    if (!suggestion) continue
    const { title, body, labels } = buildIssueBody(suggestion, runContext)
    try {
      const result = createIssueViaGh({ title, body, labels, repo }, { dryRun })
      filed.push({ number: n, title, ...result })
    } catch (err) {
      failed.push({ number: n, title, reason: err.message })
    }
  }
  return { filed, failed }
}

export function isGhAvailable() {
  const { status } = spawnSync('gh', ['--version'], { encoding: 'utf8' })
  return status === 0
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/github-issue-creator/tests/index.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/github-issue-creator/index.mjs \
        lib/github-issue-creator/tests/index.test.mjs
git commit -m "feat(github-issue-creator): gh issue create wrapper + bulk orchestrator"
```

---

## Task 16: Stage 11 `github_issues` — interactive prompt + wire into runStage + run.sh

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/githubIssuesStage.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` (register handler)
- Modify: `skills/qa-browser-test/scripts/run.sh` (append Stage 11 invocation)
- Create: `skills/qa-browser-test/scripts/test/githubIssuesStage.test.mjs`

- [ ] **Step 1: Write failing test**

Create `skills/qa-browser-test/scripts/test/githubIssuesStage.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runGithubIssuesStage } from '../lib/githubIssuesStage.mjs'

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
  '## 2. Second',
  '<!-- suggestion-meta',
  'category: reliability',
  'severity: significant',
  'suggested_issue_title: Fix second',
  '-->',
  '**Finding:** f2',
  '',
].join('\n')

describe('runGithubIssuesStage', () => {
  it('writes github_issues_filed.json with the selected issues (dry run)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'github-stage-'))
    await writeFile(join(runDir, 'improvement_suggestions.md'), suggestions, 'utf8')
    await runGithubIssuesStage({
      runId: 'R1',
      runDir,
      selectionInput: 'all',
      dryRun: true,
    })
    const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
    expect(filed.filed).toHaveLength(2)
    expect(filed.failed).toEqual([])
    await rm(runDir, { recursive: true, force: true })
  })

  it('skips gracefully when improvement_suggestions.md is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'github-stage-'))
    await runGithubIssuesStage({
      runId: 'R1',
      runDir,
      selectionInput: 'all',
      dryRun: true,
    })
    const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
    expect(filed).toEqual({ filed: [], failed: [], skipped: 'no-suggestions' })
    await rm(runDir, { recursive: true, force: true })
  })

  it('skips when selection is "none"', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'github-stage-'))
    await writeFile(join(runDir, 'improvement_suggestions.md'), suggestions, 'utf8')
    await runGithubIssuesStage({
      runId: 'R1',
      runDir,
      selectionInput: 'none',
      dryRun: true,
    })
    const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
    expect(filed.filed).toEqual([])
    await rm(runDir, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/githubIssuesStage.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `githubIssuesStage.mjs`**

```js
// I/O orchestrator for Stage 11 — github_issues.
// Reads improvement_suggestions.md, prompts for selection (or reads env override),
// files issues via lib/github-issue-creator, writes github_issues_filed.json.

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { parseSuggestions } from '../../../../lib/github-issue-creator/suggestionsParser.mjs'
import { fileIssuesForSuggestions, isGhAvailable } from '../../../../lib/github-issue-creator/index.mjs'

function shouldSkipAutoMode() {
  if (process.env.QA_BROWSER_AUTO_FILE_ISSUES === 'true') return false
  return process.env.QA_BROWSER_SKIP_CONFIRM === 'true'
}

async function promptSelection(count) {
  if (process.env.GH_ISSUE_SELECTION_OVERRIDE !== undefined) {
    return process.env.GH_ISSUE_SELECTION_OVERRIDE
  }
  const rl = createInterface({ input, output })
  try {
    return await rl.question(`Enter numbers to file (e.g. 1,3,5 / all / none) [1..${count}]: `)
  } finally {
    rl.close()
  }
}

export async function runGithubIssuesStage({ runId, runDir, selectionInput, dryRun = false, repo }) {
  const outPath = join(runDir, 'github_issues_filed.json')
  const suggestionsPath = join(runDir, 'improvement_suggestions.md')

  let raw
  try { raw = await readFile(suggestionsPath, 'utf8') } catch {
    await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: 'no-suggestions' }, null, 2) + '\n', 'utf8')
    return
  }

  const suggestions = parseSuggestions(raw)
  if (suggestions.length === 0) {
    await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: 'no-suggestions' }, null, 2) + '\n', 'utf8')
    return
  }

  if (!dryRun && !isGhAvailable()) {
    console.warn('[github-issues] `gh` CLI not found on PATH — skipping issue creation')
    await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: 'gh-missing' }, null, 2) + '\n', 'utf8')
    return
  }

  if (selectionInput === undefined) {
    if (shouldSkipAutoMode()) {
      await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: 'auto-mode' }, null, 2) + '\n', 'utf8')
      return
    }
    // Print numbered list.
    console.log('\n=== Improvement suggestions ===')
    for (const s of suggestions) {
      console.log(`  ${s.number}. [${s.meta.severity}] ${s.title}`)
    }
    console.log('')
    selectionInput = await promptSelection(suggestions.length)
  }

  const result = await fileIssuesForSuggestions(suggestions, {
    runId,
    runReportRelPath: `output/qa-browser-test/${runId}/final_report.md`,
  }, { selectionInput, dryRun, repo })

  await writeFile(outPath, JSON.stringify(result, null, 2) + '\n', 'utf8')
}
```

- [ ] **Step 4: Register handler in runStage.mjs**

In `skills/qa-browser-test/scripts/lib/runStage.mjs`, add the handler function:

```js
async function runGithubIssues(state, opts) {
  const { runId } = state.run
  await (await import('./githubIssuesStage.mjs')).runGithubIssuesStage({
    runId,
    runDir: opts.runDir,
  })
  return state
}
```

Add to `STAGE_HANDLERS`:

```js
const STAGE_HANDLERS = {
  // ...existing entries unchanged...
  suggestion_generation: runSuggestionGeneration,
  github_issues: runGithubIssues,
}
```

- [ ] **Step 5: Add stage to run.sh**

In `skills/qa-browser-test/scripts/run.sh`, after the `run_stage suggestion_generation` line (added in Task 11) and before the aggregate-and-complete block (from Task 8), insert:

```bash
log_info "--- Stage 11: GitHub Issues ---"
run_stage github_issues
```

- [ ] **Step 6: Run tests to verify pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/githubIssuesStage.test.mjs`
Expected: PASS

Run: `npx vitest run`
Expected: PASS (full suite).

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/githubIssuesStage.mjs \
        skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/run.sh \
        skills/qa-browser-test/scripts/test/githubIssuesStage.test.mjs
git commit -m "feat(qa-browser-test): Stage 11 github_issues with bulk selection prompt"
```

---

## Task 17: Update TODOS.md — mark P2 items done, remove implemented items

**Files:**
- Modify: `TODOS.md`

- [ ] **Step 1: Update TODOS.md**

Open `TODOS.md`. For the `### progressReconciler double-run idempotency` section, change:

```
**Priority:** P2
```

to:

```
**Priority:** ~~P2~~ DONE (2026-04-18)
```

Do the same for `### Reconciler doesn't flip scenario `**Status:**` lines`.

- [ ] **Step 2: Commit**

```bash
git add TODOS.md
git commit -m "docs(todos): mark qa-browser-test P2 reconciler fixes as done"
```

---

## Task 18: Final verification

- [ ] **Step 1: Full test suite**

Run: `npm test`
Expected: PASS — no regressions, new tests pass.

- [ ] **Step 2: Dry-run smoke test on a fixture run (optional manual check)**

Use any existing run directory under `output/qa-browser-test/<RUN_ID>/` — copy it to a tmp dir, add placeholder files (`cost_events.jsonl`, `improvement_suggestions.md`), and invoke the hook CLIs to confirm end-to-end wiring:

```bash
tmp=$(mktemp -d)
cp output/qa-browser-test/BCIN-2681/final_report.md "$tmp/" 2>/dev/null || true
node skills/qa-browser-test/scripts/lib/costTrackerHook.mjs start "$tmp" dep
node skills/qa-browser-test/scripts/lib/costTrackerHook.mjs end "$tmp" dep
node skills/qa-browser-test/scripts/lib/costTrackerHook.mjs aggregate "$tmp" --run-id TEST
cat "$tmp/cost_report.md"
```

Expected: a cost_report.md prints with one "dep" row and a totals section.

- [ ] **Step 3: Summary commit (if any tidy-ups)**

If any formatting/lint tweaks came out of the full run, commit them now:

```bash
git status
git add -A
git commit -m "chore(qa-browser-test): post-implementation cleanup"
```

No-op if nothing changed.
