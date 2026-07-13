# Item 004 — Deterministic Oracle Credit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the mechanical parts of golden-oracle recall scoring (`Iterates:`-declaration credit, header-URL credit, binding-branch detection) into pure, tested code that runs *before* the LLM judge, hand the judge only the residual, and report recall split (`deterministic`/`judge`/`combined`) under a new `bundle_version: 2`.

**Architecture:** All work is confined to the benchmark scorer `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`. New pure matcher functions (normalize, leaf/id decomposition, declaration parse, binding-branch precompute, the two credit pre-passes, residual + split-recall assembly) are composed by the existing I/O function `scoreGoldenOracle`. The rubric file `perPhase/graderPrompts/goldenOracle.md` gains exactly one additive `## Inputs` data line; the judge's crediting Rules 1/2/3 stay byte-identical. Recall becomes an object; `run-eval.mjs` (the only consumer) serializes the whole bundle and reads no numeric `.recall`, so no harness change is needed.

**Tech Stack:** Node.js 22+ ESM, vitest 3.x. Pure functions, functional style (`const`, spread/`map`/`filter`/`reduce`, no mutation of arguments). No new dependencies.

## Global Constraints

Copied verbatim from `docs/2026-07-13-parity-recall-fix/items/004-spec.md` (Constraints + Non-goals). Every task's requirements implicitly include these:

- **Pure functions only for the matchers.** `normalize`, id decomposition, leaf split, `computeRepeatedBranches`, `creditByDeclaration`, `creditByHeader`, split-recall assembly are pure/deterministic — no I/O, no mutation of arguments, `const`-by-default, `< 20` lines / one job each. I/O (reading the golden, writing the manifest) stays at the existing edges.
- **No fuzzy / similarity matching.** Exact normalized match only (D4: lowercase, collapse `[\s-]+` to one space, trim). Anything a normalized comparison does not resolve goes to the judge.
- **No rubric-prompt tuning.** Rules 1/2/3 and the Output block of `goldenOracle.md` are **byte-identical** after this item. The only rubric edit is the additive `## Inputs` `REPEATED_BRANCHES` data line. `rubric_version` stays `v3` (no `v4`). This is authoring discipline verified by git-diff review + NUL-guard, NOT by any test (RD-Q1: every drift guard is a lenient substring/single-line check).
- **No golden / calibration / snapshot edits.** `goldens/BCIN-8337.xmind`, `BCIN-8337.calibration.json`, `BCIN-8337.plan-snapshot.md`, `rubric-rule3.calibration.json`, `rubric-rule3.plan-snapshot.md` are read-only fixtures — read by the scorer, never edited.
- **No pipeline/executor changes.** No phase-4/5/6, no `parseQaPlan.mjs`, no `compressEngine.mjs`, no `computePriorityBudget` edits. This item is the benchmark scorer only.
- **Additive schema.** `recall` changes scalar → object; `bundle_version`, `deterministicCredits`, and `recall.*` are additive. `bundle_version: 2` is the comparability key.
- **Tests run from the repo root.** `npm test` (or `npx vitest run <path>`) from `/Users/xuyin/Documents/Repository/qa-skills`. The golden-oracle suite resolves `RUBRIC_PATH` / `GOLDENS_DIR` via `import.meta.url`; a subdir-relative `cwd` run breaks — never document or rely on a subdir invocation.
- **NUL guard before every commit.** `tr -cd '\000' < <file> | wc -c` must print `0` for every authored/edited file.
- **Commit by explicit path only; do not push.** Stage only this item's files. Never `git add -A` / `git add .` — the working tree carries uncommitted operator edits to `drafts/inbox.md` and `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html` that must not be swept in.

### Decisions likely to change / judgment calls (read before starting)

1. **The real binding set is ~21 names, not "exactly {metric data type, multi-form}".** The spec §binding-branch and RD-Q8 assert the parse yields *exactly* those two; a live parse of `goldens/BCIN-8337.xmind` shows **21** repeated sub-branch names (e.g. `metric data type`, `multi form`, `grid structure`, `outline`, `report`, `modern grid`, `library`, `1`, `2`, …) — the golden genuinely repeats many sub-branches under two-or-more parents. This is **safe** and does **not** change any required behavior: per RD-Q8 a spurious binding flag can only *refuse* a credit (push a leaf to the judge), never mint a false one, and the manifest carrying the full true set is *better* data for the judge. **Consequence for tests:** the criterion-4 assertion uses `toContain('metric data type')` / `toContain('multi form')` + `not.toContain` for a non-repeated name — it must **not** assert `length === 2` (that would fail). Note the normalized name of `multi-form` is `multi form` (the hyphen collapses to a space under D4).
2. **`normalizeField` (D6 header keys) is a distinct, broader normalization from D4 `normalize`.** A header label `UX / Figma` must key to `ux figma` (spec §D6), but D4 `normalize` only collapses `[\s-]+` and would leave the slash → `ux / figma`. So header-field keys use `normalizeField(s) = lowercase → collapse [^a-z0-9]+ to one space → trim`. D4 `normalize` is unchanged and still used for values/dimensions/ancestors.
3. **RD-Q4 undercount:** the grill note says "four `out.recall` scalar assertions" migrate; there are actually **seven** live scalar `.recall`/`written.recall` assertions in `goldenOracle.wiring.test.mjs` (lines 67, 165, 179, 210, 294, 316, 377). All seven migrate (Task 8).

---

## File Structure

- **Modify** `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs` — add the pure matcher functions; extend `fillRubric` + `buildRecallManifest`; rewire `scoreGoldenOracle` + `pendingScoreBundle`; delete now-dead `recallOverGoldenLeaves`.
- **Modify** `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md` — one additive `## Inputs` bullet.
- **Create** `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs` — all pure-matcher unit tests (fixtures + real golden).
- **Modify** `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs` — extend the `fillRubric` test for `{{repeated_branches}}`.
- **Modify** `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs` — assert the replay manifest carries `REPEATED_BRANCHES: []` (RD-Q3).
- **Modify** `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs` — migrate the seven scalar `.recall` assertions; add residual-only / split-bundle / backward-compat tests.

All paths below are absolute from the repo root `/Users/xuyin/Documents/Repository/qa-skills/`.

Run a single test file from the repo root with:
`npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/<file>.test.mjs`

---

### Task 1: D4 normalization + leaf/id decomposition primitives

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs` (insert after `scorePlanSize`, i.e. after line 67)
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs` (create)

**Interfaces:**
- Produces:
  - `normalize(s: string) => string` — lowercase, collapse every `[\s-]+` run to one space, trim.
  - `splitLeaf(leaf: string) => { value, dimSeg, ancestors, firstSegment }` — split a path-qualified golden leaf on the literal ` > `.
  - `decomposeDimensionId(id: string) => { base, axis }` — strip a recognized `-rows`/`-columns` axis suffix.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import {
  normalize,
  splitLeaf,
  decomposeDimensionId,
} from '../lib/goldenOracle.mjs'

describe('normalize (D4)', () => {
  it('lowercases, collapses whitespace/hyphen runs to one space, trims', () => {
    expect(normalize('  Metric-Data  Type ')).toBe('metric data type')
    expect(normalize('metric-data-type')).toBe('metric data type')
    expect(normalize('Big   Decimal')).toBe('big decimal')
    expect(normalize(null)).toBe('')
  })
})

describe('splitLeaf', () => {
  it('splits a path-qualified leaf into value / dimSeg / ancestors / firstSegment', () => {
    expect(splitLeaf('Sort Rows > metric data type > Integer')).toEqual({
      value: 'Integer',
      dimSeg: 'metric data type',
      ancestors: ['Sort Rows'],
      firstSegment: 'Sort Rows',
    })
    expect(splitLeaf('Sort Columns [F] > Sort by metric > metric data type > Integer')).toEqual({
      value: 'Integer',
      dimSeg: 'metric data type',
      ancestors: ['Sort Columns [F]', 'Sort by metric'],
      firstSegment: 'Sort Columns [F]',
    })
  })

  it('reports dimSeg null and empty ancestors for a single-segment leaf', () => {
    expect(splitLeaf('Solo')).toEqual({ value: 'Solo', dimSeg: null, ancestors: [], firstSegment: 'Solo' })
  })
})

describe('decomposeDimensionId', () => {
  it('strips a recognized axis suffix into { base, axis }', () => {
    expect(decomposeDimensionId('metric-data-type-rows')).toEqual({ base: 'metric-data-type', axis: 'rows' })
    expect(decomposeDimensionId('metric-data-type-columns')).toEqual({ base: 'metric-data-type', axis: 'columns' })
  })

  it('returns axis null for an id with no recognized suffix', () => {
    expect(decomposeDimensionId('metric-data-type')).toEqual({ base: 'metric-data-type', axis: null })
    expect(decomposeDimensionId('chart-type')).toEqual({ base: 'chart-type', axis: null })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: FAIL — `does not provide an export named 'normalize'` (module has no such export yet).

- [ ] **Step 3: Write minimal implementation**

In `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`, immediately after the `scorePlanSize` function (line 67), insert:

```js
// ── Deterministic oracle credit (item 004): pure matchers ────────────────────

// Pure (D4): lowercase, collapse every run of whitespace/hyphens to a single
// space, trim. Applied uniformly to leaf values, dimension segments, and
// dimension-id bases — exact normalized equality only, no fuzzy matching.
export function normalize(s) {
  return String(s ?? '').toLowerCase().replace(/[\s-]+/g, ' ').trim()
}

// Pure: split a path-qualified golden leaf on the literal ' > ' separator.
// value = last segment, dimSeg = immediate-parent segment (null for a
// single-segment leaf), ancestors = every segment before dimSeg,
// firstSegment = the top-level segment.
export function splitLeaf(leaf) {
  const segs = String(leaf ?? '').split(' > ')
  return {
    value: segs[segs.length - 1],
    dimSeg: segs.length >= 2 ? segs[segs.length - 2] : null,
    ancestors: segs.slice(0, Math.max(0, segs.length - 2)),
    firstSegment: segs[0],
  }
}

const AXIS_SUFFIXES = ['-rows', '-columns']

// Pure: decompose an Iterates dimension-id into { base, axis }. A trailing
// '-rows' | '-columns' (the only axes Item 001's capability-matrix `axes:`
// field emits) is the axis token; otherwise axis = null, base = the whole id.
export function decomposeDimensionId(id) {
  const raw = String(id ?? '').trim()
  const suffix = AXIS_SUFFIXES.find((s) => raw.endsWith(s))
  return suffix
    ? { base: raw.slice(0, -suffix.length), axis: suffix.slice(1) }
    : { base: raw, axis: null }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: PASS (3 describe blocks, all green).

- [ ] **Step 5: NUL-guard, then commit**

```bash
for f in skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs; do
  printf '%s ' "$f"; tr -cd '\000' < "$f" | wc -c
done
```
Expected: each line ends in ` 0`.

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs
git commit -m "feat(golden-oracle): D4 normalize + leaf/dimension-id decomposition primitives (item 004)"
```

---

### Task 2: `Iterates:` declaration parsing

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`

**Interfaces:**
- Consumes: `decomposeDimensionId` (Task 1)
- Produces: `parseIteratesDeclarations(planMarkdown: string) => Array<{ base, axis, values: string[], line: string }>` — one record per `- Iterates: <id> = <v>; <v>; …` line; `line` is the trimmed verbatim declaration line (evidence).

- [ ] **Step 1: Write the failing test**

Append to `goldenOracle.deterministicCredit.test.mjs`:

```js
import { parseIteratesDeclarations } from '../lib/goldenOracle.mjs'

describe('parseIteratesDeclarations', () => {
  it('parses one record per Iterates line with decomposed id, trimmed values, and verbatim line', () => {
    const plan = [
      '        - Iterates: metric-data-type-rows = Integer; Long; Float',
      '        * Iterates: chart-type = Bar; Line',
      '        - Applies to: Report-Grid/consumption',
      '        - some other bullet',
    ].join('\n')
    expect(parseIteratesDeclarations(plan)).toEqual([
      { base: 'metric-data-type', axis: 'rows', values: ['Integer', 'Long', 'Float'], line: '- Iterates: metric-data-type-rows = Integer; Long; Float' },
      { base: 'chart-type', axis: null, values: ['Bar', 'Line'], line: '* Iterates: chart-type = Bar; Line' },
    ])
  })

  it('returns [] when there are no Iterates lines', () => {
    expect(parseIteratesDeclarations('* <P1> a scenario\n- Applies to: X/y')).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: FAIL — `does not provide an export named 'parseIteratesDeclarations'`.

- [ ] **Step 3: Write minimal implementation**

In `goldenOracle.mjs`, after `decomposeDimensionId`, insert:

```js
// Pure: parse the plan's `- Iterates: <dimension-id> = <value>; <value>; …`
// declaration lines (ADR 0018 grammar) into structured records. Values are
// split on ';' and trimmed; `line` is the trimmed verbatim line, used as credit
// evidence. A non-greedy id capture stops at the first ' = '.
export function parseIteratesDeclarations(planMarkdown) {
  return String(planMarkdown ?? '').split('\n')
    .map((line) => ({ line, m: line.match(/^\s*[-*]\s*Iterates:\s*(.+?)\s*=\s*(.+)$/) }))
    .filter(({ m }) => m)
    .map(({ line, m }) => {
      const { base, axis } = decomposeDimensionId(m[1])
      const values = m[2].split(';').map((v) => v.trim()).filter(Boolean)
      return { base, axis, values, line: line.trim() }
    })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: PASS.

- [ ] **Step 5: NUL-guard, then commit**

```bash
for f in skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs; do
  printf '%s ' "$f"; tr -cd '\000' < "$f" | wc -c
done
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs
git commit -m "feat(golden-oracle): parse Iterates declaration lines (item 004)"
```

---

### Task 3: Binding-branch precompute

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`

**Interfaces:**
- Consumes: `normalize` (Task 1)
- Produces: `computeRepeatedBranches(goldenLeaves: string[]) => string[]` — the **normalized** names of sub-branches that appear under ≥ 2 distinct normalized parents (a sentinel root is a top-level segment's parent). Ranges over EVERY segment incl. terminal values (RD-Q8).

**Note (judgment call 1):** for the real BCIN-8337 golden this returns **21** names, not 2. Assert membership (`toContain`), never length.

- [ ] **Step 1: Write the failing test**

Append to `goldenOracle.deterministicCredit.test.mjs`:

```js
import { computeRepeatedBranches, loadGoldenLeaves } from '../lib/goldenOracle.mjs'

describe('computeRepeatedBranches (fixtures)', () => {
  it('flags a name appearing under two distinct parents; excludes single-parent names', () => {
    const leaves = [
      'Sort Rows > metric data type > Integer',
      'Sort Columns > Sort by metric > metric data type > Integer',
      'Sort Rows > objects type > attribute',
    ]
    const branches = computeRepeatedBranches(leaves)
    expect(branches).toContain('metric data type') // parents: sort rows, sort by metric
    expect(branches).not.toContain('integer')      // parent always 'metric data type'
    expect(branches).not.toContain('sort rows')    // parent always the sentinel root
  })

  it('normalizes names (a hyphen collapses to a space)', () => {
    const leaves = [
      'A > multi-form > x',
      'B > multi-form > y',
    ]
    expect(computeRepeatedBranches(leaves)).toContain('multi form')
  })
})

describe('computeRepeatedBranches (real BCIN-8337 golden)', () => {
  it('includes the metric-data-type and multi-form matrix branches, excludes non-repeated names', async () => {
    const branches = computeRepeatedBranches(await loadGoldenLeaves('BCIN-8337'))
    expect(branches).toContain('metric data type')
    expect(branches).toContain('multi form')
    expect(branches).not.toContain('integer')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: FAIL — `does not provide an export named 'computeRepeatedBranches'`.

- [ ] **Step 3: Write minimal implementation**

In `goldenOracle.mjs`, after `parseIteratesDeclarations`, insert:

```js
const ROOT_SENTINEL = '__ROOT__'

// Pure: for every path segment across all golden leaves, key by normalized
// segment and collect the set of distinct normalized PARENT segments it appears
// under (a top-level segment's parent is a sentinel root). A name is BINDING iff
// that parent set has size >= 2 — the same sub-branch repeated under two or more
// sibling ancestors (Rule 2, name-based, depth-agnostic). Ranges over EVERY
// segment incl. terminal values (RD-Q8): a spurious binding flag can only push a
// leaf to the judge, never mint a false credit.
export function computeRepeatedBranches(goldenLeaves) {
  const pairs = (goldenLeaves || []).flatMap((leaf) => {
    const segs = String(leaf ?? '').split(' > ')
    return segs.map((seg, i) => [normalize(seg), i === 0 ? ROOT_SENTINEL : normalize(segs[i - 1])])
  })
  const parents = pairs.reduce((acc, [key, parent]) => {
    const set = acc.get(key) || new Set()
    set.add(parent)
    return acc.set(key, set)
  }, new Map())
  return [...parents.entries()].filter(([, set]) => set.size >= 2).map(([key]) => key)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: PASS.

- [ ] **Step 5: NUL-guard, then commit**

```bash
for f in skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs; do
  printf '%s ' "$f"; tr -cd '\000' < "$f" | wc -c
done
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs
git commit -m "feat(golden-oracle): precompute binding (sibling-repeated) branches (item 004)"
```

---

### Task 4: Declaration-expansion credit matcher

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`

**Interfaces:**
- Consumes: `parseIteratesDeclarations`, `splitLeaf`, `normalize` (Tasks 1–2)
- Produces: `creditByDeclaration(goldenLeaves: string[], planMarkdown: string, repeatedBranches: string[]) => Array<{ leaf, verdict:'covered', evidence, credited_by:'declaration-expansion' }>` — one record per credited leaf, honoring the three-clause credit rule (value ∧ base-dimension ∧ binding-ancestor).

This task covers spec acceptance criteria **1, 2, 3** and the real-golden **metric-data-type 10/10 both axes** proof.

- [ ] **Step 1: Write the failing test**

Append to `goldenOracle.deterministicCredit.test.mjs`:

```js
import { creditByDeclaration } from '../lib/goldenOracle.mjs'

const ROW_LEAF = 'Sort Rows > metric data type > Integer'
const COL_LEAF = 'Sort Columns [F] > Sort by metric > metric data type > Integer'
const BINDING = ['metric data type'] // the only binding name these fixtures need

describe('creditByDeclaration (criteria 1-3)', () => {
  it('AC1: credits a golden leaf from a matching per-axis Iterates line, with verbatim evidence', () => {
    const plan = '        - Iterates: metric-data-type-rows = Integer; Long'
    const credits = creditByDeclaration([ROW_LEAF], plan, BINDING)
    expect(credits).toEqual([{
      leaf: ROW_LEAF,
      verdict: 'covered',
      evidence: '- Iterates: metric-data-type-rows = Integer; Long',
      credited_by: 'declaration-expansion',
    }])
  })

  it('AC2: refuses a wrong-dimension near-miss (dimension segment mismatch)', () => {
    const plan = '        - Iterates: grid-metric-position-rows = Integer'
    expect(creditByDeclaration([ROW_LEAF], plan, BINDING)).toEqual([])
  })

  it('AC3: refuses a wrong-binding-ancestor near-miss (axis rows absent from a columns leaf)', () => {
    const plan = '        - Iterates: metric-data-type-rows = Integer'
    expect(creditByDeclaration([COL_LEAF], plan, BINDING)).toEqual([])
  })

  it('AC3: refuses a non-axis id on a binding matrix dimension (axis null)', () => {
    const plan = '        - Iterates: metric-data-type = Integer'
    expect(creditByDeclaration([ROW_LEAF, COL_LEAF], plan, BINDING)).toEqual([])
  })

  it('credits a non-binding dimension on any path (no axis constraint)', () => {
    const leaf = 'Some Branch > chart type > Bar'
    const plan = '        - Iterates: chart-type = Bar; Line'
    const credits = creditByDeclaration([leaf], plan, []) // 'chart type' not binding
    expect(credits.map((c) => c.leaf)).toEqual([leaf])
  })
})

describe('creditByDeclaration (real BCIN-8337 golden: metric-data-type 10/10 both axes)', () => {
  const ALL10 = 'Integer; Long; Float; Double; Big Decimal; Date; DateTime; Time; Text; HTML'
  it('credits all 10 row-axis and all 10 column-axis metric-data-type leaves when both axes are declared', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    const branches = computeRepeatedBranches(leaves)
    const plan = [
      `        - Iterates: metric-data-type-rows = ${ALL10}`,
      `        - Iterates: metric-data-type-columns = ${ALL10}`,
    ].join('\n')
    const credits = creditByDeclaration(leaves, plan, branches)
    const rows = credits.filter((c) => c.leaf.startsWith('Sort Rows > metric data type >'))
    const cols = credits.filter((c) => c.leaf.startsWith('Sort Columns [F] > Sort by metric > metric data type >'))
    expect(rows).toHaveLength(10)
    expect(cols).toHaveLength(10)
    expect(credits).toHaveLength(20)
    expect(credits.every((c) => c.credited_by === 'declaration-expansion')).toBe(true)
  })

  it('a rows-only declaration credits only the 10 row-axis leaves (columns leaves fall to the judge)', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    const branches = computeRepeatedBranches(leaves)
    const plan = `        - Iterates: metric-data-type-rows = ${ALL10}`
    const credits = creditByDeclaration(leaves, plan, branches)
    expect(credits).toHaveLength(10)
    expect(credits.every((c) => c.leaf.startsWith('Sort Rows > metric data type >'))).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: FAIL — `does not provide an export named 'creditByDeclaration'`.

- [ ] **Step 3: Write minimal implementation**

In `goldenOracle.mjs`, after `computeRepeatedBranches`, insert:

```js
// Pure: the three-clause credit predicate — (1) value: some normalized declared
// value equals normalize(L.value); (2) dimension: normalize(D.base) ===
// normalize(L.dimSeg); (3) binding ancestor: if normalize(L.dimSeg) is binding,
// D.axis must be non-null AND some L.ancestor must contain D.axis as a normalized
// token — otherwise no axis constraint. The near-miss refusals fall out of it.
function declarationCredits(decl, parts, bindingSet) {
  const valueMatch = decl.values.some((v) => normalize(v) === normalize(parts.value))
  const dimMatch = normalize(decl.base) === normalize(parts.dimSeg)
  if (!valueMatch || !dimMatch) return false
  if (!bindingSet.has(normalize(parts.dimSeg))) return true
  if (!decl.axis) return false
  return parts.ancestors.some((a) => normalize(a).split(' ').includes(decl.axis))
}

// Pure: credit each golden leaf whose value + dimension + (for binding dims)
// binding-ancestor axis match some Iterates declaration. Credit record carries
// the verbatim declaration line as evidence.
export function creditByDeclaration(goldenLeaves, planMarkdown, repeatedBranches) {
  const decls = parseIteratesDeclarations(planMarkdown)
  const bindingSet = new Set(repeatedBranches || [])
  return (goldenLeaves || [])
    .map((leaf) => ({ leaf, decl: decls.find((d) => declarationCredits(d, splitLeaf(leaf), bindingSet)) }))
    .filter(({ decl }) => decl)
    .map(({ leaf, decl }) => ({ leaf, verdict: 'covered', evidence: decl.line, credited_by: 'declaration-expansion' }))
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: PASS (all `creditByDeclaration` blocks green — 20/10 split confirmed).

- [ ] **Step 5: NUL-guard, then commit**

```bash
for f in skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs; do
  printf '%s ' "$f"; tr -cd '\000' < "$f" | wc -c
done
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs
git commit -m "feat(golden-oracle): declaration-expansion credit matcher (item 004 AC1-3)"
```

---

### Task 5: Header field extraction + URL-host + header-evidence credit (D6)

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`

**Interfaces:**
- Consumes: `splitLeaf`, `normalize` (Task 1)
- Produces:
  - `normalizeField(s: string) => string` — header-key normalization (collapse `[^a-z0-9]+`).
  - `extractPlanHeaderFields(planMarkdown: string) => Map<string, { value, row }>` — the leading `| Field | Value |` table(s), keyed by `normalizeField`.
  - `urlHostInValue(value: string) => string | null` — host of the first `http(s)` URL, non-throwing (RD-Q10).
  - `creditByHeader(goldenLeaves: string[], planMarkdown: string) => Array<{ leaf, verdict:'covered', evidence, credited_by }>` — credits the UX-figma and design-doc URL leaves by host equality.

This task covers spec acceptance criterion **5** and RD-Q10 (non-throwing).

- [ ] **Step 1: Write the failing test**

Append to `goldenOracle.deterministicCredit.test.mjs`:

```js
import {
  normalizeField,
  extractPlanHeaderFields,
  urlHostInValue,
  creditByHeader,
} from '../lib/goldenOracle.mjs'

describe('normalizeField', () => {
  it('collapses non-alphanumeric runs so "UX / Figma" keys to "ux figma"', () => {
    expect(normalizeField('UX / Figma')).toBe('ux figma')
    expect(normalizeField('Design Document')).toBe('design document')
    expect(normalizeField('Feature ID')).toBe('feature id')
  })
})

describe('extractPlanHeaderFields', () => {
  it('keys two-cell rows by normalizeField; skips separators, the "Field" header, and 3-column tables', () => {
    const md = [
      '| Field | Value |',
      '| --- | --- |',
      '| UX / Figma | https://www.figma.com/design/x?node-id=1-2 |',
      '| Fixture | Shape | Purpose |',
    ].join('\n')
    const fields = extractPlanHeaderFields(md)
    expect(fields.get('ux figma').value).toBe('https://www.figma.com/design/x?node-id=1-2')
    expect(fields.get('ux figma').row).toBe('| UX / Figma | https://www.figma.com/design/x?node-id=1-2 |')
    expect(fields.has('field')).toBe(false)
    expect(fields.has('fixture')).toBe(false) // 3-column row skipped
  })
})

describe('urlHostInValue (non-throwing, RD-Q10)', () => {
  it('returns the host of a bare or markdown-wrapped http(s) URL', () => {
    expect(urlHostInValue('https://www.figma.com/design/x?node-id=1-2&t=z')).toBe('www.figma.com')
    expect(urlHostInValue('[https://microstrategy.atlassian.net/wiki/x](https://microstrategy.atlassian.net/wiki/x)'))
      .toBe('microstrategy.atlassian.net')
  })
  it('returns null (never throws) for a non-URL value', () => {
    expect(urlHostInValue('not a url')).toBeNull()
    expect(urlHostInValue('')).toBeNull()
    expect(urlHostInValue(null)).toBeNull()
  })
})

const FIGMA = 'https://www.figma.com/design/6LPtH1nTu6VtmdencRGPLu/x?node-id=75-1000&t=abc'
const WIKI = 'https://microstrategy.atlassian.net/wiki/x'

describe('creditByHeader (real BCIN-8337 golden: 2 URL leaves, criterion 5)', () => {
  it('credits both URL leaves by host equality (figma node-id/t differ but host matches)', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    const header = [
      '| Field | Value |',
      '| --- | --- |',
      `| UX / Figma | ${FIGMA} |`,
      `| Design Document | [${WIKI}](${WIKI}) |`,
    ].join('\n')
    const credits = creditByHeader(leaves, header)
    expect(credits.map((c) => c.credited_by).sort())
      .toEqual(['header-design-doc-evidence', 'header-ux-evidence'])
    const ux = credits.find((c) => c.credited_by === 'header-ux-evidence')
    expect(ux.leaf.startsWith('UX design > https://www.figma.com/design')).toBe(true)
    expect(ux.evidence).toBe(`| UX / Figma | ${FIGMA} |`)
  })

  it('leaves both leaves to the judge when the rows are absent', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    expect(creditByHeader(leaves, '| Field | Value |\n| Feature ID | BCIN-8337 |')).toEqual([])
  })

  it('leaves both leaves to the judge (no throw) when the rows are present but not URLs', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    const header = '| UX / Figma | not a url |\n| Design Document | also not a url |'
    expect(creditByHeader(leaves, header)).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: FAIL — `does not provide an export named 'normalizeField'`.

- [ ] **Step 3: Write minimal implementation**

In `goldenOracle.mjs`, after `creditByDeclaration`, insert:

```js
// Pure: header-field key normalization — lowercase, collapse every run of
// non-alphanumeric chars to a single space, trim. Distinct from D4 `normalize`
// (which preserves non-hyphen punctuation) so a label like "UX / Figma" keys to
// "ux figma" (D6, spec §"D6 — header-evidence crediting").
export function normalizeField(s) {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

// Pure: parse the leading "| Field | Value |" markdown table(s) into a
// field -> { value, row } map keyed by normalizeField. Only two-cell rows are
// taken (3+ column tables are skipped); separator rows and the literal "Field"
// header row are skipped; first occurrence of a key wins. `row` is the trimmed
// verbatim line (header-credit evidence).
export function extractPlanHeaderFields(planMarkdown) {
  return String(planMarkdown ?? '').split('\n').reduce((map, line) => {
    const cells = line.split('|').slice(1, -1).map((c) => c.trim())
    if (cells.length !== 2) return map
    const [field, value] = cells
    const key = normalizeField(field)
    if (!key || key === 'field' || /^-+$/.test(value)) return map
    return map.has(key) ? map : map.set(key, { value, row: line.trim() })
  }, new Map())
}

// Pure, non-throwing (RD-Q10): the host of the first http(s) URL in a string, or
// null if none parses. A non-URL value degrades to null -> no credit -> judge,
// never an exception.
export function urlHostInValue(value) {
  const m = String(value ?? '').match(/https?:\/\/[^\s\])|]+/)
  if (!m) return null
  try {
    return new URL(m[0]).host
  } catch {
    return null
  }
}

const HEADER_CREDIT_RULES = [
  { topSegment: 'ux design', field: 'ux figma', creditedBy: 'header-ux-evidence' },
  { topSegment: 'se design', field: 'design document', creditedBy: 'header-design-doc-evidence' },
]

// Pure: credit the two non-behavioral URL golden leaves from the plan header. A
// leaf whose top-level segment normalizes to the rule's topSegment and whose
// value is an http(s) URL is credited iff the matching header field is present,
// carries an http(s) URL, and that URL's host EQUALS the leaf URL's host (D6).
// Absent / non-URL / host-mismatch -> no credit (leaf falls to the judge).
export function creditByHeader(goldenLeaves, planMarkdown) {
  const fields = extractPlanHeaderFields(planMarkdown)
  return HEADER_CREDIT_RULES
    .map((rule) => {
      const leaf = (goldenLeaves || []).find((l) => {
        const parts = splitLeaf(l)
        return normalize(parts.firstSegment) === rule.topSegment && urlHostInValue(parts.value)
      })
      const entry = fields.get(rule.field)
      if (!leaf || !entry) return null
      const leafHost = urlHostInValue(splitLeaf(leaf).value)
      const fieldHost = urlHostInValue(entry.value)
      return leafHost && fieldHost && leafHost === fieldHost
        ? { leaf, verdict: 'covered', evidence: entry.row, credited_by: rule.creditedBy }
        : null
    })
    .filter(Boolean)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: PASS (both URL leaves credited; absent/non-URL cases return `[]`).

- [ ] **Step 5: NUL-guard, then commit**

```bash
for f in skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs; do
  printf '%s ' "$f"; tr -cd '\000' < "$f" | wc -c
done
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs
git commit -m "feat(golden-oracle): D6 header-evidence URL-host credit pre-pass (item 004 AC5)"
```

---

### Task 6: Residual filter + split-recall assembly

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`

**Interfaces:**
- Produces:
  - `unionCredits(...creditLists: Array[]) => Array` — flatten + dedup credit records by `leaf` (first wins).
  - `filterResidual(goldenLeaves: string[], credits: Array) => string[]` — `goldenLeaves \ credited`, preserving order.
  - `assembleSplitRecall({ total, deterministicCredits, judgeVerdicts }) => { recall, perLeaf, leafCountMismatch }` — RD-Q6/Q7 split math.
  - `pendingRecall({ total, deterministicCredits }) => recallObject` — the partially-filled pending recall (RD-Q5).

- [ ] **Step 1: Write the failing test**

Append to `goldenOracle.deterministicCredit.test.mjs`:

```js
import {
  unionCredits,
  filterResidual,
  assembleSplitRecall,
  pendingRecall,
} from '../lib/goldenOracle.mjs'

describe('unionCredits / filterResidual', () => {
  it('dedups credit records by leaf (first wins) and computes the residual set difference', () => {
    const a = [{ leaf: 'X', credited_by: 'declaration-expansion' }]
    const b = [{ leaf: 'X', credited_by: 'header-ux-evidence' }, { leaf: 'Y', credited_by: 'header-ux-evidence' }]
    const union = unionCredits(a, b)
    expect(union.map((c) => c.leaf)).toEqual(['X', 'Y'])
    expect(union[0].credited_by).toBe('declaration-expansion') // first wins
    expect(filterResidual(['X', 'Y', 'Z'], union)).toEqual(['Z'])
  })
})

describe('assembleSplitRecall (RD-Q6/Q7)', () => {
  it('splits recall into deterministic / judge / combined over the full golden and re-bases leafCountMismatch to the residual', () => {
    const deterministicCredits = [
      { leaf: 'A', verdict: 'covered', evidence: 'd', credited_by: 'declaration-expansion' },
      { leaf: 'B', verdict: 'covered', evidence: 'd', credited_by: 'declaration-expansion' },
    ]
    const judgeVerdicts = [
      { leaf: 'C', verdict: 'covered', evidence: 'q' },
      { leaf: 'D', verdict: 'missed', evidence: '' },
    ]
    const out = assembleSplitRecall({ total: 4, deterministicCredits, judgeVerdicts })
    expect(out.recall).toEqual({
      total_golden_leaves: 4,
      deterministic_covered: 2,
      judge_covered: 1,
      residual_count: 2,
      deterministic: 0.5,
      judge: 0.25,
      combined: 0.75,
    })
    expect(out.perLeaf.map((l) => l.leaf)).toEqual(['A', 'B', 'C', 'D'])
    expect(out.leafCountMismatch).toBe(false) // judgeVerdicts.length (2) === residual_count (2)
  })

  it('flags leafCountMismatch when the judge returns fewer verdicts than the residual', () => {
    const out = assembleSplitRecall({
      total: 4,
      deterministicCredits: [{ leaf: 'A', verdict: 'covered', evidence: 'd', credited_by: 'declaration-expansion' }],
      judgeVerdicts: [{ leaf: 'C', verdict: 'covered', evidence: 'q' }], // residual_count is 3
    })
    expect(out.recall.residual_count).toBe(3)
    expect(out.leafCountMismatch).toBe(true)
  })
})

describe('pendingRecall (RD-Q5)', () => {
  it('populates the deterministic leg and leaves judge/judge_covered/combined null', () => {
    const deterministicCredits = [{ leaf: 'A', verdict: 'covered', evidence: 'd', credited_by: 'declaration-expansion' }]
    expect(pendingRecall({ total: 4, deterministicCredits })).toEqual({
      total_golden_leaves: 4,
      deterministic_covered: 1,
      residual_count: 3,
      deterministic: 0.25,
      judge: null,
      judge_covered: null,
      combined: null,
    })
  })

  it('is a zero-deterministic object (not null) when nothing is credited', () => {
    expect(pendingRecall({ total: 96, deterministicCredits: [] })).toEqual({
      total_golden_leaves: 96,
      deterministic_covered: 0,
      residual_count: 96,
      deterministic: 0,
      judge: null,
      judge_covered: null,
      combined: null,
    })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: FAIL — `does not provide an export named 'unionCredits'`.

- [ ] **Step 3: Write minimal implementation**

In `goldenOracle.mjs`, after `creditByHeader`, insert:

```js
// Pure: union of credit records deduped by leaf (first wins). The two pre-passes
// credit disjoint leaves in practice; the dedup guards the invariant regardless.
export function unionCredits(...creditLists) {
  const seen = new Set()
  return creditLists.flat().filter((c) => (seen.has(c.leaf) ? false : seen.add(c.leaf)))
}

// Pure: residual = goldenLeaves \ credited (set difference on the exact
// path-qualified string), preserving golden order.
export function filterResidual(goldenLeaves, credits) {
  const credited = new Set((credits || []).map((c) => c.leaf))
  return (goldenLeaves || []).filter((l) => !credited.has(l))
}

// Pure: split recall from deterministic credits + the judge's residual verdicts.
// deterministic / judge / combined are all counted over the FULL golden;
// leafCountMismatch re-bases to the residual count (RD-Q6); perLeaf is the union
// (RD-Q7). No double-count: residual and credited are disjoint by construction.
export function assembleSplitRecall({ total, deterministicCredits, judgeVerdicts }) {
  const deterministic_covered = deterministicCredits.length
  const residual_count = total - deterministic_covered
  const judge_covered = judgeVerdicts.filter((v) => v.verdict === 'covered').length
  return {
    recall: {
      total_golden_leaves: total,
      deterministic_covered,
      judge_covered,
      residual_count,
      deterministic: total ? deterministic_covered / total : 0,
      judge: total ? judge_covered / total : 0,
      combined: total ? (deterministic_covered + judge_covered) / total : 0,
    },
    perLeaf: [...deterministicCredits, ...judgeVerdicts],
    leafCountMismatch: judgeVerdicts.length !== residual_count,
  }
}

// Pure: the partially-filled recall object for the PENDING bundle. The pre-passes
// are pure and need no judge, so the deterministic leg is populated; judge /
// judge_covered / combined stay null until the judge result arrives (RD-Q5).
export function pendingRecall({ total, deterministicCredits }) {
  const deterministic_covered = deterministicCredits.length
  return {
    total_golden_leaves: total,
    deterministic_covered,
    residual_count: total - deterministic_covered,
    deterministic: total ? deterministic_covered / total : 0,
    judge: null,
    judge_covered: null,
    combined: null,
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs`
Expected: PASS (entire file green).

- [ ] **Step 5: NUL-guard, then commit**

```bash
for f in skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs; do
  printf '%s ' "$f"; tr -cd '\000' < "$f" | wc -c
done
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs
git commit -m "feat(golden-oracle): residual filter + split-recall assembly (item 004)"
```

---

### Task 7: Rubric `REPEATED_BRANCHES` data line + `fillRubric`/`buildRecallManifest` wiring

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md` (one additive `## Inputs` bullet, after the `DUP_CANDIDATES` bullet at line 16)
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs` (`fillRubric`, `buildRecallManifest`)
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs` (extend `fillRubric` test)
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs` (assert `REPEATED_BRANCHES: []` in the replay manifest — RD-Q3)

**Interfaces:**
- Consumes: `computeRepeatedBranches` (Task 3, used by callers in Task 8)
- Produces: `fillRubric(template, { goldenLeaves, planMarkdown, dupCandidates, repeatedBranches })` — now also replaces `{{repeated_branches}}` (default `[]`). `buildRecallManifest({ …, repeatedBranches })` — passes it through.

**Discipline (criterion 9 / RD-Q1):** touch ONLY the `## Inputs` section of `goldenOracle.md`. Do NOT edit the heading, Rules 1/2/3, the Task section, or the Output block. No test byte-pins the rubric body — this is diff-verified authoring discipline.

- [ ] **Step 1: Write the failing test (fillRubric + replay)**

In `goldenOracle.recall.test.mjs`, replace the single `fillRubric` test body (lines 82–97) so it also exercises `{{repeated_branches}}`:

```js
describe('fillRubric', () => {
  it('fills golden_leaves, artifact_content, dup_candidates, and repeated_branches placeholders', () => {
    const template = 'LEAVES: {{golden_leaves}}\nPLAN: {{artifact_content}}\nDUPS: {{dup_candidates}}\nREPEATED_BRANCHES: {{repeated_branches}}'
    const filled = fillRubric(template, {
      goldenLeaves: ['Integer', 'HTML'],
      planMarkdown: '* <P1> Sort integer metric',
      dupCandidates: [{ a: 'A', b: 'B', ratio: 0.8 }],
      repeatedBranches: ['metric data type', 'multi form'],
    })
    expect(filled).toContain('Integer')
    expect(filled).toContain('* <P1> Sort integer metric')
    expect(filled).toContain('"ratio":0.8')
    expect(filled).toContain('REPEATED_BRANCHES: ["metric data type","multi form"]')
    expect(filled).not.toContain('{{golden_leaves}}')
    expect(filled).not.toContain('{{artifact_content}}')
    expect(filled).not.toContain('{{dup_candidates}}')
    expect(filled).not.toContain('{{repeated_branches}}')
  })

  it('defaults repeated_branches to [] when the caller omits it (replay path, RD-Q2)', () => {
    const filled = fillRubric('R: {{repeated_branches}}', { goldenLeaves: [], planMarkdown: '', dupCandidates: [] })
    expect(filled).toBe('R: []')
  })
})
```

In `goldenOracle.replay.test.mjs`, add these assertions inside the existing `it('emits one request per pinned snapshot; …')` test, right after the `featureTask` / `rule3Task` assertions (after line 66):

```js
    // RD-Q3: the rubric permanently gains {{repeated_branches}}; the replay
    // fillRubric defaults it to [] (a semantic no-op the judge reads as "no
    // binding constraints supplied"), and the token never survives unreplaced.
    expect(featureTask).toContain('REPEATED_BRANCHES: []')
    expect(featureTask).not.toContain('{{repeated_branches}}')
    expect(rule3Task).toContain('REPEATED_BRANCHES: []')
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs`
Expected: FAIL — `fillRubric` leaves `{{repeated_branches}}` unreplaced; the replay task lacks `REPEATED_BRANCHES: []`.

- [ ] **Step 3a: Add the rubric data line**

In `goldenOracle.md`, add exactly one bullet to the `## Inputs` section, immediately after the `DUP_CANDIDATES` bullet (current line 16). The file region becomes:

```markdown
- DUP_CANDIDATES (overlapRatio-prefiltered pairs): {{dup_candidates}}
- REPEATED_BRANCHES: {{repeated_branches}} — precomputed sibling-repeated sub-branch names (the Rule 2 binding constraints), supplied as data so you need not infer them
```

Change nothing else in the file.

- [ ] **Step 3b: Extend `fillRubric` + `buildRecallManifest`**

In `goldenOracle.mjs`, replace `fillRubric` (lines 71–76) with:

```js
// Pure: fills the pinned goldenOracle.md rubric template with the golden leaves,
// plan markdown, overlapRatio-prefiltered duplicate candidates, and the
// precomputed binding (sibling-repeated) branches. repeatedBranches defaults to
// [] so replay callers (which pass none) render "REPEATED_BRANCHES: []" — a
// semantic no-op (RD-Q2/Q3). String.replace on an absent token is a no-op.
export function fillRubric(template, { goldenLeaves, planMarkdown, dupCandidates, repeatedBranches }) {
  return String(template)
    .replace('{{golden_leaves}}', JSON.stringify(goldenLeaves || []))
    .replace('{{artifact_content}}', String(planMarkdown || ''))
    .replace('{{dup_candidates}}', JSON.stringify(dupCandidates || []))
    .replace('{{repeated_branches}}', JSON.stringify(repeatedBranches || []))
}
```

In `goldenOracle.mjs`, change `buildRecallManifest`'s signature + `fillRubric` call (lines 92 and 98) so it threads `repeatedBranches`:

```js
export async function buildRecallManifest({ goldenLeaves, planMarkdown, runDir, rubricVersion, judgeModel, repeatedBranches }) {
```

```js
  const filledPrompt = fillRubric(template, { goldenLeaves, planMarkdown, dupCandidates, repeatedBranches })
```

(The `buildCalibrationReplayManifest` `fillRubric` call at line 241 needs NO change — omitting `repeatedBranches` triggers the `[]` default.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs`
Expected: PASS.

- [ ] **Step 5: Verify the drift guards are still green**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.rubricV3.test.mjs skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`
Expected: PASS (criterion 9 — `rubric_version === "v3"`, `— v3` heading, Rules 1/2/3 substrings, and the `canonicalGrammarLine()` Iterates pin all unchanged).

- [ ] **Step 6: Diff-review the rubric (criterion 9 authoring discipline)**

Run: `git diff -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md`
Expected: exactly ONE added line (the `REPEATED_BRANCHES` bullet); no other line added, deleted, or reworded. If any other line changed, revert it.

- [ ] **Step 7: NUL-guard, then commit**

```bash
for f in skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs; do
  printf '%s ' "$f"; tr -cd '\000' < "$f" | wc -c
done
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs
git commit -m "feat(golden-oracle): inject REPEATED_BRANCHES data line into recall manifest (item 004 AC4)"
```

---

### Task 8: Rewire `scoreGoldenOracle` + `pendingScoreBundle` for split recall; migrate + extend wiring tests

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs` (`scoreGoldenOracle`, `pendingScoreBundle`; delete dead `recallOverGoldenLeaves`)
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`

**Interfaces:**
- Consumes: all pure functions from Tasks 1–6 + `buildRecallManifest` (Task 7)
- Produces: the v2 score bundle — `{ size, recallManifestPath, replayManifestPath, bundle_version: 2, recall: {…7 keys…}, duplicateRate, perLeaf, deterministicCredits, leafCountMismatch, calibration, untrusted, rubric_version, judge_model_id }`. The pending bundle has `recall = pendingRecall(...)`, `perLeaf: null`, `duplicateRate: null`, `leafCountMismatch: null`, `deterministicCredits`, `bundle_version: 2`.

This task covers spec acceptance criteria **6, 7, 8** and the RD-Q4 assertion migration.

- [ ] **Step 1: Migrate the seven scalar `.recall` assertions (RD-Q4)**

In `goldenOracle.wiring.test.mjs`, apply these exact edits (line numbers are pre-edit):

- Line 67 `expect(out.recall).toBeNull()` → two lines:
  ```js
      expect(out.recall.judge).toBeNull()
      expect(out.recall.deterministic).toBe(0)
  ```
- Line 165 `expect(out.recall).toBeCloseTo(1 / goldenLeaves.length)` →
  ```js
      expect(out.recall.combined).toBeCloseTo(1 / goldenLeaves.length)
  ```
- Line 179 `expect(out.recall).toBe(0)` →
  ```js
      expect(out.recall.combined).toBe(0)
  ```
- Line 210 `expect(out.recall).toBe(0) // main-recall result was valid + present, not pending` →
  ```js
      expect(out.recall.combined).toBe(0) // main-recall result was valid + present, not pending
  ```
- Line 294 `expect(out.recall).toBeNull()` →
  ```js
      expect(out.recall.judge).toBeNull()
  ```
- Line 316 `expect(out.recall).toBeCloseTo(1 / goldenLeaves.length)` →
  ```js
      expect(out.recall.combined).toBeCloseTo(1 / goldenLeaves.length)
  ```
- Line 377 `expect(written.recall).toBeNull()` →
  ```js
      expect(written.recall.judge).toBeNull()
  ```

- [ ] **Step 2: Run the wiring test to verify it now fails against the OLD implementation**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`
Expected: FAIL — `out.recall` is still a scalar (or `null`), so `out.recall.judge` / `.combined` / `.deterministic` are `undefined`. This is the red for the rewire.

- [ ] **Step 3: Rewire `pendingScoreBundle` + `scoreGoldenOracle`; delete `recallOverGoldenLeaves`**

In `goldenOracle.mjs`, DELETE the now-dead `recallOverGoldenLeaves` function (lines 293–303) — its `leafCountMismatch = perLeaf.length !== goldenLeafCount` semantics are wrong post-004 (the judge returns residual-sized verdicts) and it is superseded by `assembleSplitRecall`. It is unexported and referenced only inside `scoreGoldenOracle`.

Replace `pendingScoreBundle` (lines 309–323) with:

```js
// Shared by "no judge ran yet" (stub mode) and "manifest mode, recall result not
// written yet" — judge recall stays honestly null while the deterministic leg,
// computed by the pure pre-passes, is populated (RD-Q5). calibration/untrusted
// are threaded in independently of the recall result.
function pendingScoreBundle({ size, manifestPath, replayManifestPath = null, rubricVersion, judgeModel, calibration = null, untrusted = null, total = 0, deterministicCredits = [] }) {
  return {
    size,
    recallManifestPath: manifestPath,
    replayManifestPath,
    bundle_version: 2,
    recall: pendingRecall({ total, deterministicCredits }),
    duplicateRate: null,
    perLeaf: null,
    deterministicCredits,
    leafCountMismatch: null,
    calibration,
    untrusted,
    rubric_version: rubricVersion,
    judge_model_id: judgeModel,
  }
}
```

Replace the body of `scoreGoldenOracle` (lines 334–382) with:

```js
export async function scoreGoldenOracle({ featureId, planMarkdown, runDir }) {
  const size = scorePlanSize(planMarkdown)
  const goldenLeaves = await loadGoldenLeaves(featureId)
  const rubricTemplate = await readFile(RUBRIC_PATH, 'utf8')
  const rubricVersion = extractRubricVersion(rubricTemplate)
  const judgeModel = process.env.GOLDEN_ORACLE_JUDGE_MODEL || null

  // Deterministic pre-passes (pure) — computed up front, before any judge. Their
  // credited leaves are removed from the golden set handed to the judge.
  const repeatedBranches = computeRepeatedBranches(goldenLeaves)
  const deterministicCredits = unionCredits(
    creditByDeclaration(goldenLeaves, planMarkdown, repeatedBranches),
    creditByHeader(goldenLeaves, planMarkdown),
  )
  const residual = filterResidual(goldenLeaves, deterministicCredits)
  const total = goldenLeaves.length

  // Main recall manifest — the CURRENT plan × the RESIDUAL golden leaves only,
  // plus the precomputed binding branches as a data input.
  const { manifestPath, outputPath } = await buildRecallManifest({
    goldenLeaves: residual, planMarkdown, runDir, rubricVersion, judgeModel, repeatedBranches,
  })

  // Calibration replay — UNCHANGED: full labeled sets over pinned snapshots, no
  // residual filtering; untrusted is sourced from it, independent of main recall.
  const calibrationSets = await loadCalibrationReplaySets(featureId)
  const replay = await buildCalibrationReplayManifest({
    runDir, rubricVersion, judgeModel, rubricTemplate, calibrationSets,
  })

  const mode = process.env.LLM_GRADER_BRIDGE || 'manifest'
  const calibration = await scoreCalibrationReplay({ mode, replay, calibrationSets })
  const untrusted = calibration ? !calibration.trusted : null

  const resultJson = mode === 'stub' ? null : await tryReadJudgeResult(outputPath)
  if (!resultJson) {
    return pendingScoreBundle({
      size, manifestPath, replayManifestPath: replay.manifestPath,
      rubricVersion, judgeModel, calibration, untrusted,
      total, deterministicCredits,
    })
  }

  // parseJudgeVerdicts still enforces GOLDEN_ORACLE_MISSING_EVIDENCE over the
  // residual verdicts and yields duplicateRate; its own scalar recall is unused —
  // recall is assembled split over the full golden below.
  const parsed = parseJudgeVerdicts(resultJson, { totalScenarios: size.scenarioCount })
  const { recall, perLeaf, leafCountMismatch } = assembleSplitRecall({
    total, deterministicCredits, judgeVerdicts: parsed.perLeaf,
  })

  return {
    size,
    recallManifestPath: manifestPath,
    replayManifestPath: replay.manifestPath,
    bundle_version: 2,
    recall,
    duplicateRate: parsed.duplicateRate,
    perLeaf,
    deterministicCredits,
    leafCountMismatch,
    calibration,
    untrusted,
    rubric_version: rubricVersion,
    judge_model_id: judgeModel,
  }
}
```

- [ ] **Step 4: Run the wiring test to verify the migrated assertions pass**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`
Expected: PASS (all seven migrated assertions green; the existing residual-manifest / calibration tests unaffected because the `PLAN` constant declares no `Iterates:`/header rows → residual === full golden).

- [ ] **Step 5: Write the failing split-bundle + residual-only + backward-compat tests (criteria 6, 7, 8)**

Append a new describe block to `goldenOracle.wiring.test.mjs` (after the existing manifest-mode describe, before the reconciliation-invariants describe). It reuses `realGoldenLeaves`, `seedJudgeResult`, and the `runDir`/bridge harness pattern — define its own local harness so it is self-contained:

```js
describe('scoreGoldenOracle — split recall (item 004: AC6/7/8)', () => {
  let runDir
  let savedBridge
  const ALL10 = 'Integer; Long; Float; Double; Big Decimal; Date; DateTime; Time; Text; HTML'
  const ROWS_DECL = `        - Iterates: metric-data-type-rows = ${ALL10}`

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-split-'))
    savedBridge = process.env.LLM_GRADER_BRIDGE
    delete process.env.LLM_GRADER_BRIDGE // manifest mode
  })
  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    if (savedBridge === undefined) delete process.env.LLM_GRADER_BRIDGE
    else process.env.LLM_GRADER_BRIDGE = savedBridge
  })

  function seedResidualJudge(residualLeaves) {
    const evalDir = join(runDir, 'eval')
    mkdirSync(evalDir, { recursive: true })
    writeFileSync(join(evalDir, 'golden_oracle_recall_result.json'),
      JSON.stringify({
        rubric_version: 'v3',
        per_leaf: residualLeaves.map((leaf) => ({ leaf, verdict: 'missed', evidence: '' })),
        dup_pairs: [],
      }), 'utf8')
  }

  // AC6: the judge gets residual only; perLeaf is the union; recall over full golden.
  it('AC6: the recall manifest excludes deterministically credited leaves; perLeaf unions them back', async () => {
    const goldenLeaves = await realGoldenLeaves()
    const residual = goldenLeaves.filter((l) => !l.startsWith('Sort Rows > metric data type >'))
    seedResidualJudge(residual)

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: ROWS_DECL, runDir })

    expect(out.deterministicCredits).toHaveLength(10)
    const task = JSON.parse(readFileSync(join(runDir, 'eval', 'golden_oracle_recall_manifest.json'), 'utf8'))
      .requests[0].openclaw.args.task
    expect(task).not.toContain('Sort Rows > metric data type > Integer') // credited -> filtered out
    expect(task).toContain('Sort Columns [F] > Sort by metric > metric data type > Integer') // residual kept
    expect(out.perLeaf).toHaveLength(goldenLeaves.length) // 10 credits + 86 residual verdicts
    expect(out.recall.total_golden_leaves).toBe(goldenLeaves.length)
  })

  // AC4 (wiring half): REPEATED_BRANCHES data list is carried, token never survives.
  it('AC4: the recall manifest task carries the REPEATED_BRANCHES data list', async () => {
    const goldenLeaves = await realGoldenLeaves()
    seedResidualJudge(goldenLeaves)
    await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })
    const task = JSON.parse(readFileSync(join(runDir, 'eval', 'golden_oracle_recall_manifest.json'), 'utf8'))
      .requests[0].openclaw.args.task
    expect(task).toContain('REPEATED_BRANCHES:')
    expect(task).toContain('metric data type')
    expect(task).toContain('multi form')
    expect(task).not.toContain('{{repeated_branches}}')
  })

  // AC7: split reporting + version bump; pending bundle populates deterministic only.
  it('AC7: the completed bundle carries bundle_version 2, all 7 recall keys, and deterministicCredits[]', async () => {
    const goldenLeaves = await realGoldenLeaves()
    const residual = goldenLeaves.filter((l) => !l.startsWith('Sort Rows > metric data type >'))
    seedResidualJudge(residual)

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: ROWS_DECL, runDir })

    expect(out.bundle_version).toBe(2)
    expect(Object.keys(out.recall).sort()).toEqual([
      'combined', 'deterministic', 'deterministic_covered', 'judge', 'judge_covered', 'residual_count', 'total_golden_leaves',
    ])
    expect(out.recall.deterministic_covered).toBe(10)
    expect(out.recall.judge_covered).toBe(0)
    expect(out.recall.combined).toBeCloseTo(10 / goldenLeaves.length)
    expect(Array.isArray(out.deterministicCredits)).toBe(true)
    expect(out.deterministicCredits[0].credited_by).toBe('declaration-expansion')
  })

  it('AC7: the PENDING bundle populates recall.deterministic while judge/combined stay null', async () => {
    const goldenLeaves = await realGoldenLeaves()
    // no judge result seeded -> pending
    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: ROWS_DECL, runDir })
    expect(out.bundle_version).toBe(2)
    expect(out.recall.deterministic_covered).toBe(10)
    expect(out.recall.deterministic).toBeCloseTo(10 / goldenLeaves.length)
    expect(out.recall.judge).toBeNull()
    expect(out.recall.combined).toBeNull()
    expect(out.deterministicCredits).toHaveLength(10)
  })

  // AC8: backward compatibility — zero-credit plan reproduces the pre-004 judge-only
  // number as recall.combined and sends a byte-identical full-golden manifest.
  it('AC8: a zero-Iterates/zero-header plan reproduces the pre-004 scalar recall and a full-golden manifest', async () => {
    const goldenLeaves = await realGoldenLeaves()
    const evalDir = join(runDir, 'eval')
    mkdirSync(evalDir, { recursive: true })
    // 3 covered over the FULL golden -> pre-004 scalar recall would be 3/96.
    writeFileSync(join(evalDir, 'golden_oracle_recall_result.json'), JSON.stringify({
      rubric_version: 'v3',
      per_leaf: goldenLeaves.map((leaf, i) => (i < 3
        ? { leaf, verdict: 'covered', evidence: 'judge quote' }
        : { leaf, verdict: 'missed', evidence: '' })),
      dup_pairs: [],
    }), 'utf8')

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.deterministicCredits).toEqual([])
    expect(out.recall.deterministic).toBe(0)
    expect(out.recall.combined).toBeCloseTo(3 / goldenLeaves.length)
    expect(out.recall.combined).toBe(out.recall.judge) // no deterministic leg -> combined === judge
    expect(out.leafCountMismatch).toBe(false)          // residual === full golden, 96 verdicts
    // {{golden_leaves}} byte-identical: the residual serialization equals the full golden's.
    const task = JSON.parse(readFileSync(join(evalDir, 'golden_oracle_recall_manifest.json'), 'utf8'))
      .requests[0].openclaw.args.task
    expect(task).toContain(JSON.stringify(goldenLeaves))
  })
})
```

- [ ] **Step 6: Run the wiring test to verify the new tests pass**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`
Expected: PASS (migrated assertions + the new AC4/6/7/8 block all green).

- [ ] **Step 7: NUL-guard, then commit**

```bash
for f in skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs; do
  printf '%s ' "$f"; tr -cd '\000' < "$f" | wc -c
done
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs
git commit -m "feat(golden-oracle): split recall bundle_version 2 — residual judge + deterministic credits (item 004 AC6-8)"
```

---

### Task 9: Full-suite verification (spec's 10 acceptance criteria) + plan commit

**Files:** none modified (verification only) except the plan doc commit.

- [ ] **Step 1: NUL-guard every authored/edited file (criterion: NUL guard before commit)**

```bash
for f in skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs \
         skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs \
         docs/2026-07-13-parity-recall-fix/items/004-plan.md; do
  printf '%s ' "$f"; tr -cd '\000' < "$f" | wc -c
done
```
Expected: every line ends in ` 0`.

- [ ] **Step 2: Run the full golden-oracle suite (criteria 1–9)**

Run:
```bash
npx vitest run \
  skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.deterministicCredit.test.mjs \
  skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs \
  skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs \
  skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs \
  skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.rubricV3.test.mjs \
  skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs
```
Expected: all files PASS. This is the mechanical proof of criteria 1 (AC1 test), 2 (AC2), 3 (AC3), 4 (computeRepeatedBranches real + AC4 manifest), 5 (creditByHeader real), 6 (residual-only), 7 (split bundle + pending), 8 (backward compat), 9 (rubricV3 + canonicalGrammarLine drift guards).

- [ ] **Step 3: Run the WHOLE repo suite from the repo root (criterion 10)**

Run: `npm test`
Expected: the full vitest + bash suite passes green from `/Users/xuyin/Documents/Repository/qa-skills`. If any pre-existing unrelated bash test fails, confirm it fails on a clean `main` checkout too (not introduced by this item) before proceeding; the vitest portion (`npm run test:vitest`) must be fully green.

- [ ] **Step 4: Confirm the working tree carries ONLY this item's changes (no operator-edit sweep)**

Run: `git status --porcelain`
Expected: the only staged/committed paths are this item's files; `drafts/inbox.md` and `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html` remain unstaged (M) exactly as they were at session start. If either appears staged, `git restore --staged <path>`.

- [ ] **Step 5: Commit the plan document (explicit path; no push)**

```bash
tr -cd '\000' < docs/2026-07-13-parity-recall-fix/items/004-plan.md | wc -c   # expect 0
git add docs/2026-07-13-parity-recall-fix/items/004-plan.md
git commit -m "docs(parity-recall-fix): item 004 implementation plan (deterministic oracle credit)"
```

Do NOT push. Merge only on explicit instruction.

---

## Self-Review

- **Spec coverage:** AC1 → Task 4; AC2 → Task 4; AC3 → Task 4 (both wrong-ancestor + non-axis); AC4 → Task 3 (computeRepeatedBranches) + Task 7 (manifest injection) + Task 8 (manifest-carries assertion); AC5 → Task 5; AC6 → Task 8 residual-only; AC7 → Task 8 split bundle + pending; AC8 → Task 8 backward-compat; AC9 → Task 7 diff-review + Task 9 drift-guard run; AC10 → Task 9 `npm test`. RD-Q1 (diff-verified rubric discipline) → Task 7 steps 5–6; RD-Q2/Q3 (replay `[]` default) → Task 7; RD-Q4 (7-assertion migration) → Task 8 step 1; RD-Q5 (pending object) → Task 6 + Task 8; RD-Q6/Q7 (residual-based leafCountMismatch, no double-count) → Task 6; RD-Q8 (every-segment binding, safe) → Task 3 (judgment call 1); RD-Q9 (bounded axis strip) → Task 1 `decomposeDimensionId`; RD-Q10 (non-throwing host) → Task 5 `urlHostInValue`.
- **Placeholder scan:** none — every code step carries full source; every command carries expected output.
- **Type consistency:** credit records are uniformly `{ leaf, verdict:'covered', evidence, credited_by }` across `creditByDeclaration`/`creditByHeader`/`unionCredits`/`assembleSplitRecall`. `recall` object keys are identical between `assembleSplitRecall` (7 keys) and `pendingRecall` (same 7, with judge/judge_covered/combined null). `scoreGoldenOracle` consumes `parseJudgeVerdicts(...).perLeaf` as `judgeVerdicts` and `.duplicateRate` — both present in the existing function's return.

## Execution Handoff

Plan complete and saved to `docs/2026-07-13-parity-recall-fix/items/004-plan.md`. Two execution options:

1. **Subagent-Driven (recommended)** — dispatch a fresh subagent per task with two-stage review between tasks.
2. **Inline Execution** — execute tasks in this session via superpowers:executing-plans with checkpoints.

Which approach?
