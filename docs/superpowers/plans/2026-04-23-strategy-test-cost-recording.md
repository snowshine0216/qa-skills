# strategy-test Cost Recording Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a shared `strategy-test-cost` helper that records manual browser-run timing, optionally reads one run-level usage artifact, and writes `cost_report.json` / `cost_report.md` without adding runtime code under `skills/strategy-test/`.

**Architecture:** Extend the shared cost-tracker first so it can parse strict run-level usage and report exact run totals without pretending stage-level token attribution. Then add a small `lib/strategy-test/` helper plus a `bin/strategy-test-cost` CLI that owns stage index lifecycle, atomic writes with `.bak` recovery, and operator-facing exit semantics. Finish by updating `skills/strategy-test/` documentation so the knowledge skill stays docs-first while pointing operators at the shared helper.

**Tech Stack:** Node.js ESM, Vitest, native `fs/promises`, shared `lib/cost-tracker/*`, Markdown docs under `skills/strategy-test/`.

**Spec:** [docs/superpowers/specs/2026-04-23-strategy-test-cost-recording-design.md](docs/superpowers/specs/2026-04-23-strategy-test-cost-recording-design.md)

---

## Notes for the executor

- **All file paths are relative to the worktree root**: `/Users/xuyin/Documents/Repository/qa-skills.worktrees/copilot-enhance-strategy-test-cost-recording/`.
- **TDD is mandatory here.** Every executable change starts with a failing Vitest or subprocess test before implementation.
- **Do not create `skills/strategy-test/scripts/**` files.** The accepted design moved the helper to `bin/` + `lib/`; the knowledge skill remains documentation-only.
- **Targeted loop command:** `npm run test:vitest -- <file-path>`. Use this during each task. Final repo gate is `npm test`.
- **Run-level token scope is the key product constraint.** `run_usage` can populate report totals, but stage rows must stay `tokens_source: 'not_reported'` unless a future spec explicitly brings back per-stage token capture.
- **`stage_index.json` is a machine registry, not a token map.** It owns `run_id`, canonical `stage_key`, registration order, and future extensibility.
- **The root `.gitignore` has a `skills/*/scripts/**` footgun.** This plan deliberately avoids that tree. If you accidentally introduce files there anyway, stage them with `git add -f`.
- **Commit cadence:** one commit per task. Suggested messages are provided below; use them unless the diff naturally needs a more specific summary.

---

## File structure

Final tree after this plan:

```text
bin/
├── strategy-test-cost
└── strategy-test-cost.test.mjs

lib/
├── cost-tracker/
│   ├── index.mjs
│   ├── reportBuilder.mjs
│   ├── tests/
│   │   ├── index.test.mjs
│   │   ├── reportBuilder.test.mjs
│   │   └── usageParser.test.mjs
│   └── usageParser.mjs
└── strategy-test/
    ├── costRecordingCli.mjs
    ├── stageIndex.mjs
    └── tests/
        └── stageIndex.test.mjs

skills/strategy-test/
├── SKILL.md
└── interaction-skills/
    └── cost-recording.md
```

File responsibilities:

- `lib/cost-tracker/usageParser.mjs` — extend the existing parser path with strict candidate handling for `run_usage.json` then `run_usage.md`; no new parser family.
- `lib/cost-tracker/index.mjs` — add optional top-level `run_usage` support while keeping stage timing aggregation authoritative.
- `lib/cost-tracker/reportBuilder.mjs` — render explicit “run-level only” wording so markdown output cannot be misread as per-stage token attribution.
- `lib/strategy-test/stageIndex.mjs` — pure validation, normalization, collision handling, and idempotent stage registration.
- `lib/strategy-test/costRecordingCli.mjs` — all filesystem I/O for the helper: bootstrap, atomic stage index writes, JSONL event append, aggregate flow.
- `bin/strategy-test-cost` — thin executable wrapper around `runStrategyTestCostCli`.
- `bin/strategy-test-cost.test.mjs` — subprocess coverage for operator behavior and recovery semantics.
- `skills/strategy-test/SKILL.md` and `skills/strategy-test/interaction-skills/cost-recording.md` — operator-facing documentation only.

---

## Task 1: Strict run-level usage parsing in `lib/cost-tracker/usageParser.mjs`

**Files:**
- Modify: `lib/cost-tracker/tests/usageParser.test.mjs`
- Modify: `lib/cost-tracker/usageParser.mjs`

- [ ] **Step 1: Add failing strict-candidate tests**

Append this block to the end of `lib/cost-tracker/tests/usageParser.test.mjs`:

```js
describe('collectUsageReportsWithFallback — strict candidate mode', () => {
  it('prefers run_usage.json over run_usage.md when both exist', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-strict-'))
    try {
      await writeFile(join(runDir, 'run_usage.json'), JSON.stringify({
        input_tokens: 7,
        output_tokens: 3,
        cache_read_tokens: 1,
        cache_creation_tokens: 0,
      }), 'utf8')
      await writeFile(join(runDir, 'run_usage.md'),
        '## Usage\n\n- input_tokens: 99\n- output_tokens: 1\n',
        'utf8')

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          __run__: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 },
        },
        allowAgentUsageBlocks: false,
      })

      expect(reports).toEqual([{
        stage: '__run__',
        attempt: 1,
        tokens: { input: 7, output: 3, cache_read: 1, cache_creation: 0 },
        source: 'usage.json',
      }])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('stops on a malformed preferred candidate and emits one warning', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-strict-'))
    try {
      const warnings = []

      await writeFile(join(runDir, 'run_usage.json'), '{"input_tokens":', 'utf8')
      await writeFile(join(runDir, 'run_usage.md'),
        '## Usage\n\n- input_tokens: 9\n- output_tokens: 4\n',
        'utf8')

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          __run__: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 },
        },
        allowAgentUsageBlocks: false,
        onWarning: (message) => warnings.push(message),
      })

      expect(reports).toEqual([])
      expect(warnings).toEqual([
        '[cost-tracker] malformed usage artifact: run_usage.json',
      ])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('ignores <usage> blocks when strict mode disables agent usage parsing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-strict-'))
    try {
      await writeFile(join(runDir, 'run_usage.md'),
        '<usage>total_tokens: 1500 tool_uses: 2 duration_ms: 1000</usage>',
        'utf8')

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          __run__: { candidates: ['run_usage.md'], attempt: 1 },
        },
        allowAgentUsageBlocks: false,
      })

      expect(reports).toEqual([])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run the parser tests to verify failure**

Run:

```bash
npm run test:vitest -- lib/cost-tracker/tests/usageParser.test.mjs
```

Expected: FAIL. The new strict-candidate tests should fail because `collectUsageReportsWithFallback()` does not yet understand `candidates`, does not support `allowAgentUsageBlocks: false`, and cannot emit warnings.

- [ ] **Step 3: Implement strict candidate handling**

In `lib/cost-tracker/usageParser.mjs`, keep `parseUsageBlock`, `parseUsageSidecar`, and `collectUsageReports()` as they are. Replace the current `collectUsageReportsWithFallback()` section with the following helpers and export:

```js
function normalizeStageFileEntry(entry) {
  if (typeof entry === 'string') {
    return { candidates: [entry], attempt: 1, strictCandidates: false }
  }

  if (Array.isArray(entry?.candidates)) {
    return {
      candidates: entry.candidates,
      attempt: Number(entry.attempt || 1),
      strictCandidates: true,
    }
  }

  return {
    candidates: [entry.path],
    attempt: Number(entry.attempt || 1),
    strictCandidates: false,
  }
}

function parseUsageCandidate(relPath, raw, { allowAgentUsageBlocks = true, estimator }) {
  if (extname(relPath) === '.json') {
    const tokens = parseUsageSidecar(raw)
    return tokens ? { tokens, source: 'usage.json' } : null
  }

  const parsed = parseUsageBlock(raw)
  if (parsed) return { tokens: parsed, source: 'block' }

  if (allowAgentUsageBlocks !== false) {
    const agentParsed = parseAgentUsageBlock(raw)
    if (agentParsed) return { tokens: agentParsed, source: 'agent_usage' }
  }

  if (typeof estimator === 'function') {
    return { tokens: estimator(raw, { role: 'output' }), source: 'estimated' }
  }

  return null
}

export async function collectUsageReportsWithFallback(runDir, {
  stageFiles,
  estimator,
  allowAgentUsageBlocks = true,
  onWarning = () => {},
}) {
  const reports = []

  for (const [stage, entry] of Object.entries(stageFiles)) {
    const normalized = normalizeStageFileEntry(entry)

    for (const relPath of normalized.candidates) {
      const abs = join(runDir, relPath)
      let raw

      try {
        raw = await readFile(abs, 'utf8')
      } catch {
        continue
      }

      const parsed = parseUsageCandidate(relPath, raw, {
        allowAgentUsageBlocks,
        estimator,
      })

      if (parsed) {
        reports.push({ stage, attempt: normalized.attempt, ...parsed })
      } else if (normalized.strictCandidates) {
        onWarning(`[cost-tracker] malformed usage artifact: ${relPath}`)
      }

      break
    }
  }

  return reports
}
```

- [ ] **Step 4: Run the parser tests to verify success**

Run:

```bash
npm run test:vitest -- lib/cost-tracker/tests/usageParser.test.mjs
```

Expected: PASS. Vitest shows the new `strict candidate mode` tests green and `0 failed` in this file.

- [ ] **Step 5: Commit**

```bash
git add lib/cost-tracker/tests/usageParser.test.mjs lib/cost-tracker/usageParser.mjs
git commit -m "feat(cost-tracker): add strict run usage parsing"
```

Expected: `git log -1 --stat` shows exactly the parser test file and parser implementation file in the commit.

---

## Task 2: Run-level totals in `aggregateEvents()` and markdown rendering

**Files:**
- Modify: `lib/cost-tracker/tests/index.test.mjs`
- Modify: `lib/cost-tracker/tests/reportBuilder.test.mjs`
- Modify: `lib/cost-tracker/index.mjs`
- Modify: `lib/cost-tracker/reportBuilder.mjs`

- [ ] **Step 1: Add failing run-level totals tests**

Add this test to `lib/cost-tracker/tests/index.test.mjs` inside `describe('cost-tracker aggregateEvents', ...)`:

```js
  it('uses run_usage totals without turning stage rows into covered stages', () => {
    const runUsage = {
      source: 'usage.json',
      tokens: { input: 333, output: 111, cache_read: 0, cache_creation: 0 },
    }

    const report = aggregateEvents({
      runId: 'RUN-1',
      events,
      usageReports: [],
      runUsage,
    })

    expect(report.run_usage).toEqual(runUsage)
    expect(report.stages.map((stage) => stage.tokens_source)).toEqual([
      'not_reported',
      'not_reported',
    ])
    expect(report.totals).toMatchObject({
      input_tokens: 333,
      output_tokens: 111,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
      total_tokens: 444,
      tokens_covered_stages: 0,
      tokens_missing_stages: 2,
    })
  })
```

Add this constant + test to `lib/cost-tracker/tests/reportBuilder.test.mjs`:

```js
const runScopedReport = {
  ...report,
  run_usage: {
    source: 'usage.json',
    tokens: { input: 333, output: 111, cache_read: 0, cache_creation: 0 },
  },
  stages: report.stages.map((stage) => ({
    ...stage,
    tokens: { input: 0, output: 0, cache_read: 0, cache_creation: 0 },
    tokens_source: 'not_reported',
  })),
  totals: {
    ...report.totals,
    input_tokens: 333,
    output_tokens: 111,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    total_tokens: 444,
    tokens_covered_stages: 0,
    tokens_missing_stages: 2,
  },
}

it('prints run-level token scope when report.run_usage is present', () => {
  const md = renderReportMarkdown(runScopedReport)
  expect(md).toContain('Run-level token source: usage.json')
  expect(md).toContain('Token scope: run-level only')
  expect(md).toMatch(/Token coverage.*0\s*\/\s*2/)
})
```

- [ ] **Step 2: Run the shared cost-tracker tests to verify failure**

Run:

```bash
npm run test:vitest -- lib/cost-tracker/tests/index.test.mjs lib/cost-tracker/tests/reportBuilder.test.mjs
```

Expected: FAIL. `aggregateEvents()` does not yet accept `runUsage`, and `renderReportMarkdown()` does not yet render explicit run-level token wording.

- [ ] **Step 3: Implement run-level totals support**

Replace `aggregateEvents()` in `lib/cost-tracker/index.mjs` with this complete version and add the two helpers immediately above it:

```js
function emptyTokens() {
  return { input: 0, output: 0, cache_read: 0, cache_creation: 0 }
}

function mergeTotalsFromRunUsage(tokenTotals, runUsage, effectiveTotal) {
  if (!runUsage) return tokenTotals

  const tokens = runUsage.tokens || emptyTokens()

  return {
    ...tokenTotals,
    input_tokens: tokens.input || 0,
    output_tokens: tokens.output || 0,
    cache_read_tokens: tokens.cache_read || 0,
    cache_creation_tokens: tokens.cache_creation || 0,
    total_tokens: effectiveTotal(tokens),
  }
}

export function aggregateEvents({ runId, events = [], usageReports = [], runUsage = null }) {
  const byKey = new Map()
  for (const e of events) {
    const k = keyOf(e.stage, e.attempt || 1)
    const existing = byKey.get(k) || { stage: e.stage, attempt: e.attempt || 1 }
    if (e.kind === 'start') {
      const earlier = !existing.started_at || e.timestamp < existing.started_at
      byKey.set(k, earlier ? { ...existing, started_at: e.timestamp } : existing)
    } else if (e.kind === 'end') {
      const earlier = !existing.ended_at || e.timestamp < existing.ended_at
      byKey.set(k, earlier ? { ...existing, ended_at: e.timestamp } : existing)
    } else {
      byKey.set(k, existing)
    }
  }

  const usageByKey = new Map(
    usageReports.map((usage) => [keyOf(usage.stage, usage.attempt || 1), usage]),
  )

  for (const [k, usage] of usageByKey) {
    if (!byKey.has(k)) byKey.set(k, { stage: usage.stage, attempt: usage.attempt || 1 })
  }

  const stages = [...byKey.values()]
    .sort((a, b) => {
      if (!a.started_at && !b.started_at) return 0
      if (!a.started_at) return 1
      if (!b.started_at) return -1
      return a.started_at.localeCompare(b.started_at)
    })
    .map((stage) => {
      const duration_ms = stage.started_at && stage.ended_at
        ? new Date(stage.ended_at).getTime() - new Date(stage.started_at).getTime()
        : 0
      const usage = usageByKey.get(keyOf(stage.stage, stage.attempt))
      return {
        stage: stage.stage,
        attempt: stage.attempt,
        started_at: stage.started_at || null,
        ended_at: stage.ended_at || null,
        duration_ms,
        tokens: usage?.tokens || emptyTokens(),
        tokens_source: usage?.source || 'not_reported',
      }
    })

  function effectiveTotal(tokens) {
    if (typeof tokens.total_tokens === 'number') return tokens.total_tokens
    return (tokens.input || 0) + (tokens.output || 0) + (tokens.cache_read || 0) + (tokens.cache_creation || 0)
  }

  const baseTotals = {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    total_tokens: 0,
    tokens_covered_stages: 0,
    tokens_missing_stages: 0,
  }

  const tokenTotals = stages.reduce((acc, stage) => ({
    ...acc,
    input_tokens: acc.input_tokens + (stage.tokens.input || 0),
    output_tokens: acc.output_tokens + (stage.tokens.output || 0),
    cache_read_tokens: acc.cache_read_tokens + (stage.tokens.cache_read || 0),
    cache_creation_tokens: acc.cache_creation_tokens + (stage.tokens.cache_creation || 0),
    total_tokens: acc.total_tokens + effectiveTotal(stage.tokens),
    tokens_covered_stages: acc.tokens_covered_stages + (stage.tokens_source === 'not_reported' ? 0 : 1),
    tokens_missing_stages: acc.tokens_missing_stages + (stage.tokens_source === 'not_reported' ? 1 : 0),
  }), baseTotals)

  const totals = mergeTotalsFromRunUsage(tokenTotals, runUsage, effectiveTotal)

  const started_at = stages[0]?.started_at || null
  const ended_at = stages.reduce(
    (max, stage) => (stage.ended_at && (!max || stage.ended_at > max) ? stage.ended_at : max),
    null,
  )
  const duration_ms = started_at && ended_at
    ? new Date(ended_at).getTime() - new Date(started_at).getTime()
    : 0

  return {
    run_id: runId,
    started_at,
    ended_at,
    duration_ms,
    stages,
    run_usage: runUsage,
    totals: { ...totals, duration_ms },
  }
}
```

Replace `renderReportMarkdown()` in `lib/cost-tracker/reportBuilder.mjs` with this complete version:

```js
export function renderReportMarkdown(report) {
  const runUsageLines = report.run_usage
    ? [
        `- Run-level token source: ${report.run_usage.source}`,
        '- Token scope: run-level only (exact totals for the full run; per-stage attribution not recorded)',
        '',
      ]
    : [
        '- Run-level token source: not reported',
        '',
      ]

  const lines = [
    `# Cost Report — ${report.run_id}`,
    '',
    `- Started: ${report.started_at || 'n/a'}`,
    `- Ended: ${report.ended_at || 'n/a'}`,
    `- Total duration: ${formatDuration(report.duration_ms)}`,
    `- Token coverage: ${report.totals.tokens_covered_stages} / ${report.totals.tokens_covered_stages + report.totals.tokens_missing_stages} stages`,
    ...runUsageLines,
    '## Per-stage breakdown',
    '',
    '| Stage | Attempt | Duration | Total tokens | Input | Output | Cache read | Cache creation | Source |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...report.stages.map((stage) => {
      const tokens = stage.tokens
      const total = typeof tokens.total_tokens === 'number'
        ? tokens.total_tokens
        : (tokens.input || 0) + (tokens.output || 0) + (tokens.cache_read || 0) + (tokens.cache_creation || 0)
      return `| ${stage.stage} | ${stage.attempt} | ${formatDuration(stage.duration_ms)} | ${total} | ${tokens.input ?? '-'} | ${tokens.output ?? '-'} | ${tokens.cache_read ?? '-'} | ${tokens.cache_creation ?? '-'} | ${stage.tokens_source} |`
    }),
    '',
    '## Totals',
    '',
    `- Total tokens: ${report.totals.total_tokens}`,
    `- Total input tokens: ${report.totals.input_tokens}`,
    `- Total output tokens: ${report.totals.output_tokens}`,
    `- Total cache-read tokens: ${report.totals.cache_read_tokens}`,
    `- Total cache-creation tokens: ${report.totals.cache_creation_tokens}`,
    '',
  ]

  return lines.join('\n')
}
```

- [ ] **Step 4: Run the shared cost-tracker tests to verify success**

Run:

```bash
npm run test:vitest -- lib/cost-tracker/tests/index.test.mjs lib/cost-tracker/tests/reportBuilder.test.mjs
```

Expected: PASS. The new `run_usage` aggregate test and markdown wording test are green, with `0 failed` across both files.

- [ ] **Step 5: Commit**

```bash
git add lib/cost-tracker/tests/index.test.mjs lib/cost-tracker/tests/reportBuilder.test.mjs lib/cost-tracker/index.mjs lib/cost-tracker/reportBuilder.mjs
git commit -m "feat(cost-tracker): support run-level usage totals"
```

Expected: `git log -1 --stat` shows the four shared cost-tracker files in this commit.

---

## Task 3: Pure stage index helpers in `lib/strategy-test/stageIndex.mjs`

**Files:**
- Create: `lib/strategy-test/tests/stageIndex.test.mjs`
- Create: `lib/strategy-test/stageIndex.mjs`

- [ ] **Step 1: Write the failing stage index tests**

Create `lib/strategy-test/tests/stageIndex.test.mjs` with this content:

```js
import { describe, it, expect } from 'vitest'
import {
  createStageIndex,
  normalizeStageKey,
  registerStage,
  validateAttempt,
  validateStageName,
} from '../stageIndex.mjs'

describe('stageIndex', () => {
  it('trims surrounding whitespace from stage names', () => {
    expect(validateStageName('  Execute Scenario 1  ')).toBe('Execute Scenario 1')
  })

  it('rejects blank stage names after trim', () => {
    expect(() => validateStageName('   ')).toThrow('Stage name must not be empty')
  })

  it('rejects stage names with control characters', () => {
    expect(() => validateStageName('Bad\nStage')).toThrow('Stage name must not contain control characters')
  })

  it('rejects stage names longer than 120 characters', () => {
    expect(() => validateStageName('x'.repeat(121))).toThrow('Stage name must be 120 characters or fewer')
  })

  it('normalizes stage keys with whitespace collapse and slash replacement', () => {
    expect(normalizeStageKey(' Report / Export ')).toBe('report-~-export')
  })

  it('rejects non-positive attempts', () => {
    expect(() => validateAttempt(0)).toThrow('Attempt must be a positive integer')
  })

  it('adds a deterministic hash suffix when a second stage collides', () => {
    const index = createStageIndex({ runId: 'demo' })
    const first = registerStage(index, {
      stage: 'Alpha Stage',
      attempt: 1,
      registeredAt: '2026-04-23T04:00:00.000Z',
    })
    const second = registerStage(first.index, {
      stage: 'Alpha   Stage',
      attempt: 1,
      registeredAt: '2026-04-23T04:01:00.000Z',
    })

    expect(first.entry.stage_key).toBe('alpha-stage')
    expect(second.entry.stage_key).toBe('alpha-stage--06b51ece')
  })

  it('reuses the existing entry for the same stage and attempt', () => {
    const index = createStageIndex({ runId: 'demo' })
    const first = registerStage(index, {
      stage: 'Execute Scenario 1',
      attempt: 1,
      registeredAt: '2026-04-23T04:00:00.000Z',
    })
    const second = registerStage(first.index, {
      stage: 'Execute Scenario 1',
      attempt: 1,
      registeredAt: '2026-04-23T04:02:00.000Z',
    })

    expect(second.index.stages).toHaveLength(1)
    expect(second.entry.registered_at).toBe('2026-04-23T04:00:00.000Z')
  })
})
```

- [ ] **Step 2: Run the new unit test to verify failure**

Run:

```bash
npm run test:vitest -- lib/strategy-test/tests/stageIndex.test.mjs
```

Expected: FAIL with a module-not-found error because `lib/strategy-test/stageIndex.mjs` does not exist yet.

- [ ] **Step 3: Implement the pure stage index module**

Create `lib/strategy-test/stageIndex.mjs` with this content:

```js
import { createHash } from 'node:crypto'

const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/
const MAX_STAGE_NAME_LENGTH = 120

function hashStage(stage) {
  return createHash('sha1').update(stage, 'utf8').digest('hex').slice(0, 8)
}

export function validateStageName(stage) {
  const trimmed = String(stage ?? '').trim()

  if (!trimmed) {
    throw new Error('Stage name must not be empty')
  }

  if (CONTROL_CHAR_RE.test(trimmed)) {
    throw new Error('Stage name must not contain control characters')
  }

  if (trimmed.length > MAX_STAGE_NAME_LENGTH) {
    throw new Error('Stage name must be 120 characters or fewer')
  }

  return trimmed
}

export function validateAttempt(attempt) {
  const numeric = Number(attempt)

  if (!Number.isInteger(numeric) || numeric < 1) {
    throw new Error('Attempt must be a positive integer')
  }

  return numeric
}

export function normalizeStageKey(stage) {
  return validateStageName(stage)
    .toLowerCase()
    .replace(/\//g, '~')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/[^a-z0-9_~-]/g, '')
    .replace(/^-|-$/g, '') || 'stage'
}

export function createStageIndex({ runId }) {
  return { run_id: runId, stages: [] }
}

export function registerStage(index, { stage, attempt = 1, registeredAt }) {
  const cleanStage = validateStageName(stage)
  const cleanAttempt = validateAttempt(attempt)

  const existing = index.stages.find((entry) => (
    entry.stage === cleanStage && entry.attempt === cleanAttempt
  ))
  if (existing) return { index, entry: existing }

  const baseKey = normalizeStageKey(cleanStage)
  const hasCollision = index.stages.some((entry) => entry.stage_key === baseKey)
  const stageKey = hasCollision ? `${baseKey}--${hashStage(cleanStage)}` : baseKey

  const entry = {
    stage: cleanStage,
    attempt: cleanAttempt,
    stage_key: stageKey,
    registered_at: registeredAt,
  }

  return {
    index: { ...index, stages: [...index.stages, entry] },
    entry,
  }
}
```

- [ ] **Step 4: Run the stage index test to verify success**

Run:

```bash
npm run test:vitest -- lib/strategy-test/tests/stageIndex.test.mjs
```

Expected: PASS. Vitest shows all `stageIndex` cases green and `0 failed`.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/tests/stageIndex.test.mjs lib/strategy-test/stageIndex.mjs
git commit -m "feat(strategy-test): add stage index helpers"
```

Expected: `git log -1 --stat` shows the new stage index module and its unit test.

---

## Task 4: Happy-path CLI and executable wrapper

**Files:**
- Create: `bin/strategy-test-cost.test.mjs`
- Create: `lib/strategy-test/costRecordingCli.mjs`
- Create: `bin/strategy-test-cost`

- [ ] **Step 1: Write the failing subprocess test for the documented flow**

Create `bin/strategy-test-cost.test.mjs` with this initial content:

```js
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT = resolve(__dirname, 'strategy-test-cost')
const tempRoots = []

function runCli(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    env: { ...process.env },
  })
}

afterEach(() => {
  for (const dir of tempRoots.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('strategy-test-cost CLI', () => {
  it('creates reports for init -> start -> run_usage.json -> end -> aggregate', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'smoke')

    expect(runCli(['init', runDir, '--run-id', 'smoke']).status).toBe(0)
    expect(existsSync(join(runDir, 'stage_index.json'))).toBe(true)
    expect(existsSync(join(runDir, 'stage_index.json.bak'))).toBe(true)

    expect(runCli(['start', runDir, 'Execute Scenario 1']).status).toBe(0)

    writeFileSync(join(runDir, 'run_usage.json'), JSON.stringify({
      input_tokens: 12,
      output_tokens: 3,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
    }), 'utf8')

    expect(runCli(['end', runDir, 'Execute Scenario 1']).status).toBe(0)
    expect(runCli(['aggregate', runDir, '--run-id', 'smoke']).status).toBe(0)

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.run_id).toBe('smoke')
    expect(report.run_usage.source).toBe('usage.json')
    expect(report.totals.total_tokens).toBe(15)
    expect(report.stages[0]).toMatchObject({ stage: 'Execute Scenario 1', attempt: 1 })
    expect(readFileSync(join(runDir, 'cost_report.md'), 'utf8')).toContain('Token scope: run-level only')
  })

  it('bootstraps the run directory when start is called before init', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'bootstrap')

    expect(runCli(['start', runDir, 'Attach Chrome']).status).toBe(0)
    expect(existsSync(join(runDir, 'stage_index.json'))).toBe(true)
    expect(runCli(['end', runDir, 'Attach Chrome']).status).toBe(0)
    expect(runCli(['aggregate', runDir, '--run-id', 'bootstrap']).status).toBe(0)
  })
})
```

- [ ] **Step 2: Run the subprocess test to verify failure**

Run:

```bash
npm run test:vitest -- bin/strategy-test-cost.test.mjs
```

Expected: FAIL because neither `bin/strategy-test-cost` nor `lib/strategy-test/costRecordingCli.mjs` exists yet.

- [ ] **Step 3: Implement the CLI library and executable**

Create `lib/strategy-test/costRecordingCli.mjs` with this content:

```js
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { aggregateEvents, buildEndEvent, buildStartEvent } from '../cost-tracker/index.mjs'
import { renderReportMarkdown } from '../cost-tracker/reportBuilder.mjs'
import { collectUsageReportsWithFallback } from '../cost-tracker/usageParser.mjs'
import { createStageIndex, registerStage, validateAttempt, validateStageName } from './stageIndex.mjs'

const INDEX_FILE = 'stage_index.json'
const BACKUP_FILE = 'stage_index.json.bak'
const EVENTS_FILE = 'cost_events.jsonl'

function usageText() {
  return [
    'Usage:',
    '  strategy-test-cost init <runDir> [--run-id <id>]',
    '  strategy-test-cost start <runDir> <stage> [--attempt N]',
    '  strategy-test-cost end <runDir> <stage> [--attempt N]',
    '  strategy-test-cost aggregate <runDir> [--run-id <id>]',
  ].join('\n')
}

function readFlag(args, name) {
  const index = args.indexOf(name)
  return index === -1 ? undefined : args[index + 1]
}

async function readJson(absPath) {
  return JSON.parse(await readFile(absPath, 'utf8'))
}

async function writeJsonAtomic(absPath, value) {
  const tempPath = `${absPath}.tmp`
  const text = JSON.stringify(value, null, 2) + '\n'
  await writeFile(tempPath, text, 'utf8')
  await rename(tempPath, absPath)
}

async function writeStageIndex(runDir, index) {
  await writeJsonAtomic(join(runDir, INDEX_FILE), index)
  await writeJsonAtomic(join(runDir, BACKUP_FILE), index)
}

async function loadStageIndex(runDir) {
  return await readJson(join(runDir, INDEX_FILE))
}

async function ensureStageIndex(runDir, runId) {
  try {
    return await loadStageIndex(runDir)
  } catch {
    const index = createStageIndex({ runId })
    await writeStageIndex(runDir, index)
    return index
  }
}

async function appendEvent(runDir, event) {
  await appendFile(join(runDir, EVENTS_FILE), `${JSON.stringify(event)}\n`, 'utf8')
}

function parseEvents(raw, registrationEvents = []) {
  const parsed = raw
    .trim()
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => {
      try { return [JSON.parse(line)] } catch { return [] }
    })

  return [...registrationEvents, ...parsed]
}

async function collectRunUsage(runDir) {
  const reports = await collectUsageReportsWithFallback(runDir, {
    stageFiles: {
      __run__: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 },
    },
    allowAgentUsageBlocks: false,
  })

  return reports[0] || null
}

export async function runStrategyTestCostCli(argv, {
  stdout = process.stdout,
  stderr = process.stderr,
  now = () => new Date().toISOString(),
} = {}) {
  const [subcommand, runDir, stage, ...rest] = argv

  if (!subcommand || !runDir) {
    stderr.write(`${usageText()}\n`)
    return 1
  }

  const explicitRunId = readFlag([stage, ...rest].filter(Boolean), '--run-id')
  const runId = explicitRunId || basename(runDir)

  if (subcommand === 'init') {
    await mkdir(runDir, { recursive: true })
    await writeStageIndex(runDir, createStageIndex({ runId }))
    stdout.write(`[strategy-test-cost] initialized ${runDir}\n`)
    return 0
  }

  if (subcommand === 'start' || subcommand === 'end') {
    validateStageName(stage)
    const attempt = validateAttempt(readFlag(rest, '--attempt') || 1)

    await mkdir(runDir, { recursive: true })

    const index = await ensureStageIndex(runDir, runId)
    const { index: nextIndex } = registerStage(index, {
      stage,
      attempt,
      registeredAt: now(),
    })
    await writeStageIndex(runDir, nextIndex)

    const event = subcommand === 'start'
      ? buildStartEvent({ stage, attempt, timestamp: now() })
      : buildEndEvent({ stage, attempt, timestamp: now() })

    await appendEvent(runDir, event)
    return 0
  }

  if (subcommand === 'aggregate') {
    let index = null
    try { index = await loadStageIndex(runDir) } catch { index = null }

    let raw = ''
    try { raw = await readFile(join(runDir, EVENTS_FILE), 'utf8') } catch {}

    const registrationEvents = (index?.stages || []).map((entry) => ({
      kind: 'register',
      stage: entry.stage,
      attempt: entry.attempt,
      timestamp: entry.registered_at,
    }))

    const events = parseEvents(raw, registrationEvents)
    const reportRunId = explicitRunId || index?.run_id || basename(runDir)
    const runUsage = await collectRunUsage(runDir)
    const report = aggregateEvents({
      runId: reportRunId,
      events,
      usageReports: [],
      runUsage,
    })

    await writeFile(join(runDir, 'cost_report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
    await writeFile(join(runDir, 'cost_report.md'), renderReportMarkdown(report), 'utf8')
    return 0
  }

  stderr.write(`${usageText()}\n`)
  return 1
}
```

Create `bin/strategy-test-cost` with this content:

```js
#!/usr/bin/env node
import { runStrategyTestCostCli } from '../lib/strategy-test/costRecordingCli.mjs'

runStrategyTestCostCli(process.argv.slice(2))
  .then((code) => {
    process.exit(code)
  })
  .catch((error) => {
    console.error(`strategy-test-cost: ${error.message}`)
    process.exit(1)
  })
```

- [ ] **Step 4: Run the subprocess test to verify success**

Run:

```bash
npm run test:vitest -- bin/strategy-test-cost.test.mjs
```

Expected: PASS. Both CLI smoke tests are green and `0 failed`.

- [ ] **Step 5: Commit**

```bash
git add bin/strategy-test-cost.test.mjs lib/strategy-test/costRecordingCli.mjs bin/strategy-test-cost
git commit -m "feat(strategy-test): add cost recording cli"
```

Expected: `git log -1 --stat` shows the new CLI executable, CLI subprocess test, and CLI library file.

---

## Task 5: Aggregate recovery semantics and stable machine behavior

**Files:**
- Modify: `bin/strategy-test-cost.test.mjs`
- Modify: `lib/strategy-test/costRecordingCli.mjs`

- [ ] **Step 1: Add failing recovery and aggregate-behavior tests**

Extend `bin/strategy-test-cost.test.mjs` with these cases inside the existing `describe('strategy-test-cost CLI', ...)` block:

```js
  it('derives rows from events when stage_index.json is missing during aggregate', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'events-only')
    rmSync(runDir, { recursive: true, force: true })

    expect(runCli(['start', runDir, 'Event Only Stage']).status).toBe(0)
    expect(runCli(['end', runDir, 'Event Only Stage']).status).toBe(0)
    rmSync(join(runDir, 'stage_index.json'), { force: true })
    rmSync(join(runDir, 'stage_index.json.bak'), { force: true })

    const result = runCli(['aggregate', runDir, '--run-id', 'events-only'])
    expect(result.status).toBe(0)

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.stages).toMatchObject([
      { stage: 'Event Only Stage', attempt: 1, duration_ms: expect.any(Number) },
    ])
  })

  it('recovers aggregate from stage_index.json.bak', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'recover')

    expect(runCli(['init', runDir, '--run-id', 'recover']).status).toBe(0)
    expect(runCli(['start', runDir, 'Recover Stage']).status).toBe(0)
    writeFileSync(join(runDir, 'stage_index.json'), '{broken json', 'utf8')

    const result = runCli(['aggregate', runDir, '--run-id', 'recover'])
    expect(result.status).toBe(0)
    expect(result.stderr).toContain('recovered stage_index.json from .bak')

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.stages[0]).toMatchObject({ stage: 'Recover Stage', attempt: 1 })
  })

  it('skips corrupt cost_events.jsonl lines during aggregate', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'corrupt-events')

    expect(runCli(['start', runDir, 'Corrupt Events']).status).toBe(0)
    expect(runCli(['end', runDir, 'Corrupt Events']).status).toBe(0)
    writeFileSync(join(runDir, 'cost_events.jsonl'), [
      JSON.stringify({ kind: 'start', stage: 'Corrupt Events', attempt: 1, timestamp: '2026-04-23T04:00:00.000Z' }),
      'not-json',
      JSON.stringify({ kind: 'end', stage: 'Corrupt Events', attempt: 1, timestamp: '2026-04-23T04:00:05.000Z' }),
      '',
    ].join('\n'), 'utf8')

    const result = runCli(['aggregate', runDir, '--run-id', 'corrupt-events'])
    expect(result.status).toBe(0)
    expect(result.stderr).toContain('skipping corrupt events line 2')
  })

  it('warns when aggregate --run-id overrides the stored run_id', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'override')

    expect(runCli(['init', runDir, '--run-id', 'from-init']).status).toBe(0)
    const result = runCli(['aggregate', runDir, '--run-id', 'from-flag'])

    expect(result.status).toBe(0)
    expect(result.stderr).toContain('overrides stored run_id')

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    const index = JSON.parse(readFileSync(join(runDir, 'stage_index.json'), 'utf8'))

    expect(report.run_id).toBe('from-flag')
    expect(index.run_id).toBe('from-init')
  })

  it('keeps the first duplicate stage_index entry during aggregate', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'duplicates')

    expect(runCli(['init', runDir, '--run-id', 'duplicates']).status).toBe(0)
    writeFileSync(join(runDir, 'stage_index.json'), JSON.stringify({
      run_id: 'duplicates',
      stages: [
        { stage: 'Duplicate Stage', attempt: 1, stage_key: 'duplicate-stage', registered_at: '2026-04-23T04:00:00.000Z' },
        { stage: 'Duplicate Stage', attempt: 1, stage_key: 'duplicate-stage--badbad00', registered_at: '2026-04-23T04:01:00.000Z' },
      ],
    }, null, 2), 'utf8')

    const result = runCli(['aggregate', runDir, '--run-id', 'duplicates'])
    expect(result.status).toBe(0)
    expect(result.stderr).toContain('duplicate stage_index entry ignored')

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.stages).toHaveLength(1)
  })
```

- [ ] **Step 2: Run the CLI subprocess test to verify failure**

Run:

```bash
npm run test:vitest -- bin/strategy-test-cost.test.mjs
```

Expected: FAIL. The current CLI does not recover from `.bak`, does not warn on corrupt JSONL lines, does not warn on run-id override, and does not dedupe corrupted `stage_index.json` content.

- [ ] **Step 3: Implement recovery, warnings, and dedupe behavior**

In `lib/strategy-test/costRecordingCli.mjs`, make the following changes:

1. Add `stat` to the filesystem import.
2. Replace `loadStageIndex()`, `parseEvents()`, and aggregate-time index handling with the code below.

```js
import { appendFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'

async function pathExists(absPath) {
  try {
    await stat(absPath)
    return true
  } catch {
    return false
  }
}

async function loadStageIndex(runDir, { recoverFromBackup = false, stderr = process.stderr } = {}) {
  const primaryPath = join(runDir, INDEX_FILE)
  const backupPath = join(runDir, BACKUP_FILE)

  try {
    return await readJson(primaryPath)
  } catch (error) {
    if (!recoverFromBackup) throw error

    if (!await pathExists(backupPath)) {
      throw error
    }

    const recovered = await readJson(backupPath)
    stderr.write('[strategy-test-cost] recovered stage_index.json from .bak\n')
    return recovered
  }
}

async function loadStageIndexForAggregate(runDir, stderr) {
  try {
    return await loadStageIndex(runDir, { recoverFromBackup: true, stderr })
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    stderr.write(`[strategy-test-cost] warning: ignoring unreadable stage_index.json (${error.message})\n`)
    return null
  }
}

function dedupeStageEntries(index, stderr) {
  if (!index) return null

  const seen = new Set()
  const stages = []

  for (const entry of index.stages || []) {
    const key = `${entry.stage}::${entry.attempt}`
    if (seen.has(key)) {
      stderr.write(`[strategy-test-cost] warning: duplicate stage_index entry ignored for ${entry.stage}#${entry.attempt}\n`)
      continue
    }
    seen.add(key)
    stages.push(entry)
  }

  return { ...index, stages }
}

function parseEvents(raw, registrationEvents = [], stderr = process.stderr) {
  const parsed = raw
    .trim()
    .split('\n')
    .filter(Boolean)
    .flatMap((line, index) => {
      try {
        return [JSON.parse(line)]
      } catch {
        stderr.write(`[strategy-test-cost] skipping corrupt events line ${index + 1}\n`)
        return []
      }
    })

  return [...registrationEvents, ...parsed]
}
```

Then update the aggregate branch to use those helpers:

```js
  if (subcommand === 'aggregate') {
    const index = dedupeStageEntries(await loadStageIndexForAggregate(runDir, stderr), stderr)

    let raw = ''
    try { raw = await readFile(join(runDir, EVENTS_FILE), 'utf8') } catch {}

    if (explicitRunId && index?.run_id && explicitRunId !== index.run_id) {
      stderr.write(`[strategy-test-cost] warning: aggregate --run-id (${explicitRunId}) overrides stored run_id (${index.run_id})\n`)
    }

    const registrationEvents = (index?.stages || []).map((entry) => ({
      kind: 'register',
      stage: entry.stage,
      attempt: entry.attempt,
      timestamp: entry.registered_at,
    }))

    const events = parseEvents(raw, registrationEvents, stderr)
    const reportRunId = explicitRunId || index?.run_id || basename(runDir)
    const runUsage = await collectRunUsage(runDir)
    const report = aggregateEvents({
      runId: reportRunId,
      events,
      usageReports: [],
      runUsage,
    })

    await writeFile(join(runDir, 'cost_report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
    await writeFile(join(runDir, 'cost_report.md'), renderReportMarkdown(report), 'utf8')
    return 0
  }
```

- [ ] **Step 4: Run the CLI subprocess test to verify success**

Run:

```bash
npm run test:vitest -- bin/strategy-test-cost.test.mjs
```

Expected: PASS. The new recovery and warning tests are green and `0 failed`.

- [ ] **Step 5: Commit**

```bash
git add bin/strategy-test-cost.test.mjs lib/strategy-test/costRecordingCli.mjs
git commit -m "fix(strategy-test): harden aggregate recovery semantics"
```

Expected: `git log -1 --stat` shows only the CLI test file and CLI implementation file.

---

## Task 6: Invalid-input exits and malformed optional usage artifacts

**Files:**
- Modify: `bin/strategy-test-cost.test.mjs`
- Modify: `lib/strategy-test/costRecordingCli.mjs`

- [ ] **Step 1: Add failing exit-semantics and malformed-usage tests**

Append these cases to `bin/strategy-test-cost.test.mjs`:

```js
  it('returns exit code 1 for an invalid stage name', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'bad-stage')
    const result = runCli(['start', runDir, 'Bad\nStage'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Stage name must not contain control characters')
  })

  it('returns exit code 1 for a non-positive attempt', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'bad-attempt')
    const result = runCli(['start', runDir, 'Valid Stage', '--attempt', '0'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Attempt must be a positive integer')
  })

  it('returns exit code 1 when aggregate is pointed at a missing run directory', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'missing')
    const result = runCli(['aggregate', runDir, '--run-id', 'missing'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('run directory does not exist')
  })

  it('keeps run_usage null when run_usage.json is malformed even if run_usage.md is valid', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'strategy-test-cost-'))
    tempRoots.push(tempRoot)

    const runDir = join(tempRoot, 'output', 'strategy-test', 'runs', 'bad-usage')

    expect(runCli(['start', runDir, 'Usage Stage']).status).toBe(0)
    expect(runCli(['end', runDir, 'Usage Stage']).status).toBe(0)

    writeFileSync(join(runDir, 'run_usage.json'), '{"input_tokens":', 'utf8')
    writeFileSync(join(runDir, 'run_usage.md'),
      '## Usage\n\n- input_tokens: 90\n- output_tokens: 10\n',
      'utf8')

    const result = runCli(['aggregate', runDir, '--run-id', 'bad-usage'])
    expect(result.status).toBe(0)
    expect(result.stderr).toContain('malformed usage artifact: run_usage.json')

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.run_usage).toBeNull()
    expect(report.totals.total_tokens).toBe(0)
  })
```

- [ ] **Step 2: Run the CLI subprocess test to verify failure**

Run:

```bash
npm run test:vitest -- bin/strategy-test-cost.test.mjs
```

Expected: FAIL. The current aggregate path does not explicitly reject a missing run directory, and malformed `run_usage.json` warnings are not yet wired through the CLI.

- [ ] **Step 3: Implement non-zero exits and warning passthrough**

Update `lib/strategy-test/costRecordingCli.mjs` as follows.

First, change `collectRunUsage()` to pass warnings to stderr:

```js
async function collectRunUsage(runDir, stderr = process.stderr) {
  const reports = await collectUsageReportsWithFallback(runDir, {
    stageFiles: {
      __run__: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 },
    },
    allowAgentUsageBlocks: false,
    onWarning: (message) => stderr.write(`${message}\n`),
  })

  return reports[0] || null
}
```

Then add the missing aggregate directory check and pass `stderr` into `collectRunUsage()`:

```js
  if (subcommand === 'aggregate') {
    if (!await pathExists(runDir)) {
      throw new Error('run directory does not exist')
    }

    const index = dedupeStageEntries(await loadStageIndexForAggregate(runDir, stderr), stderr)

    let raw = ''
    try { raw = await readFile(join(runDir, EVENTS_FILE), 'utf8') } catch {}

    if (explicitRunId && index?.run_id && explicitRunId !== index.run_id) {
      stderr.write(`[strategy-test-cost] warning: aggregate --run-id (${explicitRunId}) overrides stored run_id (${index.run_id})\n`)
    }

    const registrationEvents = (index?.stages || []).map((entry) => ({
      kind: 'register',
      stage: entry.stage,
      attempt: entry.attempt,
      timestamp: entry.registered_at,
    }))

    const events = parseEvents(raw, registrationEvents, stderr)
    const reportRunId = explicitRunId || index?.run_id || basename(runDir)
    const runUsage = await collectRunUsage(runDir, stderr)
    const report = aggregateEvents({
      runId: reportRunId,
      events,
      usageReports: [],
      runUsage,
    })

    await writeFile(join(runDir, 'cost_report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
    await writeFile(join(runDir, 'cost_report.md'), renderReportMarkdown(report), 'utf8')
    return 0
  }
```

- [ ] **Step 4: Run the CLI subprocess test to verify success**

Run:

```bash
npm run test:vitest -- bin/strategy-test-cost.test.mjs
```

Expected: PASS. The invalid-input and malformed-usage tests are green, and the full CLI test file still reports `0 failed`.

- [ ] **Step 5: Commit**

```bash
git add bin/strategy-test-cost.test.mjs lib/strategy-test/costRecordingCli.mjs
git commit -m "fix(strategy-test): enforce cli error semantics"
```

Expected: `git log -1 --stat` shows just the CLI subprocess test and CLI implementation updates.

---

## Task 7: Update `strategy-test` docs for the shared helper

**Files:**
- Modify: `skills/strategy-test/SKILL.md`
- Create: `skills/strategy-test/interaction-skills/cost-recording.md`

- [ ] **Step 1: Update `skills/strategy-test/SKILL.md`**

Make these exact edits in `skills/strategy-test/SKILL.md`:

1. Replace the frontmatter `description:` line with:

```yaml
description: Knowledge skill for driving playwright-cli against MicroStrategy Library, Webstation, and BI Web surfaces. Snippet-first markdown plus an optional shared cost-recording helper. Consumers (e.g. strategy-browser-test) invoke via Skill() and read topics lazily via the Topic Map below.
```

2. Replace the first paragraph under `# strategy-test` with:

```markdown
Pure knowledge skill. Teaches agents how to drive `playwright-cli` against MicroStrategy's three browser surfaces: **Library**, **Webstation** (admin-modeling SPA), and **BI Web**. No in-skill CLI wrapper, no stage pipeline, and no credentials persistence. Optional cost recording uses the shared `strategy-test-cost` helper documented in `interaction-skills/cost-recording.md`.
```

3. Add this optional helper snippet to the Quick start block immediately after the existing step 5 comment:

```bash
# 6. Optional: initialize timing + cost recording for a long manual run
strategy-test-cost init output/strategy-test/runs/<run-id> --run-id <run-id>
```

4. Add this Topic Map entry under `### By UI mechanic`:

```markdown
- [interaction-skills/cost-recording.md](interaction-skills/cost-recording.md) — optional run-artifact helper for timing and run-level cost reports
```

- [ ] **Step 2: Create the new operator guide**

Create `skills/strategy-test/interaction-skills/cost-recording.md` with this content:

```markdown
Purpose: Record timing and optional run-level token totals for a manual `strategy-test` browser run.
**Related:** [../SKILL.md](../SKILL.md), [./session-handling.md](./session-handling.md)

# Cost recording

## Bootstrap a run

```bash
RUN_ID="library-banner-smoke"
RUN_DIR="output/strategy-test/runs/${RUN_ID}"

strategy-test-cost init "$RUN_DIR" --run-id "$RUN_ID"
```

Why: `init` creates `stage_index.json` and `stage_index.json.bak` only. There is no `run_log.md` diary file in v1.

## Start and end a stage

```bash
strategy-test-cost start "$RUN_DIR" "Open rendered application" --attempt 1
# manual browser work happens here
strategy-test-cost end "$RUN_DIR" "Open rendered application" --attempt 1
```

Why: stage rows are timing-only in v1. Token totals stay run-level even when you record exact usage later.

## Optional run-level usage artifact

Preferred file: `"$RUN_DIR/run_usage.json"`

```json
{
  "input_tokens": 123,
  "output_tokens": 45,
  "cache_read_tokens": 0,
  "cache_creation_tokens": 0
}
```

Alternate file: `"$RUN_DIR/run_usage.md"`

```markdown
## Usage

- input_tokens: 123
- output_tokens: 45
- cache_read_tokens: 0
- cache_creation_tokens: 0
```

Gotcha: if both files exist, `run_usage.json` wins. If `run_usage.json` exists but is malformed, the helper warns and does not silently fall through to `run_usage.md`.

## Aggregate the run

```bash
strategy-test-cost aggregate "$RUN_DIR" --run-id "$RUN_ID"
```

Why: writes `cost_report.json` and `cost_report.md`. If no `run_usage.*` exists, token totals remain `not_reported`.

## Machine contract

`stage_index.json` is the authoritative machine file:

```json
{
  "run_id": "library-banner-smoke",
  "stages": [
    {
      "stage": "Open rendered application",
      "attempt": 1,
      "stage_key": "open-rendered-application",
      "registered_at": "2026-04-23T04:00:00.000Z"
    }
  ]
}
```

Why: it owns run identity, canonical stage keys, and registration order. It is not a per-stage token map in v1.

## Operating limits

- Token scope is run-level only in v1.
- `run_log.md` does not exist.
- One operator or one agent should write to a run directory at a time. Concurrent `start` / `end` commands against the same run are out of scope.
```

- [ ] **Step 3: Verify the docs wiring**

Run:

```bash
rg -n "strategy-test-cost|cost-recording" skills/strategy-test/SKILL.md skills/strategy-test/interaction-skills/cost-recording.md
rg -n "run_log\\.md" skills/strategy-test/SKILL.md skills/strategy-test/interaction-skills/cost-recording.md
```

Expected:

1. The first command returns matches in both files.
2. The second command returns exactly the explanatory “There is no `run_log.md` diary file in v1.” line in `cost-recording.md` and no stale instructions telling the operator to create or maintain that file.

- [ ] **Step 4: Commit**

```bash
git add skills/strategy-test/SKILL.md skills/strategy-test/interaction-skills/cost-recording.md
git commit -m "docs(strategy-test): document cost recording helper"
```

Expected: `git log -1 --stat` shows the updated skill entrypoint doc and the new operator guide.

---

## Task 8: Final verification

**Files:**
- Verify only; no planned file edits

- [ ] **Step 1: Run the targeted suite for this feature**

Run:

```bash
npm run test:vitest -- lib/cost-tracker/tests/usageParser.test.mjs lib/cost-tracker/tests/index.test.mjs lib/cost-tracker/tests/reportBuilder.test.mjs lib/strategy-test/tests/stageIndex.test.mjs bin/strategy-test-cost.test.mjs
```

Expected: PASS. All five targeted test files are green and `0 failed`.

- [ ] **Step 2: Run the full repo test suite**

Run:

```bash
npm test
```

Expected: PASS. Both `npm run test:vitest` and `npm run test:bash` finish green. If there is a pre-existing unrelated failure, stop and document it before making further changes.

- [ ] **Step 3: Check the final diff shape**

Run:

```bash
git status --short
git diff --stat HEAD~7..HEAD
```

Expected:

1. `git status --short` is clean.
2. `git diff --stat HEAD~7..HEAD` shows only the files listed in this plan.

---

## Self-review

**Spec coverage:**

- Shared helper in `bin/` + `lib/`, not `skills/strategy-test/scripts/**` → Tasks 3, 4, 5, 6, 7.
- Strict-mode parser reuse in `lib/cost-tracker/usageParser.mjs` → Task 1.
- Run-level-only token scope and explicit markdown wording → Task 2.
- `stage_index.json` as machine contract for stage identity and ordering → Tasks 3, 4, 5.
- Atomic writes plus `.bak` recovery → Task 4 (writes) and Task 5 (recovery).
- Non-zero exits for unrecoverable operator-facing failures; safe degradations stay `0` → Tasks 5 and 6.
- Single-writer assumption and no `run_log.md` → Task 7.
- Full documented-flow subprocess coverage on top of unit tests → Task 4 plus Tasks 5/6.

**Placeholder scan:** No `TBD`, `TODO`, “implement later”, or “similar to Task N”. Every code-changing step includes concrete code and exact commands.

**Type consistency:** The plan consistently uses `runStrategyTestCostCli()`, `collectUsageReportsWithFallback()`, `run_usage`, `stage_index.json`, `stage_key`, `validateStageName()`, `validateAttempt()`, and `registerStage()`. Later tasks reuse those exact names rather than inventing alternates.

Plan is self-contained.

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-04-23-strategy-test-cost-recording.md`. Two execution options:**

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** — Execute tasks in this session using `executing-plans`, batch execution with checkpoints

**Which approach?**
