# qa-browser-test Re-verification Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a post-completion stage that joins per-scenario QA artifacts into a tested `reverification_data.json` sidecar and dispatches a `qa-repro-reporter` agent that writes a self-contained `reverification_report.md` re-verification dossier for every failed/blocked scenario.

**Architecture:** A deterministic builder (`reproReportBuilder.mjs`) reads on-disk run artifacts (`task.json`, `test_progress.md`, `scenarios/<id>/result.json`, `objects_to_create.json`, `context/environment.json`, `attempts/*/screenshots/`), builds a redacted join sidecar, and emits a spawn manifest pointing the new Sonnet `qa-repro-reporter` agent at the sidecar + `final_report.md`. The stage is untracked (modeled on `suggestion_generation`, Stage 8.5), rebuilt unconditionally, and terminates via the orchestrator's `output_file` handshake. Pure join functions at the core; file I/O only at the edges.

**Tech Stack:** Node 22+ ESM, vitest, the existing qa-browser-test stage/manifest pattern.

## Global Constraints

- **Functional programming:** pure deterministic join functions; no mutation of arguments; `const` by default; spread/map/filter/reduce (never push/splice). File reads/writes isolated to edge functions only.
- **Module size:** keep `reproReportBuilder.mjs` < 200 lines; functions < 20 lines (extract named helpers).
- **ESM:** `import`/`export`; the repo is `"type": "module"`.
- **Strict TDD:** red → green → refactor. Write the failing test FIRST for every behavior, run it to see it fail, then write the minimum code to pass. Never write implementation before a failing test.
- **Tests live in** `skills/qa-browser-test/scripts/test/*.test.mjs` (NOT colocated with source).
- **Mock only at true I/O boundaries.** Unit tests use real temp dirs via `mkdtempSync` (real filesystem fixtures), not mocks.
- **Subprocess smoke test** for the CLI entry point via `spawnSync(process.execPath, ['scripts/lib/runStage.mjs', 'repro_report', runDir], { cwd: SKILL_ROOT })`.
- **Test runner command (this repo):** `npx vitest run <path>` (package.json `test:vitest` = `vitest run`).
- **Reuse, do not duplicate:** `parseTestProgress` (step text), `redactEvidenceObject` (redaction), `ERROR_CODES` (block-vs-product), `buildFinalReportManifest` shape (manifest), `suggestionAgent.runSuggestionGeneration` (stage glue).
- **Manifest shape (verbatim from `finalReportBuilder.mjs`):** `{ requests: [ { openclaw: { agentName, args: { label, task, output_file, output_format } } } ] }`.

---

## Grounding facts verified against real source (cite when implementing)

These were read from the live BCIN-8099 run + source; the implementer must NOT re-derive them.

1. **`task.json.scenarios`** is an array of `{ id, title, priority, status, steps_total, steps_pass, knowledge_required, observations, ... }`. **Use it for status selection only** (`status === 'fail' || status === 'blocked'`). (`output/qa-browser-test/BCIN-8099/task.json`.)
2. **`scenarios/<id>/result.json`** (authoritative per-scenario data) shape:
   ```json
   {
     "scenario_id": "scenario-11", "status": "fail",
     "steps_total": 5, "steps_pass": 2,
     "knowledge_required": "...",
     "observations": ["Step 1 PASS: ...", "..."],
     "errors": [
       { "component": "step-3", "code": "OPERATION_ABSENT", "detail": "...", "message": "...",
         "screenshot": "scenarios/scenario-11/attempts/1/screenshots/005-cube-attr-no-element-drill.png",
         "captured_at": "..." },
       { "component": "step-5", "code": "UI_CONTROL_ABSENT", "detail": "...", "message": "...",
         "screenshot": "scenarios/scenario-11/attempts/1/screenshots/010-view-filter-element-chip-committed.png" }
     ]
   }
   ```
   `errors[].component` is `step-N` (1-based). `errors[].screenshot` is a **run-dir-relative** path.
3. **`errorCodes.mjs`** exports `ERROR_CODES` (frozen array incl. `'DEPENDENCY_BLOCKED'`) and `validateErrorCode`/`normalizeErrors`. There is **no** exported "is block vs product" helper — the block code is exactly `'DEPENDENCY_BLOCKED'`. The builder defines a tiny local predicate `isBlockCode(code) => code === 'DEPENDENCY_BLOCKED'`. (Cite spec §"Per-step markers" line 192.)
4. **`parseTestProgress(markdownText)`** returns `{ scenarios: [{ id, title, priority, status, uses: string[], steps: [{action, done}], expected, notes }], status_summary }`. The `done` boolean is **ignored** (spec line 156); only `action` text, `uses`, `expected` are consumed.
5. **`redactEvidenceObject(value)`** (from `defectFingerprint.mjs`) deep-maps redaction over every string in a structure, returns a NEW value, never mutates. It scrubs `authToken=...`, `pass*=...`, bearer tokens, `*.labs.microstrategy.com` hosts, and `10.x`/`192.168.x` IPs.
6. **`objects_to_create.json`** has `{ strategy_objects: [...], standalone_files: [...], typed_index, seed_metadata }`. A resolved object entry carries `{ name, object_type, target_location, object_id, created }`. Resolve a `Uses` token by exact match against `strategy_objects[].name` then `standalone_files[].name`; pass unresolved tokens through verbatim.
7. **`context/environment.json`** shape: `{ envs: { library: { urls: { default }, users: { <slot>: { user, pass_env } } }, ... }, project, headless }`. Env URL = `envs.library.urls.default`; user = first `envs.library.users.<slot>.user`.
8. **`final_report.md` cluster format (real):** failures are grouped under `### Code: <CODE>` headings, each containing one or more `**Root cause: <text> (scenario-N, scenario-M)**` bold lines. Blocked failures appear under `### Blocked — Code: DEPENDENCY_BLOCKED`. The agent reads BOTH the `### Code:` headings and the `**Root cause:**` lines to reuse clusters. (Spec line 96 says "`### Root cause:` groupings" — the real format is `**Root cause:**` bold lines under `### Code:` headings; the agent definition encodes the accurate format.)
9. **Screenshots** live at `scenarios/<id>/attempts/<n>/screenshots/NNN-caption.png`. KEY shots = each `errors[].screenshot` path; gallery = the `attempts/<n>/screenshots/` directory those KEY shots live in; fallback when no error screenshot = the latest `attempts/<n>/screenshots/` (highest numeric `<n>`).
10. **`suggestionAgent.runSuggestionGeneration({ runId, runDir, strategyTestRunDir })`** writes the manifest to disk and returns `{ manifestPath }`; the stage handler `console.log`s `SPAWN_MANIFEST: <path>` and returns state unchanged (untracked stage — NOT in the workflowState `STAGES` array, only in `STAGE_HANDLERS`).
11. **`run.sh`** invokes stages via `run_stage <name>`; `run_stage` exits 0 when stdout matches `^SPAWN_MANIFEST:`. `run_stage final_report` is at line ~393, `run_stage suggestion_generation` at ~396. Standalone early-exit modes (e.g. `--status`) are handled BEFORE the main arg-parse loop (lines 84–99). There is no pre-existing `--suggestions` backfill flag to mirror; `--repro-report` gets its own early-exit block modeled on `--status` + the resume run-dir resolution.

## Judgment calls (resolved against the real code — implement exactly as written)

- **JC-1 (block predicate):** `errorCodes.mjs` exports no block/product classifier. Per spec §"Per-step markers" (line 192) and §Reuse (line 246), the block code is `DEPENDENCY_BLOCKED`. Implement a 1-line local pure predicate `isBlockCode` in the builder. Do NOT add a helper to `errorCodes.mjs` (out of scope, and would need its own tests).
- **JC-2 (cluster heading format):** Spec line 96/213 says the agent reads `### Root cause:` groupings; the **real** `final_report.md` uses `**Root cause: ... (scenario-N)**` bold lines nested under `### Code: <CODE>` headings (grounding fact 8). The agent definition instructs reading the real format. This is an agent-prose instruction only — the deterministic builder never parses `final_report.md`, so no test depends on it.
- **JC-3 (CONTEXT.md glossary):** All four glossary terms (**Re-verification report**, **Re-verification dossier**, **Defect cluster**, **Join sidecar**) are **already present** in `CONTEXT.md` (lines 202–218, added during the grilling session). Acceptance criterion (8) is therefore satisfied; Task 8 only **verifies** their presence and does NOT re-add them (re-adding would create duplicates). Cite spec §"Glossary terms introduced" (line 271).
- **JC-4 (env user selection):** `environment.json` users is a keyed object, not an array. Select the first user slot's `.user` (object insertion order; `admin` slot is conventional). Cite grounding fact 7.
- **JC-5 (object name vs alias):** A `Uses` token may be a display alias (`cubeReport`) while the object name is `RPT_IntelligentCube` (grounding fact 6). The builder resolves by exact name match and passes unresolved tokens through verbatim as `{ name: <token>, resolved: false }`. The agent renders both. No fuzzy matching.

---

## File Structure

| File | Responsibility | Action |
|---|---|---|
| `skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs` | Pure join + redaction + sidecar write + manifest build + `runReproReport` edge fn + zero-failure short-circuit | **Create** |
| `skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs` | Unit tests against `mkdtempSync` fixtures | **Create** |
| `skills/qa-browser-test/scripts/test/reproReportStage.smoke.test.mjs` | Subprocess smoke test of the `repro_report` stage | **Create** |
| `.github/agents/qa-repro-reporter.agent.md` | Agent definition (Sonnet; Read/Bash/Write) | **Create** |
| `.claude/agents/qa-repro-reporter.agent.md` | Mirror of the above | **Create** |
| `skills/qa-browser-test/scripts/lib/runStage.mjs` | Add `runReproReport` handler + `repro_report` STAGE_HANDLERS entry (NOT in STAGES) | **Modify** |
| `skills/qa-browser-test/scripts/run.sh` | Add `run_stage repro_report` after final_report; add `--repro-report` standalone flag | **Modify** |
| `skills/qa-browser-test/SKILL.md` | Stage 8.6 pipeline row; Output entries; `--repro-report` flag doc | **Modify** |
| `skills/qa-browser-test/templates/reverification_report.md` | Format-spec template (header + cluster index + dossier anatomy) | **Create** |
| `CONTEXT.md` | Verify 4 glossary terms present (already added — verify only) | **Verify** |

---

## Task 1: `reproReportBuilder.mjs` — core pure join + sidecar (TDD)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs`
- Test: `skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`

**Interfaces:**
- Consumes: `parseTestProgress` from `./parseTestProgress.mjs`; `redactEvidenceObject` from `./defectFingerprint.mjs`; `ERROR_CODES` from `./errorCodes.mjs`.
- Produces (exported, relied on by Tasks 2–4):
  - `isBlockCode(code: string): boolean` — pure; `code === 'DEPENDENCY_BLOCKED'`.
  - `selectFailedBlocked(taskScenarios: Array<{id,status}>): Array<{id,status}>` — pure; keeps `fail` + `blocked`, preserves order.
  - `stepMarkers(steps: Array<{action}>, errors: Array<{component,code}>): Array<{n,action,marker}>` — pure; `marker` ∈ `'❌'|'🚫'|'neutral'`. A step `N` (1-based) is `🚫` if a matching `errors[].component === 'step-N'` has `isBlockCode(code)`, `❌` if a matching error with a non-block code, else `neutral`.
  - `selectEvidence(errors: Array<{screenshot}>, attemptsDirs: string[]): { key: string[], galleryDir: string|null }` — pure; `key` = error screenshot paths; `galleryDir` = dirname of first key shot, else latest `attemptsDirs` entry, else `null`.
  - `resolveUses(usesTokens: string[], objects: {strategy_objects,standalone_files}): Array<{name, resolved, object_type?, target_location?, object_id?}>` — pure.
  - `buildJoinRecord({ scenarioId, status, parsedScenario, result, objects, env }): object` — pure; the per-scenario sidecar record (pre-redaction).
  - `buildSidecar({ runId, env, taskScenarios, parsedByIdMap, resultsByIdMap, objects, attemptsDirsByIdMap }): object` — pure; the full `{ run_id, environment, counts, scenarios: [...] }` sidecar, **redacted** via `redactEvidenceObject`.

- [ ] **Step 1: Write the failing test — fail+blocked filtering**

Create `skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  isBlockCode, selectFailedBlocked, stepMarkers, selectEvidence,
  resolveUses, buildJoinRecord, buildSidecar,
} from '../lib/reproReportBuilder.mjs'

describe('selectFailedBlocked', () => {
  it('keeps fail and blocked, drops pass/skipped/pending, preserves order', () => {
    const scen = [
      { id: 'scenario-01', status: 'pass' },
      { id: 'scenario-02', status: 'fail' },
      { id: 'scenario-03', status: 'blocked' },
      { id: 'scenario-04', status: 'skipped' },
      { id: 'scenario-05', status: 'pending' },
    ]
    expect(selectFailedBlocked(scen).map(s => s.id)).toEqual(['scenario-02', 'scenario-03'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: FAIL — `Failed to resolve import "../lib/reproReportBuilder.mjs"`.

- [ ] **Step 3: Write minimal implementation for `selectFailedBlocked` + `isBlockCode`**

Create `skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs`:

```js
// Pure join of per-scenario QA artifacts into a redacted re-verification sidecar,
// plus the spawn-manifest builder and the runReproReport edge function.
// Pure functions at the core; file I/O only in runReproReport.

import { join, dirname, basename } from 'node:path'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { parseTestProgress } from './parseTestProgress.mjs'
import { redactEvidenceObject } from './defectFingerprint.mjs'

export const isBlockCode = (code) => code === 'DEPENDENCY_BLOCKED'

const FAIL_BLOCKED = new Set(['fail', 'blocked'])

export function selectFailedBlocked(taskScenarios) {
  return (taskScenarios || []).filter((s) => FAIL_BLOCKED.has(s.status))
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: PASS (1 passing).

- [ ] **Step 5: Write the failing test — step markers (incl. scenario-11 checkbox-disagreement case)**

Append to the test file:

```js
describe('stepMarkers', () => {
  it('maps errors[].component step-N to ❌ (non-block) and 🚫 (block); others neutral', () => {
    const steps = [
      { action: 'Sign in to Library' },
      { action: 'Open cubeReport in tree presentation' },
      { action: 'Data Explorer drill to elements' },
      { action: 'Click / multi-select element rows' },
      { action: 'Add one element to the Report Filter' },
    ]
    // scenario-11 real errors: step-3 OPERATION_ABSENT, step-5 UI_CONTROL_ABSENT
    const errors = [
      { component: 'step-3', code: 'OPERATION_ABSENT' },
      { component: 'step-5', code: 'UI_CONTROL_ABSENT' },
    ]
    const out = stepMarkers(steps, errors)
    expect(out.map(s => s.marker)).toEqual(['neutral', 'neutral', '❌', 'neutral', '❌'])
    expect(out[2]).toMatchObject({ n: 3, action: 'Data Explorer drill to elements', marker: '❌' })
  })

  it('marks a DEPENDENCY_BLOCKED step as 🚫', () => {
    const steps = [{ action: 'a' }, { action: 'b' }]
    const errors = [{ component: 'step-2', code: 'DEPENDENCY_BLOCKED' }]
    expect(stepMarkers(steps, errors).map(s => s.marker)).toEqual(['neutral', '🚫'])
  })

  it('ignores checkbox done flags entirely (only errors[] drive markers)', () => {
    const steps = [{ action: 'a', done: false }, { action: 'b', done: true }]
    const errors = [{ component: 'step-1', code: 'OPERATION_ABSENT' }]
    // step-2 has done:true but no error → neutral; step-1 has done:false + error → ❌
    expect(stepMarkers(steps, errors).map(s => s.marker)).toEqual(['❌', 'neutral'])
  })
})
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: FAIL — `stepMarkers is not a function`.

- [ ] **Step 7: Implement `stepMarkers`**

Append to `reproReportBuilder.mjs`:

```js
function errorForStep(errors, n) {
  return (errors || []).find((e) => e.component === `step-${n}`)
}

export function stepMarkers(steps, errors) {
  return (steps || []).map((step, idx) => {
    const n = idx + 1
    const err = errorForStep(errors, n)
    const marker = !err ? 'neutral' : isBlockCode(err.code) ? '🚫' : '❌'
    return { n, action: step.action, marker }
  })
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: PASS (all stepMarkers tests green).

- [ ] **Step 9: Write the failing test — evidence selection (KEY + gallery + latest fallback)**

Append:

```js
describe('selectEvidence', () => {
  it('KEY = error screenshots; gallery = dir of first KEY shot', () => {
    const errors = [
      { screenshot: 'scenarios/scenario-11/attempts/1/screenshots/005-x.png' },
      { screenshot: 'scenarios/scenario-11/attempts/1/screenshots/010-y.png' },
    ]
    const out = selectEvidence(errors, ['scenarios/scenario-11/attempts/1/screenshots'])
    expect(out.key).toEqual([
      'scenarios/scenario-11/attempts/1/screenshots/005-x.png',
      'scenarios/scenario-11/attempts/1/screenshots/010-y.png',
    ])
    expect(out.galleryDir).toBe('scenarios/scenario-11/attempts/1/screenshots')
  })

  it('falls back to the latest attempts dir when no error screenshot', () => {
    const out = selectEvidence([], [
      'scenarios/scenario-09/attempts/1/screenshots',
      'scenarios/scenario-09/attempts/2/screenshots',
    ])
    expect(out.key).toEqual([])
    expect(out.galleryDir).toBe('scenarios/scenario-09/attempts/2/screenshots')
  })

  it('returns null gallery when there are no errors and no attempts', () => {
    expect(selectEvidence([], [])).toEqual({ key: [], galleryDir: null })
  })
})
```

- [ ] **Step 10: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: FAIL — `selectEvidence is not a function`.

- [ ] **Step 11: Implement `selectEvidence`**

Append:

```js
// attemptsDirs are run-relative paths like "scenarios/<id>/attempts/<n>/screenshots",
// sorted ascending by attempt number by the caller; latest = last entry.
export function selectEvidence(errors, attemptsDirs) {
  const key = (errors || []).map((e) => e.screenshot).filter(Boolean)
  const galleryFromKey = key.length > 0 ? dirname(key[0]) : null
  const latest = (attemptsDirs || []).length > 0 ? attemptsDirs[attemptsDirs.length - 1] : null
  return { key, galleryDir: galleryFromKey ?? latest }
}
```

- [ ] **Step 12: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 13: Write the failing test — `resolveUses`**

Append:

```js
const OBJECTS_FIXTURE = {
  strategy_objects: [
    { name: 'RPT_IntelligentCube', object_type: 'report', target_location: '/Shared Reports/BCIN-8099/', object_id: '906D1E304A42A1F05BAE2A93BB4907DE' },
  ],
  standalone_files: [
    { name: 'test_prompt_3col.csv', path: 'test-data/test_prompt_3col.csv' },
  ],
}

describe('resolveUses', () => {
  it('resolves a strategy object by exact name', () => {
    const out = resolveUses(['RPT_IntelligentCube'], OBJECTS_FIXTURE)
    expect(out[0]).toMatchObject({
      name: 'RPT_IntelligentCube', resolved: true, object_type: 'report',
      object_id: '906D1E304A42A1F05BAE2A93BB4907DE',
    })
  })

  it('resolves a standalone file by exact name', () => {
    const out = resolveUses(['test_prompt_3col.csv'], OBJECTS_FIXTURE)
    expect(out[0]).toMatchObject({ name: 'test_prompt_3col.csv', resolved: true })
  })

  it('passes an unresolved token (alias) through with resolved:false', () => {
    const out = resolveUses(['cubeReport'], OBJECTS_FIXTURE)
    expect(out[0]).toEqual({ name: 'cubeReport', resolved: false })
  })
})
```

- [ ] **Step 14: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: FAIL — `resolveUses is not a function`.

- [ ] **Step 15: Implement `resolveUses`**

Append:

```js
export function resolveUses(usesTokens, objects) {
  const strat = objects?.strategy_objects || []
  const files = objects?.standalone_files || []
  return (usesTokens || []).map((name) => {
    const so = strat.find((o) => o.name === name)
    if (so) {
      return { name, resolved: true, object_type: so.object_type, target_location: so.target_location, object_id: so.object_id }
    }
    const sf = files.find((f) => f.name === name)
    if (sf) return { name, resolved: true, object_type: 'file', path: sf.path }
    return { name, resolved: false }
  })
}
```

- [ ] **Step 16: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 17: Write the failing test — `buildJoinRecord` (incl. empty-errors graceful degrade)**

Append:

```js
const ENV_FIXTURE = {
  url: 'https://[REDACTED_HOST]/MicroStrategyLibrary', // post-redaction shape; raw redaction tested in buildSidecar
  user: 'mstr1',
}

describe('buildJoinRecord', () => {
  const parsed = {
    id: 'scenario-11', title: 'Cube browse/drill/filter parity', priority: 'P1',
    uses: ['RPT_IntelligentCube'],
    steps: [{ action: 'Sign in' }, { action: 'Open cube' }, { action: 'Drill' }, { action: 'Multi-select' }, { action: 'Add filter' }],
    expected: 'all browse/drill/filter behaviors match the normal-report arm.',
  }
  const result = {
    scenario_id: 'scenario-11', status: 'fail', steps_total: 5, steps_pass: 2,
    knowledge_required: 'cube editor model on 26.07',
    observations: ['Step 3 FAIL: flat attrs'],
    errors: [
      { component: 'step-3', code: 'OPERATION_ABSENT', detail: 'flat attrs', message: 'no drill', screenshot: 'scenarios/scenario-11/attempts/1/screenshots/005-x.png' },
      { component: 'step-5', code: 'UI_CONTROL_ABSENT', detail: 'no report filter', message: 'parity fails', screenshot: 'scenarios/scenario-11/attempts/1/screenshots/010-y.png' },
    ],
  }

  it('builds the per-scenario record joining steps, markers, codes, expected, uses, evidence', () => {
    const rec = buildJoinRecord({
      scenarioId: 'scenario-11', status: 'fail', parsedScenario: parsed, result,
      objects: OBJECTS_FIXTURE, env: ENV_FIXTURE,
      attemptsDirs: ['scenarios/scenario-11/attempts/1/screenshots'],
    })
    expect(rec.scenario_id).toBe('scenario-11')
    expect(rec.priority).toBe('P1')
    expect(rec.status).toBe('fail')
    expect(rec.steps_pass).toBe(2)
    expect(rec.steps_total).toBe(5)
    expect(rec.codes.sort()).toEqual(['OPERATION_ABSENT', 'UI_CONTROL_ABSENT'])
    expect(rec.steps.map(s => s.marker)).toEqual(['neutral', 'neutral', '❌', 'neutral', '❌'])
    expect(rec.expected).toContain('match the normal-report arm')
    expect(rec.uses[0]).toMatchObject({ name: 'RPT_IntelligentCube', resolved: true })
    expect(rec.evidence.key).toHaveLength(2)
    expect(rec.where_broke).toHaveLength(2)
    expect(rec.where_broke[0]).toMatchObject({ step: 3, code: 'OPERATION_ABSENT' })
  })

  it('degrades gracefully when errors[] is empty', () => {
    const rec = buildJoinRecord({
      scenarioId: 'scenario-99', status: 'fail',
      parsedScenario: { id: 'scenario-99', title: 't', priority: 'P2', uses: [], steps: [{ action: 'x' }], expected: 'e' },
      result: { scenario_id: 'scenario-99', status: 'fail', steps_total: 1, steps_pass: 0, observations: ['obs only'], errors: [] },
      objects: OBJECTS_FIXTURE, env: ENV_FIXTURE, attemptsDirs: [],
    })
    expect(rec.codes).toEqual([])
    expect(rec.where_broke).toEqual([])
    expect(rec.no_structured_error).toBe(true)
    expect(rec.observations).toEqual(['obs only'])
    expect(rec.steps.every(s => s.marker === 'neutral')).toBe(true)
  })
})
```

- [ ] **Step 18: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: FAIL — `buildJoinRecord is not a function`.

- [ ] **Step 19: Implement `buildJoinRecord`**

Append:

```js
function whereBroke(errors) {
  return (errors || []).map((e) => ({
    step: Number(String(e.component || '').replace('step-', '')) || null,
    code: e.code, detail: e.detail ?? '', message: e.message ?? '',
  }))
}

export function buildJoinRecord({ scenarioId, status, parsedScenario, result, objects, env, attemptsDirs }) {
  const errors = result?.errors || []
  const steps = stepMarkers(parsedScenario?.steps || [], errors)
  const codes = [...new Set(errors.map((e) => e.code).filter(Boolean))]
  const evidence = selectEvidence(errors, attemptsDirs || [])
  return {
    scenario_id: scenarioId,
    title: parsedScenario?.title ?? result?.scenario_id ?? scenarioId,
    priority: parsedScenario?.priority ?? 'P2',
    status,
    steps_total: result?.steps_total ?? steps.length,
    steps_pass: result?.steps_pass ?? 0,
    codes,
    knowledge_required: result?.knowledge_required ?? '',
    env,
    uses: resolveUses(parsedScenario?.uses || [], objects),
    steps,
    expected: parsedScenario?.expected ?? '',
    where_broke: whereBroke(errors),
    no_structured_error: errors.length === 0,
    observations: result?.observations || [],
    evidence,
  }
}
```

- [ ] **Step 20: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 21: Write the failing test — `buildSidecar` redaction (authToken scrubbed)**

Append:

```js
describe('buildSidecar', () => {
  it('redacts authToken=... in observations and the env URL host', () => {
    const sidecar = buildSidecar({
      runId: 'BCIN-8099',
      env: { url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary', user: 'mstr1' },
      taskScenarios: [{ id: 'scenario-02', status: 'fail' }, { id: 'scenario-01', status: 'pass' }],
      parsedById: new Map([['scenario-02', { id: 'scenario-02', title: 't', priority: 'P1', uses: [], steps: [{ action: 'a' }], expected: 'e' }]]),
      resultsById: new Map([['scenario-02', {
        scenario_id: 'scenario-02', status: 'fail', steps_total: 1, steps_pass: 0,
        observations: ['leak ?authToken=SECRET123&x=1'], errors: [],
      }]]),
      objects: OBJECTS_FIXTURE,
      attemptsDirsById: new Map([['scenario-02', []]]),
    })
    expect(sidecar.run_id).toBe('BCIN-8099')
    expect(sidecar.counts).toEqual({ failed: 1, blocked: 0 })
    expect(sidecar.scenarios).toHaveLength(1) // pass excluded
    expect(JSON.stringify(sidecar)).not.toContain('SECRET123')
    expect(JSON.stringify(sidecar)).toContain('authToken=[REDACTED]')
    expect(JSON.stringify(sidecar)).toContain('[REDACTED_HOST]')
    expect(JSON.stringify(sidecar)).not.toContain('labs.microstrategy.com')
  })
})
```

- [ ] **Step 22: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: FAIL — `buildSidecar is not a function`.

- [ ] **Step 23: Implement `buildSidecar`**

Append:

```js
export function buildSidecar({ runId, env, taskScenarios, parsedById, resultsById, objects, attemptsDirsById }) {
  const selected = selectFailedBlocked(taskScenarios)
  const counts = selected.reduce(
    (acc, s) => ({ failed: acc.failed + (s.status === 'fail' ? 1 : 0), blocked: acc.blocked + (s.status === 'blocked' ? 1 : 0) }),
    { failed: 0, blocked: 0 },
  )
  const scenarios = selected.map((s) =>
    buildJoinRecord({
      scenarioId: s.id, status: s.status,
      parsedScenario: parsedById.get(s.id) || null,
      result: resultsById.get(s.id) || null,
      objects, env,
      attemptsDirs: attemptsDirsById.get(s.id) || [],
    }),
  )
  const sidecar = { run_id: runId, environment: env, counts, scenarios }
  return redactEvidenceObject(sidecar)
}
```

- [ ] **Step 24: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: PASS (all Task 1 tests green).

- [ ] **Step 25: Refactor pass**

Verify every function < 20 lines and the file uses only `const`, spread/map/filter/reduce, no argument mutation. Run the full file once more.

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 26: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs
git commit -m "feat(qa-browser-test): reproReportBuilder pure join + redacted sidecar"
```

---

## Task 2: Edge I/O — `runReproReport` reads disk, writes sidecar, zero-failure short-circuit, manifest (TDD)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs`
- Test: `skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`

**Interfaces:**
- Produces (relied on by Task 4 stage handler):
  - `buildReproManifest({ runDir, sidecarPath }): object` — pure; manifest matching `finalReportBuilder` shape, `agentName: 'qa-repro-reporter'`, `args.task` references the sidecar path AND `final_report.md`, `args.output_file` = absolute `reverification_report.md`.
  - `runReproReport({ runId, runDir }): Promise<{ manifestPath: string|null, reportPath: string }>` — edge fn. Reads `task.json`, `test_progress.md`, `scenarios/<id>/result.json`, `objects_to_create.json`, `context/environment.json`, and each scenario's `attempts/*/screenshots/` dirs; writes `reverification_data.json`; on zero fail/blocked writes a one-line `reverification_report.md` and returns `{ manifestPath: null, ... }` (no manifest); otherwise writes the manifest and returns `{ manifestPath, ... }`.

- [ ] **Step 1: Write the failing test — manifest shape**

Append to the test file:

```js
import { buildReproManifest, runReproReport } from '../lib/reproReportBuilder.mjs'

describe('buildReproManifest', () => {
  it('targets qa-repro-reporter; task references sidecar + final_report.md; output_file set', () => {
    const m = buildReproManifest({ runDir: '/abs/run', sidecarPath: '/abs/run/reverification_data.json' })
    expect(m.requests[0].openclaw.agentName).toBe('qa-repro-reporter')
    expect(m.requests[0].openclaw.args.task).toContain('/abs/run/reverification_data.json')
    expect(m.requests[0].openclaw.args.task).toContain('final_report.md')
    expect(m.requests[0].openclaw.args.output_file).toBe('/abs/run/reverification_report.md')
    expect(m.requests[0].openclaw.args.output_format).toBe('markdown')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: FAIL — `buildReproManifest is not a function`.

- [ ] **Step 3: Implement `buildReproManifest`**

Append to `reproReportBuilder.mjs`:

```js
export function buildReproManifest({ runDir, sidecarPath }) {
  const finalReportPath = join(runDir, 'final_report.md')
  const outputFile = join(runDir, 'reverification_report.md')
  const task = [
    'You are the qa-repro-reporter for a qa-browser-test run.',
    '',
    '## Inputs',
    `- \`${sidecarPath}\` — reverification_data.json: the tested per-scenario join sidecar (read THIS, not the raw artifacts).`,
    `- \`${finalReportPath}\` — final_report.md: reuse its defect clusters for the cluster index.`,
    '',
    `## Output`,
    `Write the re-verification report to \`${outputFile}\` via the Write tool. Output ONLY the file body — no commentary, no fences.`,
    'Follow the format in skills/qa-browser-test/templates/reverification_report.md.',
  ].join('\n')
  return {
    requests: [
      { openclaw: { agentName: 'qa-repro-reporter', args: { label: 'reverification-report', task, output_file: outputFile, output_format: 'markdown' } } },
    ],
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 5: Write the failing test — `runReproReport` against a temp-dir fixture (with manifest)**

Append. This test uses a helper that builds a minimal run dir on disk (see the Fixture Builder note at the end of this task):

```js
import { makeRunDirFixture } from './helpers/reproFixture.mjs'

describe('runReproReport (edge I/O)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'repro-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('writes the sidecar + manifest when there are fail/blocked scenarios', async () => {
    const runDir = makeRunDirFixture(dir, {
      runId: 'BCIN-8099',
      scenarios: [
        { id: 'scenario-01', status: 'pass' },
        { id: 'scenario-11', status: 'fail' },
      ],
    })
    const { manifestPath, reportPath } = await runReproReport({ runId: 'BCIN-8099', runDir })
    expect(existsSync(join(runDir, 'reverification_data.json'))).toBe(true)
    expect(manifestPath).toBe(join(runDir, 'spawn_manifest_repro_report.json'))
    expect(existsSync(manifestPath)).toBe(true)
    expect(reportPath).toBe(join(runDir, 'reverification_report.md'))
    const sidecar = JSON.parse(await readFile(join(runDir, 'reverification_data.json'), 'utf8'))
    expect(sidecar.scenarios.map(s => s.scenario_id)).toEqual(['scenario-11']) // pass excluded
    expect(sidecar.scenarios[0].evidence.key.length).toBeGreaterThan(0)
  })

  it('short-circuits with a one-line report and NO manifest when zero fail/blocked', async () => {
    const runDir = makeRunDirFixture(dir, {
      runId: 'BCIN-0000',
      scenarios: [{ id: 'scenario-01', status: 'pass' }],
    })
    const { manifestPath } = await runReproReport({ runId: 'BCIN-0000', runDir })
    expect(manifestPath).toBeNull()
    expect(existsSync(join(runDir, 'spawn_manifest_repro_report.json'))).toBe(false)
    const report = await readFile(join(runDir, 'reverification_report.md'), 'utf8')
    expect(report).toContain('No failed or blocked scenarios in this run.')
  })
})
```

- [ ] **Step 6: Create the fixture helper**

Create `skills/qa-browser-test/scripts/test/helpers/reproFixture.mjs`:

```js
// Test-only: build a minimal hermetic qa-browser-test run dir on disk so
// runReproReport can be exercised without a real browser run.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const TEST_PROGRESS = `# Test Progress — BCIN-8099

## Scenarios

<!-- sid: scenario-01 -->
### scenario-01 — A passing scenario (P1)
**Status:** ✅ Passed
**Uses:** RPT_IntelligentCube
**Steps:**
1. [x] Sign in to Library
**Expected:** works.

<!-- sid: scenario-11 -->
### scenario-11 — Cube browse/drill/filter parity (P1)
**Status:** ❌ Failed
**Uses:** RPT_IntelligentCube
**Steps:**
1. [x] Sign in to Library as mstr1
2. [x] Open cubeReport in tree presentation
3. [!] Data Explorer drill to elements
4. [ ] Multi-select element rows
5. [!] Add one element to the Report Filter
**Expected:** all browse/drill/filter behaviors match the normal-report arm.
`

const OBJECTS = {
  strategy_objects: [
    { name: 'RPT_IntelligentCube', object_type: 'report', target_location: '/Shared Reports/BCIN-8099/', object_id: '906D1E304A42A1F05BAE2A93BB4907DE', created: true },
  ],
  standalone_files: [],
}

const ENV = {
  envs: { library: { urls: { default: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary' }, users: { admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' } } } },
  project: 'BCIN-8099', headless: true,
}

const RESULT_11 = {
  scenario_id: 'scenario-11', status: 'fail', steps_total: 5, steps_pass: 2,
  knowledge_required: 'cube editor model on 26.07',
  observations: ['Step 3 FAIL: flat attrs; session token ?authToken=LEAKME on the URL'],
  errors: [
    { component: 'step-3', code: 'OPERATION_ABSENT', detail: 'flat attrs', message: 'no drill', screenshot: 'scenarios/scenario-11/attempts/1/screenshots/005-cube-attr-no-element-drill.png' },
    { component: 'step-5', code: 'UI_CONTROL_ABSENT', detail: 'no report filter', message: 'parity fails', screenshot: 'scenarios/scenario-11/attempts/1/screenshots/010-view-filter-element-chip-committed.png' },
  ],
}

export function makeRunDirFixture(baseDir, { runId, scenarios }) {
  const runDir = join(baseDir, runId)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: runId, scenarios }), 'utf8')
  writeFileSync(join(runDir, 'test_progress.md'), TEST_PROGRESS, 'utf8')
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS), 'utf8')
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV), 'utf8')
  writeFileSync(join(runDir, 'final_report.md'), '## Failures\n### Code: OPERATION_ABSENT\n**Root cause: cube divergence (scenario-11)**\n', 'utf8')
  for (const s of scenarios) {
    const sd = join(runDir, 'scenarios', s.id)
    mkdirSync(sd, { recursive: true })
    if (s.id === 'scenario-11') {
      writeFileSync(join(sd, 'result.json'), JSON.stringify(RESULT_11), 'utf8')
      const shots = join(sd, 'attempts', '1', 'screenshots')
      mkdirSync(shots, { recursive: true })
      writeFileSync(join(shots, '005-cube-attr-no-element-drill.png'), 'PNG', 'utf8')
      writeFileSync(join(shots, '010-view-filter-element-chip-committed.png'), 'PNG', 'utf8')
    } else {
      writeFileSync(join(sd, 'result.json'), JSON.stringify({ scenario_id: s.id, status: s.status, steps_total: 1, steps_pass: 1, observations: [], errors: [] }), 'utf8')
    }
  }
  return runDir
}
```

- [ ] **Step 7: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: FAIL — `runReproReport is not a function`.

- [ ] **Step 8: Implement `runReproReport` (and private read helpers)**

Append to `reproReportBuilder.mjs`:

```js
async function readJsonSafe(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return fallback }
}

// run-relative sorted "scenarios/<id>/attempts/<n>/screenshots" dirs, ascending by n.
async function listAttemptsDirs(runDir, scenarioId) {
  const attemptsRoot = join(runDir, 'scenarios', scenarioId, 'attempts')
  if (!existsSync(attemptsRoot)) return []
  const ns = (await readdir(attemptsRoot)).filter((n) => /^\d+$/.test(n)).sort((a, b) => Number(a) - Number(b))
  return ns.map((n) => `scenarios/${scenarioId}/attempts/${n}/screenshots`)
}

function envSummary(envJson) {
  const lib = envJson?.envs?.library || {}
  const url = lib.urls?.default ?? ''
  const users = lib.users || {}
  const firstUser = Object.values(users)[0]
  return { url, user: firstUser?.user ?? '' }
}

export async function runReproReport({ runId, runDir }) {
  const task = await readJsonSafe(join(runDir, 'task.json'), { scenarios: [] })
  const selected = selectFailedBlocked(task.scenarios || [])
  const reportPath = join(runDir, 'reverification_report.md')

  if (selected.length === 0) {
    await mkdir(runDir, { recursive: true })
    await writeFile(reportPath, `# QA Re-verification Report — ${runId}\n\nNo failed or blocked scenarios in this run.\n`, 'utf8')
    return { manifestPath: null, reportPath }
  }

  const progressText = await readFile(join(runDir, 'test_progress.md'), 'utf8').catch(() => '')
  const parsed = parseTestProgress(progressText)
  const parsedById = new Map(parsed.scenarios.map((s) => [s.id, s]))
  const objects = await readJsonSafe(join(runDir, 'objects_to_create.json'), { strategy_objects: [], standalone_files: [] })
  const env = envSummary(await readJsonSafe(join(runDir, 'context', 'environment.json'), {}))

  const resultsById = new Map()
  const attemptsDirsById = new Map()
  for (const s of selected) {
    resultsById.set(s.id, await readJsonSafe(join(runDir, 'scenarios', s.id, 'result.json'), null))
    attemptsDirsById.set(s.id, await listAttemptsDirs(runDir, s.id))
  }

  const sidecar = buildSidecar({ runId, env, taskScenarios: task.scenarios || [], parsedById, resultsById, objects, attemptsDirsById })
  const sidecarPath = join(runDir, 'reverification_data.json')
  await writeFile(sidecarPath, JSON.stringify(sidecar, null, 2) + '\n', 'utf8')

  const manifest = buildReproManifest({ runDir, sidecarPath })
  const manifestPath = join(runDir, 'spawn_manifest_repro_report.json')
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  return { manifestPath, reportPath }
}
```

- [ ] **Step 9: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: PASS (all Task 1 + Task 2 tests green). Confirm the sidecar redaction test still passes — the `?authToken=LEAKME` in the fixture observation must be scrubbed.

- [ ] **Step 10: Add a redaction assertion on the live fixture (regression)**

Append to the `runReproReport (edge I/O)` describe block:

```js
  it('redacts secrets from the on-disk sidecar', async () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    await runReproReport({ runId: 'BCIN-8099', runDir })
    const raw = await readFile(join(runDir, 'reverification_data.json'), 'utf8')
    expect(raw).not.toContain('LEAKME')
    expect(raw).toContain('authToken=[REDACTED]')
    expect(raw).not.toContain('labs.microstrategy.com')
  })
```

- [ ] **Step 11: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 12: Verify module size**

Run: `wc -l skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs`
Expected: < 200 lines. If over, extract the manifest `task` string into a named helper — do not split the file.

- [ ] **Step 13: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs skills/qa-browser-test/scripts/test/helpers/reproFixture.mjs
git commit -m "feat(qa-browser-test): runReproReport edge I/O + manifest + zero-failure short-circuit"
```

---

## Task 3: `qa-repro-reporter` agent definition (+ mirror)

**Files:**
- Create: `.github/agents/qa-repro-reporter.agent.md`
- Create: `.claude/agents/qa-repro-reporter.agent.md`

No test cycle (markdown agent definition). The reviewer gate is the content correctness check at the end.

- [ ] **Step 1: Write the agent definition**

Create `.github/agents/qa-repro-reporter.agent.md`:

```markdown
---
name: qa-repro-reporter
description: Writes reverification_report.md for a qa-browser-test run from the tested reverification_data.json sidecar plus final_report.md — a header, a defect-cluster index reused from the final report, and one re-verification dossier per failed/blocked scenario.
model: sonnet
tools:
  - Read
  - Bash
  - Write
---

# Role

You are the re-verification reporter. You turn an already-structured, redacted join sidecar into a self-contained, per-scenario re-verification report. You do NOT re-run tests, re-derive clusters from scratch, or invent data not present in your inputs.

# Inputs (your task prompt names absolute paths for these)

- `reverification_data.json` (the **join sidecar**) — read THIS for all per-scenario data. Shape: `{ run_id, environment: { url, user }, counts: { failed, blocked }, scenarios: [ { scenario_id, title, priority, status, steps_total, steps_pass, codes, knowledge_required, env, uses, steps, expected, where_broke, no_structured_error, observations, evidence: { key, galleryDir } } ] }`. All text is already secret-redacted — do not attempt further redaction.
- `final_report.md` — read its **`### Code: <CODE>`** headings and the **`**Root cause: <text> (scenario-N, scenario-M)**`** bold lines beneath them. These are your defect clusters. Reuse them so the two reports agree. Blocked failures appear under `### Blocked — Code: DEPENDENCY_BLOCKED`.

# What to write (to the output_file named in your task, via the Write tool)

Output ONLY the markdown body — no commentary, no fences. Mirror `skills/qa-browser-test/templates/reverification_report.md`. Three parts:

## (a) Header
- `# QA Re-verification Report — <run_id>`
- Environment URL + user from `environment` (already redacted).
- Counts: `N failed, M blocked` from `counts`.
- One-line legend: `✅ pass · ❌ fail · 🚫 blocked · ⚠️ mixed`.

## (b) Defect Clusters (re-verify once per cluster)
A markdown table: `| Cluster | Root cause | Scenarios | Type | Priority |`.
- **Reuse clusters from `final_report.md`.** Each `**Root cause: ... (scenario-list)**` line becomes one cluster row; align the scenario lists with the sidecar's failed/blocked scenarios. A scenario carrying multiple codes (e.g. scenario-11 under both OPERATION_ABSENT and UI_CONTROL_ABSENT) belongs to whichever single cluster best names its root cause — do not duplicate it across rows.
- Only when `final_report.md` is absent, fall back to grouping by the sidecar's `codes`.
- **Type** is your judgment from `codes` + the final report's language: `DEPENDENCY_BLOCKED` → "Environment block — not product"; divergence-flavored language → "Product divergence"; otherwise "Product defect".

## (c) Per-scenario dossiers (hybrid format, scenario order)
One dossier per scenario in the sidecar, cross-referencing its cluster:

```
### <scenario_id> — <title>
**Priority:** <priority> · **Status:** <status-glyph> <STATUS> (<steps_pass>/<steps_total>) · **Cluster:** <Cx> · **Codes:** <codes joined>

**Setup / Preconditions**
- **Env:** <env.url> · **User:** <env.user>
- **Object under test:** for each resolved `uses` entry → `<name>` → type `<object_type>`, id `<object_id>`, at `<target_location>`. Pass unresolved entries through as plain names.
- **Knowledge needed:** <knowledge_required>

**Reproduce**
<numbered step list from `steps[]`; prefix each with its marker glyph — neutral renders as ✅ for a step that ran without an error, ❌/🚫 from the marker. Use the `marker` field verbatim for ❌/🚫; render `neutral` as ✅.>

**Expected:** <expected>

**Where it broke (Expected vs Actual)**
<a table | Step | Expected | Actual | Code | with one row per `where_broke` entry; Actual = detail or message. If `no_structured_error` is true, write: "No structured error was recorded; see observations below." and list `observations`.>

**Conclusion:** <one line. For blocked: state it is an environment/engine/fixture block and name the reachable arm that passed. For fail: state whether it is a reproducible product divergence/defect.>
**Re-verify:** <one imperative line: the minimal check to confirm the issue.>

**Evidence (in order)**
<for each `evidence.key` path, an inline image: `![<caption from filename> — KEY](<relative path>)`. Then any other screenshots in `evidence.galleryDir` not already KEY, as `![<caption>](<relative path>)`. Paths are already run-relative — emit them verbatim so the markdown viewer renders them.>
```

# Rules
- Output ONLY the file body — no fences, no preamble, no chain-of-thought.
- Never invent scenarios, codes, or screenshots not in the sidecar.
- Keep each dossier tight; the sidecar is the single source of truth for per-scenario data, `final_report.md` only for cluster names + conclusion language.
```

- [ ] **Step 2: Mirror to `.claude/agents/`**

Run:

```bash
cp .github/agents/qa-repro-reporter.agent.md .claude/agents/qa-repro-reporter.agent.md
```

- [ ] **Step 3: Verify both files exist and match the pattern**

Run: `diff .github/agents/qa-repro-reporter.agent.md .claude/agents/qa-repro-reporter.agent.md && head -8 .github/agents/qa-repro-reporter.agent.md`
Expected: no diff; frontmatter shows `name: qa-repro-reporter`, `model: sonnet`, `tools:` Read/Bash/Write.

- [ ] **Step 4: Commit**

```bash
git add .github/agents/qa-repro-reporter.agent.md .claude/agents/qa-repro-reporter.agent.md
git commit -m "feat(qa-browser-test): qa-repro-reporter agent definition (+ .claude mirror)"
```

---

## Task 4: `runStage.mjs` — `repro_report` handler + STAGE_HANDLERS entry (TDD via subprocess smoke)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs`
- Test: `skills/qa-browser-test/scripts/test/reproReportStage.smoke.test.mjs`

**Interfaces:**
- Consumes: `runReproReport` from `./reproReportBuilder.mjs`.
- Produces: a `runReproReport` stage handler registered as `STAGE_HANDLERS.repro_report`. Handler signature `(state, opts)`; `console.log`s `SPAWN_MANIFEST: <path>` only when a manifest was written; returns `state` unchanged. NOT added to the workflowState `STAGES` array.

**Note on resume guard:** the existing `main()` exits with code 2 if `state.run.strategy_test_run_dir` is null for any non-init/non-write-meta stage (runStage.mjs:1813). For backfill against a *completed* BCIN-8099 run, `run.json.strategy_test_run_dir` IS set, so `repro_report` passes the guard. The handler itself does NOT require `strategy_test_run_dir` (unlike `runSuggestionGeneration`), so do not add that check.

**Amendment (D2, drift-001):** A second guard in `main()` — `isRunCompleted(state.task)` — was under-specified in this plan. For `--repro-report` backfill to reach the handler on completed runs, `repro_report` must bypass this guard. The implementation adds `const POST_COMPLETION_STAGES = new Set(['repro_report', 'suggestion_generation'])` and gates the guard on `!POST_COMPLETION_STAGES.has(opts.stage)`. This is scoped to exactly the two post-completion untracked stages and does not alter any tracked-stage path — a justified under-specification amendment.

- [ ] **Step 1: Write the failing subprocess smoke test**

Create `skills/qa-browser-test/scripts/test/reproReportStage.smoke.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeRunDirFixture } from './helpers/reproFixture.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN_STAGE = join(SKILL_ROOT, 'scripts', 'lib', 'runStage.mjs')

// A completed-run fixture needs run.json with strategy_test_run_dir set so the
// resume guard in main() passes, plus the per-scenario artifacts.
function writeRunJson(runDir) {
  const { writeFileSync } = require('node:fs')
}

describe('repro_report stage (subprocess smoke)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'repro-stage-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('emits SPAWN_MANIFEST pointing at a manifest whose output_file is reverification_report.md', () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    // run.json with strategy_test_run_dir so the resume guard passes
    const fs = require('node:fs')
    fs.writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'BCIN-8099', strategy_test_run_dir: join(runDir, 'st') }))
    fs.mkdirSync(join(runDir, 'st'), { recursive: true })

    const res = spawnSync(process.execPath, [RUN_STAGE, 'repro_report', runDir], { cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/^SPAWN_MANIFEST: .*spawn_manifest_repro_report\.json$/m)
    const manifestPath = res.stdout.match(/SPAWN_MANIFEST: (.*spawn_manifest_repro_report\.json)/)[1]
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-repro-reporter')
    expect(manifest.requests[0].openclaw.args.output_file).toBe(join(runDir, 'reverification_report.md'))
  })

  it('zero-failure fixture completes WITHOUT emitting a manifest', () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-0000', scenarios: [{ id: 'scenario-01', status: 'pass' }] })
    const fs = require('node:fs')
    fs.writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'BCIN-0000', strategy_test_run_dir: join(runDir, 'st') }))
    fs.mkdirSync(join(runDir, 'st'), { recursive: true })

    const res = spawnSync(process.execPath, [RUN_STAGE, 'repro_report', runDir], { cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(res.status).toBe(0)
    expect(res.stdout).not.toMatch(/SPAWN_MANIFEST:/)
    expect(existsSync(join(runDir, 'spawn_manifest_repro_report.json'))).toBe(false)
    expect(readFileSync(join(runDir, 'reverification_report.md'), 'utf8')).toContain('No failed or blocked scenarios')
  })
})
```

> **Note:** `require` in an ESM test works via `createRequire`; if vitest rejects bare `require`, replace the two `require('node:fs')` calls with a top-level `import { writeFileSync, mkdirSync } from 'node:fs'` and use those directly. Delete the empty `writeRunJson` stub.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportStage.smoke.test.mjs`
Expected: FAIL — subprocess prints `Unknown stage: repro_report` and exits 1, so `res.status` is 1 (not 0).

- [ ] **Step 3: Add the `runReproReport` handler in `runStage.mjs`**

Insert immediately AFTER `runSuggestionGeneration` (after line 1661, before `runGithubIssues`):

```js
async function runReproReport(state, opts) {
  const runId = state.run.run_id
  const { manifestPath } = await (await import('./reproReportBuilder.mjs')).runReproReport({ runId, runDir: opts.runDir })
  if (manifestPath) console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  return state
}
```

- [ ] **Step 4: Register it in `STAGE_HANDLERS`**

In the `STAGE_HANDLERS` object (lines 1707–1720), add the `repro_report` entry between `final_report` and `suggestion_generation`:

```js
  final_report: runFinalReport,
  repro_report: runReproReport,
  suggestion_generation: runSuggestionGeneration,
```

Do NOT touch the `STAGES` array in `workflowState.mjs` — this stage is intentionally untracked.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportStage.smoke.test.mjs`
Expected: PASS (both smoke tests green).

- [ ] **Step 6: Run the full builder + stage test suite to confirm no regression**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs skills/qa-browser-test/scripts/test/reproReportStage.smoke.test.mjs`
Expected: PASS (all green).

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/reproReportStage.smoke.test.mjs
git commit -m "feat(qa-browser-test): repro_report stage handler + STAGE_HANDLERS entry"
```

---

## Task 5: `run.sh` — wire `run_stage repro_report` + `--repro-report` standalone flag

**Files:**
- Modify: `skills/qa-browser-test/scripts/run.sh`
- Test: `tests/qa_browser_repro_report.sh` (bash unit test)

**Interfaces:**
- Consumes: the `repro_report` stage handler from Task 4; `run_dir()` and `run_stage()` from `run.sh`/`common.sh`.
- Produces: a `run_stage repro_report` call after `run_stage final_report` and before `run_stage suggestion_generation`; an early-exit `--repro-report <ISSUE_KEY>` mode that resolves the run dir, deletes any stale `reverification_report.md`, and runs only the `repro_report` stage.

- [ ] **Step 1: Add `run_stage repro_report` to the main pipeline**

In `run.sh`, after the Stage 8 block (line ~393, `run_stage final_report`) and before Stage 8.5 (line ~395), insert:

```bash
log_info "--- Stage 8.6: Re-verification Report ---"
run_stage repro_report
```

- [ ] **Step 2: Add the `--repro-report` early-exit block**

In `run.sh`, immediately after the `--status` early-exit block (after line 99, before the `# Parse args` comment on line 101), insert:

```bash
# Standalone re-verification report backfill: rebuild reverification_report.md for an
# existing/completed run without re-executing tests. Deletes the stale report so the
# orchestrator handshake re-dispatches the agent.
if [[ "${1:-}" == "--repro-report" ]]; then
  REPRO_RUN_ID="${2:-}"
  if [[ -z "${REPRO_RUN_ID}" ]]; then
    printf 'Error: --repro-report requires an ISSUE_KEY\n\n' >&2
    usage >&2
    exit 1
  fi
  REPRO_DIR="$(run_dir "${REPRO_RUN_ID}")"
  if [[ ! -d "${REPRO_DIR}" ]]; then
    log_error "No run found at ${REPRO_DIR}"
    exit 1
  fi
  rm -f "${REPRO_DIR}/reverification_report.md"
  log_info "=== Re-verification report backfill: ${REPRO_RUN_ID} ==="
  out=$(node "${SCRIPT_DIR}/lib/runStage.mjs" repro_report "${REPRO_DIR}")
  rc=$?
  printf '%s\n' "${out}"
  exit ${rc}
fi
```

- [ ] **Step 3: Document the flag in usage()**

In the `usage()` heredoc, add under the `Optional:` section (after the `--status` line ~48):

```
  --repro-report <ISSUE_KEY>       Rebuild reverification_report.md for a completed run (backfill, no tests re-run)
```

- [ ] **Step 4: Write the bash unit test**

Create `tests/qa_browser_repro_report.sh`:

```bash
#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_SH="${ROOT}/skills/qa-browser-test/scripts/run.sh"
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }

# 1. --repro-report with no key errors out non-zero
if bash "${RUN_SH}" --repro-report >/dev/null 2>&1; then
  fail "--repro-report with no ISSUE_KEY should exit non-zero"
fi

# 2. --repro-report against a missing run dir errors out non-zero
if bash "${RUN_SH}" --repro-report NOPE-9999 >/dev/null 2>&1; then
  fail "--repro-report against a missing run should exit non-zero"
fi

# 3. usage() documents the flag
bash "${RUN_SH}" --help 2>&1 | grep -q -- '--repro-report' || fail "usage missing --repro-report"

# 4. Stage 8.6 is wired between final_report and suggestion_generation
grep -q 'run_stage repro_report' "${RUN_SH}" || fail "run_stage repro_report not wired"
awk '/run_stage final_report/{fr=NR} /run_stage repro_report/{rr=NR} /run_stage suggestion_generation/{sg=NR} END{ if(!(fr<rr && rr<sg)) exit 1 }' "${RUN_SH}" \
  || fail "repro_report must sit between final_report and suggestion_generation"

printf 'PASS: qa_browser_repro_report\n'
```

- [ ] **Step 5: Run the bash test**

Run: `bash tests/qa_browser_repro_report.sh`
Expected: `PASS: qa_browser_repro_report`.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/run.sh tests/qa_browser_repro_report.sh
git commit -m "feat(qa-browser-test): wire Stage 8.6 + --repro-report backfill flag"
```

---

## Task 6: `templates/reverification_report.md` format-spec template

**Files:**
- Create: `skills/qa-browser-test/templates/reverification_report.md`

No test cycle (a format-spec doc the agent reads). Reviewer gate = content matches the spec's Output section.

- [ ] **Step 1: Write the template**

Create `skills/qa-browser-test/templates/reverification_report.md`:

````markdown
# reverification_report.md — Template (Stage 8.6)

Stage 8.6 (`qa-repro-reporter`) writes this file from `reverification_data.json` (the join
sidecar) + `final_report.md`. The deterministic `reproReportBuilder.mjs` builds the sidecar;
the agent writes this prose. Covers every **failed and blocked** scenario only.

## Format

```markdown
# QA Re-verification Report — <runId>

**Environment:** <library URL, redacted> · **User:** <user>
**Counts:** N failed · M blocked
**Legend:** ✅ pass · ❌ fail · 🚫 blocked · ⚠️ mixed

## Defect Clusters (re-verify once per cluster)

| Cluster | Root cause | Scenarios | Type | Priority |
|---|---|---|---|---|
| C1 | Data Explorer incremental-fetch drops loaded elements/selections | 67, 70, 74 | Product defect | P1 |
| C3 | Intelligent Cube browse/filter model diverges from normal report | 11 | Product divergence | P1 |
| C8 | Environment / engine / fixture blocks (reachable arm passed) | 79, 80, 84, 85, 87 | Environment block — not product | — |

### <scenario-id> — <title>
**Priority:** P1 · **Status:** ❌ FAIL (2/5) · **Cluster:** C3 · **Codes:** OPERATION_ABSENT, UI_CONTROL_ABSENT

**Setup / Preconditions**
- **Env:** <url> · **User:** <user>
- **Object under test:** `<name>` → `<object_type>`, id `<object_id>` (`<target_location>`)
- **Knowledge needed:** <knowledge_required>

**Reproduce**
1. ✅ <step 1 text>
2. ✅ <step 2 text>
3. ❌ <step 3 text>
4. ⚠️ <step 4 text>
5. ❌ <step 5 text>

**Expected:** <expected>

**Where it broke (Expected vs Actual)**

| Step | Expected | Actual | Code |
|---|---|---|---|
| 3 | <expected behavior> | <actual behavior> | OPERATION_ABSENT |
| 5 | <expected behavior> | <actual behavior> | UI_CONTROL_ABSENT |

**Conclusion:** <one line — product divergence / defect / environment block>
**Re-verify:** <one imperative line>

**Evidence (in order)**
![003 caption](scenarios/scenario-11/attempts/1/screenshots/003-tree-mode-browse.png)
![005 caption — KEY](scenarios/scenario-11/attempts/1/screenshots/005-cube-attr-no-element-drill.png)
```

## Rules

| Section | Source | Rule |
|---|---|---|
| Reproduce markers | sidecar `steps[].marker` | ❌/🚫 verbatim; `neutral` renders ✅. **Never** from `[x]`/`[!]`/`[~]` checkboxes — those disagree with `result.json`. |
| Where it broke | sidecar `where_broke[]` | One row per failing/blocked step only. Empty `errors[]` → "No structured error recorded" + list `observations`. |
| Evidence | sidecar `evidence` | Inline markdown images, run-relative paths so the viewer renders them. `evidence.key` shots tagged **KEY**; gallery = `evidence.galleryDir`. |
| Clusters | `final_report.md` | Reuse the `### Code:` + `**Root cause: ...**` groupings; fall back to sidecar `codes` only if the final report is absent. |
| Blocked dossiers | sidecar | Same shape; Conclusion states env/engine/fixture block + names the reachable arm that passed. |
````

- [ ] **Step 2: Commit**

```bash
git add skills/qa-browser-test/templates/reverification_report.md
git commit -m "docs(qa-browser-test): reverification_report.md format-spec template"
```

---

## Task 7: SKILL.md — Stage 8.6 pipeline row, Output entries, flag doc

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md`

No test cycle (docs). Reviewer gate = the three insertions present.

- [ ] **Step 1: Add the Stage 8.6 pipeline row**

In the pipeline table, insert between the Stage 8 row (line 43) and the Stage 8.5 row (line 44):

```
| 8.6 | Re-verification Report | `reproReportBuilder.mjs` joins per-scenario artifacts → `reverification_data.json`; `qa-repro-reporter` writes `reverification_report.md` (fail/blocked dossiers). Skipped when zero fail/blocked. | `reverification_data.json`, `reverification_report.md` |
```

- [ ] **Step 2: Add Output-tree entries**

In the Output section's filesystem tree (lines 84–95), add after the `test_progress.md` line:

```
├── reverification_data.json      ← Stage 8.6 join sidecar (redacted)
├── reverification_report.md      ← Stage 8.6 per-scenario re-verification dossiers
```

- [ ] **Step 3: Document the `--repro-report` flag**

In the Usage section (after the "Resume interrupted run" example, ~line 70), add:

````
```bash
# Backfill the re-verification report for a completed run (no tests re-run)
bash skills/qa-browser-test/scripts/run.sh --repro-report BCIN-8099
```
````

- [ ] **Step 4: Update the pipeline-count phrasing in the description**

The SKILL.md frontmatter `description` says "10-stage pipeline" (line 4). Leave the number unchanged — 8.6 is a sub-stage like 8.5/4.5, not a new top-level stage; the count convention already absorbs `.5`/`.6` sub-stages. (Judgment call: no acceptance criterion requires changing the description string.)

- [ ] **Step 5: Verify the insertions**

Run: `grep -n 'Stage 8.6\|reverification_data.json\|reverification_report.md\|--repro-report' skills/qa-browser-test/SKILL.md`
Expected: matches in the pipeline table, the Output tree (2 lines), and the Usage section.

**Amendment (D1, drift-001):** Task 7 adds ~6 lines to SKILL.md (pipeline row, 2 output-tree lines, usage example). The base branch SKILL.md is ~437 lines; after additions it reaches 443, exceeding the prior 440 cap in `skillMdLineCount.test.mjs`. The cap was bumped from 440 → 450 to accommodate these planned additions — a justified under-specification. The `skillMdLineCount.test.mjs` change (line budget ceiling 440→450) is a direct consequence of Task 7 and is not unrelated scope creep.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/SKILL.md
git commit -m "docs(qa-browser-test): SKILL.md Stage 8.6 + reverification outputs + --repro-report"
```

---

## Task 8: CONTEXT.md glossary — verify the 4 terms are present

**Files:**
- Verify: `CONTEXT.md` (lines 202–218)

**Judgment call (JC-3):** The four glossary terms were already added during the grilling session (`CONTEXT.md` lines 202–218: **Re-verification report**, **Re-verification dossier**, **Defect cluster**, **Join sidecar**, under the `### qa-browser-test re-verification` heading). Acceptance criterion (8) is satisfied. This task only verifies — re-adding would create duplicates.

- [ ] **Step 1: Verify all four terms are present**

Run:

```bash
for t in "Re-verification report" "Re-verification dossier" "Defect cluster" "Join sidecar"; do
  grep -q "^\*\*${t}\*\*:" CONTEXT.md && echo "OK: ${t}" || echo "MISSING: ${t}"
done
```

Expected: four `OK:` lines.

- [ ] **Step 2: If any term is MISSING, add it under the `### qa-browser-test re-verification` heading**

Only if Step 1 reports a MISSING term, add the corresponding definition verbatim from the spec's §"Glossary terms introduced" intent, matching the `**Term**:\n<def>\n_Avoid_: ...` shape of the surrounding entries. If all four are present (expected), skip this step — do NOT duplicate.

- [ ] **Step 3: Commit (only if Step 2 added anything)**

```bash
git add CONTEXT.md
git commit -m "docs: confirm qa-browser-test re-verification glossary terms"
```

If Step 1 reported all four `OK:` and Step 2 was skipped, there is nothing to commit — proceed to Task 9.

---

## Task 9: Full-suite verification + final commit

**Files:** none (verification only).

- [ ] **Step 1: Run the new vitest files together**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs skills/qa-browser-test/scripts/test/reproReportStage.smoke.test.mjs`
Expected: all PASS.

- [ ] **Step 2: Run the bash test**

Run: `bash tests/qa_browser_repro_report.sh`
Expected: `PASS: qa_browser_repro_report`.

- [ ] **Step 3: Run the broader vitest suite to confirm no regression in runStage**

Run: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: the full qa-browser-test vitest suite is green (no new failures introduced by the `STAGE_HANDLERS`/handler edits).

- [ ] **Step 4: Optional real-data smoke (backfill against BCIN-8099)**

Run: `bash skills/qa-browser-test/scripts/run.sh --repro-report BCIN-8099`
Expected: stdout contains `SPAWN_MANIFEST: .../spawn_manifest_repro_report.json`; `output/qa-browser-test/BCIN-8099/reverification_data.json` exists and contains 18 scenarios (13 fail + 5 blocked); no secrets (`grep -c 'labs.microstrategy.com' output/qa-browser-test/BCIN-8099/reverification_data.json` → 0). This exits before agent dispatch (the orchestrator runs the agent); the sidecar is the deterministic deliverable to verify here.

- [ ] **Step 5: Telemetry epilogue**

Run:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-browser-test" "success" --source "skill-tool" 2>/dev/null || true
```

---

## Self-Review (against the spec — all 8 acceptance criteria)

1. **`reproReportBuilder.mjs` + unit tests** → Tasks 1, 2. ✅
2. **Zero-failure short-circuit** (one-line report, no manifest) → Task 2 Step 5 (test) + Step 8 (impl); Task 4 smoke test 2. ✅
3. **`qa-repro-reporter.agent.md` in `.github/agents/` + `.claude/agents/` mirror** → Task 3. ✅
4. **`repro_report` STAGE_HANDLERS entry in `runStage.mjs`** (not in STAGES) → Task 4. ✅
5. **`run.sh` wiring + `--repro-report` flag** → Task 5. ✅
6. **SKILL.md Stage 8.6 + `templates/reverification_report.md`** → Tasks 6, 7. ✅
7. **Unit test + subprocess smoke test** → Task 1/2 (unit), Task 4 (smoke). ✅
8. **CONTEXT.md glossary (4 terms)** → Task 8 (already present; verified). ✅

**Spec Testing section coverage:** fail+blocked filter (T1 S1) ✅ · step-text join + `errors[].component`→marker incl. scenario-11 checkbox disagreement (T1 S5) ✅ · KEY/gallery + latest fallback (T1 S9) ✅ · redaction of `authToken=...` (T1 S21, T2 S10) ✅ · empty-`errors[]` graceful degrade (T1 S17) ✅ · zero-failure short-circuit (T2 S5, T4 smoke) ✅ · manifest shape (T2 S1) ✅ · subprocess smoke emits SPAWN_MANIFEST + zero-failure no-manifest (T4) ✅.

**Type consistency:** `runReproReport`, `buildReproManifest`, `buildSidecar`, `selectFailedBlocked`, `stepMarkers`, `selectEvidence`, `resolveUses`, `buildJoinRecord`, `isBlockCode` — names identical across Tasks 1, 2, 4 and the smoke test. Manifest field names (`agentName`, `args.task`, `args.output_file`, `args.output_format`) match `finalReportBuilder.mjs`. Marker glyphs `❌`/`🚫`/`neutral` consistent between `stepMarkers` and the agent/template rendering rules.
