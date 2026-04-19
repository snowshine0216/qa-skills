# PR #114 Review Follow-ups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve every review finding from PR #114 and every `a`–`e` HANDOFF follow-up in one cleanup pass, so the per-phase retry-loop feature lands with no known debt.

**Architecture:** Each task is a narrow, localized change inside `skills/qa-plan-orchestrator/`. No behavior change in the retry loop itself — these are doc, test, pathing, and file-organization fixes. The biggest task is a pure refactor (extracting phase descriptions into their own files) that must leave byte-identical subagent prompts.

**Tech Stack:** Node 22, ESM modules, vitest, pure-function JS.

---

## Scope summary

Consolidated list (dedup across review findings + HANDOFF a–e):

| Task | Finding / HANDOFF item | Kind |
|---|---|---|
| 1 | Minor #3 / HANDOFF (b) — wrong "Pure:" JSDoc | doc |
| 2 | Important #1 — document `getMaxRounds()` memoization assumption in aggregate | doc |
| 3 | Minor #4 / HANDOFF (a) — extract shared `tmpRunDir` / `tmpReviewRunDir` fixture | test-refactor |
| 4 | Minor #5 / HANDOFF (c) — add phase4b + phase6 round-feedback tests | test |
| 5 | Important #2 / HANDOFF (d) — `run_dir` path-normalization for dashboard anchors | bug |
| 6 | Minor #7 — short-circuit assertion when `--run-dir` points at a directory missing `task.json` | bug |
| 7 | Minor #6 / HANDOFF (e) — split `promptBuilders.mjs` (724 lines) by extracting phase descriptions | refactor |

Base branch for commits: `claude/affectionate-almeida-4e9ed9` (PR #114 branch). All commits land as new commits on this branch and are picked up by the open PR automatically.

---

## Task 1: Fix "Pure:" JSDoc on `prependRoundFeedback`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs:312-314`

No test change required — this is a comment-only fix. Verify the function's existing behavior is covered by `scripts/test/promptBuilders.test.mjs` (`buildSinglePhaseAgent round-feedback injection` and `buildSinglePhaseReviewAgent round-feedback injection` blocks).

- [ ] **Step 1: Edit the JSDoc**

Change the three-line comment block above `async function prependRoundFeedback(...)`.

Current text (exactly):
```javascript
// Pure: wraps a base prompt/description with a round-feedback preamble when
// task.<phaseId>_round > 0 and the feedback file exists. Returns the base
// unchanged on round 0 or when the feedback file is absent.
```

Replace with:
```javascript
// Deterministic wrapper — reads <phaseId>_round_feedback.md from disk and
// prepends it as a "PRIOR ROUND FEEDBACK" preamble when
// task.<phaseId>_round > 0 and the feedback file exists. Returns the base
// unchanged on round 0 or when the feedback file is absent.
```

- [ ] **Step 2: Run the full promptBuilders test suite to confirm no regressions**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run scripts/test/promptBuilders.test.mjs`

Expected: all tests pass (same count as before).

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs
git commit -m "docs(qa-plan-orchestrator): correct prependRoundFeedback JSDoc (#113)

It reads <phaseId>_round_feedback.md from disk, so the previous 'Pure:'
label was misleading. Rename to 'Deterministic wrapper' per PR #114
review feedback."
```

---

## Task 2: Document `getMaxRounds()` memoization assumption in aggregate

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/aggregate.mjs` around line 259

Aggregate calls `getMaxRounds()` once at benchmark-build time. The memoized cache in `retryConfig.mjs:19` makes that safe only because `aggregate.mjs` is always invoked in its own subprocess (via `npm run eval` piping to `aggregate.mjs`, or via `node aggregate.mjs --report <file>`). If a future caller ever imported `buildBenchmark` in the same Node process that already called `getMaxRounds()` from a different env, the memoized value would leak. Document the assumption inline.

- [ ] **Step 1: Add an explanatory comment above the `getMaxRounds()` call**

Current snippet (aggregate.mjs around lines 255-260):
```javascript
      // Resolved from MAX_PHASE_ROUNDS (same env var run-eval.mjs uses when
      // driving the retry loop). The dashboard reads this for tooltip
      // rendering ("round N/M") so the heatmap reflects the ceiling the
      // run actually used rather than dashboard.mjs's fallback default.
      max_rounds: getMaxRounds(),
```

Replace with:
```javascript
      // Resolved from MAX_PHASE_ROUNDS (same env var run-eval.mjs uses when
      // driving the retry loop). The dashboard reads this for tooltip
      // rendering ("round N/M") so the heatmap reflects the ceiling the
      // run actually used rather than dashboard.mjs's fallback default.
      //
      // Process-lifetime assumption: aggregate.mjs is invoked as its own
      // Node subprocess (either via `node aggregate.mjs` or via npm scripts
      // that spawn it fresh). The memoized cache in retryConfig.mjs is
      // therefore scoped to a single aggregation run. If a future caller
      // imports buildBenchmark into a long-lived process that also drives
      // run-eval under a different MAX_PHASE_ROUNDS, call
      // __resetMaxRoundsCache() between invocations.
      max_rounds: getMaxRounds(),
```

- [ ] **Step 2: Run aggregate tests to confirm the comment-only change compiles**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run benchmarks/qa-plan-v2/lib/test/aggregate.test.mjs`

Expected: all tests pass.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/aggregate.mjs
git commit -m "docs(eval): note getMaxRounds memoization lifetime in aggregate (#113)

PR #114 review flagged that the shared retry-config cache only behaves
correctly because aggregate.mjs runs in its own subprocess. Document
the assumption and point future in-process callers at
__resetMaxRoundsCache()."
```

---

## Task 3: Extract shared tmp-dir fixture helpers

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/fixtures/promptRunDirs.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs` (remove duplicated helpers, import from the new fixture module)

`tmpRunDir` at `promptBuilders.test.mjs:339-350` and `tmpReviewRunDir` at `promptBuilders.test.mjs:390-407` duplicate `mkdirSync + writeFileSync` setup. Extract them into a shared fixture module that future feedback-injection tests (Task 4) can also use.

- [ ] **Step 1: Write the failing test (verify fixture module resolves + produces a usable dir)**

Create `skills/qa-plan-orchestrator/scripts/test/fixtures/promptRunDirs.test.mjs`:

```javascript
import { describe, it, expect, afterEach } from 'vitest'
import { rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { makeTaskTmpRunDir, makeReviewTmpRunDir } from './promptRunDirs.mjs'

let toCleanup = []
afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

describe('promptRunDirs fixtures', () => {
  it('makeTaskTmpRunDir creates context/artifact_lookup + task.json with feature_id', () => {
    const dir = makeTaskTmpRunDir('FEAT1')
    toCleanup.push(dir)
    expect(existsSync(join(dir, 'context', 'artifact_lookup_FEAT1.md'))).toBe(true)
    expect(existsSync(join(dir, 'task.json'))).toBe(true)
  })

  it('makeReviewTmpRunDir creates phase5a/phase5b prerequisites', () => {
    const dir = makeReviewTmpRunDir('FEAT1')
    toCleanup.push(dir)
    expect(existsSync(join(dir, 'context', 'artifact_lookup_FEAT1.md'))).toBe(true)
    expect(existsSync(join(dir, 'context', 'review_notes_FEAT1.md'))).toBe(true)
    expect(existsSync(join(dir, 'context', 'review_delta_FEAT1.md'))).toBe(true)
    expect(existsSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'))).toBe(true)
    expect(existsSync(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'))).toBe(true)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run scripts/test/fixtures/promptRunDirs.test.mjs`

Expected: FAIL with `Failed to load url ./promptRunDirs.mjs` or equivalent module-not-found.

- [ ] **Step 3: Create the fixture module**

Create `skills/qa-plan-orchestrator/scripts/test/fixtures/promptRunDirs.mjs`:

```javascript
// Shared tmp-dir fixtures for promptBuilders tests.
// Callers are responsible for cleanup via rmSync(dir, { recursive: true, force: true }).
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Make a tmp run-dir scaffolded for buildSinglePhaseAgent tests:
// context/artifact_lookup_<featureId>.md + task.json carrying feature_id.
export function makeTaskTmpRunDir(featureId, { prefix = 'prompt-feedback-test-' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'context', `artifact_lookup_${featureId}.md`), '# lookup\n', 'utf8')
  writeFileSync(
    join(dir, 'task.json'),
    JSON.stringify({ feature_id: featureId, current_phase: '' }),
    'utf8',
  )
  return dir
}

// Make a tmp run-dir scaffolded for buildSinglePhaseReviewAgent tests — extends
// the task variant with the review_notes/review_delta/phase4b_r1/phase5a_r1
// prerequisites so phase5a and phase5b both pass assertPhasePrerequisites.
export function makeReviewTmpRunDir(featureId, { prefix = 'prompt-review-feedback-test-' } = {}) {
  const dir = makeTaskTmpRunDir(featureId, { prefix })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# phase4b draft\n', 'utf8')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '# phase5a draft\n', 'utf8')
  writeFileSync(join(dir, 'context', `review_notes_${featureId}.md`), '# review notes\n', 'utf8')
  writeFileSync(join(dir, 'context', `review_delta_${featureId}.md`), '# review delta\n', 'utf8')
  return dir
}
```

- [ ] **Step 4: Run to confirm the new tests pass**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run scripts/test/fixtures/promptRunDirs.test.mjs`

Expected: 2 tests pass.

- [ ] **Step 5: Replace duplicated helpers in promptBuilders.test.mjs**

In `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs`:

a. Delete the `tmpRunDir` function body (lines ~339-350) and `tmpReviewRunDir` function body (lines ~390-407).

b. Add a single import at the top of the file, below the existing imports:

```javascript
import { makeTaskTmpRunDir, makeReviewTmpRunDir } from './fixtures/promptRunDirs.mjs'
```

c. In the `buildSinglePhaseAgent round-feedback injection` describe block, replace the 3 `tmpRunDir()` call-sites with `makeTaskTmpRunDir('FEAT1')`.

d. In the `buildSinglePhaseReviewAgent round-feedback injection` describe block, replace the 3 `tmpReviewRunDir()` call-sites with `makeReviewTmpRunDir('FEAT1')`.

- [ ] **Step 6: Run the whole promptBuilders test file to confirm parity**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run scripts/test/promptBuilders.test.mjs`

Expected: same test count as before, all passing.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/fixtures/promptRunDirs.mjs skills/qa-plan-orchestrator/scripts/test/fixtures/promptRunDirs.test.mjs skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs
git commit -m "test(qa-plan-orchestrator): extract shared tmp-run-dir fixtures (#113)

tmpRunDir and tmpReviewRunDir lived inline in promptBuilders.test.mjs
with 9 call sites. Extract them into scripts/test/fixtures/
promptRunDirs.mjs so round-feedback tests (and upcoming phase4b/phase6
tests) can share the setup. PR #114 review follow-up (a)."
```

---

## Task 4: Add phase4b + phase6 round-feedback injection tests

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs`

HANDOFF (c) notes that phase4b and phase6 share the `buildPhaseTaskText` path with phase4a, so they are implicitly covered by the existing phase4a tests — but explicit per-phase assertions would prevent silent regression if the call graph ever changes.

- [ ] **Step 1: Write failing tests**

Add this describe block at the end of `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs` (after the existing `buildSinglePhaseReviewAgent round-feedback injection` block):

```javascript
describe('buildSinglePhaseAgent round-feedback injection — phase4b and phase6', () => {
  it('phase4b: prepends PRIOR ROUND FEEDBACK when round > 0 and feedback file exists', async () => {
    const runDir = makeTaskTmpRunDir('FEAT1')
    try {
      // phase4b needs a phase4a draft to satisfy assertPhasePrerequisites
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# phase4a draft\n', 'utf8')
      writeFileSync(
        join(runDir, 'context', 'phase4b_round_feedback.md'),
        '---\nphase: phase4b\nround_failed: 1\n---\n\nCANONICAL LAYER MISSING',
        'utf8',
      )
      const task = { feature_id: 'FEAT1', phase4b_round: 1 }
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT1', runDir, task)
      expect(agent.prompt).toMatch(/PRIOR ROUND FEEDBACK — FIX THESE FIRST/)
      expect(agent.prompt).toMatch(/CANONICAL LAYER MISSING/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase4b: omits feedback block on round 0 (first attempt)', async () => {
    const runDir = makeTaskTmpRunDir('FEAT1')
    try {
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# phase4a draft\n', 'utf8')
      const task = { feature_id: 'FEAT1' } // no phase4b_round
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase6: prepends PRIOR ROUND FEEDBACK when round > 0 and feedback file exists', async () => {
    const runDir = makeReviewTmpRunDir('FEAT1')
    try {
      // phase6 needs checkpoint_audit + checkpoint_delta + phase5b_r1 draft
      writeFileSync(join(runDir, 'context', 'checkpoint_audit_FEAT1.md'), '# audit\n', 'utf8')
      writeFileSync(join(runDir, 'context', 'checkpoint_delta_FEAT1.md'), '# delta\n', 'utf8')
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), '# phase5b draft\n', 'utf8')
      writeFileSync(
        join(runDir, 'context', 'phase6_round_feedback.md'),
        '---\nphase: phase6\nround_failed: 1\n---\n\nANALOG GATE MISPLACED',
        'utf8',
      )
      const task = { feature_id: 'FEAT1', phase6_round: 1 }
      const agent = await buildSinglePhaseAgent('phase6', 'FEAT1', runDir, task)
      expect(agent.prompt).toMatch(/PRIOR ROUND FEEDBACK — FIX THESE FIRST/)
      expect(agent.prompt).toMatch(/ANALOG GATE MISPLACED/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase6: omits feedback block on round 0 (first attempt)', async () => {
    const runDir = makeReviewTmpRunDir('FEAT1')
    try {
      writeFileSync(join(runDir, 'context', 'checkpoint_audit_FEAT1.md'), '# audit\n', 'utf8')
      writeFileSync(join(runDir, 'context', 'checkpoint_delta_FEAT1.md'), '# delta\n', 'utf8')
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), '# phase5b draft\n', 'utf8')
      const task = { feature_id: 'FEAT1' } // no phase6_round
      const agent = await buildSinglePhaseAgent('phase6', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run to confirm the tests pass (TDD green directly — feature already exists)**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run scripts/test/promptBuilders.test.mjs`

Expected: all tests pass including the 4 new ones. If any new test fails, something in Task 1/3 regressed — fix before committing.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs
git commit -m "test(qa-plan-orchestrator): assert phase4b + phase6 round-feedback (#113)

Add explicit round-feedback-injection assertions for phase4b and phase6
alongside the existing phase4a/5a/5b coverage. Both phases share the
buildPhaseTaskText path, but explicit assertions prevent silent
regression if the call graph changes. PR #114 review follow-up (c)."
```

---

## Task 5: `run_dir` path-normalization for dashboard anchors

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs` (accept an optional `dashboardDir` argument on `renderDashboard`; normalize `run_dir` relative to it when building failure-report `href`s)
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs`

Today `dashboard.mjs:71` interpolates `run_dir` verbatim into the anchor `href`. For a benchmark produced by `run-eval.mjs`, `run_dir` is an absolute path such as `/var/folders/…/eval-BCIN-7289-XYZ`. The href `file:///…/eval/failure_report_phase4a.md` works when the browser loads dashboard.html from disk but breaks when the HTML is served over HTTP or loaded from a different working directory. Normalize to a relative path when the dashboard knows where it is being written.

Strategy: keep `renderDashboard(benchmark)` backwards-compatible. Add an optional second positional arg `dashboardDir` and, inside `renderHeatmapCell`, compute `relative(dashboardDir, run_dir)` once the anchor knows both endpoints. When `dashboardDir` is not supplied (existing callers, tests), fall back to the current verbatim interpolation.

- [ ] **Step 1: Write failing tests**

In `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs`, add a new describe block. Use the file's existing imports (`renderDashboard`, etc.) — do not re-import.

```javascript
describe('renderDashboard anchor href — run_dir normalization', () => {
  it('when dashboardDir is provided, exhausted-cell href is a relative path from dashboardDir to run_dir', () => {
    const benchmark = {
      metadata: { skill_name: 'test', timestamp: '', evals_run: ['FEAT1'], max_rounds: 3 },
      runs: [],
      run_summary: { with_skill: {} },
      per_phase: {
        phases: ['phase4a'],
        cases: ['FEAT1'],
        matrix: {
          FEAT1: {
            phase4a: {
              pass_rate: 0, duration_ms: 100, validators: [], llm_grade: null, missing: false,
              round1_ok: false, final_round: 3, rescue: false, exhausted: true,
              run_dir: '/tmp/runs/FEAT1',
            },
          },
        },
        artifact_links: { FEAT1: { phase4a: [] } },
      },
    }
    const html = renderDashboard(benchmark, { dashboardDir: '/tmp/dashboard-out' })
    // Expect href built with relative path: ../runs/FEAT1/eval/failure_report_phase4a.md
    expect(html).toContain('href="../runs/FEAT1/eval/failure_report_phase4a.md"')
    expect(html).not.toContain('href="/tmp/runs/FEAT1/eval/failure_report_phase4a.md"')
  })

  it('when dashboardDir is NOT provided, the exhausted-cell href preserves the run_dir as written (backwards-compat)', () => {
    const benchmark = {
      metadata: { skill_name: 'test', timestamp: '', evals_run: ['FEAT1'], max_rounds: 3 },
      runs: [],
      run_summary: { with_skill: {} },
      per_phase: {
        phases: ['phase4a'],
        cases: ['FEAT1'],
        matrix: {
          FEAT1: {
            phase4a: {
              pass_rate: 0, duration_ms: 100, validators: [], llm_grade: null, missing: false,
              round1_ok: false, final_round: 3, rescue: false, exhausted: true,
              run_dir: 'runs/FEAT1',
            },
          },
        },
        artifact_links: { FEAT1: { phase4a: [] } },
      },
    }
    const html = renderDashboard(benchmark)
    expect(html).toContain('href="runs/FEAT1/eval/failure_report_phase4a.md"')
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs`

Expected: the first of the two new tests FAILS because `renderDashboard` does not accept a second argument today.

- [ ] **Step 3: Implement `dashboardDir` normalization**

In `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs`:

a. Add `relative` to the node:path import at the top of the file:
```javascript
import { dirname, relative, resolve } from 'node:path'
```

b. Change `renderHeatmapCell(caseId, phaseId, cell, maxRounds)` to take an extra arg:
```javascript
function renderHeatmapCell(caseId, phaseId, cell, maxRounds, dashboardDir) {
```

c. Inside the exhausted branch (currently `dashboard.mjs:70-72`), replace:
```javascript
    if (cell.exhausted && cell.run_dir) {
      const href = `${escapeHtml(cell.run_dir)}/eval/failure_report_${escapeHtml(phaseId)}.md`
      return `<td class="cell-wrap"><a class="cell ${color}" href="${href}"${titleAttr} ${dataAttrs}>${label}</a></td>`
    }
```

with:
```javascript
    if (cell.exhausted && cell.run_dir) {
      const resolvedRunDir = dashboardDir
        ? relative(dashboardDir, cell.run_dir) || '.'
        : cell.run_dir
      const href = `${escapeHtml(resolvedRunDir)}/eval/failure_report_${escapeHtml(phaseId)}.md`
      return `<td class="cell-wrap"><a class="cell ${color}" href="${href}"${titleAttr} ${dataAttrs}>${label}</a></td>`
    }
```

d. Update `renderHeatmap(perPhase, maxRounds)` to accept and forward `dashboardDir`:
```javascript
function renderHeatmap(perPhase, maxRounds, dashboardDir) {
  const phases = perPhase.phases
  const cases = perPhase.cases
  let html = '<table class="heatmap"><thead><tr><th>Phase</th>'
  for (const c of cases) html += `<th>${escapeHtml(c)}</th>`
  html += '</tr></thead><tbody>'
  for (const phaseId of phases) {
    html += `<tr><th class="phase-row">${escapeHtml(phaseId)}</th>`
    for (const c of cases) {
      const cell = perPhase.matrix[c]?.[phaseId] || { pass_rate: null, missing: true }
      html += renderHeatmapCell(c, phaseId, cell, maxRounds, dashboardDir)
    }
    html += '</tr>'
  }
  html += '</tbody></table>'
  return html
}
```

e. Change the exported `renderDashboard(benchmark)` signature to accept an options object and forward `dashboardDir` to `renderHeatmap`:
```javascript
export function renderDashboard(benchmark, options = {}) {
  const { dashboardDir = null } = options
  const per_phase = benchmark.per_phase || { phases: [], cases: [], matrix: {}, artifact_links: {} }
  // …rest unchanged until the heatmap call…
```

And replace the `${renderHeatmap(per_phase, maxRounds)}` interpolation near the bottom with `${renderHeatmap(per_phase, maxRounds, dashboardDir)}`.

f. Update `main()` to pass the dashboard output directory so CLI-driven dashboards use the normalization path. Change:
```javascript
  const html = renderDashboard(benchmark)
```
to:
```javascript
  const html = renderDashboard(benchmark, { dashboardDir: dirname(resolve(outPath)) })
```

- [ ] **Step 4: Run the test to confirm green**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs`

Expected: all existing dashboard tests still pass; the 2 new tests pass.

- [ ] **Step 5: Update README so the new option is discoverable**

In `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/README.md`, find the retry-loop section (the one added in commit `ccfc26d`). After the "Failure report" subsection, append:

```markdown
#### Dashboard anchor paths

`dashboard.mjs --out <path>` now writes anchor `href`s relative to the
dashboard HTML location. If you import `renderDashboard(benchmark)`
directly and render the HTML from memory, pass
`renderDashboard(benchmark, { dashboardDir: '<directory>' })` so the
failure-report links resolve from the served location.
```

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/README.md
git commit -m "fix(eval): relative dashboard anchor hrefs via dashboardDir option (#113)

renderDashboard now accepts { dashboardDir } and uses path.relative to
produce hrefs that resolve whether the HTML is loaded over file:// or
served via http. CLI main() passes the --out directory so existing
callers get the fix automatically. PR #114 review follow-up (d)."
```

---

## Task 6: Short-circuit when `--run-dir` points at a missing `task.json`

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/runEval.runDir.test.mjs`

`runCase` trusts `runDirOverride` blindly. When a caller passes `--run-dir /tmp/nonexistent`, `phase3` is the first phase to run — it reads `task.json` mid-phase and fails with an opaque `Missing required prerequisite for phase3` (or worse, a spawn error). Fail fast with a clear message when `runDirOverride` is set but `task.json` is absent.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/runEval.runDir.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(__dirname, '..', '..', '..') // skills/qa-plan-orchestrator
const RUN_EVAL = resolve(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'run-eval.mjs')

describe('run-eval.mjs --run-dir preflight', () => {
  it('exits with a clear error when --run-dir has no task.json', () => {
    const empty = mkdtempSync(join(tmpdir(), 'runeval-no-task-'))
    const result = spawnSync(
      process.execPath,
      [RUN_EVAL, '--case', 'BCIN-7289', '--run-dir', empty, '--allow-stale'],
      { cwd: SKILL_ROOT, encoding: 'utf8' },
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/--run-dir/)
    expect(result.stderr).toMatch(/task\.json/)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run benchmarks/qa-plan-v2/test/runEval.runDir.test.mjs`

Expected: FAIL because the current harness proceeds past the check and dies with a different error (likely a fixture check, missing directory, or timeout — not the user-friendly message the test asserts).

- [ ] **Step 3: Add the preflight in `main()`**

In `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs`, find the block (around lines 473-475):

```javascript
  if (runDirOverride) {
    console.error(`[eval] Resuming from existing run dir: ${runDirOverride}`)
  }
```

Replace with:

```javascript
  if (runDirOverride) {
    // Fail fast if --run-dir points at a directory that was never set up by
    // run-eval.mjs (no task.json means phase3+ cannot resume).
    const { existsSync } = await import('node:fs')
    if (!existsSync(join(runDirOverride, 'task.json'))) {
      console.error(
        `[eval] ERROR: --run-dir ${runDirOverride} has no task.json. ` +
        `Resume requires a run dir previously created by --no-run-dir with phase0-phase2 completed.`
      )
      process.exit(1)
    }
    console.error(`[eval] Resuming from existing run dir: ${runDirOverride}`)
  }
```

(`join` is already imported at the top of the file from `node:path`.)

- [ ] **Step 4: Run the test to confirm green**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run benchmarks/qa-plan-v2/test/runEval.runDir.test.mjs`

Expected: test passes.

- [ ] **Step 5: Run the full eval-harness test suite to check for regressions**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run benchmarks/qa-plan-v2/`

Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/runEval.runDir.test.mjs
git commit -m "fix(eval): preflight --run-dir for task.json before phases (#113)

Resuming from --run-dir without a task.json died mid-phase with an
opaque error. Fail fast at main() entry with a message that points at
the correct recovery (let run-eval create the run dir). PR #114 review
follow-up (Minor #7)."
```

---

## Task 7: Split `promptBuilders.mjs` phase descriptions into per-phase modules

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/index.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase3.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5b.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase6.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`
- Test: new byte-identical assertion suite `skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs`

`promptBuilders.mjs` is 724 lines. The `descriptions` object at lines 329-423 is six large template strings (`phase3`, `phase4a`, `phase4b`, `phase5a`, `phase5b`, `phase6`) that depend only on `{featureId, runDir, task, paths, featureTokenBlock}`. Extract each description into its own module. Keep `buildPhase3Description` co-located with `phase3.mjs` since only phase3 uses it.

Hard requirement: the refactor MUST produce byte-identical subagent prompts. Prove it with a dedicated test that rebuilds a prompt with canned inputs and asserts character-for-character equality against a frozen snapshot captured before the refactor.

- [ ] **Step 1: Capture a byte-identical snapshot from the current code**

Create `skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs`:

```javascript
// Regression: the phase-description split in PR #114 follow-up (e) must
// produce byte-identical subagent prompts. This test drives one fixture
// per phase through buildSinglePhaseAgent and asserts the full prompt
// matches a snapshot captured from the pre-refactor code.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSinglePhaseAgent } from '../lib/promptBuilders.mjs'

// Stable tmp-dir setup so SNAPSHOT expectations stay deterministic.
// We replace runDir in the captured prompt with the literal token
// "<RUN_DIR>" before comparing, so the dynamic mkdtemp prefix doesn't
// break the snapshot. Similarly for any absolute path the description
// constructs relative to runDir.
function normalizeRunDir(prompt, runDir) {
  return prompt.replaceAll(runDir, '<RUN_DIR>')
}

let toCleanup = []
afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

function makeRunDir(featureId) {
  const dir = mkdtempSync(join(tmpdir(), 'phase-desc-snap-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'context', `artifact_lookup_${featureId}.md`), '# lookup\n')
  writeFileSync(join(dir, 'context', `review_notes_${featureId}.md`), '# rn\n')
  writeFileSync(join(dir, 'context', `review_delta_${featureId}.md`), '# rd\n')
  writeFileSync(join(dir, 'context', `checkpoint_audit_${featureId}.md`), '# ca\n')
  writeFileSync(join(dir, 'context', `checkpoint_delta_${featureId}.md`), '# cd\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4a_r1.md'), '# p4a\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# p4b\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '# p5a\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase5b_r1.md'), '# p5b\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId }))
  toCleanup.push(dir)
  return dir
}

describe('phase description refactor: byte-identical prompt parity', () => {
  for (const phaseId of ['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6']) {
    it(`${phaseId} prompt is unchanged by the refactor`, async () => {
      const runDir = makeRunDir('FEAT1')
      const agent = await buildSinglePhaseAgent(phaseId, 'FEAT1', runDir, { feature_id: 'FEAT1' })
      const normalized = normalizeRunDir(agent.prompt, runDir)
      // Snapshot asserts the full normalized prompt. Updating this file
      // requires explicit intent: if a description content change is
      // expected, run `vitest -u` to regenerate the snapshot and include
      // it in the same commit.
      expect(normalized).toMatchSnapshot()
    })
  }
})
```

- [ ] **Step 2: Generate the baseline snapshot against the current code**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run scripts/test/phaseDescriptions.byteIdentical.test.mjs -u`

Expected: 6 tests pass and a snapshot file is written at `scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap`.

- [ ] **Step 3: Confirm snapshot captures what we expect (spot-check)**

Read `scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` and confirm it contains 6 entries with realistic `phase3` / `phase4a` / … prompt text (hundreds of lines each). If any snapshot block is empty, stop — `makeRunDir` is missing a prerequisite.

- [ ] **Step 4: Create `phaseDescriptions/phase3.mjs`**

Create `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase3.mjs` with the lifted `buildPhase3Description` helper plus a named export:

```javascript
// Phase 3 description builder — produces the coverage-ledger scaffold
// used in the phase3 subagent prompt. Extracted from promptBuilders.mjs
// to keep per-phase description text in its own file.

export function buildPhase3Description(featureId, runDir, task) {
  const topics = Array.isArray(task.deep_research_topics) && task.deep_research_topics.length > 0
    ? task.deep_research_topics
    : []
  const packPrelude = task.knowledge_pack_key
    ? `Read ${runDir}/context/knowledge_pack_summary_${featureId}.md, ${runDir}/context/knowledge_pack_retrieval_${featureId}.md, and keep ${runDir}/context/coverage_ledger_${featureId}.json aligned with any pack-backed mapping changes. `
    : ''
  const scaffold = [
    '',
    'The ledger MUST contain EVERY one of these top-level headings as literal `## ` lines (copy each line verbatim — no leading dash, no indent). If a section has no content, emit the heading followed by a single `_no entries_` line — do not skip:',
    '',
    '```',
    '## Feature Summary',
    '## Feature Classification',
    '## Source Inventory',
    '## Primary User Journeys',
    '## Entry Points',
    '## Core Capability Families',
    '## Error / Recovery Behaviors',
    '## Known Risks / Regressions',
    '## Permissions / Auth / Data Constraints',
    '## Environment / Platform Constraints',
    '## Setup / Fixtures Needed',
    '## Mandatory Coverage Candidates',
    '## Scenario Units',
    '```',
    '',
    'The `## Scenario Units` table MUST contain at least one mapped scenario row per `C<N>` candidate scenario in `## Mandatory Coverage Candidates`. Orphan candidates fail the downstream eval.',
    '',
    'Worked example (copy the column shape verbatim):',
    '',
    '    ## Mandatory Coverage Candidates',
    '',
    '    | id  | capability | rationale | scenario_refs |',
    '    | --- | ---------- | --------- | ------------- |',
    '    | C1  | Dashboard load | covers default entry | S1 |',
    '',
    '    ## Scenario Units',
    '',
    '    | id  | parent_capability | trigger | outcome | priority | source |',
    '    | --- | ----------------- | ------- | ------- | -------- | ------ |',
    '    | S1  | Dashboard load    | user opens the dashboard | dashboard renders within 3s | P1 | artifact_lookup#row3 |',
  ].join('\n')
  if (topics.length === 0) {
    return `${packPrelude}Read ${runDir}/context/artifact_lookup_${featureId}.md and write ${runDir}/context/coverage_ledger_${featureId}.md. Do not invent deep research unless the user request explicitly required it.${scaffold}`
  }
  const topicList = topics.join(' and ')
  return `${packPrelude}Read ${runDir}/context/artifact_lookup_${featureId}.md, write ${runDir}/context/deep_research_plan_${featureId}.md, perform Tavily-first deep research for ${topicList}, record the actual execution order in ${runDir}/context/deep_research_execution_${featureId}.json, use Confluence fallback only when the Tavily artifact records insufficiency, write ${runDir}/context/deep_research_synthesis_report_editor_${featureId}.md, and then write ${runDir}/context/coverage_ledger_${featureId}.md and ${runDir}/context/coverage_ledger_${featureId}.json.${scaffold}`
}
```

- [ ] **Step 5: Create `phaseDescriptions/phase4a.mjs`**

Create `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`. Copy the entire phase4a template literal from `promptBuilders.mjs:331-373` — including the multi-line worked example, the `featureTokenBlock` interpolation, and the `user_facing` conditional block. Wrap it in a single exported function that takes the same five-arg params as the descriptions object uses.

```javascript
// Phase 4a description builder — subcategory-only QA draft. Extracted
// from promptBuilders.mjs; keeps the same input contract as the original
// `descriptions.phase4a` branch.

export function buildPhase4aDescription({ featureId, runDir, paths, task, featureTokenBlock }) {
  return `Read the following source evidence artifacts completely before drafting — these are your primary coverage inputs:
- ${runDir}/context/confluence_design_${featureId}.md (if present)
- ${runDir}/context/jira_issue_${featureId}.md (if present)
- ${runDir}/context/jira_related_issues_${featureId}.md (if present)
- ${runDir}/context/deep_research_*.md (all, if present)
- ${runDir}/context/coverage_ledger_${featureId}.md — this is the floor (minimum coverage), NOT the ceiling
- ${runDir}/context/knowledge_pack_summary_${featureId}.md and knowledge_pack_retrieval_${featureId}.md (when a knowledge pack is active)

Then write a COMPREHENSIVE subcategory-only QA draft at ${paths.outputDraftPath}.

Coverage mandate:
- Extract EVERY distinct user-facing behavior from every source artifact, no matter how minor.
- For each behavior: cover all entry points, all user types, all data variants, all error/recovery paths.
- If confluence_design describes 20 behaviors, produce at least 20 scenario chains in the draft.
- Cover i18n: locale-aware verification for each dialog string added/changed in this release.
- Cover privilege boundaries: include scenarios for users with and without required privileges.
- Cover version/compatibility gates: scenarios for each version path mentioned in evidence.
- Do not stop once you exhaust coverage_ledger rows — continue until ALL evidence-backed behaviors are represented.
- When you encounter evidence about platform support (Workstation, iOS, Android), version upgrade paths, responsive UI behavior (mobile view, tablet view), or analytics tracking (Pendo), include those as subcategory-level scenarios. These will be grouped into standard checklist sections in Phase 4b.

CRITICAL — language at leaf level (indent ≥ 8 spaces): use plain user-observable language only. Never use camelCase identifiers, SDK class names, internal API tokens, or framework method names at leaf depth. Example wrong: "Open ExpressionConstantPopup and verify X-MSTR-AuthToken header". Example right: "Open the expression constant dialog and verify the authentication token header". Technical identifiers are only acceptable in scenario titles at subcategory depth (indent 4).

Scenario syntax (MANDATORY): Every scenario bullet MUST be prefixed with a priority tag of the form \`* <P0>\`, \`* <P1>\`, \`* <P2>\`, or \`* <P3>\` followed by plain-prose description. The downstream layering validator detects scenario bullet rows by matching \`<P\\d+>\` anywhere on the line (see qaPlanValidators.mjs); a bullet without a \`<P?>\` tag is treated as a non-scenario layer and counts as zero scenario coverage. Use \`<P3>\` for Out of Scope / lowest-signal scenarios that phase4b may group under Out of Scope / Assumptions. Worked example:

    - Report open
        - Happy path
            * <P0> open a saved report linked to a production dashboard and confirm data loads without errors
            * <P1> open a saved report from the library, see the last-saved layout render within 3 seconds
            * <P2> open a saved report with a stale data source, see a clear "refresh needed" banner
            * <P3> open a saved report with an experimental layout toggle and note any rendering differences

Stay below canonical top-layer grouping (subcategory-first). You may do one bounded supplemental research pass with shared skills when evidence is insufficient, save any new artifact under ${runDir}/context, and update artifact lookup references before finishing.${featureTokenBlock}${task?.feature_classification === 'user_facing' ? `

## Journey Synthesis Table (user-facing features only)

After identifying user journeys, emit a literal \`## Journey Synthesis Table\` heading in the draft followed by a markdown table with at least one row per journey. Required columns:

    journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification

See references/journey-synthesis-contract.md for format rules and N/A justification patterns. The \`## Journey Synthesis Table\` heading is preserved verbatim through later phases — if the heading is missing at phase4a, phase4a re-runs.

Concrete example row:
| Edit embedded report | Open report → Edit cell → Save draft | Network drop mid-save → Retry prompt shown | Save fails → Draft preserved locally | jira_issue_BCIN-7289.md §Acceptance Criteria | — |` : ''}`
}
```

**Critical:** copy the template literal contents from the current `promptBuilders.mjs` unchanged. Template literals are whitespace-sensitive — even a single trailing space change breaks byte-identity.

- [ ] **Step 6: Create `phaseDescriptions/phase4b.mjs`, `phase5a.mjs`, `phase5b.mjs`, `phase6.mjs`**

Repeat the Step 5 pattern for phase4b (lines 374-398 of `promptBuilders.mjs`), phase5a (lines 399-415), phase5b (line 416), and phase6 (lines 417-423). Each file:

- Exports one named function `buildPhase<X>Description({ featureId, runDir, paths, task, featureTokenBlock })` (for phase4b) or `({ featureId, runDir, paths, task })` (for phase5a/5b/6, which don't interpolate `featureTokenBlock`).
- Body is the bare template literal returned with `return \`…\``.

Phase5a, 5b, 6 don't use `featureTokenBlock` — omit it from their signature.

- [ ] **Step 7: Create `phaseDescriptions/index.mjs`**

Create `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/index.mjs`:

```javascript
// Aggregator for per-phase description builders. Each module exports one
// buildPhase<X>Description function. This module re-exports them under
// a single map so promptBuilders.mjs can dispatch by phaseId without a
// switch statement.
import { buildPhase3Description } from './phase3.mjs'
import { buildPhase4aDescription } from './phase4a.mjs'
import { buildPhase4bDescription } from './phase4b.mjs'
import { buildPhase5aDescription } from './phase5a.mjs'
import { buildPhase5bDescription } from './phase5b.mjs'
import { buildPhase6Description } from './phase6.mjs'

export { buildPhase3Description }

export const PHASE_DESCRIPTION_BUILDERS = {
  phase4a: buildPhase4aDescription,
  phase4b: buildPhase4bDescription,
  phase5a: buildPhase5aDescription,
  phase5b: buildPhase5bDescription,
  phase6: buildPhase6Description,
}
```

- [ ] **Step 8: Rewrite `buildPhaseTaskText` in `promptBuilders.mjs` to delegate**

Replace the `descriptions = { … }` literal in `promptBuilders.mjs:329-424` and the `buildPhase3Description` function at `promptBuilders.mjs:509-557` with imports from the new module:

a. Add an import near the top of `promptBuilders.mjs`:
```javascript
import { buildPhase3Description, PHASE_DESCRIPTION_BUILDERS } from './phaseDescriptions/index.mjs'
```

b. Delete the inline `function buildPhase3Description(...) { … }` block entirely (it is now in phase3.mjs and re-exported from the aggregator).

c. Replace the `descriptions = { … }` literal inside `buildPhaseTaskText` with:
```javascript
  const descriptions = {
    phase3: buildPhase3Description(featureId, runDir, task),
  }
  const builder = PHASE_DESCRIPTION_BUILDERS[phaseId]
  if (builder) {
    descriptions[phaseId] = builder({ featureId, runDir, paths, task, featureTokenBlock })
  }
```

d. Leave the rest of `buildPhaseTaskText` untouched — the `description = descriptions[phaseId]` lookup, the "Unsupported phase" error, the baseText template, and the `prependRoundFeedback` tail are unchanged.

- [ ] **Step 9: Run the byte-identical snapshot test without `-u`**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run scripts/test/phaseDescriptions.byteIdentical.test.mjs`

Expected: all 6 tests pass WITHOUT `-u`. If any test fails, the refactor changed prompt bytes somewhere — diff the failing snapshot against the template literal in the new module and fix the whitespace. Do NOT run with `-u` to "fix" the test; that defeats the parity guarantee.

- [ ] **Step 10: Run the full promptBuilders test suite**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd skills/qa-plan-orchestrator && npx vitest run scripts/test/promptBuilders.test.mjs`

Expected: every assertion from the existing 30+ tests passes. The Task 1/3/4 changes plus this refactor must all survive together.

- [ ] **Step 11: Run the full repo test suite**

Run: `source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/affectionate-almeida-4e9ed9 && npm test`

Expected: the same pass/fail pattern as the PR #114 baseline (2002 passing; TC-09 in `bin/qa-skills.test.mjs` is a known pre-existing failure unrelated to this PR and may stay red).

- [ ] **Step 12: Sanity-check the line count**

Run: `wc -l skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/*.mjs`

Expected: `promptBuilders.mjs` well under 724 (roughly 500), and the six per-phase files each under 150.

- [ ] **Step 13: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/ skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs skills/qa-plan-orchestrator/scripts/test/__snapshots__/
git commit -m "refactor(qa-plan-orchestrator): split promptBuilders phase descriptions (#113)

Move each phase3/4a/4b/5a/5b/6 description template into its own module
under scripts/lib/phaseDescriptions/. promptBuilders.mjs drops from 724
lines to ~500. Byte-identical snapshot test enforces prompt parity so
the split never silently alters subagent instructions. PR #114 review
follow-up (e)."
```

---

## Final verification

After all seven tasks land, run these three checks in order:

- [ ] **Full-repo test pass** — `source \"$HOME/.nvm/nvm.sh\" && nvm use 22 && npm test` — verify the same pass/fail count as the PR #114 baseline (the pre-existing `bin/qa-skills.test.mjs > TC-09` failure may remain; everything else should pass).

- [ ] **Line count** — `wc -l skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` — must be under 600 lines.

- [ ] **HANDOFF.md status update** — update `HANDOFF.md`'s "Optional follow-ups" section to mark (a)–(e) DONE with links to the new commit SHAs. Commit that update separately with message `docs: mark PR #114 follow-ups (a)-(e) as done`.

---

## Self-review checklist

- **Spec coverage:** every review finding (Important #1, #2; Minor #3, #4, #5, #6, #7) and HANDOFF item (a, b, c, d, e) maps to exactly one task. Deduped mapping is in the Scope summary table.
- **Placeholder scan:** zero "TBD"s, no "similar to Task N" — every task includes full code content.
- **Type consistency:** `renderDashboard` signature changes from `(benchmark)` to `(benchmark, options?)`; new option key `dashboardDir` appears in Task 5 code, test assertions, and README. `buildPhase<X>Description` export names follow the same pattern across phases 3/4a/4b/5a/5b/6.
- **Commit granularity:** one commit per task; all reference PR #114 and the follow-up letter.
