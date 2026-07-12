# `Iterates:` Dimension-Declaration Grammar Chain — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a sibling declaration grammar `- Iterates: <dimension-id> = <value>; <value>; …` and wire it end-to-end — qa-browser-test parser recognizes it, phase-4a drafting mandate forces enumerate/iterate/disposition per spine dimension, phase-6 validator proves each value row per-value and hard-fails off-menu dimension-ids/values, phase-2.5 spine lint rejects `;`-in-value, phase-5a reviewer guards lazy iteration.

**Architecture:** Parser-lenient / validator-strict (ADR 0012). The qa-browser-test parser (`parseQaPlan.mjs`) exposes structured `iterates: [{dimension, values[]}]` on each scenario (additive to `matrix`); it never rejects — a malformed line degrades to a plain step. All enforcement lives in two strict, deterministic points that own the vocabulary: phase-6 (`spineCoverageValidator.mjs` — per-value proof + off-menu hard-fail) and phase-2.5 (`runPhase2_5.mjs` `validateSpineShape` — `;`-lint). The grammar string is byte-identical to the already-merged rubric v3 rule 3 (item 002). Executor-side per-value expansion is a documented consumer non-goal, NOT implemented.

**Tech Stack:** Node 22+ (ESM), vitest. Pure functions, no mocks. Spec: `docs/2026-07-12-oracle-recall-refine-gate/items/003-spec.md` (17 ACs). ADR: `docs/adr/0018-declared-dimension-iteration-is-credited-coverage.md`.

## Global Constraints

- **Grammar string is byte-identical across all sites.** The literal `- Iterates: <dimension-id> = <value>; <value>; …` — where the trailing `…` is **U+2026** (bytes `e2 80 a6`), NOT three ASCII dots — is the canonical string embedded in rubric v3 rule 3 at `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md` line 51. The phase-4a mandate, phase-4a contract, and phase-4b preservation clause MUST embed the exact same bytes. **Never retype the `…` by hand; copy the line from `goldenOracle.md`.** A byte-match test (Task 5) enforces this by extracting the canonical line from the rubric at runtime.
- **Zero BCIN-8337 / zero specific dimension id or value in any code path.** The parser is schema-shaped; the validators read `spine.dimensions`; the lint iterates `values[]`. BCIN-8337 is the calibration fixture only.
- **Node via nvm.** Source it in every shell: `export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"` (confirmed Node v25.8.1).
- **Test runners (verified against this repo):**
  - qa-browser-test tests — from repo root: `npx vitest run skills/qa-browser-test/scripts/test/<file>.test.mjs` (there is NO qa-browser-test-local `package.json`; the single root `vitest.config.js` scopes by path).
  - qa-plan-orchestrator tests — from **REPO ROOT**: `npx vitest run skills/qa-plan-orchestrator/scripts/test/<file>.test.mjs` (a skill-local cwd false-fails subprocess smoke tests — pre-existing artifact; always run from repo root).
- **Additive schema.** `iterates` is a new, always-present (possibly empty) scenario field; it does not change `matrix`, `steps`, `rawText`, or existing consumers.
- **Validator tightening is deliberate and breaking.** `validateSpineCoverage` moves from "mapped ⇒ covered" to "mapped-AND-proven ⇒ covered" for dimension-value rows. Three existing tests in `spineCoverageValidator.test.mjs` assume bare-mapping coverage and MUST be updated (Task 2, Step 1). This is the P1b fix.

---

## File Structure

| File | Responsibility | Task |
|---|---|---|
| `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs` | recognize `Iterates:` leaves, emit `iterates: [{dimension, values[]}]`, header/non-goal note | 1 |
| `skills/qa-browser-test/scripts/test/parseQaPlan.iterates.test.mjs` (new) | parser case matrix — absent/single/multiple/subset/malformed/parens+spaces | 1 |
| `skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs` | per-value proof + off-menu Iterates hard-fail | 2, 3 |
| `skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs` | update 3 existing tests + new per-value/off-menu tests | 2, 3 |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:1524` | thread `spine.dimensions` into `validateVocabulary` | 3 |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs` `validateSpineShape` | `;`-in-value lint | 4 |
| `skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs` (new) | lint tests | 4 |
| `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs` | `## Dimension iteration` drafting block | 5 |
| `skills/qa-plan-orchestrator/references/phase4a-contract.md` | `## Dimension Iteration` section + Forbidden Structure entry | 5 |
| `skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs` | grammar byte-match test | 5 |
| `skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` | regen after phase4a/4b edits (`-u`) | 5, 6 |
| `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs` | `Iterates:` preservation clause | 6 |
| `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md` | enumerate-vs-iterate guard line | 7 |
| `skills/qa-plan-orchestrator/references/review-rubric-phase6.md` | Off-Menu section names Iterates hard-fail | 7 |
| `skills/qa-plan-orchestrator/scripts/test/iteratesDocs.presence.test.mjs` (new) | doc-presence assertions (ACs 15/16) | 7 |
| `skills/qa-plan-orchestrator/scripts/test/spineCoverage.fixture.test.mjs` (new) | bare-sampled fails / iterate passes (AC 17) | 8 |

**Already delivered by the grill (do NOT recreate):** `docs/adr/0018-declared-dimension-iteration-is-credited-coverage.md` and the `### Dimension iteration (Iterates grammar)` CONTEXT.md glossary block already exist at HEAD. Task 7 only *verifies* their presence; it does not author them. (Spec AC 16 lists them as deliverables, but the grill committed them ahead of this plan — see Report note.)

---

## Task 1: Parser recognizer + `iterates` emission (qa-browser-test)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`
- Test: `skills/qa-browser-test/scripts/test/parseQaPlan.iterates.test.mjs` (create)

**Interfaces:**
- Produces: `parseQaPlan(md).scenarios[i].iterates` — `Array<{dimension: string, values: string[]}>`, always present (empty `[]` when no declaration line). Consumed by Task 2/3 validators and the Task 8 fixture.

- [ ] **Step 1: Write the failing parser test file**

Create `skills/qa-browser-test/scripts/test/parseQaPlan.iterates.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { parseQaPlan } from '../lib/parseQaPlan.mjs'

// Category=0 spaces, Subcategory=4, Scenario=8, leaf=12, expected=16 (repo convention).
const scenario = (titleLine, ...leaves) =>
  ['Plan', '- C', '    - S', `        - ${titleLine}`, ...leaves.map((l) => `            ${l}`)].join('\n')

describe('parseQaPlan — Iterates: declaration (item 003)', () => {
  it('absent: no declaration line → iterates [] and all leaves are steps', () => {
    const { scenarios } = parseQaPlan(scenario('Absent <P1>', '- Do a thing', '    - It works'))
    expect(scenarios[0].iterates).toEqual([])
    expect(scenarios[0].steps.map((s) => s.action)).toEqual(['Do a thing'])
  })

  it('single: one Iterates line (no Applies-to), N values → one entry; the line is not a step', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Single <P1>',
      '- Iterates: metric-data-type = Integer; HTML; Big Decimal',
      '- For each declared value, sort it',
      '    - Rows reorder',
    ))
    expect(scenarios[0].iterates).toEqual([
      { dimension: 'metric-data-type', values: ['Integer', 'HTML', 'Big Decimal'] },
    ])
    expect(scenarios[0].steps.map((s) => s.action)).toEqual(['For each declared value, sort it'])
    expect(scenarios[0].matrix).toEqual([])
  })

  it('Applies-to then Iterates: both declaration lines parse out of the step list', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Both <P1>',
      '- Applies to: Library-Report/authoring',
      '- Iterates: metric-data-type = Integer; HTML',
      '- For each declared value, sort it',
      '    - Rows reorder',
    ))
    expect(scenarios[0].matrix).toEqual([{ surface: 'Library-Report', mode: 'authoring' }])
    expect(scenarios[0].iterates).toEqual([{ dimension: 'metric-data-type', values: ['Integer', 'HTML'] }])
    expect(scenarios[0].steps.map((s) => s.action)).toEqual(['For each declared value, sort it'])
  })

  it('multiple: two Iterates lines on one scenario → one entry per line, order preserved', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Multi <P1>',
      '- Iterates: metric-data-type = Integer; HTML',
      '- Iterates: object-type = Metric; Attribute',
      '- Do it',
      '    - ok',
    ))
    expect(scenarios[0].iterates).toEqual([
      { dimension: 'metric-data-type', values: ['Integer', 'HTML'] },
      { dimension: 'object-type', values: ['Metric', 'Attribute'] },
    ])
  })

  it('subset: a line declaring 3 of a dimension\'s 4 values parses all 3 (totality is the validator\'s job)', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Subset <P1>',
      '- Iterates: object-type = Metric; Attribute; Consolidation',
      '- Do it',
      '    - ok',
    ))
    expect(scenarios[0].iterates[0].values).toEqual(['Metric', 'Attribute', 'Consolidation'])
  })

  it('parens+spaces: values with parentheses/spaces and a hyphenated dimension id survive verbatim', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Parens <P1>',
      '- Iterates: column-axis-sortable-object-type = Metric (new capability); Attribute; Consolidation',
      '- Do it',
      '    - ok',
    ))
    expect(scenarios[0].iterates).toEqual([{
      dimension: 'column-axis-sortable-object-type',
      values: ['Metric (new capability)', 'Attribute', 'Consolidation'],
    }])
  })

  it('malformed (no "="): not emitted; falls through as an ordinary step (lenient, ADR 0012)', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Malformed <P1>',
      '- Iterates: no-equals-sign-here',
      '- Real step',
      '    - ok',
    ))
    expect(scenarios[0].iterates).toEqual([])
    expect(scenarios[0].steps.map((s) => s.action)).toContain('Iterates: no-equals-sign-here')
    expect(scenarios[0].steps.map((s) => s.action)).toContain('Real step')
  })

  it('malformed (empty dimension): falls through as a step', () => {
    const { scenarios } = parseQaPlan(scenario('EmptyDim <P1>', '- Iterates:  = Integer; HTML', '- Real step', '    - ok'))
    expect(scenarios[0].iterates).toEqual([])
  })

  it('malformed (zero non-empty values): falls through as a step', () => {
    const { scenarios } = parseQaPlan(scenario('ZeroVals <P1>', '- Iterates: metric-data-type = ', '- Real step', '    - ok'))
    expect(scenarios[0].iterates).toEqual([])
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"; npx vitest run skills/qa-browser-test/scripts/test/parseQaPlan.iterates.test.mjs`
Expected: FAIL — every case fails because `scenarios[0].iterates` is `undefined` (field does not exist yet); `toEqual([])` / `toEqual([...])` mismatch `undefined`.

- [ ] **Step 3: Add the `ITERATES_RE` constant**

In `parseQaPlan.mjs`, after line 53 `const APPLIES_TO_RE = /^Applies to:\s*/`, add:

```javascript
const ITERATES_RE = /^Iterates:\s*/
```

- [ ] **Step 4: Add the `parseIteratesLine` helper**

In `parseQaPlan.mjs`, immediately after `parseMatrixLine` (which ends at line 67, the closing `}`), add:

```javascript
// Pure: parse "column-axis-sortable-object-type = Metric (new capability); Attribute"
// into { dimension, values[] }. Split on the FIRST "=" (dimension ids never contain
// "="); values split on ";". Inner chars (parens, spaces, "/") preserved verbatim.
// Malformed (no "=", empty dimension, or zero non-empty values) → null; the caller
// then degrades the leaf to a plain step (parser lenient, ADR 0012).
function parseIteratesLine(text) {
  const body = text.replace(ITERATES_RE, '')
  const eq = body.indexOf('=')
  if (eq === -1) return null
  const dimension = body.slice(0, eq).trim()
  if (!dimension) return null
  const values = body.slice(eq + 1).split(';').map((v) => v.trim()).filter(Boolean)
  if (values.length === 0) return null
  return { dimension, values }
}
```

- [ ] **Step 5: Consume the contiguous `Iterates:` run in the scenario branch**

In `parseQaPlan.mjs`, replace the block at lines 134-144 (from the `// A leading level-3 "Applies to:" line …` comment through `const steps = parseSteps(lines, stepStart)`):

```javascript
      // A leading level-3 "Applies to:" line is the surface×mode matrix, not a step.
      let stepStart = i + 1
      let matrix = []
      if (stepStart < lines.length && indentLevel(lines[stepStart]) === 3) {
        const firstLeaf = stripBullet(lines[stepStart])
        if (APPLIES_TO_RE.test(firstLeaf)) {
          matrix = parseMatrixLine(firstLeaf)
          stepStart += 1
        }
      }
      const steps = parseSteps(lines, stepStart)
```

with:

```javascript
      // A leading level-3 "Applies to:" line is the surface×mode matrix, not a step.
      let stepStart = i + 1
      let matrix = []
      if (stepStart < lines.length && indentLevel(lines[stepStart]) === 3) {
        const firstLeaf = stripBullet(lines[stepStart])
        if (APPLIES_TO_RE.test(firstLeaf)) {
          matrix = parseMatrixLine(firstLeaf)
          stepStart += 1
        }
      }
      // Then a contiguous run of leading level-3 "Iterates:" declaration lines, with
      // or without a preceding Applies-to line. A malformed Iterates leaf (parses to
      // null) stops the run and is handed to parseSteps as an ordinary step (lenient).
      const iterates = []
      while (stepStart < lines.length && indentLevel(lines[stepStart]) === 3) {
        const leaf = stripBullet(lines[stepStart])
        if (!ITERATES_RE.test(leaf)) break
        const parsed = parseIteratesLine(leaf)
        if (!parsed) break
        iterates.push(parsed)
        stepStart += 1
      }
      const steps = parseSteps(lines, stepStart)
```

- [ ] **Step 6: Emit `iterates` on the scenario object**

In `parseQaPlan.mjs`, in the `scenarios.push({ … })` object, add `iterates,` immediately after the `matrix,` line (currently line 161):

```javascript
        matrix,
        iterates,
        rawText: rawLines.map((l) => l.trimStart()).join('\n'),
```

- [ ] **Step 7: Document `iterates` + non-goal in the file header**

In `parseQaPlan.mjs`, after line 19 (the closing `// <P1>` recognition comment, before the blank line preceding `import { parseCommonSetup }`), add:

```javascript
//
// Scenario `iterates` field (item 003): alongside `matrix` (surface×mode), each
// scenario carries `iterates: [{dimension, values[]}]` (empty [] when none), parsed
// from leading level-3 `- Iterates: <dimension-id> = <value>; <value>; …` declaration
// lines placed with (after) any `Applies to:` line. Lenient (ADR 0012): a malformed
// Iterates leaf (no `=`, empty dimension, zero non-empty values) is NOT emitted — it
// falls through as an ordinary step.
// NON-GOAL: executor-side per-value expansion (turning one `Iterates:` scenario into
// per-value executions) is a documented CONSUMER responsibility, NOT implemented here.
```

- [ ] **Step 8: Run the Iterates test to verify it passes**

Run: `export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"; npx vitest run skills/qa-browser-test/scripts/test/parseQaPlan.iterates.test.mjs`
Expected: PASS (9 tests).

- [ ] **Step 9: Run the existing parser suites (no regression from the additive field)**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs skills/qa-browser-test/scripts/test/parseQaPlan.priorityTagPosition.test.mjs skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs skills/qa-browser-test/scripts/test/matrixExpansion.test.mjs`
Expected: PASS (all existing green; `iterates` is additive, no full-object `toEqual` on a populated scenario exists).

- [ ] **Step 10: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/parseQaPlan.mjs skills/qa-browser-test/scripts/test/parseQaPlan.iterates.test.mjs
git commit -m "feat(parseQaPlan): recognize Iterates: declaration, emit iterates[]"
```

---

## Task 2: `validateSpineCoverage` per-value proof (phase 6)

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs:47-64` (`validateSpineCoverage`)
- Modify: `skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs` (update 3 existing tests, add new describe)

**Interfaces:**
- Consumes: `scenarios[i].iterates` (Task 1), `scenarios[i].steps`, `scenarios[i].title`, `scenarios[i].matrix`.
- Produces: `validateSpineCoverage(spine, scenarios, ledgerMappingTable)` — signature unchanged; behavior tightened. A dimension-value row `${d.id}:${v}` is covered **iff** disposed OR its id in the Applies-to blob OR (`scenario.title === mapping[id]` for a live scenario that **enumerates** — value substring in title/step — or **iterates** — `iterates` entry with `dimension===d.id` including `v`). Interaction rows keep the mapping-presence rule.

- [ ] **Step 1: Update the 3 existing tests that assumed bare-mapping coverage**

In `spineCoverageValidator.test.mjs`, these three tests currently pass a mapped dimension-value row with NO live proving scenario and expect `ok:true` — the tightening makes bare-mapping insufficient. Replace each so the mapped value row resolves to a live scenario that proves the value (they stay green on old AND new code).

Replace the test at lines 31-35:

```javascript
  it('passes when every value + interaction maps to a scenario that PROVES the value or a justified disposition', () => {
    const scenarios = [{ title: 'Sort integer metric', steps: [{ action: 'sort an Integer metric column', expected: 'ok' }], matrix: [], iterates: [] }]
    const mapping = { 'metric-data-type:Integer': 'Sort integer metric', 'subtotal-x-hierarchy': 'Subtotal inside hierarchical sort' }
    const spineWithDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML', reason: 'no evidence' }] }
    expect(validateSpineCoverage(spineWithDisp, scenarios, mapping).ok).toBe(true)
  })
```

Replace the test at lines 65-69:

```javascript
  it('passes (as today) a disposed row alongside an enumerated value row', () => {
    const scenarios = [
      { title: 'Integer sort', steps: [], matrix: [], iterates: [] },
      { title: 'Subtotal', steps: [], matrix: [], iterates: [] },
    ]
    const mapping = { 'metric-data-type:Integer': 'Integer sort', 'subtotal-x-hierarchy': 'Subtotal' }
    const spineWithGoodDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML', reason: 'no evidence' }] }
    expect(validateSpineCoverage(spineWithGoodDisp, scenarios, mapping).ok).toBe(true)
  })
```

Replace the test at lines 86-90:

```javascript
  it('recognizes the kebab-case out-of-scope key', () => {
    const scenarios = [
      { title: 'Integer sort', steps: [], matrix: [], iterates: [] },
      { title: 'Subtotal', steps: [], matrix: [], iterates: [] },
    ]
    const mapping = { 'metric-data-type:Integer': 'Integer sort', 'subtotal-x-hierarchy': 'Subtotal' }
    const spineWithKebabKey = { ...spine, 'out-of-scope': [{ id: 'metric-data-type:HTML', reason: 'excluded' }] }
    expect(validateSpineCoverage(spineWithKebabKey, scenarios, mapping).ok).toBe(true)
  })
```

(Note: the title `'Integer sort'` contains the value `Integer` as a verbatim substring — enumerated proof; `subtotal-x-hierarchy` is an interaction row covered by mapping presence.)

- [ ] **Step 2: Add the new per-value-proof describe block (the RED driver)**

In `spineCoverageValidator.test.mjs`, append after the existing `describe('validateSpineCoverage', …)` block:

```javascript
describe('validateSpineCoverage — per-value proof (item 003, ADR 0018)', () => {
  const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'Attribute'] }], interactions: [{ id: 'subtotal-x-hierarchy' }] }

  it('accepts a value row iterated by a live mapped scenario', () => {
    const scenarios = [{ title: 'Sort every object type', steps: [{ action: 'for each declared value, sort', expected: 'ok' }], matrix: [], iterates: [{ dimension: 'object-type', values: ['Metric', 'Attribute'] }] }]
    const mapping = { 'object-type:Metric': 'Sort every object type', 'object-type:Attribute': 'Sort every object type', 'subtotal-x-hierarchy': 'Sort every object type' }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })

  it('accepts a value row enumerated (value named verbatim in a step) by a live mapped scenario', () => {
    const scenarios = [
      { title: 'Sort Metric', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] },
      { title: 'Sort Attribute', steps: [{ action: 'sort an Attribute column', expected: 'ok' }], matrix: [], iterates: [] },
    ]
    const mapping = { 'object-type:Metric': 'Sort Metric', 'object-type:Attribute': 'Sort Attribute', 'subtotal-x-hierarchy': 'Sort Metric' }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })

  it('REJECTS a mapped-but-undeclared value row with a distinct message', () => {
    const scenarios = [{ title: 'Sort something', steps: [{ action: 'sort a column', expected: 'ok' }], matrix: [], iterates: [] }]
    const mapping = { 'object-type:Metric': 'Sort something', 'object-type:Attribute': 'Sort something', 'subtotal-x-hierarchy': 'Sort something' }
    const r = validateSpineCoverage(spine, scenarios, mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/object-type:Metric.*Sort something.*neither names nor iterates/)
  })

  it('REJECTS a value row whose mapping title matches no live scenario (placeholder id-as-title)', () => {
    const mapping = { 'object-type:Metric': 'object-type:Metric', 'object-type:Attribute': 'object-type:Attribute', 'subtotal-x-hierarchy': 'x' }
    const r = validateSpineCoverage(spine, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/object-type:Metric/)
  })

  it('accepts a disposition row when the mapping fails to prove it (disposition rescues)', () => {
    const scenarios = [{ title: 'Sort Metric', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] }]
    const mapping = { 'object-type:Metric': 'Sort Metric', 'subtotal-x-hierarchy': 'Sort Metric' }
    const withDisp = { ...spine, 'out-of-scope': [{ id: 'object-type:Attribute', reason: 'legacy only' }] }
    expect(validateSpineCoverage(withDisp, scenarios, mapping).ok).toBe(true)
  })

  it('keeps interaction rows on the mapping-presence rule (no per-value proof required)', () => {
    const scenarios = [
      { title: 'Sort Metric', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] },
      { title: 'Sort Attribute', steps: [{ action: 'sort an Attribute column', expected: 'ok' }], matrix: [], iterates: [] },
    ]
    const mapping = { 'object-type:Metric': 'Sort Metric', 'object-type:Attribute': 'Sort Attribute', 'subtotal-x-hierarchy': 'any placeholder title' }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })
})
```

- [ ] **Step 3: Run the test to verify the RED driver fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs`
Expected: FAIL on `REJECTS a mapped-but-undeclared value row with a distinct message` (old code counts `mapping[id]` presence → `ok:true`, test wants `ok:false`) and on `REJECTS a value row whose mapping title matches no live scenario`. The 3 updated tests from Step 1 and all other existing tests PASS (updated tests hold on old code since mapping presence still counts).

- [ ] **Step 4: Implement the per-value proof**

In `spineCoverageValidator.mjs`, replace the entire `validateSpineCoverage` function (lines 47-64) with:

```javascript
// Pure: does a live scenario prove the spine value? Enumerated — the value is a
// verbatim substring of the title or any step action/expected (deterministic, ADR
// 0012, never similarity). Iterated — an `iterates` entry names the same dimension
// and includes the value exactly.
function scenarioProvesValue(scen, dimensionId, value) {
  const haystacks = [scen.title || '', ...(scen.steps || []).flatMap((s) => [s.action || '', s.expected || ''])]
  if (haystacks.some((h) => h.includes(value))) return true
  return (scen.iterates || []).some((e) => e.dimension === dimensionId && (e.values || []).includes(value))
}

export function validateSpineCoverage(spine, scenarios, ledgerMappingTable) {
  const mapping = ledgerMappingTable || {}
  const spineObj = spine || {}
  const scens = scenarios || []
  const disposed = disposedIds(spineObj)
  const appliesToBlob = scens.flatMap((s) => (s.matrix || []).map((m) => `${m.surface}/${m.mode}`)).join(' ')
  const byTitle = new Map(scens.map((s) => [s.title, s]))
  const failures = [...unjustifiedDispositionFailures(spineObj)]

  // Dimension-value rows require PER-VALUE proof (ADR 0018): a bare mapping entry no
  // longer counts — the mapped scenario must enumerate or iterate the value.
  for (const d of spineObj.dimensions || []) {
    for (const v of d.values || []) {
      const id = `${d.id}:${v}`
      if (disposed.has(id)) continue
      if (appliesToBlob.includes(id)) continue // platform-dimension row named verbatim in an Applies to line
      const title = mapping[id]
      const scen = title ? byTitle.get(title) : undefined
      if (scen && scenarioProvesValue(scen, d.id, v)) continue
      if (scen) {
        failures.push(`spine row not proven: ${id} (mapped to scenario "${title}" but that scenario neither names nor iterates value ${v})`)
      } else {
        failures.push(`spine row not covered: ${id} (no scenario mapping, no Applies-to token, no justified disposition)`)
      }
    }
  }

  // Interaction rows have no per-value semantics — mapping presence ⇒ covered (unchanged).
  for (const it of spineObj.interactions || []) {
    const id = it.id
    if (mapping[id]) continue
    if (disposed.has(id)) continue
    if (appliesToBlob.includes(id)) continue
    failures.push(`spine row not covered: ${id} (no scenario mapping, no Applies-to token, no justified disposition)`)
  }

  return { ok: failures.length === 0, failures }
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs`
Expected: PASS (all — the updated existing tests, the disposition/kebab tests, and the new per-value describe).

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs
git commit -m "feat(spineCoverageValidator): per-value proof for dimension-value rows"
```

---

## Task 3: `validateVocabulary` off-menu Iterates hard-fail + call-site threading

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs:6-17` (`validateVocabulary`)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:1524` (call site inside `buildSpineValidationChecks`)
- Modify: `skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs` (extend `validateVocabulary` describe)

**Interfaces:**
- Consumes: `scenarios[i].iterates` (Task 1), `spine.dimensions` (`[{id, values[]}]`).
- Produces: `validateVocabulary(scenarios, platformMatrix, dimensions)` — gains a third param. An `iterates` entry whose `dimension` is not a `dimensions[].id`, or any `value` not verbatim in that dimension's `values[]`, is a hard failure in the same `failures[]`.

- [ ] **Step 1: Write the failing off-menu tests**

In `spineCoverageValidator.test.mjs`, inside the existing `describe('validateVocabulary', …)` block, add after the last `it`:

```javascript
  const dimensions = [{ id: 'object-type', values: ['Metric', 'Attribute'] }]

  it('passes an on-menu Iterates dimension + values', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'object-type', values: ['Metric'] }] }]
    expect(validateVocabulary(scen, platformMatrix, dimensions)).toEqual({ ok: true, failures: [] })
  })
  it('hard-fails an off-menu Iterates dimension id', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'not-a-dimension', values: ['Metric'] }] }]
    const r = validateVocabulary(scen, platformMatrix, dimensions)
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/not-a-dimension/)
  })
  it('hard-fails an on-menu dimension with an off-menu value', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'object-type', values: ['Consolidation'] }] }]
    const r = validateVocabulary(scen, platformMatrix, dimensions)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/object-type = Consolidation/)
  })
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs -t validateVocabulary`
Expected: FAIL on `hard-fails an off-menu Iterates dimension id` and `hard-fails an on-menu dimension with an off-menu value` (old 2-arg function ignores `iterates` → `ok:true`).

- [ ] **Step 3: Implement the third parameter + iterates menu check**

In `spineCoverageValidator.mjs`, replace `validateVocabulary` (lines 6-17) with:

```javascript
export function validateVocabulary(scenarios, platformMatrix, dimensions) {
  const byToken = new Map((platformMatrix || []).map((e) => [e.token, new Set(e.modes || [])]))
  const byDimension = new Map((dimensions || []).map((d) => [d.id, new Set(d.values || [])]))
  const failures = []
  for (const scen of scenarios || []) {
    for (const { surface, mode } of scen.matrix || []) {
      const modes = byToken.get(surface)
      if (!modes) failures.push(`off-menu Surface coordinate: ${surface}/${mode} (token not in platform_matrix)`)
      else if (!modes.has(mode)) failures.push(`illegal mode: ${surface}/${mode} (mode not in token's modes)`)
    }
    for (const { dimension, values } of scen.iterates || []) {
      const menu = byDimension.get(dimension)
      if (!menu) { failures.push(`off-menu Iterates dimension: ${dimension} (dimension-id not in spine dimensions)`); continue }
      for (const v of values || []) {
        if (!menu.has(v)) failures.push(`off-menu Iterates value: ${dimension} = ${v} (value not in dimension's spine values)`)
      }
    }
  }
  return { ok: failures.length === 0, failures }
}
```

(Existing 2-arg callers stay valid — `dimensions` is `undefined` → empty menu → but existing test scenarios carry no `iterates` field, so the new loop iterates over `[]` and adds nothing.)

- [ ] **Step 4: Run the validator test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs`
Expected: PASS (all).

- [ ] **Step 5: Thread `spine.dimensions` into the phase-6 call site**

In `runPhase.mjs`, at line 1524, change:

```javascript
    { label: 'phase6 vocabulary tuple membership', result: validateVocabulary(parsedScenarios, spine.platform_matrix), advisoryContext },
```

to:

```javascript
    { label: 'phase6 vocabulary tuple membership', result: validateVocabulary(parsedScenarios, spine.platform_matrix, spine.dimensions), advisoryContext },
```

(This is the sole production call site — confirmed by grep. `buildSpineValidationChecks`'s signature and the labels are unchanged, so `runPhase.auditSidecar.test.mjs` stays green.)

- [ ] **Step 6: Run the call-site regression test**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase.auditSidecar.test.mjs`
Expected: PASS — labels `['phase6 vocabulary tuple membership', 'phase6 spine coverage']` and the source-pin regex `...buildSpineValidationChecks(spine, parsedScenarios, spineMappingTable, advisoryCtx6)` are unaffected.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs
git commit -m "feat(spineCoverageValidator): off-menu Iterates hard-fail; thread spine.dimensions"
```

---

## Task 4: Spine `;`-in-value lint at phase 2.5

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs:97-111` (`validateSpineShape`)
- Test: `skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs` (create)

**Interfaces:**
- Produces: `validateSpineShape(spine)` — unchanged signature `{ ok, errors[] }`; adds one error per `dimensions[].values[]` entry containing `;`, naming the dimension id and the value. A non-empty `errors[]` throws `PHASE_2_5_INVALID_SPINE` (runPhase2_5.mjs:43-44), so the run fails visibly at phase 2.5. Exported and reused by `refine.mjs` (`:17, :512`), so the refine re-resolution leg inherits the check.

- [ ] **Step 1: Write the failing lint test file**

Create `skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { validateSpineShape } from '../lib/runPhase2_5.mjs'

describe('validateSpineShape — Iterates ";"-in-value lint (item 003, AC 14)', () => {
  it('rejects a dimension value containing ";", naming the dimension id and the value', () => {
    const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'A; B'] }], platform_matrix: [] }
    const r = validateSpineShape(spine)
    expect(r.ok).toBe(false)
    expect(r.errors.join(' ')).toMatch(/object-type/)
    expect(r.errors.join(' ')).toMatch(/A; B/)
  })

  it('passes a clean spine with no ";"-bearing values (ok:true unchanged)', () => {
    const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'Attribute'] }], platform_matrix: [] }
    expect(validateSpineShape(spine)).toEqual({ ok: true, errors: [] })
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs`
Expected: FAIL on the first test — the `;` value currently produces no error, so `r.ok` is `true`.

- [ ] **Step 3: Implement the `;`-in-value check**

In `runPhase2_5.mjs`, inside `validateSpineShape`, immediately after line 101 (`if (spine.platform_matrix !== undefined && !Array.isArray(spine.platform_matrix)) errors.push('platform_matrix must be an array')`), add:

```javascript
  for (const dim of Array.isArray(spine.dimensions) ? spine.dimensions : []) {
    for (const value of Array.isArray(dim?.values) ? dim.values : []) {
      if (typeof value === 'string' && value.includes(';')) {
        errors.push(`dimension "${dim?.id ?? '(missing id)'}" value "${value}" contains ";" which is unrepresentable in the Iterates: grammar`)
      }
    }
  }
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs`
Expected: PASS (2 tests).

- [ ] **Step 5: Run the phase-2.5 regression suites**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs skills/qa-plan-orchestrator/scripts/test/refine.spineResolve.test.mjs`
Expected: PASS — existing spines carry no `;` values, so the new loop adds no errors.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs
git commit -m "feat(validateSpineShape): reject ';' in spine dimension values"
```

---

## Task 5: Phase-4a drafting mandate + contract + grammar byte-match test

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs` (insert `## Dimension iteration` block after line 143)
- Modify: `skills/qa-plan-orchestrator/references/phase4a-contract.md` (add `## Dimension Iteration` section + Forbidden Structure entry)
- Modify: `skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs` (add byte-match test)
- Regen: `skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` (via `-u`)

**Interfaces:**
- Consumes: the canonical grammar line from `goldenOracle.md` (source of truth).
- Produces: `buildPhase4aDescription(...)` output contains the byte-identical grammar line and the enumerate/iterate/disposition mandate.

- [ ] **Step 1: Write the failing byte-match test**

In `phase4Contract.matrix.test.mjs`, add these imports at the top if missing (`readFileSync`, `join`, `resolve`, `dirname`, `fileURLToPath` are already imported). Add a new `describe` at the end of the file:

```javascript
describe('phase 4a Dimension iteration mandate (item 003)', () => {
  const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
  const RUBRIC = join(REPO_ROOT, 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md')

  // The canonical grammar line, extracted from rubric v3 rule 3 at runtime so the test
  // enforces BYTE identity (incl. the trailing U+2026) rather than a retyped literal.
  function canonicalGrammarLine() {
    const line = readFileSync(RUBRIC, 'utf8').split('\n').find((l) => l.includes('- Iterates: <dimension-id>'))
    if (!line) throw new Error('rubric grammar line not found')
    return line.trim()
  }

  it('the 4a mandate embeds the Iterates grammar byte-identical to rubric v3 rule 3', () => {
    const grammar = canonicalGrammarLine()
    const p = buildPhase4aDescription({ featureId: 'X', runDir: '/r', paths: { outputDraftPath: '/r/d.md' }, task: { priority_budget: { budget: 40 } }, featureTokenBlock: '' })
    expect(p).toContain(grammar)
  })

  it('the 4a mandate names enumerate / iterate / disposition and the "for each declared value" step', () => {
    const p = buildPhase4aDescription({ featureId: 'X', runDir: '/r', paths: { outputDraftPath: '/r/d.md' }, task: { priority_budget: { budget: 40 } }, featureTokenBlock: '' })
    expect(p).toMatch(/enumerate/)
    expect(p).toMatch(/iterate/)
    expect(p).toMatch(/disposition/)
    expect(p).toMatch(/for each declared value/i)
    expect(p).toMatch(/repeat for all data types/i) // the banned prose roll-up, referenced as banned
  })

  it('the phase4a-contract.md embeds the same grammar line and a Forbidden Structure Iterates entry', () => {
    const grammar = canonicalGrammarLine()
    const contract = readFileSync(join(REPO_ROOT, 'skills/qa-plan-orchestrator/references/phase4a-contract.md'), 'utf8')
    expect(contract).toContain(grammar)
    expect(contract).toMatch(/without an `Iterates:` declaration line/)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`
Expected: FAIL — the mandate and contract do not yet contain the grammar line or the enumerate/iterate/disposition text.

- [ ] **Step 3: Extract the exact grammar line to paste (avoid hand-typing U+2026)**

Run to print the exact bytes you will paste (copy this line verbatim, including the trailing `…`):

```bash
grep -n "Iterates: <dimension-id>" skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md
```
Expected: `51:    - Iterates: <dimension-id> = <value>; <value>; …` — the `…` is U+2026.

- [ ] **Step 4: Insert the `## Dimension iteration` block into `phase4a.mjs`**

In `phase4a.mjs`, the file body is a backtick template literal, so **every literal backtick inside the inserted text must be escaped as `` \` ``** (mirror the existing `## Surface×mode matrix` block). Insert the following block immediately after line 143 (the ROLL-UP BAN paragraph that ends `…Applies-to line of the scenario(s) it was summarizing.`) and before the blank line preceding `## Common Setup (mandatory when preambles repeat)` at line 145. Paste the grammar line from Step 3 verbatim (the `…` below stands for U+2026):

```
## Dimension iteration (mandatory when the spine surfaces content dimensions)

Content dimensions — \`${runDir}/coverage_spine.json\` \`dimensions[]\` (each \`{id, values[]}\`, e.g. metric data types, sortable object types, render modes) — are declared with a sibling first-leaf line placed with (after) the \`Applies to:\` line, before the atomic action chain:

    - Iterates: <dimension-id> = <value>; <value>; …

One dimension per line, repeatable (author one \`Iterates:\` line per dimension the scenario exercises). Every \`<dimension-id>\` and every \`<value>\` MUST be selected VERBATIM from this run's \`${runDir}/coverage_spine.json\` \`dimensions[]\` — never invent a dimension id or a value, exactly as the Applies-to line selects tokens from \`platform_matrix\`. When \`${runDir}/coverage_spine.json\` does not yet exist for this run, describe the dimension in the scenario title/steps and OMIT the \`Iterates:\` line rather than fabricate a dimension-shaped token.

For EVERY spine dimension the draft MUST do exactly ONE of:

- **enumerate** — author a separate per-value scenario, when behavior materially differs per value;
- **iterate** — author ONE scenario carrying an \`Iterates:\` line whose steps instruct executing each declared value (e.g. a "for each declared value, …" step), when behavior is uniform across values;
- **disposition** — record a justified \`unconfirmed\` / \`out-of-scope\` / \`deferred: below-budget\` ledger row.

BARE-SAMPLING BAN: exercising ONE value in the steps while the Scenario Mapping Table claims the whole dimension row is a CONTRACT VIOLATION — the phase-6 spine-coverage validator rejects the unproven value rows. The roll-up ban extends here: the \`Iterates:\` line IS the iteration mechanism, so prose like "repeat for all data types" or "for every object type" WITHOUT an \`Iterates:\` declaration line is BANNED (parallel to the Applies-to prose-roll-up ban).
```

- [ ] **Step 5: Add the `## Dimension Iteration` section + Forbidden Structure entry to `phase4a-contract.md`**

In `phase4a-contract.md`, add a bullet to the `## Forbidden Structure` list (after line 44, the roll-up-scenarios bullet, before line 45 the empty-Common-Setup bullet):

```markdown
- a spine dimension exercised by bare representative sampling — steps touching one value while the mapping table claims the whole row — or prose like "repeat for all data types" / "for every object type" without an `Iterates:` declaration line — see [Dimension Iteration](#dimension-iteration) below
```

Then add a new section immediately after the `## Surface×mode Matrix and Roll-Up Ban` section (after line 60, before `## Common Setup Grammar` at line 62). Paste the grammar line from Step 3 verbatim:

```markdown
## Dimension Iteration

Content dimensions (`coverage_spine.json` `dimensions[]`, each `{id, values[]}`) are declared with a sibling first-leaf line placed with (after) the `Applies to:` line:

```
* <P2> Column-axis sort orders correctly for every sortable object type
    - Applies to: Library-Report/authoring
    - Iterates: <dimension-id> = <value>; <value>; …
        - For each declared value, add a column-axis sort keyed on an object of that type
            - Rows reorder by the sorted metric under every declared object type
```

One dimension per line, repeatable; `<dimension-id>` and every `<value>` selected VERBATIM from this run's `coverage_spine.json` `dimensions[]` — never invented, exactly as the `Applies to:` line selects from `platform_matrix`. For every spine dimension the draft does exactly one of **enumerate** (per-value scenarios when behavior differs), **iterate** (one scenario whose steps execute each declared value), or **disposition** (a justified `unconfirmed` / `out-of-scope` / `deferred: below-budget` ledger row). Bare representative sampling is a contract violation; the phase-6 validator proves each value row per-value (enumerated substring or a matching `Iterates:` declaration).
```

Note: the fenced example above uses a nested ``` block; when editing, keep the outer document's existing fence conventions intact — the second-line `- Iterates: <dimension-id> = <value>; <value>; …` must be byte-identical to Step 3.

- [ ] **Step 6: Run the byte-match test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`
Expected: PASS (existing 2 tests + 3 new).

- [ ] **Step 7: Regenerate the byte-identical phase-description snapshot**

Editing `phase4a.mjs` changes the phase-4a subagent prompt, breaking `phaseDescriptions.byteIdentical.test.mjs`. Regenerate the snapshot (intentional change):

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs -u`
Then re-run without `-u` to confirm green:
Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs`
Expected: PASS. Confirm the snapshot diff shows ONLY the added `## Dimension iteration` block under the phase4a entry: `git diff --stat skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap`.

- [ ] **Step 8: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs skills/qa-plan-orchestrator/references/phase4a-contract.md skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap
git commit -m "feat(phase4a): Dimension iteration drafting mandate + contract"
```

---

## Task 6: Phase-4b `Iterates:` preservation clause

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs` (extend the `## Surface×mode matrix (mandatory)` block at lines 26-28)
- Modify: `skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs` (add a phase4b preservation assertion)
- Regen: `skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` (via `-u`)

**Interfaces:**
- Consumes: `buildPhase4bDescription({ featureId, runDir, paths, task, featureTokenBlock })`.
- Produces: the phase-4b prompt contains an `Iterates:` preservation clause with the byte-identical grammar line.

- [ ] **Step 1: Write the failing preservation assertion**

In `phase4Contract.matrix.test.mjs`, add an import for `buildPhase4bDescription` at the top:

```javascript
import { buildPhase4bDescription } from '../lib/phaseDescriptions/phase4b.mjs'
```

Add a new `it` inside the `describe('phase 4a Dimension iteration mandate (item 003)', …)` block:

```javascript
  it('the 4b preservation block embeds the byte-identical grammar and an Iterates preservation clause', () => {
    const grammar = canonicalGrammarLine()
    const p = buildPhase4bDescription({ featureId: 'X', runDir: '/r', paths: { inputDraftPath: '/r/in.md', outputDraftPath: '/r/out.md' }, task: {}, featureTokenBlock: '' })
    expect(p).toContain(grammar)
    expect(p).toMatch(/preserve[^\n]*Iterates:/i)
  })
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs -t "4b preservation"`
Expected: FAIL — phase4b.mjs does not yet mention `Iterates:`.

- [ ] **Step 3: Extend the phase4b Surface×mode block**

In `phase4b.mjs`, this is a backtick template literal — escape literal backticks as `` \` ``. Append a new paragraph to the `## Surface×mode matrix (mandatory)` block, immediately after the existing paragraph that ends at line 28 (`…give each a concrete \`Applies to:\` line selected verbatim from \`${runDir}/coverage_spine.json\`'s \`platform_matrix\`, never cross-surface prose.`), and before the blank line preceding `## Common Setup preservation (mandatory)` at line 30. Paste the grammar line from Task 5 Step 3 verbatim (`…` = U+2026):

```
Likewise, preserve every scenario's \`- Iterates: <dimension-id> = <value>; <value>; …\` declaration line(s) VERBATIM while grouping — never rewrite, drop, merge into prose, or fold into another scenario. A scenario may carry an \`Iterates:\` line with or without an \`Applies to:\` line; keep each exactly as authored, exactly as the \`Applies to:\` line is preserved.
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`
Expected: PASS (all).

- [ ] **Step 5: Regenerate the snapshot for the phase4b entry**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs -u`
Then confirm green:
Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs`
Expected: PASS. `git diff` should show ONLY the added `Iterates:` preservation sentence under the phase4b snapshot entry.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap
git commit -m "feat(phase4b): preserve Iterates: declaration lines verbatim while grouping"
```

---

## Task 7: Phase-5a + phase-6 reviewer rubric edits + doc-presence tests

**Files:**
- Modify: `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md` (one enumerate-vs-iterate guard line)
- Modify: `skills/qa-plan-orchestrator/references/review-rubric-phase6.md` (Off-Menu section names the Iterates hard-fail)
- Test: `skills/qa-plan-orchestrator/scripts/test/iteratesDocs.presence.test.mjs` (create)

**Interfaces:** none (docs). The presence test mechanically verifies ACs 15, 16, and the pre-existing ADR/CONTEXT deliverables.

- [ ] **Step 1: Write the failing doc-presence test**

Create `skills/qa-plan-orchestrator/scripts/test/iteratesDocs.presence.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p) => readFileSync(join(REPO_ROOT, p), 'utf8')

describe('item 003 doc deliverables present', () => {
  it('phase-5a rubric carries exactly one enumerate-vs-iterate guard line (AC 15)', () => {
    const r = read('skills/qa-plan-orchestrator/references/review-rubric-phase5a.md')
    expect(r).toMatch(/Iterates:/)
    expect(r).toMatch(/per-value behavioral differences/)
  })

  it('phase-6 rubric Off-Menu section names the Iterates dimension-id/value hard-fail (AC 16)', () => {
    const r = read('skills/qa-plan-orchestrator/references/review-rubric-phase6.md')
    expect(r).toMatch(/Iterates:/)
    expect(r).toMatch(/dimension-id/)
  })

  it('ADR 0018 and the CONTEXT.md glossary block exist (grill deliverables)', () => {
    expect(read('docs/adr/0018-declared-dimension-iteration-is-credited-coverage.md')).toMatch(/Iterates:/)
    expect(read('CONTEXT.md')).toMatch(/### Dimension iteration \(`Iterates:` grammar\)/)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/iteratesDocs.presence.test.mjs`
Expected: FAIL on the phase-5a and phase-6 assertions (rubrics not yet edited); the ADR/CONTEXT assertion PASSES (grill already committed them).

- [ ] **Step 3: Add the phase-5a enumerate-vs-iterate guard**

In `review-rubric-phase5a.md`, insert a new subsection between the line `applicability heuristics, and a worked audit example.` (line 448) and the `## Required Final Step — output_file` heading (line 450). Insert:

```markdown

### Enumerate-vs-iterate guard (dimension iteration)

- Challenge any `Iterates:` declaration on a spine dimension whose `rationale` / design evidence shows per-value behavioral differences; demand enumeration (per-value scenarios) or a written justification for collapsing the dimension onto one iterated scenario. This is human-judgment guidance — the reviewer is the layer that reads the evidence — not a mechanical validator gate.
```

- [ ] **Step 4: Add the phase-6 Off-Menu Iterates paragraph**

In `review-rubric-phase6.md`, insert a paragraph between the line `resolving it via Case A/B is reviewer + refactor-loop responsibility.` (line 114) and the `## Required ` + backtick`quality_delta_<feature-id>.md` + backtick` Sections` heading (line 116). Insert:

```markdown

The vocabulary validator applies the SAME hard-fail symmetrically to `Iterates:` declaration lines: an `Iterates: <dimension-id> = <value>; …` whose `dimension-id` is not a `coverage_spine.json` `dimensions[].id`, or any `<value>` not verbatim in that dimension's `values[]`, is an off-menu failure in the same `failures[]` and at the same severity as an off-menu `(token, mode)` pair — resolved by the same Case A (drafter deviated: self-heal in the refactor loop) vs Case B (spine too narrow: escalate) reviewer judgment. Separately, the spine-coverage validator now proves each dimension-value row per-value: a row mapped to a live scenario that neither names the value (enumerated substring) nor declares it on a matching `Iterates:` line fails unless it carries a justified disposition.
```

- [ ] **Step 5: Run the doc-presence test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/iteratesDocs.presence.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/references/review-rubric-phase5a.md skills/qa-plan-orchestrator/references/review-rubric-phase6.md skills/qa-plan-orchestrator/scripts/test/iteratesDocs.presence.test.mjs
git commit -m "docs(rubrics): enumerate-vs-iterate 5a guard + phase-6 off-menu Iterates"
```

---

## Task 8: End-to-end fixture test + full-suite verification

**Files:**
- Test: `skills/qa-plan-orchestrator/scripts/test/spineCoverage.fixture.test.mjs` (create)

**Interfaces:**
- Consumes: `parseQaPlan` (Task 1, cross-skill import — same relative path `runPhase.mjs` uses) + `validateSpineCoverage` (Task 2). Proves the full drafter→parser→validator chain: a bare-sampled dimension fails phase 6; an iterating scenario passes.

- [ ] **Step 1: Write the fixture test**

Create `skills/qa-plan-orchestrator/scripts/test/spineCoverage.fixture.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { parseQaPlan } from '../../../qa-browser-test/scripts/lib/parseQaPlan.mjs'
import { validateSpineCoverage } from '../lib/spineCoverageValidator.mjs'

const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'Attribute', 'Consolidation'] }], interactions: [] }

describe('phase-6 spine coverage fixture (item 003, origin §7)', () => {
  it('a bare-sampled dimension (one value exercised, all value rows mapped to it) fails', () => {
    const plan = [
      'Plan',
      '- Core',
      '    - Sort',
      '        - Sort a column <P1>',
      '            - Sort a Metric column',
      '                - Rows reorder',
    ].join('\n')
    const { scenarios } = parseQaPlan(plan)
    const title = scenarios[0].title
    const mapping = { 'object-type:Metric': title, 'object-type:Attribute': title, 'object-type:Consolidation': title }
    const r = validateSpineCoverage(spine, scenarios, mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/object-type:Attribute/)
    expect(r.failures.join(' ')).toMatch(/object-type:Consolidation/)
  })

  it('one iterating scenario declaring every spine value passes', () => {
    const plan = [
      'Plan',
      '- Core',
      '    - Sort',
      '        - Sort every object type <P1>',
      '            - Iterates: object-type = Metric; Attribute; Consolidation',
      '            - For each declared value, sort a column of that type',
      '                - Rows reorder',
    ].join('\n')
    const { scenarios } = parseQaPlan(plan)
    const title = scenarios[0].title
    const mapping = { 'object-type:Metric': title, 'object-type:Attribute': title, 'object-type:Consolidation': title }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })
})
```

- [ ] **Step 2: Run the fixture test**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCoverage.fixture.test.mjs`
Expected: PASS (2 tests). The bare-sampled plan's step names only `Metric`, so `object-type:Attribute` and `object-type:Consolidation` are unproven → fail; the iterating plan declares all three → pass.

- [ ] **Step 3: Full qa-plan-orchestrator suite (from repo root)**

Run: `npx vitest run skills/qa-plan-orchestrator/`
Expected: PASS. This is the authoritative run for qa-plan-orchestrator (skill-local cwd false-fails subprocess smokes). If any pre-existing unrelated failure appears, confirm it also fails on `git stash` of this branch's changes before treating it as in-scope.

- [ ] **Step 4: Full qa-browser-test parser + consumer suite**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseQaPlan.iterates.test.mjs skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs skills/qa-browser-test/scripts/test/parseQaPlan.priorityTagPosition.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/spineCoverage.fixture.test.mjs
git commit -m "test(spineCoverage): bare-sampled dimension fails, iterating passes (item 003 fixture)"
```

---

## Self-Review

**Spec coverage (17 ACs):**

| AC | Task | AC | Task |
|---|---|---|---|
| 1 recognizer symmetric | 1 (Steps 3-5) | 10 phase-4b preservation | 6 |
| 2 emits `iterates[]` | 1 (Step 6) | 11 per-value proof | 2 |
| 3 malformed falls through | 1 (Step 4, test 7-9) | 12 interaction rows unchanged | 2 (Step 2 last test) |
| 4 six-shape matrix | 1 (Step 1) | 13 off-menu Iterates hard-fail | 3 |
| 5 header + non-goal note | 1 (Step 7) | 14 `;`-in-value lint | 4 |
| 6 `## Dimension iteration` block | 5 | 15 phase-5a guard line | 7 |
| 7 enumerate/iterate/disposition | 5 (Step 4) | 16 ADR + refs + glossary | 5 (contract), 7 (rubric6 + verify ADR/CONTEXT) |
| 8 bare-sampling violation + roll-up ban | 5 (Steps 4-5) | 17 unit + fixture coverage | 1,2,3,4,8 |
| 9 grammar byte-match | 5 (Step 1 test) | | |

**Placeholder scan:** No TBD/TODO. Every code step shows exact code; every run step shows the exact command and expected result.

**Type consistency:** `iterates: Array<{dimension: string, values: string[]}>` is used identically in the parser emission (Task 1), `scenarioProvesValue` / `validateSpineCoverage` (Task 2), and `validateVocabulary` (Task 3). `validateVocabulary(scenarios, platformMatrix, dimensions)` third-param name matches the call-site (`spine.dimensions`, Task 3 Step 5). `validateSpineShape(spine)` shape `{ ok, errors[] }` unchanged (Task 4).

**Known breaking-change handled:** Task 2 Step 1 updates the three `spineCoverageValidator.test.mjs` tests that assumed bare-mapping coverage — required by the deliberate tightening (spec §Constraints "Additive schema").

**Snapshot regen handled:** Tasks 5 and 6 each run `phaseDescriptions.byteIdentical.test.mjs -u` after editing the phase-4a/4b prompt builders, then re-verify green.

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-07-12-item-003-iterates-grammar-chain.md`. Two execution options:**

**1. Subagent-Driven (recommended)** — dispatch a fresh subagent per task, review between tasks, fast iteration.

**2. Inline Execution** — execute tasks in this session using executing-plans, batch execution with checkpoints.

**Which approach?**
