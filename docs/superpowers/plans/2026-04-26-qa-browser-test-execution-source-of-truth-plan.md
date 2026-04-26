# qa-browser-test execution source-of-truth — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Stage 6 (`runExecution`) of `skills/qa-browser-test` read its scenario list from the structured `test_progress.md` instead of the original `context/qa_plan_input.md`, so scenarios get their full step list instead of being silently truncated by the strict 4-space-indent parser.

**Architecture:** A new pure parser (`parseTestProgress.mjs`) consumes the headers, status glyphs, `**Uses:**`, `**Steps:**`, `**Expected:**`, and `**Notes:**` sections produced by `qa-test-planner`. `runExecution` calls the new parser, applies status preservation rules to keep `task.json` authoritative for already-dispatched scenarios, and falls back to the persisted `task.scenarios` for legacy resumes that pre-date the upgrade. The strict `parseQaPlan.mjs` is retained for `qa-test-planner`'s own use.

**Tech Stack:** Node 22+ (ESM), vitest. Pure functional parser with no I/O. No new runtime dependencies.

---

## File Structure

**Create**
- `skills/qa-browser-test/scripts/lib/parseTestProgress.mjs` — pure parser; converts the `test_progress.md` markdown into `{ scenarios, status_summary }`.

**Modify**
- `skills/qa-browser-test/scripts/lib/runStage.mjs` — `runExecution` reads `test_progress.md`, applies status preservation, and supports the legacy-resume escape hatch.
- `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs` — header comment documents that this parser is now planner-only and not used by `runExecution`.

**Test (new files)**
- `skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs`
- `skills/qa-browser-test/scripts/test/parseTestProgressReconcile.test.mjs`
- `skills/qa-browser-test/scripts/test/runStageExecutionUsesTestProgress.test.mjs`
- `skills/qa-browser-test/scripts/test/runStageExecutionLegacyResume.test.mjs`
- `skills/qa-browser-test/scripts/test/fixtures/test_progress_BCFR-3695.md` — copied from `output/qa-browser-test/BCFR-3695/test_progress.md`.

**Test (extend)**
- `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs` — feed `parseTestProgress` output into `buildScenarioPrompt`, assert all 7 steps for scenario-18.

---

### Task 1: Build `parseTestProgress.mjs` — pure header + status + sections parser

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/parseTestProgress.mjs`
- Test: Create `skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs`

**Why first:** Every later task consumes this parser's output. Land it before wiring `runExecution`.

- [ ] **Step 1: Write the failing tests for header + steps parsing**

Create `skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { parseTestProgress } from '../lib/parseTestProgress.mjs'

const SINGLE = `# Test Progress — X

## Scenarios

### scenario-01 — Login (P1)
**Status:** ⏳ Pending
**Uses:** library.default + library.admin
**Steps:**
1. [ ] Navigate to {library.default.url}
2. [ ] Sign in as {library.admin.user}
3. [ ] Verify dashboard loads

**Expected:** User lands on dashboard.
**Notes:** none
`

describe('parseTestProgress — header and steps', () => {
  it('parses scenario id, title, priority from the H3 header', () => {
    const { scenarios } = parseTestProgress(SINGLE)
    expect(scenarios).toHaveLength(1)
    expect(scenarios[0].id).toBe('scenario-01')
    expect(scenarios[0].title).toBe('Login')
    expect(scenarios[0].priority).toBe('P1')
  })

  it('extracts numbered steps with done flag from the **Steps:** block', () => {
    const { scenarios } = parseTestProgress(SINGLE)
    expect(scenarios[0].steps).toHaveLength(3)
    expect(scenarios[0].steps[0]).toEqual({ action: 'Navigate to {library.default.url}', done: false })
    expect(scenarios[0].steps[2].action).toBe('Verify dashboard loads')
  })

  it('reads expected and notes sections', () => {
    const { scenarios } = parseTestProgress(SINGLE)
    expect(scenarios[0].expected).toBe('User lands on dashboard.')
    expect(scenarios[0].notes).toBe('none')
  })

  it('parses **Uses:** in inline form as a single-element array', () => {
    const { scenarios } = parseTestProgress(SINGLE)
    expect(scenarios[0].uses).toEqual(['library.default + library.admin'])
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs`

Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement the parser skeleton (header + steps + sections)**

Create `skills/qa-browser-test/scripts/lib/parseTestProgress.mjs`:

```js
// Pure: parse a structured test_progress.md (produced by qa-test-planner) into
// scenarios with title, priority, status, uses, steps, expected, notes.
//
// Why this exists: qa-browser-test's old execution path called parseQaPlan.mjs
// against the raw Jira input plan, which silently truncates scenarios that
// don't conform to strict 4-space indentation. test_progress.md is the
// reviewed-by-user, structured artefact — it is the contract, not the wishlist.

const HEADER_RE = /^### (scenario-\d+) — (.+?)(?:\s*\((P[123])\))?\s*$/
const STEP_RE = /^\s*(\d+)\.\s*\[(.)\]\s*(.+)$/

const STATUS_GLYPHS = [
  { re: /⏳\s*Pending/i, status: 'pending' },
  { re: /🔄\s*In Progress/i, status: 'in_progress' },
  { re: /✅\s*Pass(ed)?/i, status: 'pass' },
  { re: /❌\s*Fail(ed)?/i, status: 'fail' },
  { re: /⛔\s*Blocked/i, status: 'blocked' },
  { re: /⏭️?\s*Skipped/i, status: 'skipped' },
  { re: /⚠️\s*Degraded/i, status: 'degraded' },
  { re: /📝\s*Reference/i, status: 'reference' },
]

const SECTION_KEYS = ['Status', 'Uses', 'Steps', 'Expected', 'Notes']

function isScenarioHeader(line) {
  return HEADER_RE.test(line)
}

function isSectionHeader(line) {
  for (const key of SECTION_KEYS) {
    if (line.startsWith(`**${key}:**`)) return key
  }
  return null
}

function parseStatusLine(body) {
  for (const { re, status } of STATUS_GLYPHS) {
    if (re.test(body)) return status
  }
  return 'pending'
}

function parseUsesBlock(body) {
  const lines = body.split('\n').map(l => l.trim()).filter(Boolean)
  if (lines.length === 0) return []
  if (lines.length === 1 && !lines[0].startsWith('-') && !lines[0].startsWith('*')) {
    return [lines[0]]
  }
  return lines
    .filter(l => l.startsWith('-') || l.startsWith('*'))
    .map(l => l.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean)
}

function parseStepsBlock(body) {
  if (/\(none\)/i.test(body.trim())) return []
  const steps = []
  for (const line of body.split('\n')) {
    const m = line.match(STEP_RE)
    if (!m) continue
    const [, , box, action] = m
    steps.push({ action: action.trim(), done: box === 'x' || box === 'X' })
  }
  return steps
}

function buildScenario(headerLine, sectionMap, rawText) {
  const header = headerLine.match(HEADER_RE)
  const id = header[1]
  const title = header[2].trim()
  const priority = header[3] || 'P2'

  const usesRaw = sectionMap.Uses || ''
  const stepsRaw = sectionMap.Steps || ''
  const isReferenceOnly = /\(none\)/i.test(stepsRaw.trim())
  const explicitStatus = sectionMap.Status ? parseStatusLine(sectionMap.Status) : 'pending'

  let status = explicitStatus
  if (isReferenceOnly) status = 'skipped'

  return {
    id,
    title,
    priority,
    status,
    uses: parseUsesBlock(usesRaw),
    steps: parseStepsBlock(stepsRaw),
    expected: (sectionMap.Expected || '').trim(),
    notes: (sectionMap.Notes || '').trim(),
    rawText,
    ...(isReferenceOnly ? { skipped_reason: 'reference-only' } : {}),
  }
}

export function parseTestProgress(markdownText) {
  const text = markdownText || ''
  const lines = text.split('\n')
  const scenarios = []

  let i = 0
  while (i < lines.length) {
    if (!isScenarioHeader(lines[i])) { i += 1; continue }

    const headerLine = lines[i]
    const startIdx = i
    const sectionMap = {}
    i += 1

    let currentSection = null
    let currentBuf = []

    const flush = () => {
      if (currentSection !== null) {
        sectionMap[currentSection] = currentBuf.join('\n').replace(/^\s+|\s+$/g, '')
      }
      currentSection = null
      currentBuf = []
    }

    while (i < lines.length && !isScenarioHeader(lines[i])) {
      const sectionKey = isSectionHeader(lines[i])
      if (sectionKey) {
        flush()
        currentSection = sectionKey
        // Collect inline content after `**Key:**`
        const inline = lines[i].replace(`**${sectionKey}:**`, '').trim()
        if (inline) currentBuf.push(inline)
      } else if (currentSection) {
        currentBuf.push(lines[i])
      }
      i += 1
    }
    flush()

    const rawText = lines.slice(startIdx, i).join('\n')
    scenarios.push(buildScenario(headerLine, sectionMap, rawText))
  }

  return {
    scenarios,
    status_summary: summarize(scenarios),
  }
}

function summarize(scenarios) {
  const out = { total: scenarios.length, completed: 0, failed: 0, blocked: 0, pending: 0 }
  for (const s of scenarios) {
    if (s.status === 'pass') out.completed += 1
    else if (s.status === 'fail') out.failed += 1
    else if (s.status === 'blocked') out.blocked += 1
    else out.pending += 1
  }
  return out
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs`

Expected: PASS — all four tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/parseTestProgress.mjs skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs
git commit -m "feat(qa-browser-test): add parseTestProgress for structured execution input"
```

---

### Task 2: Cover the full status-glyph map and edge cases

**Files:**
- Test: extend `skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs`

- [ ] **Step 1: Write failing tests for every status glyph + edge cases**

Append to `skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs`:

```js
describe('parseTestProgress — status glyph map', () => {
  const cases = [
    ['⏳ Pending', 'pending'],
    ['🔄 In Progress', 'in_progress'],
    ['✅ Pass', 'pass'],
    ['✅ Passed', 'pass'],
    ['❌ Fail', 'fail'],
    ['❌ Failed', 'fail'],
    ['⛔ Blocked', 'blocked'],
    ['⏭️ Skipped', 'skipped'],
    ['⏭ Skipped', 'skipped'],
    ['⚠️ Degraded', 'degraded'],
  ]
  for (const [glyph, expected] of cases) {
    it(`maps ${glyph} → ${expected}`, () => {
      const md = `### scenario-01 — A (P2)
**Status:** ${glyph}
**Steps:** (none)
`
      const { scenarios } = parseTestProgress(md)
      // (none) Steps forces 'skipped' with reason reference-only.
      // Glyph still drives status only when steps exist; verify that path here:
      const md2 = `### scenario-01 — A (P2)
**Status:** ${glyph}
**Steps:**
1. [ ] do something
`
      const { scenarios: scenarios2 } = parseTestProgress(md2)
      expect(scenarios2[0].status).toBe(expected)
    })
  }

  it('reference-only → skipped with reason regardless of glyph', () => {
    const md = `### scenario-05 — Note (P2)
**Status:** ⛔ Blocked
**Steps:** (none)
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].status).toBe('skipped')
    expect(scenarios[0].skipped_reason).toBe('reference-only')
    expect(scenarios[0].steps).toEqual([])
  })

  it('unknown glyph defaults to pending', () => {
    const md = `### scenario-01 — A (P2)
**Status:** 🤷 Unknown
**Steps:**
1. [ ] do
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].status).toBe('pending')
  })
})

describe('parseTestProgress — uses, steps, expected edge cases', () => {
  it('parses bullet-block **Uses:** as multiple entries', () => {
    const md = `### scenario-01 — A (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin
- library.default + library.admin
**Steps:**
1. [ ] do
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].uses).toEqual([
      'webstation.default + webstation.admin',
      'library.default + library.admin',
    ])
  })

  it('preserves {role.slot.*} placeholders verbatim in step actions', () => {
    const md = `### scenario-01 — A (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Navigate to {webstation.default.url} and sign in as {webstation.admin.user}
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].steps[0].action).toBe(
      'Navigate to {webstation.default.url} and sign in as {webstation.admin.user}',
    )
  })

  it('mixed [x] and [ ] checkboxes capture done boolean', () => {
    const md = `### scenario-01 — A (P1)
**Status:** ⏳ Pending
**Steps:**
1. [x] first
2. [ ] second
3. [X] third
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].steps.map(s => s.done)).toEqual([true, false, true])
  })

  it('missing Expected → empty string', () => {
    const md = `### scenario-01 — A (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] do
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].expected).toBe('')
  })

  it('header without priority defaults to P2', () => {
    const md = `### scenario-01 — A
**Status:** ⏳ Pending
**Steps:**
1. [ ] do
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].priority).toBe('P2')
  })

  it('multiple scenarios are returned in order with stable IDs', () => {
    const md = `### scenario-01 — A (P1)
**Steps:**
1. [ ] x

### scenario-02 — B (P2)
**Steps:**
1. [ ] y
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios.map(s => s.id)).toEqual(['scenario-01', 'scenario-02'])
  })
})
```

- [ ] **Step 2: Run tests to verify they fail (or pass for cases the parser already handles)**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs`

Expected: most pass; any FAIL points to a glyph regex or edge case to fix in `parseTestProgress.mjs`.

- [ ] **Step 3: Tighten parser to satisfy all assertions**

If any glyph mapping fails, adjust the `STATUS_GLYPHS` array. If a Uses/Steps edge case fails, fix `parseUsesBlock` / `parseStepsBlock` accordingly. Keep changes minimal — only adjust the function whose test is red.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs`

Expected: PASS — all status glyph tests + edge cases.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/parseTestProgress.mjs skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs
git commit -m "test(qa-browser-test): cover full status glyph map and parser edge cases"
```

---

### Task 3: Snapshot test against the BCFR-3695 fixture

**Files:**
- Create: `skills/qa-browser-test/scripts/test/fixtures/test_progress_BCFR-3695.md` — copy from the real run dir.
- Test: extend `skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs`

**Why:** The defect was scenario-18 truncated to 1 step instead of 7. The fixture catches a regression at a literal level.

- [ ] **Step 1: Copy the fixture into the repo**

```bash
cp output/qa-browser-test/BCFR-3695/test_progress.md \
   skills/qa-browser-test/scripts/test/fixtures/test_progress_BCFR-3695.md
```

- [ ] **Step 2: Write the failing snapshot test**

Append to `skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs`:

```js
import { readFileSync } from 'node:fs'
import { dirname, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE = readFileSync(
  resolve(__dirname, 'fixtures/test_progress_BCFR-3695.md'),
  'utf8',
)

describe('parseTestProgress — BCFR-3695 fixture', () => {
  it('parses ≥ 50 scenarios from the real run', () => {
    const { scenarios } = parseTestProgress(FIXTURE)
    expect(scenarios.length).toBeGreaterThanOrEqual(50)
  })

  it('scenario-20 has its full step list (the original defect)', () => {
    const { scenarios } = parseTestProgress(FIXTURE)
    const s20 = scenarios.find(s => s.id === 'scenario-20')
    expect(s20).toBeTruthy()
    expect(s20.priority).toBe('P1')
    expect(s20.steps.length).toBeGreaterThanOrEqual(5)
  })

  it('reference-only scenarios are marked skipped with reason reference-only', () => {
    const { scenarios } = parseTestProgress(FIXTURE)
    const s01 = scenarios.find(s => s.id === 'scenario-01')
    expect(s01.status).toBe('skipped')
    expect(s01.skipped_reason).toBe('reference-only')
    expect(s01.steps).toEqual([])
  })

  it('status_summary returns plausible counts', () => {
    const { status_summary } = parseTestProgress(FIXTURE)
    expect(status_summary.total).toBeGreaterThanOrEqual(50)
    expect(status_summary.pending + status_summary.completed + status_summary.failed + status_summary.blocked).toBe(status_summary.total)
  })
})
```

- [ ] **Step 3: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs -t "BCFR-3695 fixture"`

Expected: PASS — fixture parses cleanly. (If FAIL, adjust the parser; the fixture is the canonical shape.)

- [ ] **Step 4: Commit**

```bash
git add skills/qa-browser-test/scripts/test/fixtures/test_progress_BCFR-3695.md skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs
git commit -m "test(qa-browser-test): pin parseTestProgress against BCFR-3695 fixture"
```

---

### Task 4: Reconciliation — preserve task.json status across re-parse

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/parseTestProgress.mjs` — add `reconcileScenariosWithTask` helper.
- Test: Create `skills/qa-browser-test/scripts/test/parseTestProgressReconcile.test.mjs`

- [ ] **Step 1: Write the failing reconciliation tests**

Create `skills/qa-browser-test/scripts/test/parseTestProgressReconcile.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { reconcileScenariosWithTask } from '../lib/parseTestProgress.mjs'

const TERMINAL = ['pass', 'fail', 'blocked', 'skipped', 'degraded']

describe('reconcileScenariosWithTask', () => {
  it('keeps terminal task status when parsed scenario is pending', () => {
    const parsed = [{ id: 'scenario-01', title: 'A', priority: 'P1', status: 'pending', steps: [{ action: 'do', done: false }] }]
    const taskScenarios = [{ id: 'scenario-01', title: 'A', priority: 'P1', status: 'pass', steps_pass: 3 }]
    const out = reconcileScenariosWithTask(parsed, taskScenarios)
    expect(out.find(s => s.id === 'scenario-01').status).toBe('pass')
  })

  TERMINAL.forEach(status => {
    it(`keeps task status ${status} when parsed is pending`, () => {
      const parsed = [{ id: 'scenario-01', title: 'A', priority: 'P1', status: 'pending', steps: [] }]
      const taskScenarios = [{ id: 'scenario-01', status }]
      const out = reconcileScenariosWithTask(parsed, taskScenarios)
      expect(out.find(s => s.id === 'scenario-01').status).toBe(status)
    })
  })

  it('keeps parsed status when task entry is pending', () => {
    const parsed = [{ id: 'scenario-01', title: 'A', priority: 'P1', status: 'in_progress', steps: [] }]
    const taskScenarios = [{ id: 'scenario-01', status: 'pending' }]
    const out = reconcileScenariosWithTask(parsed, taskScenarios)
    expect(out.find(s => s.id === 'scenario-01').status).toBe('in_progress')
  })

  it('appends new scenarios from parsed when absent from task', () => {
    const parsed = [
      { id: 'scenario-01', status: 'pending', steps: [] },
      { id: 'scenario-02', status: 'pending', steps: [] },
    ]
    const taskScenarios = [{ id: 'scenario-01', status: 'pending' }]
    const out = reconcileScenariosWithTask(parsed, taskScenarios)
    expect(out.map(s => s.id)).toEqual(['scenario-01', 'scenario-02'])
  })

  it('drops task scenarios that disappeared from parsed plan', () => {
    const parsed = [{ id: 'scenario-01', status: 'pending', steps: [] }]
    const taskScenarios = [
      { id: 'scenario-01', status: 'pending' },
      { id: 'scenario-99', status: 'pass' },
    ]
    const out = reconcileScenariosWithTask(parsed, taskScenarios)
    expect(out.map(s => s.id)).toEqual(['scenario-01'])
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseTestProgressReconcile.test.mjs`

Expected: FAIL — `reconcileScenariosWithTask` is not exported.

- [ ] **Step 3: Add `reconcileScenariosWithTask` to the parser module**

Append to `skills/qa-browser-test/scripts/lib/parseTestProgress.mjs`:

```js
const TERMINAL = new Set(['pass', 'fail', 'blocked', 'skipped', 'degraded'])

// Pure: combine the freshly-parsed scenarios with the persisted task.scenarios
// so terminal statuses survive re-parse. Returns a new array sorted by parsed order;
// task entries with no matching parsed id are dropped.
export function reconcileScenariosWithTask(parsedScenarios, taskScenarios = []) {
  const taskById = new Map(taskScenarios.map(s => [s.id, s]))
  return parsedScenarios.map(parsed => {
    const taskEntry = taskById.get(parsed.id)
    if (!taskEntry) return parsed
    if (TERMINAL.has(taskEntry.status)) {
      return { ...parsed, status: taskEntry.status }
    }
    return parsed
  })
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseTestProgressReconcile.test.mjs`

Expected: PASS — all five reconciliation tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/parseTestProgress.mjs skills/qa-browser-test/scripts/test/parseTestProgressReconcile.test.mjs
git commit -m "feat(qa-browser-test): add reconcileScenariosWithTask status preservation helper"
```

---

### Task 5: Wire `runExecution` to read `test_progress.md`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:716-744`
- Test: Create `skills/qa-browser-test/scripts/test/runStageExecutionUsesTestProgress.test.mjs`

- [ ] **Step 1: Write the failing subprocess test**

Create `skills/qa-browser-test/scripts/test/runStageExecutionUsesTestProgress.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

const TEST_PROGRESS = `# Test Progress — TP-1

## Scenarios

### scenario-01 — Login Smoke (P1)
**Status:** ⏳ Pending
**Uses:** library.default + library.admin
**Steps:**
1. [ ] Navigate to {library.default.url}
2. [ ] Sign in as {library.admin.user}
3. [ ] Verify dashboard renders
4. [ ] Open report
5. [ ] Run report
6. [ ] Verify rows
7. [ ] Sign out

**Expected:** Smoke pass.
**Notes:** none
`

// A wrong qa_plan_input.md that would be silently truncated by the strict parser
// — its single step would be picked up if runExecution falls back to it.
const QA_PLAN_INPUT_DECOY = `Decoy
- Cat
        - Sub
            - WRONG TITLE <P1>
                - Decoy step
`

function setup(runDir, runId = 'TP-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy',
  }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), QA_PLAN_INPUT_DECOY)
  writeFileSync(join(runDir, 'test_progress.md'), TEST_PROGRESS)
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

describe('runExecution — uses test_progress.md as the canonical source', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-tp-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('emits a manifest for scenario-01 with all 7 steps from test_progress.md', () => {
    setup(runDir)
    const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'TP-1' }, encoding: 'utf8', timeout: 15000,
    })
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const prompt = manifest.requests[0].openclaw.args.task
    expect(prompt).toContain('Login Smoke')
    expect(prompt).not.toContain('WRONG TITLE')
    // Count step lines in the prompt — looking for "1. Action: ... 7. Action: ..."
    const stepCount = (prompt.match(/^\d+\. Action:/gm) || []).length
    expect(stepCount).toBe(7)
  })

  it('hard-fails Stage 6 when test_progress.md is absent and no scenario state exists', () => {
    setup(runDir)
    rmSync(join(runDir, 'test_progress.md'))
    const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'TP-1' }, encoding: 'utf8', timeout: 15000,
    })
    expect(r.status).not.toBe(0)
    expect(r.stderr + r.stdout).toMatch(/test_progress.md is missing/i)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageExecutionUsesTestProgress.test.mjs`

Expected: FAIL — runExecution still reads `qa_plan_input.md`.

- [ ] **Step 3: Replace the read in `runExecution`**

In `skills/qa-browser-test/scripts/lib/runStage.mjs`, add the import (around the other lib imports near line 32):

```js
import { parseTestProgress, reconcileScenariosWithTask } from './parseTestProgress.mjs'
```

Also import `fileExists` if not already there (it is — line 34). Then replace lines 716-744 (`runExecution` start through scenario-population block) with:

```js
async function runExecution(state, opts) {
  const { task, run } = state
  if (task.stages.execution.status === 'completed') return state

  const testProgressPath = join(opts.runDir, 'test_progress.md')
  const hasResultFiles = await hasAnyScenarioResult(opts.runDir)
  const hasProgress = await fileExists(testProgressPath)

  if (!hasProgress) {
    if (task.scenarios.length === 0 && !hasResultFiles) {
      throw new Error(
        'test_progress.md is missing — Stage 3 (qa-test-planner) must complete before Stage 6 can dispatch scenarios.',
      )
    }
    console.error('LEGACY_RESUME_NO_TEST_PROGRESS\n  Continuing from task.json scenario state. New scenarios cannot be added.')
  }

  // Parse + reconcile — falls back to existing task.scenarios for legacy resumes.
  let scenarios
  let updatedTask = task
  if (hasProgress) {
    const testProgressText = await readFile(testProgressPath, 'utf8')
    const parsed = parseTestProgress(testProgressText)
    const executable = parsed.scenarios.filter(s => s.status !== 'skipped' && (s.steps || []).length > 0)
    scenarios = executable.map(s => ({ ...s, testable: true }))
    const reconciled = reconcileScenariosWithTask(scenarios, task.scenarios || [])
    updatedTask = {
      ...task,
      scenarios: reconciled.map(s => ({
        id: s.id,
        title: s.title,
        priority: s.priority,
        status: s.status === 'pending' || s.status === 'in_progress' ? 'pending' : s.status,
        steps_total: (s.steps || []).length,
        steps_pass: 0,
        lessons_captured: 0,
        screenshots: [],
      })),
    }
  } else {
    scenarios = (task.scenarios || []).map(s => ({ ...s, testable: true, steps: s.steps || [] }))
  }

  const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  // ... continue from existing line 746 onward (the for-of consume loop)
```

Then add this helper near the top of the file (close to the other private helpers):

```js
async function hasAnyScenarioResult(runDir) {
  const { readdir } = await import('node:fs/promises')
  const entries = await readdir(runDir).catch(() => [])
  return entries.some(f => /^scenario_result_scenario-\d+\.json$/.test(f))
}
```

Note: `parseQaPlan` import on line 25 may now be unused inside `runExecution`. Leave the import in place — `runExecution` no longer calls it but Task 7 will revisit `parseQaPlan.mjs` to re-document its purpose.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageExecutionUsesTestProgress.test.mjs`

Expected: PASS — both tests (manifest contains 7 steps; hard-fail when missing).

Also run regression: `npx vitest run skills/qa-browser-test/scripts/test/runStageExecutionInterimEnd.test.mjs` (if Plan 1 already shipped).

Expected: still PASS (the runStage execution tests should be unaffected since they include both `qa_plan_input.md` and a future `test_progress.md` — verify or update them in the next step if they break).

- [ ] **Step 5: Update existing execution tests to provide `test_progress.md`**

If any existing test under `skills/qa-browser-test/scripts/test/runStage*.test.mjs` covers Stage 6 by writing only `qa_plan_input.md`, add a minimal `test_progress.md` to its setup so runExecution finds the new canonical source. Check:

Run: `grep -l "execution.*qa_plan_input" skills/qa-browser-test/scripts/test/`

Update each hit by writing a one-scenario `test_progress.md` alongside the existing fixture.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageExecutionUsesTestProgress.test.mjs \
        skills/qa-browser-test/scripts/test/runStage*.test.mjs
git commit -m "feat(qa-browser-test): runExecution reads test_progress.md as canonical source"
```

---

### Task 6: Legacy-resume escape hatch

**Files:**
- Test: Create `skills/qa-browser-test/scripts/test/runStageExecutionLegacyResume.test.mjs`

The escape-hatch logic was added in Task 5 Step 3; this task pins it with a dedicated test.

- [ ] **Step 1: Write the failing legacy-resume test**

Create `skills/qa-browser-test/scripts/test/runStageExecutionLegacyResume.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function setupLegacyRun(runDir, runId = 'LR-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  // Pre-populated task.scenarios with a pass + a pending scenario
  t.scenarios = [
    { id: 'scenario-01', title: 'A', priority: 'P1', status: 'pass', steps_total: 3, steps_pass: 3, steps: [{ action: 'x' }] },
    { id: 'scenario-02', title: 'B', priority: 'P1', status: 'pending', steps_total: 2, steps_pass: 0, steps: [{ action: 'y' }] },
  ]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'),
    JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  // Write a scenario_result_scenario-01.json so the legacy detector triggers.
  writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
    JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 3, steps_pass: 3 }))
  // No test_progress.md, no qa_plan_input.md.
}

describe('runExecution — legacy resume without test_progress.md', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-legacy-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('continues from task.scenarios state, emits LEGACY_RESUME_NO_TEST_PROGRESS warning, dispatches the next pending scenario', () => {
    setupLegacyRun(runDir)
    const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'LR-1' }, encoding: 'utf8', timeout: 15000,
    })
    expect(r.stderr).toMatch(/LEGACY_RESUME_NO_TEST_PROGRESS/)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifestPath).toContain('scenario-02')
    expect(manifest.requests[0].openclaw.args.task).toContain('B')
  })
})
```

- [ ] **Step 2: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageExecutionLegacyResume.test.mjs`

Expected: PASS — Task 5's escape hatch already handles this. If FAIL, audit the implementation; the most common gap is that `task.scenarios[*].steps` is missing (we persisted only the metadata, not the step list). If so, the legacy resume must accept that and produce a degraded warning rather than crash; update Task 5's else branch accordingly.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/scripts/test/runStageExecutionLegacyResume.test.mjs
git commit -m "test(qa-browser-test): pin legacy resume escape hatch when test_progress.md absent"
```

---

### Task 7: Document `parseQaPlan.mjs` retention

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs:1-10`

- [ ] **Step 1: Update the file header**

Replace the first comment block of `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`:

```js
// Pure: parse a qa_plan_final.md into structured categories and scenarios.
//
// IMPORTANT: as of 2026-04, this strict 4-space-indent parser is used ONLY by
// `qa-test-planner` to seed its own planning input. `runExecution` no longer
// reads `qa_plan_input.md` — it consumes the structured `test_progress.md`
// produced by the planner via `parseTestProgress.mjs`. See
// `docs/superpowers/specs/2026-04-26-qa-browser-test-execution-source-of-truth-design.md`.
//
// The QA plan format is a hierarchical dash-indented markdown:
//   Title line (no dash)
//   - Category (4-space indent level 0)
//       - Subcategory (8-space indent level 1)
//           - Scenario title <P1> (12-space indent level 2)
//               - Step action (16-space indent level 3)
//                   - Expected result (20-space indent level 4)
```

- [ ] **Step 2: Verify existing parseQaPlan tests still pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs`

Expected: PASS — header comment change only.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/parseQaPlan.mjs
git commit -m "docs(qa-browser-test): document parseQaPlan as planner-only after Stage 6 source change"
```

---

### Task 8: Extend `scenarioRunner.test.mjs` to verify full step lists

**Files:**
- Test: extend `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`:

```js
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseTestProgress } from '../lib/parseTestProgress.mjs'
import { buildScenarioPrompt } from '../lib/scenarioRunner.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))

describe('buildScenarioPrompt — fed by parseTestProgress', () => {
  it('includes all 7 steps for the BCFR-3695 scenario-20 fixture', () => {
    const md = readFileSync(resolve(__dirname, 'fixtures/test_progress_BCFR-3695.md'), 'utf8')
    const { scenarios } = parseTestProgress(md)
    const target = scenarios.find(s => s.id === 'scenario-20')
    expect(target).toBeTruthy()
    const prompt = buildScenarioPrompt(target, { envs: {} }, '', true, '/tmp/x', { strategyTestRunDir: '/tmp/st' })
    const stepCount = (prompt.match(/^\d+\. Action:/gm) || []).length
    expect(stepCount).toBe(target.steps.length)
    expect(stepCount).toBeGreaterThanOrEqual(5)
  })
})
```

- [ ] **Step 2: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs -t "fed by parseTestProgress"`

Expected: PASS — prompt builder consumes the parser output cleanly.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
git commit -m "test(qa-browser-test): assert buildScenarioPrompt receives full step list from parseTestProgress"
```

---

### Task 9: Final regression sweep

- [ ] **Step 1: Run full skill test suite**

Run: `npx vitest run skills/qa-browser-test/`

Expected: PASS — all tests including the new parseTestProgress tests, reconcile tests, runStage Stage 6 tests, and scenarioRunner extension.

- [ ] **Step 2: Smoke-test the BCFR-3695 fixture by simulating Stage 6 entry**

Spin up a temp run dir that mirrors the BCFR-3695 layout (no need to actually dispatch subagents — you only need the `SPAWN_MANIFEST` line and the manifest content):

```bash
RUN_DIR=$(mktemp -d)
mkdir -p "$RUN_DIR/context"
cp output/qa-browser-test/BCFR-3695/test_progress.md "$RUN_DIR/test_progress.md"
echo '{}' > "$RUN_DIR/context/environment.json"
node skills/qa-browser-test/scripts/lib/runStage.mjs --status "$RUN_DIR"
```

Confirm the parser reports the expected scenario count and that scenario-20's manifest carries the full 7-step prompt (only need to build manifest if running `execution`; the smoke is "no truncation"). Document findings in the PR description.

---

## Out of scope / open follow-ups

- The format of `test_progress.md` itself — any divergence from the documented shape is a `qa-test-planner` bug, not parser-side.
- Multi-tenant `test_progress.md` (one file per scenario) — not currently in use.
- Status-summary recomputation in the markdown — owned by `progressMdWriter.mjs`.
- A pre-flight diff of `qa_plan_input.md` vs `test_progress.md` (planner divergence audit) — explicitly out per spec.
