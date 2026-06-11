# 001 — In-place persistence probe — Implementation Plan

> **For the impl subagent:** REQUIRED SUB-SKILL — use `superpowers:subagent-driven-development` (or
> `superpowers:test-driven-development`) to execute this plan task-by-task. Strict TDD: write the
> failing test FIRST, watch it fail, then the minimum code to pass. Do NOT open a PR (the orchestrator
> ships).

**Goal:** Add the Phase-2 in-place persistence probe as **pure, unit-tested primitives + threading**
in `qa-browser-test`: a probe-block renderer, a `persists` deriver, scratch-object naming, and an
end-of-run GC command-builder — plus gating the probe block in `buildScenarioPrompt`. Live
`runStage.runExecution` activation (opts-population + GC execution) is intentionally **deferred** to
the same Plan-D live-wiring that already gates the Plan-C C3/C2 probes (see spec §6, AC#5/#6).

**Spec:** `docs/2026-06-11-qa-browser-phase2-oracle/items/001-spec.md` (design §6.8 / §6.1 / §8).

**Tech:** Node 22 ESM (`nvm use 22`; orchestrator shell is v20 — use only v20-safe APIs: `node:path`,
template strings, no top-level `Math.random`/`Date.now` in pure fns — take `rand` as a param). vitest
3.1.1. No new deps. All functions pure (no I/O) — the playwright-cli effects are driven by the
executor via the rendered recipe / by a live orchestrator via the built command list.

**Files**

| File | Change |
|---|---|
| `skills/qa-browser-test/scripts/lib/sessionName.mjs` | + `scratchPrefix(runDir)` and `deriveScratchObjectName(runDir, scenarioId, gen, rand)` (Task 1) |
| `skills/qa-browser-test/scripts/lib/executorProbes.mjs` | + `renderPersistenceProbeBlock()` and `scenarioPersists(scenario)` (Task 2) |
| `skills/qa-browser-test/scripts/lib/lanePreflight.mjs` | + `buildScratchGcCommands(runDir)` (Task 3) |
| `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs` | thread `persistenceProbeEnabled` into `buildScenarioPrompt` opts; inject the persistence block gated on `persistenceProbeEnabled && scenarioPersists(scenario)` (Task 4) |
| `skills/qa-browser-test/scripts/test/{sessionName,executorProbes,lanePreflight,scenarioRunner}.test.mjs` | extend existing test files |

---

### Task 1 — Scratch-object naming + prefix  (`sessionName.mjs`)

Mirrors `deriveLaneSessionName`: reuse `deriveSessionName(runDir)` for the run token so the base stays
shell-safe. The scratch name is `qa-<run>-scratch-<sid>-<gen>-<rand>`; `scratchPrefix` is the
GC matcher `qa-<run>-scratch-`. `rand` is a **parameter** (pure + testable; GC matches by prefix so the
exact suffix is irrelevant to cleanup).

- [ ] **Step 1 (red):** extend `skills/qa-browser-test/scripts/test/sessionName.test.mjs`:
```javascript
import { scratchPrefix, deriveScratchObjectName } from '../lib/sessionName.mjs'

describe('scratchPrefix', () => {
  it('is qa-<run>-scratch- built on the run session token', () => {
    expect(scratchPrefix('docs/2026-06-11-run')).toBe('qa-2026-06-11-run-scratch-')
  })
})

describe('deriveScratchObjectName', () => {
  it('formats qa-<run>-scratch-<sid>-<gen>-<rand> and starts with scratchPrefix', () => {
    const name = deriveScratchObjectName('docs/2026-06-11-run', 'c8p1-move', 2, 'ab12')
    expect(name).toBe('qa-2026-06-11-run-scratch-c8p1-move-2-ab12')
    expect(name.startsWith(scratchPrefix('docs/2026-06-11-run'))).toBe(true)
  })
  it('sanitizes scenario id + rand to shell-safe tokens', () => {
    const name = deriveScratchObjectName('docs/run', 'c8 p1/move!', 1, 'A/b 2')
    expect(name).toMatch(/^qa-run-scratch-[A-Za-z0-9_-]+-1-[A-Za-z0-9_-]+$/)
  })
  it('rejects a non-positive-integer generation', () => {
    expect(() => deriveScratchObjectName('docs/run', 'c1', 0, 'x')).toThrow(/generation/)
  })
})
```
- [ ] **Step 2 (green):** add to `sessionName.mjs`:
  - `scratchPrefix(runDir)` → `` `${deriveSessionName(runDir)}-scratch-` ``.
  - `deriveScratchObjectName(runDir, scenarioId, gen, rand)` — validate `gen` is a positive integer
    (mirror `deriveLaneSessionName`'s guard); sanitize `scenarioId` and `rand` with the same
    `[^A-Za-z0-9_-]+ → -` collapse used in `deriveSessionName`; return
    `` `${scratchPrefix(runDir)}${safeSid}-${gen}-${safeRand}` ``.
- [ ] **Step 3:** `npx vitest run scripts/test/sessionName.test.mjs` (from skill root) — green.

---

### Task 2 — Persistence-probe renderer + `persists` deriver  (`executorProbes.mjs`)

The renderer mirrors `renderC2ProbesBlock()` (heading + bullets + recipe). It must instruct: record
dirty state → **Save-As** a scratch (name supplied by Task 1) → **direct-Save** the scratch via the
**File menu → real-click "Save"** (Ctrl+S / JS-click are known to fail — repo memory
`mstr-library-editor-via-playwright`) → reopen + assert the change persisted AND the dirty flag
cleared → **delete the scratch** → **reload canonical `/edit`**. `scenarioPersists(scenario)` returns
true iff any step action/expected text matches a save verb.

- [ ] **Step 1 (red):** extend `executorProbes.test.mjs`:
```javascript
import { renderPersistenceProbeBlock, scenarioPersists } from '../lib/executorProbes.mjs'

describe('renderPersistenceProbeBlock', () => {
  it('drives scratch Save-As -> direct-Save -> assert persist+dirty-clear -> delete -> reload canonical', () => {
    const b = renderPersistenceProbeBlock()
    expect(b).toMatch(/save[- ]as/i)
    expect(b).toMatch(/scratch/i)
    expect(b).toMatch(/direct[- ]save/i)
    expect(b).toMatch(/dirty/i)
    expect(b).toMatch(/File menu/i)              // direct-Save via File menu, not Ctrl+S
    expect(b).toMatch(/reload .*canonical|reload .*\/edit/i)
    expect(b).toMatch(/delete/i)                  // scratch is deleted
    expect(b).toMatch(/never .*canonical|do not save the canonical/i) // isolation invariant
  })
})

describe('scenarioPersists', () => {
  it('true when a step action mentions a save', () => {
    expect(scenarioPersists({ steps: [{ action: 'Copy group to Chapter 7' }, { action: 'Save the dashboard' }] })).toBe(true)
  })
  it('false when no step mentions a save', () => {
    expect(scenarioPersists({ steps: [{ action: 'Duplicate the filter' }, { action: 'Inspect the copy' }] })).toBe(false)
  })
  it('is safe on a scenario with no steps', () => {
    expect(scenarioPersists({})).toBe(false)
    expect(scenarioPersists({ steps: [] })).toBe(false)
  })
})
```
- [ ] **Step 2 (green):** add both exports to `executorProbes.mjs`:
  - `renderPersistenceProbeBlock()` — a `## In-place persistence probe (...)` block covering every
    asserted keyword; explicitly state the **isolation invariant** (never Save the canonical object —
    only the scratch) and the §6.8 ordering. Note it is gated (preflight `persistenceProbeEnabled` +
    scenario `persists`).
  - `scenarioPersists(scenario)` — `const SAVE = /\b(save|save\s*as|direct[- ]?save|persist|ctrl\+s)\b/i`;
    return `(scenario?.steps || []).some(s => SAVE.test(`${s?.action ?? ''} ${s?.expected_result ?? ''}`))`.
- [ ] **Step 3:** `npx vitest run scripts/test/executorProbes.test.mjs` — green (existing C3/C2 tests stay green).

---

### Task 3 — End-of-run scratch GC command-builder  (`lanePreflight.mjs`)

Mirrors `buildEditorOpenCommands` / `buildSaveAsProbeCommands` (command builders live in this module).
Returns the playwright-cli call(s) a live orchestrator runs at end-of-run to list dashboards and
delete any matching `scratchPrefix(runDir)`. Prefix-scoped — cannot touch lane sessions or canonical.

- [ ] **Step 1 (red):** extend `lanePreflight.test.mjs`:
```javascript
import { buildScratchGcCommands } from '../lib/lanePreflight.mjs'

describe('buildScratchGcCommands', () => {
  it('builds a prefix-scoped scratch GC command carrying the qa-<run>-scratch- prefix', () => {
    const cmds = buildScratchGcCommands('docs/2026-06-11-run')
    expect(Array.isArray(cmds)).toBe(true)
    expect(cmds.length).toBeGreaterThanOrEqual(1)
    const flat = cmds.flat().join(' ')
    expect(flat).toContain('playwright-cli')
    expect(flat).toContain('qa-2026-06-11-run-scratch-')   // prefix-scoped: never bare qa- or a lane name
    expect(flat).not.toMatch(/-w\d/)                        // must not target lane sessions
  })
})
```
- [ ] **Step 2 (green):** add `buildScratchGcCommands(runDir)` to `lanePreflight.mjs`, importing
  `scratchPrefix` from `./sessionName.mjs`. Build a command (or list) that lists library objects and
  deletes those whose name starts with `scratchPrefix(runDir)` — e.g. a single
  `['playwright-cli', 'eval', '/* list dashboards; delete name.startsWith("<prefix>") */']` with the
  literal prefix interpolated so the prefix is asserted in the command text. Add a header comment that
  **live finalize wiring is deferred** to Plan-D live-activation (consistent with the deferred C3/C2
  activation), and that the GC is prefix-scoped + idempotent (no-op when no scratch objects exist).
- [ ] **Step 3:** `npx vitest run scripts/test/lanePreflight.test.mjs` — green.

---

### Task 4 — Gate the persistence block in `buildScenarioPrompt`  (`scenarioRunner.mjs`)

Additive: destructure `persistenceProbeEnabled = false` from `opts`; compute `persists` from the
scenario; render the block only when both hold. Default-off ⇒ today's prompt is byte-for-byte
unchanged. Do **not** touch the `runStage.mjs:1385` call site (live opts-population is deferred
Plan-D wiring — `c3Enabled` is likewise not populated there).

- [ ] **Step 1 (red):** extend `scenarioRunner.test.mjs` (it already imports `buildScenarioPrompt`):
```javascript
import { renderPersistenceProbeBlock } from '../lib/executorProbes.mjs'
const base = { id: 'c8p1-move', title: 'Move group', priority: 'P1',
  steps: [{ action: 'Move group to Chapter 7' }, { action: 'Save the dashboard' }] }
const opts = (extra) => ({ strategyTestRunDir: '/tmp/st', ...extra })

it('omits the persistence probe when persistenceProbeEnabled is false (default — back-compat)', () => {
  const p = buildScenarioPrompt(base, { url: 'u' }, '', true, '', opts())
  expect(p).not.toMatch(/In-place persistence probe/i)
})
it('injects the persistence probe when enabled AND the scenario has a Save step', () => {
  const p = buildScenarioPrompt(base, { url: 'u' }, '', true, '', opts({ persistenceProbeEnabled: true }))
  expect(p).toContain('In-place persistence probe')
})
it('omits the persistence probe when enabled but the scenario has no Save step', () => {
  const noSave = { ...base, steps: [{ action: 'Duplicate the filter' }] }
  const p = buildScenarioPrompt(noSave, { url: 'u' }, '', true, '', opts({ persistenceProbeEnabled: true }))
  expect(p).not.toMatch(/In-place persistence probe/i)
})
```
- [ ] **Step 2 (green):** in `buildScenarioPrompt`:
  - import `renderPersistenceProbeBlock, scenarioPersists` from `./executorProbes.mjs` (extend the
    existing import on line 18).
  - destructure: `const { strategyTestRunDir, c3Enabled = false, persistenceProbeEnabled = false } = opts`.
  - after the existing `probesSection` (line ~187): 
    `const persistenceSection = (persistenceProbeEnabled && scenarioPersists(scenario)) ? `\n${renderPersistenceProbeBlock()}\n` : ''`
  - insert `${persistenceSection}` into the template right after `${probesSection}` (before
    `${transientErrorsBlock()}`).
- [ ] **Step 3:** `npx vitest run scripts/test/scenarioRunner.test.mjs scripts/test/scenarioRunnerGate.test.mjs scripts/test/scenarioRunnerTransient.test.mjs` — green.

---

### Final verification (impl subagent runs before reporting)

1. From `skills/qa-browser-test`: `npx vitest run scripts/test/sessionName.test.mjs scripts/test/executorProbes.test.mjs scripts/test/lanePreflight.test.mjs scripts/test/scenarioRunner.test.mjs` — all green.
2. `git -C <repo-root> status --short` — confirm the 4 lib files + 4 test files are tracked (gitignore
   footgun: `git add -f` any silently-ignored new file — none expected, all are edits to existing files).
3. Report (<250 words): branch, commit SHA(s), per-file test counts, any plan deviations.

**Acceptance recap:** renderer + `scenarioPersists` + scratch naming + GC builder are pure & unit-tested;
`buildScenarioPrompt` gates the block on `persistenceProbeEnabled && persists`; default-off is
byte-identical to today; full qa-browser-test suite stays green. Live runStage/finalize activation is
the documented deferred Plan-D step.
