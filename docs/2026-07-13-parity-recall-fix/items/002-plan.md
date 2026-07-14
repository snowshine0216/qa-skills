# Item 002 — Mechanical spine-completeness contract — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give `validateSpineShape` real teeth so a silently-skipped contract source or an unaccounted taxonomy axis becomes a validation error instead of an invisible recall gap (the BCIN-8337 failure).

**Architecture:** A new PURE sibling module `spineCompletenessContract.mjs` holds the v2 constants, the taxonomy-value parse, the mechanical axis-coverage computation, `deriveSourceAccounting`, and the v2 completeness/parity checks. `validateSpineShape` stays exported from `runPhase2_5.mjs` (its import path must not move — `refine.mjs` imports it from there) and DELEGATES the v2 checks to the sibling, gated on a new `spine_contract_version >= 2` stamp. The orchestrator (`runPhase2_5.mjs`) stamps v2 + injects the mechanically-derived `source_accounting` on the FRESH-authoring path (`!wasFinalized`); a `wasFinalized` re-entry loads a genuinely pre-002 spine and grandfathers it. All I/O (reading `interrogation-taxonomy.md`, the sibling `_fetch.json`, path relativization) is isolated at the orchestrator edge (`spineResolverInputs.mjs`).

**Tech Stack:** Node 22+ ESM, vitest 3.x. Pure functions + immutable spread updates; I/O at the edges.

## Global Constraints

Copied verbatim from `docs/2026-07-13-parity-recall-fix/items/002-spec.md` (honor the `## Resolved decisions` RD-Q1…RD-Q9 and ADR 0020):

- **TDD mandatory** (red → green → refactor). Tests live in `skills/qa-plan-orchestrator/scripts/test/`, run from the **repo root** (`npx vitest run <path>` for a file; `npm run test:vitest` for the full vitest suite; `npm test` for vitest + bash). A subdir run breaks golden-oracle / cross-module tests.
- **Additive-only validators.** Do NOT weaken or reorder the existing `validateSpineShape` v1 checks (`;`-in-value lint, `SPINE_DISPOSITION_KEYS` reason enforcement). New checks are gated on `spine_contract_version >= 2`. The `{ ok, errors }` return gains an additive `warnings` array.
- **Mechanical > prompt-hoped.** `source_accounting` and taxonomy COVERAGE are DERIVED by the orchestrator from data it already holds — never asked of the sonnet resolver. Only the taxonomy disposition REASONS (semantic) are resolver-authored.
- **Enums are kebab-case:** `TAXONOMY_DISPOSITION_VALUES = ['covered', 'not-applicable', 'deferred']`, `CONTRACT_SOURCES = ['capability_matrix', 'sibling_plans', 'taxonomy_backstop']`, `SOURCE_ACCOUNTING_OUTCOMES = ['used', 'empty', 'unreachable', 'not-applicable']`, `SPINE_CONTRACT_VERSION = 2`. `TAXONOMY_AXES` (from `coverageSpine.mjs`) = `['data-type','object-type','structure-permutation','render-mode','settings-persistence','platform-leg']`.
- **Evidence pointers are repo-root-relative POSIX strings** (RD-Q8) — never leak an absolute `/Users/<homedir>` into the committed per-run spine. Relativize at the I/O edge.
- **Pure + small:** `validateSpineShape` and every new helper stay pure (no I/O, no mutation); files < 200 lines / functions < 20 lines where practical; immutable spread updates only (`{ ...spine, key }`).
- **Never touch goldens/grammar sites.** Do NOT edit `phase4a.mjs`/`phase4a-contract.md`/`phase4b.mjs`/`graderPrompts/goldenOracle.md`, the golden xmind/`qa_plan_final.md`/plan-snapshots/calibration JSONs, or `benchmarks/qa-plan-v2/lib/goldenOracle.mjs`. `taxonomy_dispositions`/`source_accounting` are new spine JSON blocks consumed by `validateSpineShape` ONLY — they never appear in a plan's `Iterates:`/`Applies to:` lines.
- **Agent mirror byte-identity:** `.github/agents/qa-spine-resolver.agent.md` and `.claude/agents/qa-spine-resolver.agent.md` MUST stay byte-identical. Any contract-text change is applied to `.github/` then copied to `.claude/` and asserted equal.
- **NUL-byte guard** on any authored file: `tr -cd '\000' < <file> | wc -c` must print `0`.
- **Git safety:** the working tree carries UNRELATED uncommitted operator edits (`drafts/inbox.md`, `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`). Never commit or revert them. Stage files by EXPLICIT path only — never `git add -A/-u/.`.
- **Docs already landed by the grill pass** (committed on the feature branch): `docs/adr/0020-spine-contract-version-stamp-and-grandfathering.md` and the six `CONTEXT.md` glossary terms under `### Spine completeness contract (item 002)`. This plan authors NO new docs; do not regenerate them.

## File Structure

- **Create** `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs` — PURE: v2 constants, `normalizeValue`, `parseTaxonomyAxisValues`, `buildValuePool`, `computeAxisCoverage`, `spineMatchesStanzas`, `deriveSourceAccounting`, `validateSpineV2`.
- **Modify** `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs` — `validateSpineShape` delegates v2 checks + accepts `context`; fresh-authoring branch stamps v2 + injects `source_accounting`; prints `warnings[]`; merge spreads `finalizedSpine`.
- **Modify** `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs` — new I/O edge `readSpineContractInputs` + a small `readJsonOrNull` helper.
- **Modify** `.github/agents/qa-spine-resolver.agent.md` + `.claude/agents/qa-spine-resolver.agent.md` (byte-identical) — document the `taxonomy_dispositions[]` schema + orchestrator-computed coverage.
- **Create** `skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs` — unit tests for the pure module.
- **Modify** tests: `validateSpineShape.test.mjs`, `runPhase2_5.test.mjs`, `runPhase2_5.smoke.test.mjs`, `spineResolverAgentContract.test.mjs`.

**Load-bearing interaction (read before Task 7):** on the FRESH path the orchestrator ALWAYS stamps v2, so every existing `runPhase2_5`/smoke fixture that reaches validation becomes a v2 spine and MUST carry a v2-complete shape (`taxonomy_dispositions` for uncovered axes + an `unconfirmed[]` admission for parity-port fixtures with no capability evidence). Those fixtures represent the resolver's post-002 output; updating them is required and spec-consistent (RD-Q5), NOT a weakening. `refine.mjs`'s spines carry no v2 stamp → grandfathered → its subprocess tests stay green untouched (criterion 13).

---

## Task 1: Pure module scaffold — constants, normalizer, taxonomy-value parse

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`

**Interfaces:**
- Consumes: `TAXONOMY_AXES` from `./coverageSpine.mjs`.
- Produces: `TAXONOMY_DISPOSITION_VALUES`, `CONTRACT_SOURCES`, `SOURCE_ACCOUNTING_OUTCOMES`, `SPINE_CONTRACT_VERSION` (constants); `normalizeValue(s) -> string`; `parseTaxonomyAxisValues(referenceText, axes?) -> { [axisId]: string[] }` (normalized values; throws `TAXONOMY_AXIS_UNRESOLVED` when an axis fails to join exactly one table row).

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TAXONOMY_AXES } from '../lib/coverageSpine.mjs'
import {
  TAXONOMY_DISPOSITION_VALUES,
  CONTRACT_SOURCES,
  SOURCE_ACCOUNTING_OUTCOMES,
  SPINE_CONTRACT_VERSION,
  normalizeValue,
  parseTaxonomyAxisValues,
} from '../lib/spineCompletenessContract.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const TAXONOMY = readFileSync(resolve(SKILL_ROOT, 'references', 'interrogation-taxonomy.md'), 'utf8')

describe('spineCompletenessContract — constants (criteria 1, 6, 11)', () => {
  it('exports the kebab-case enums and the v2 contract version', () => {
    expect(TAXONOMY_DISPOSITION_VALUES).toEqual(['covered', 'not-applicable', 'deferred'])
    expect(CONTRACT_SOURCES).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
    expect(SOURCE_ACCOUNTING_OUTCOMES).toEqual(['used', 'empty', 'unreachable', 'not-applicable'])
    expect(SPINE_CONTRACT_VERSION).toBe(2)
  })
})

describe('spineCompletenessContract — normalizeValue', () => {
  it('lowercases and strips every non-alphanumeric char (no plural strip)', () => {
    expect(normalizeValue('Big Decimal')).toBe('bigdecimal')
    expect(normalizeValue('cross-tab')).toBe('crosstab')
    expect(normalizeValue('Library (Report)')).toBe('libraryreport')
  })
})

describe('spineCompletenessContract — parseTaxonomyAxisValues (RD-Q3)', () => {
  const axisValues = parseTaxonomyAxisValues(TAXONOMY)

  it('resolves every TAXONOMY_AXES id to exactly one row against the real reference', () => {
    expect(Object.keys(axisValues).sort()).toEqual([...TAXONOMY_AXES].sort())
    expect(axisValues['data-type']).toContain('integer')
    expect(axisValues['data-type']).toContain('html')
    expect(axisValues['structure-permutation']).toContain('crosstab')
    expect(axisValues['platform-leg']).toContain('library')
  })

  it('throws TAXONOMY_AXIS_UNRESOLVED when an axis heading is renamed incompatibly (fail-loud)', () => {
    const broken = TAXONOMY.replace('Data types', 'Metric numeric kinds')
    expect(() => parseTaxonomyAxisValues(broken)).toThrow(/TAXONOMY_AXIS_UNRESOLVED/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`
Expected: FAIL — `Failed to resolve import "../lib/spineCompletenessContract.mjs"`.

- [ ] **Step 3: Write the minimal implementation**

Create `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs`:

```javascript
// Item 002 (ADR 0020): the PURE v2 spine-completeness contract — taxonomy-axis
// completeness, mechanically-derived source accounting, and the parity-evidence
// gate. Every function here is pure (no I/O, no mutation); the orchestrator edge
// (runPhase2_5.mjs / spineResolverInputs.mjs) reads files and passes data in.
// validateSpineShape (runPhase2_5.mjs) delegates its v2 checks here.
import { TAXONOMY_AXES } from './coverageSpine.mjs'

export const TAXONOMY_DISPOSITION_VALUES = ['covered', 'not-applicable', 'deferred']
export const CONTRACT_SOURCES = ['capability_matrix', 'sibling_plans', 'taxonomy_backstop']
export const SOURCE_ACCOUNTING_OUTCOMES = ['used', 'empty', 'unreachable', 'not-applicable']
export const SPINE_CONTRACT_VERSION = 2

// Pure: coverage-comparison normalizer — lowercase, strip every non-alphanumeric
// char. NO plural strip (that is a heading-join-only concern).
export function normalizeValue(s) {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

// Pure: heading<->axis-id join normalizer — normalizeValue + strip a single
// trailing plural "s" so "Data types" joins TAXONOMY_AXES id "data-type".
function normalizeHeading(s) {
  return normalizeValue(s).replace(/s$/, '')
}

// Pure: split a taxonomy value cell on comma / slash / parens so
// "Library (Report / Document)" yields discrete "library", "report", "document"
// tokens (RD-Q2: platform-leg is covered by platform_matrix token segments).
function splitTaxonomyValues(cell) {
  return String(cell ?? '').split(/[,()/]+/).map(normalizeValue).filter(Boolean)
}

// Pure: parse the "## Axes and their MicroStrategy values" markdown table into
// { <axis-id>: [normalized values...] } for every axis id. Each axis MUST join
// exactly one row by normalized heading — 0 or >1 -> throw (RD-Q3 fail-loud: an
// incompatible heading rename fails the run instead of silently under-covering).
export function parseTaxonomyAxisValues(referenceText, axes = TAXONOMY_AXES) {
  const rows = String(referenceText ?? '')
    .split('\n')
    .filter((l) => l.trim().startsWith('|'))
    .map((l) => l.split('|').map((c) => c.trim()).filter(Boolean))
    .filter((cells) => cells.length >= 2)
  return Object.fromEntries(axes.map((axis) => [axis, resolveAxisValues(axis, rows)]))
}

function resolveAxisValues(axis, rows) {
  const matches = rows.filter((r) => normalizeHeading(r[0]) === normalizeHeading(axis))
  if (matches.length !== 1) {
    throw new Error(
      `TAXONOMY_AXIS_UNRESOLVED: axis "${axis}" matched ${matches.length} rows in ` +
      `interrogation-taxonomy.md (expected exactly 1) — a heading rename must keep the normalized-heading join intact`,
    )
  }
  return splitTaxonomyValues(matches[0][1])
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`
Expected: PASS (2 describe blocks touched here; the constants + normalize + parse tests are green).

- [ ] **Step 5: NUL-guard the authored files**

Run:
```bash
for f in skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs; do echo -n "$f: "; tr -cd '\000' < "$f" | wc -c; done
```
Expected: each line prints `0`.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs
git commit -m "feat(qa-plan-orchestrator): item 002 spine-completeness contract scaffold (constants + taxonomy parse)"
```

---

## Task 2: Mechanical axis coverage — buildValuePool + computeAxisCoverage

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`

**Interfaces:**
- Consumes: `normalizeValue`, `parseTaxonomyAxisValues` (Task 1).
- Produces: `buildValuePool(spine) -> Set<string>` (normalized union of `dimensions[].values` and `-`-split `platform_matrix[].token` segments); `computeAxisCoverage(spine, taxonomyAxisValues) -> { [axisId]: boolean }`.

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs` (add `buildValuePool, computeAxisCoverage` to the import from `../lib/spineCompletenessContract.mjs`, and add this describe block):

```javascript
import { buildValuePool, computeAxisCoverage } from '../lib/spineCompletenessContract.mjs' // fold into existing import

describe('spineCompletenessContract — mechanical axis coverage (criterion 3, RD-Q2)', () => {
  const AXIS_VALUES = parseTaxonomyAxisValues(TAXONOMY)

  it('covers data-type via metric-data-type values and structure-permutation via a hierarchical dim, but not render-mode/settings-persistence', () => {
    const spine = {
      dimensions: [
        { id: 'metric-data-type', values: ['Integer', 'HTML'] },
        { id: 'hierarchical-variant', values: ['cross-tab', 'subtotaled'] },
        { id: 'xfunc-mode', values: ['modeA'] }, // feature-specific, never needs an axis row
      ],
      platform_matrix: [],
    }
    const cov = computeAxisCoverage(spine, AXIS_VALUES)
    expect(cov['data-type']).toBe(true)
    expect(cov['structure-permutation']).toBe(true)
    expect(cov['render-mode']).toBe(false)
    expect(cov['settings-persistence']).toBe(false)
  })

  it('covers platform-leg via the -split segments of a platform_matrix token, not via dimensions', () => {
    const spine = { dimensions: [], platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }] }
    expect(computeAxisCoverage(spine, AXIS_VALUES)['platform-leg']).toBe(true)
  })

  it('buildValuePool unions dimension values with -split token segments (normalized)', () => {
    const pool = buildValuePool({ dimensions: [{ id: 'd', values: ['Integer'] }], platform_matrix: [{ token: 'Library-Report' }] })
    expect(pool.has('integer')).toBe(true)
    expect(pool.has('library')).toBe(true)
    expect(pool.has('report')).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`
Expected: FAIL — `computeAxisCoverage is not a function` / import error.

- [ ] **Step 3: Write the minimal implementation**

Append to `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs`:

```javascript
// Pure: the coverage value pool (RD-Q2) — normalized union of every
// dimensions[].values entry AND every "-"-split segment of platform_matrix[].token.
// Platform legs live in platform_matrix (not dimensions), so the token segments are
// what cover the platform-leg axis; data-type/etc. stay covered by dimension values.
export function buildValuePool(spine) {
  const dims = Array.isArray(spine?.dimensions) ? spine.dimensions : []
  const matrix = Array.isArray(spine?.platform_matrix) ? spine.platform_matrix : []
  const dimValues = dims.flatMap((d) => (Array.isArray(d?.values) ? d.values : []))
  const tokenSegments = matrix.flatMap((e) => String(e?.token ?? '').split('-'))
  return new Set([...dimValues, ...tokenSegments].map(normalizeValue).filter(Boolean))
}

// Pure: per-axis mechanical coverage — an axis is covered when its taxonomy value
// set intersects the spine value pool (both already normalized). Returns
// { <axis>: boolean } for every axis present in taxonomyAxisValues.
export function computeAxisCoverage(spine, taxonomyAxisValues) {
  const pool = buildValuePool(spine)
  const axisValues = taxonomyAxisValues || {}
  return Object.fromEntries(
    Object.keys(axisValues).map((axis) => [axis, (axisValues[axis] || []).some((v) => pool.has(v))]),
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs
git commit -m "feat(qa-plan-orchestrator): item 002 mechanical taxonomy-axis coverage (value pool + platform-leg via token segments)"
```

---

## Task 3: Source-accounting derivation — spineMatchesStanzas + deriveSourceAccounting

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`

**Interfaces:**
- Produces:
  - `spineMatchesStanzas(dimensions, stanzas) -> boolean` — RD-Q4 predicate: a dimension matches a stanza iff `dim.id === stanza.id` OR `dim.id ∈ { \`${stanza.id}-${axis}\` : axis ∈ stanza.axes }`.
  - `deriveSourceAccounting({ sibling, capability, taxonomy }) -> Array<{ source, outcome, evidence, reason? }>` in `CONTRACT_SOURCES` order. Inputs:
    - `sibling: { manifest: object|null, manifestPath: string }`
    - `capability: { slug: string|null, resolvedPath: string|null, expectedPath: string, dimensions: array, stanzas: array }`
    - `taxonomy: { readable: boolean, path: string, reason?: string }`

- [ ] **Step 1: Write the failing test**

Append to the test file (fold `spineMatchesStanzas, deriveSourceAccounting` into the import):

```javascript
import { spineMatchesStanzas, deriveSourceAccounting } from '../lib/spineCompletenessContract.mjs' // fold into existing import

describe('spineCompletenessContract — spineMatchesStanzas (RD-Q4)', () => {
  const stanzas = [{ id: 'metric-data-type', axes: ['rows', 'columns'] }, { id: 'sort-flow', axes: [] }]
  it('matches a per-axis expanded id without false-positive prefix matching', () => {
    expect(spineMatchesStanzas([{ id: 'metric-data-type-rows' }], stanzas)).toBe(true)
    expect(spineMatchesStanzas([{ id: 'sort-flow' }], stanzas)).toBe(true)
  })
  it('does not match an unrelated dimension id', () => {
    expect(spineMatchesStanzas([{ id: 'grid-structure' }], stanzas)).toBe(false)
  })
})

describe('spineCompletenessContract — deriveSourceAccounting (criterion 7, all branches)', () => {
  const taxonomyUsed = { readable: true, path: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md' }

  it('emits exactly the three CONTRACT_SOURCES in order', () => {
    const sa = deriveSourceAccounting({
      sibling: { manifest: null, manifestPath: 'output/x/context/sibling_plans_K/_fetch.json' },
      capability: { slug: null, resolvedPath: null, expectedPath: 'skills/qa-plan-orchestrator/references/parity-map.json', dimensions: [], stanzas: [] },
      taxonomy: taxonomyUsed,
    })
    expect(sa.map((e) => e.source)).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
  })

  it('sibling: absent manifest -> not-applicable with the phase-1 reason; empty/unreachable carry a reason; used with count 0 normalizes to empty', () => {
    const rel = 'output/x/context/sibling_plans_K/_fetch.json'
    const abs = deriveSourceAccounting({ sibling: { manifest: null, manifestPath: rel }, capability: { slug: null, resolvedPath: null, expectedPath: 'p', dimensions: [], stanzas: [] }, taxonomy: taxonomyUsed })
      .find((e) => e.source === 'sibling_plans')
    expect(abs).toEqual({ source: 'sibling_plans', outcome: 'not-applicable', evidence: rel, reason: 'phase-1 sibling fetch produced no manifest' })

    const empty = deriveSourceAccounting({ sibling: { manifest: { outcome: 'empty' }, manifestPath: rel }, capability: { slug: null, resolvedPath: null, expectedPath: 'p', dimensions: [], stanzas: [] }, taxonomy: taxonomyUsed })
      .find((e) => e.source === 'sibling_plans')
    expect(empty.outcome).toBe('empty')
    expect(empty.reason).toBeTruthy()

    const zeroUsed = deriveSourceAccounting({ sibling: { manifest: { outcome: 'used', count: 0 }, manifestPath: rel }, capability: { slug: null, resolvedPath: null, expectedPath: 'p', dimensions: [], stanzas: [] }, taxonomy: taxonomyUsed })
      .find((e) => e.source === 'sibling_plans')
    expect(zeroUsed.outcome).toBe('empty')

    const used = deriveSourceAccounting({ sibling: { manifest: { outcome: 'used', count: 3 }, manifestPath: rel }, capability: { slug: null, resolvedPath: null, expectedPath: 'p', dimensions: [], stanzas: [] }, taxonomy: taxonomyUsed })
      .find((e) => e.source === 'sibling_plans')
    expect(used).toEqual({ source: 'sibling_plans', outcome: 'used', evidence: rel })
  })

  it('capability: no slug -> not-applicable; slug but unresolved -> unreachable; resolved + stanza match -> used; resolved + no match -> empty', () => {
    const stanzas = [{ id: 'metric-data-type', axes: ['rows', 'columns'] }]
    const capBase = { expectedPath: 'skills/qa-plan-orchestrator/references/parity-map.json' }
    const call = (capability) => deriveSourceAccounting({ sibling: { manifest: null, manifestPath: 'm' }, capability, taxonomy: taxonomyUsed }).find((e) => e.source === 'capability_matrix')

    expect(call({ ...capBase, slug: null, resolvedPath: null, dimensions: [], stanzas }).outcome).toBe('not-applicable')
    expect(call({ ...capBase, slug: 'advanced-sort', resolvedPath: null, dimensions: [], stanzas }).outcome).toBe('unreachable')
    const used = call({ slug: 'advanced-sort', resolvedPath: 'knowledge/domain/capability-matrix-advanced-sort.md', expectedPath: 'knowledge/domain/capability-matrix-advanced-sort.md', dimensions: [{ id: 'metric-data-type-rows' }], stanzas })
    expect(used.outcome).toBe('used')
    expect(used.evidence).toBe('knowledge/domain/capability-matrix-advanced-sort.md')
    expect(call({ slug: 'advanced-sort', resolvedPath: 'knowledge/domain/capability-matrix-advanced-sort.md', expectedPath: 'knowledge/domain/capability-matrix-advanced-sort.md', dimensions: [{ id: 'unrelated' }], stanzas }).outcome).toBe('empty')
  })

  it('taxonomy: readable -> used (never not-applicable); unreadable -> unreachable with a reason', () => {
    const unreadable = deriveSourceAccounting({ sibling: { manifest: null, manifestPath: 'm' }, capability: { slug: null, resolvedPath: null, expectedPath: 'p', dimensions: [], stanzas: [] }, taxonomy: { readable: false, path: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md', reason: 'unreadable' } })
      .find((e) => e.source === 'taxonomy_backstop')
    expect(unreadable.outcome).toBe('unreachable')
    expect(unreadable.reason).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`
Expected: FAIL — `deriveSourceAccounting is not a function`.

- [ ] **Step 3: Write the minimal implementation**

Append to `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs`:

```javascript
// Pure (RD-Q4): does any spine dimension match this stanza? Valid ids are the
// bare stanza id plus every per-axis id expandPerAxisDimensions would build
// (`${stanza.id}-${axis}`), reconstructed exactly to avoid false-positive prefix
// matches (base ids themselves contain hyphens).
export function spineMatchesStanzas(dimensions, stanzas) {
  const dimIds = new Set((Array.isArray(dimensions) ? dimensions : []).map((d) => d?.id).filter(Boolean))
  return (Array.isArray(stanzas) ? stanzas : []).some((st) => {
    if (!st || !st.id) return false
    const axes = Array.isArray(st.axes) ? st.axes : []
    return [st.id, ...axes.map((axis) => `${st.id}-${axis}`)].some((id) => dimIds.has(id))
  })
}

// Pure: build all three source_accounting entries from data the orchestrator
// already holds (RD-Q1: no agent authoring). Evidence pointers are repo-root-
// relative POSIX strings, relativized by the caller (RD-Q8).
export function deriveSourceAccounting({ sibling, capability, taxonomy }) {
  return [
    deriveCapabilityAccounting(capability),
    deriveSiblingAccounting(sibling),
    deriveTaxonomyAccounting(taxonomy),
  ]
}

function deriveSiblingAccounting({ manifest, manifestPath }) {
  if (!manifest) {
    return { source: 'sibling_plans', outcome: 'not-applicable', evidence: manifestPath, reason: 'phase-1 sibling fetch produced no manifest' }
  }
  const raw = String(manifest.outcome ?? '')
  const outcome = raw === 'used' && Number(manifest.count || 0) === 0 ? 'empty' : raw // RD-Q9 defensive guard
  const base = { source: 'sibling_plans', outcome, evidence: manifestPath }
  return outcome === 'used' ? base : { ...base, reason: manifest.reason || `sibling fetch outcome "${outcome}"` }
}

function deriveCapabilityAccounting({ slug, resolvedPath, expectedPath, dimensions, stanzas }) {
  if (!slug) {
    return { source: 'capability_matrix', outcome: 'not-applicable', evidence: expectedPath, reason: 'no capability_matrix slug (non-parity feature or unmapped)' }
  }
  if (!resolvedPath) {
    return { source: 'capability_matrix', outcome: 'unreachable', evidence: expectedPath, reason: `capability_matrix slug "${slug}" present but no article resolved at ${expectedPath}` }
  }
  if (spineMatchesStanzas(dimensions, stanzas)) {
    return { source: 'capability_matrix', outcome: 'used', evidence: resolvedPath }
  }
  return { source: 'capability_matrix', outcome: 'empty', evidence: resolvedPath, reason: 'capability-matrix article resolved but no spine dimension matched a stanza id' }
}

function deriveTaxonomyAccounting({ readable, path, reason }) {
  if (readable) return { source: 'taxonomy_backstop', outcome: 'used', evidence: path }
  return { source: 'taxonomy_backstop', outcome: 'unreachable', evidence: path, reason: reason || 'interrogation-taxonomy.md unreadable' }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs
git commit -m "feat(qa-plan-orchestrator): item 002 deriveSourceAccounting + stanza-match predicate (mechanical, all branches)"
```

---

## Task 4: The v2 validator — validateSpineV2 (T/S/P lanes)

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`

**Interfaces:**
- Produces: `validateSpineV2(spine, context) -> { errors: string[], warnings: string[] }`. `context = { featureType?, capabilityEvidenceConsumed?, taxonomyAxisValues? }`. Pure. Called ONLY for spines whose `spine_contract_version >= 2` (the version gate lives in `validateSpineShape`, Task 5).

- [ ] **Step 1: Write the failing test**

Append to the test file (fold `validateSpineV2` into the import):

```javascript
import { validateSpineV2 } from '../lib/spineCompletenessContract.mjs' // fold into existing import

describe('spineCompletenessContract — validateSpineV2 (criteria 2, 4, 6, 9)', () => {
  const AXIS_VALUES = parseTaxonomyAxisValues(TAXONOMY)
  // A spine that covers data-type (+ platform-leg via token) mechanically and
  // disposes the other four axes; source_accounting complete; not parity.
  const okSpine = () => ({
    spine_contract_version: 2,
    dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
    platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }],
    taxonomy_dispositions: [
      { axis: 'object-type', disposition: 'not-applicable', reason: 'n/a' },
      { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'n/a' },
      { axis: 'render-mode', disposition: 'deferred', reason: 'later' },
      { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'n/a' },
    ],
    source_accounting: [
      { source: 'capability_matrix', outcome: 'not-applicable', evidence: 'p', reason: 'r' },
      { source: 'sibling_plans', outcome: 'empty', evidence: 'm', reason: 'r' },
      { source: 'taxonomy_backstop', outcome: 'used', evidence: 't' },
    ],
  })
  const ctx = { featureType: 'enhancement', taxonomyAxisValues: AXIS_VALUES }

  it('passes a mechanically-covered + fully-disposed spine', () => {
    expect(validateSpineV2(okSpine(), ctx)).toEqual({ errors: [], warnings: [] })
  })

  it('criterion 2: an axis neither covered nor disposed -> error naming the axis', () => {
    const spine = okSpine()
    spine.taxonomy_dispositions = spine.taxonomy_dispositions.filter((r) => r.axis !== 'render-mode')
    const r = validateSpineV2(spine, ctx)
    expect(r.errors.join(' ')).toMatch(/render-mode/)
  })

  it('criterion 1: a taxonomy_dispositions row with an out-of-enum disposition -> error', () => {
    const spine = okSpine()
    spine.taxonomy_dispositions[0].disposition = 'skipped'
    expect(validateSpineV2(spine, ctx).errors.join(' ')).toMatch(/invalid disposition/)
  })

  it('criterion 4: covered row naming a non-existent dimension -> error; not-applicable row with no reason -> error', () => {
    const covered = okSpine()
    covered.taxonomy_dispositions.push({ axis: 'data-type', disposition: 'covered', dimensions: ['ghost'] })
    expect(validateSpineV2(covered, ctx).errors.join(' ')).toMatch(/covered/)

    const noReason = okSpine()
    noReason.taxonomy_dispositions[0] = { axis: 'object-type', disposition: 'not-applicable' }
    expect(validateSpineV2(noReason, ctx).errors.join(' ')).toMatch(/object-type/)
  })

  it('criterion 6: missing source_accounting / a missing contract source / an invalid outcome -> error', () => {
    const none = okSpine(); delete none.source_accounting
    expect(validateSpineV2(none, ctx).errors.join(' ')).toMatch(/source_accounting must be an array/)

    const missing = okSpine(); missing.source_accounting = missing.source_accounting.filter((e) => e.source !== 'sibling_plans')
    expect(validateSpineV2(missing, ctx).errors.join(' ')).toMatch(/missing the "sibling_plans" entry/)

    const bad = okSpine(); bad.source_accounting[0].outcome = 'bogus'
    expect(validateSpineV2(bad, ctx).errors.join(' ')).toMatch(/invalid outcome/)

    const noReason = okSpine(); noReason.source_accounting[1] = { source: 'sibling_plans', outcome: 'empty', evidence: 'm' }
    expect(validateSpineV2(noReason, ctx).errors.join(' ')).toMatch(/missing a reason/)
  })

  it('criterion 9: parity-port with no capability evidence -> WARNING when unconfirmed[] present, ERROR when absent', () => {
    const withAdmission = okSpine()
    withAdmission.unconfirmed = [{ id: 'a:b', reason: 'gap' }]
    const warn = validateSpineV2(withAdmission, { featureType: 'parity-port', capabilityEvidenceConsumed: false, taxonomyAxisValues: AXIS_VALUES })
    expect(warn.errors).toEqual([])
    expect(warn.warnings.join(' ')).toMatch(/SPINE_PARITY_EVIDENCE_MISSING/)

    const noAdmission = okSpine()
    const err = validateSpineV2(noAdmission, { featureType: 'parity-port', capabilityEvidenceConsumed: false, taxonomyAxisValues: AXIS_VALUES })
    expect(err.errors.join(' ')).toMatch(/SPINE_PARITY_EVIDENCE_MISSING/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`
Expected: FAIL — `validateSpineV2 is not a function`.

- [ ] **Step 3: Write the minimal implementation**

Append to `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs`:

```javascript
// Pure: the v2 completeness/source/parity checks (criteria 1-9). Returns
// { errors, warnings }; validateSpineShape folds these into the v1 result. Only
// invoked for spines whose spine_contract_version >= 2.
export function validateSpineV2(spine, context = {}) {
  const errors = [...taxonomyErrors(spine, context), ...sourceAccountingErrors(spine)]
  const warnings = []
  const parity = evaluateParityGate(spine, context)
  if (parity) (parity.level === 'error' ? errors : warnings).push(parity.message)
  return { errors, warnings }
}

function taxonomyErrors(spine, context) {
  const rows = spine.taxonomy_dispositions
  if (rows !== undefined && !Array.isArray(rows)) return ['taxonomy_dispositions must be an array']
  const dispRows = Array.isArray(rows) ? rows : []
  const errors = dispRows.flatMap((row) => taxonomyRowErrors(row, spine))
  const coverage = computeAxisCoverage(spine, context.taxonomyAxisValues)
  const disposedAxes = new Set(
    dispRows.filter((r) => r && r.disposition && r.disposition !== 'covered' && r.reason).map((r) => r.axis),
  )
  for (const axis of TAXONOMY_AXES) {
    if (coverage[axis] || disposedAxes.has(axis)) continue
    errors.push(`taxonomy axis "${axis}" is neither mechanically covered nor disposed (add a covering dimension value or a taxonomy_dispositions row)`)
  }
  return errors
}

function taxonomyRowErrors(row, spine) {
  if (!row || typeof row !== 'object') return ['taxonomy_dispositions row is not an object']
  const errors = []
  const label = row.axis ?? '(no axis)'
  if (!TAXONOMY_DISPOSITION_VALUES.includes(row.disposition)) {
    errors.push(`taxonomy_dispositions row "${label}" has invalid disposition "${row.disposition}" (allowed: ${TAXONOMY_DISPOSITION_VALUES.join('|')})`)
    return errors
  }
  if (row.disposition === 'covered') {
    const dimIds = new Set((Array.isArray(spine.dimensions) ? spine.dimensions : []).map((d) => d?.id).filter(Boolean))
    if (!(Array.isArray(row.dimensions) ? row.dimensions : []).some((id) => dimIds.has(id))) {
      errors.push(`taxonomy_dispositions row "${label}" is disposition:covered but names no existing spine dimension id`)
    }
  } else if (!row.reason) {
    errors.push(`taxonomy_dispositions row "${label}" (disposition ${row.disposition}) is missing a reason`)
  }
  return errors
}

function sourceAccountingErrors(spine) {
  const sa = spine.source_accounting
  if (!Array.isArray(sa)) return ['source_accounting must be an array (required at spine_contract_version >= 2)']
  const errors = []
  const sources = sa.map((e) => e && e.source)
  for (const src of CONTRACT_SOURCES) {
    const n = sources.filter((s) => s === src).length
    if (n === 0) errors.push(`source_accounting is missing the "${src}" entry`)
    else if (n > 1) errors.push(`source_accounting has ${n} duplicate "${src}" entries (exactly one required)`)
  }
  for (const src of sources) {
    if (!CONTRACT_SOURCES.includes(src)) errors.push(`source_accounting has an unexpected source "${src}" (allowed: ${CONTRACT_SOURCES.join('|')})`)
  }
  return errors.concat(sa.flatMap(sourceEntryErrors))
}

function sourceEntryErrors(entry) {
  if (!entry || typeof entry !== 'object') return ['source_accounting entry is not an object']
  const errors = []
  if (!SOURCE_ACCOUNTING_OUTCOMES.includes(entry.outcome)) {
    errors.push(`source_accounting "${entry.source}" has invalid outcome "${entry.outcome}" (allowed: ${SOURCE_ACCOUNTING_OUTCOMES.join('|')})`)
  }
  if (!entry.evidence) errors.push(`source_accounting "${entry.source}" is missing an evidence pointer`)
  if (['empty', 'unreachable', 'not-applicable'].includes(entry.outcome) && !entry.reason) {
    errors.push(`source_accounting "${entry.source}" (outcome ${entry.outcome}) is missing a reason`)
  }
  return errors
}

// RD-Q6: ANY non-empty spine.unconfirmed downgrades the parity signal to a warning.
function evaluateParityGate(spine, context) {
  if (context.featureType !== 'parity-port' || context.capabilityEvidenceConsumed !== false) return null
  const hasAdmission = Array.isArray(spine.unconfirmed) && spine.unconfirmed.length > 0
  const message = `SPINE_PARITY_EVIDENCE_MISSING: parity-port routing consumed no capability-matrix evidence${hasAdmission ? '' : ' and carries no unconfirmed[] admission'}`
  return { level: hasAdmission ? 'warning' : 'error', message }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs`
Expected: PASS (all describe blocks green).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs
git commit -m "feat(qa-plan-orchestrator): item 002 validateSpineV2 — taxonomy completeness + source-accounting + parity gate"
```

---

## Task 5: Delegate validateSpineShape to v2 + grandfather + context param

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs:172-193` (the `validateSpineShape` function) + the import block at the top.
- Modify: `skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs`

**Interfaces:**
- Consumes: `SPINE_CONTRACT_VERSION`, `validateSpineV2` (Task 4).
- Produces: `validateSpineShape(spine, context = {}) -> { ok, errors, warnings }`. Version `< 2` → grandfathered (v2 checks skipped, `SPINE_CONTRACT_PRE_002` warning); version `>= 2` → v1 checks PLUS `validateSpineV2`. The v1 error set is byte-preserved. **Do not change refine.mjs's import path** — it stays `import { validateSpineShape } from './runPhase2_5.mjs'`.

- [ ] **Step 1: Write the failing test**

Rewrite `skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs` to relax the exact-match and add grandfather + regression + v2-gating coverage:

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateSpineShape } from '../lib/runPhase2_5.mjs'
import { parseTaxonomyAxisValues } from '../lib/spineCompletenessContract.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const AXIS_VALUES = parseTaxonomyAxisValues(readFileSync(resolve(SKILL_ROOT, 'references', 'interrogation-taxonomy.md'), 'utf8'))

describe('validateSpineShape — Iterates ";"-in-value lint (v1, byte-preserved)', () => {
  it('rejects a dimension value containing ";", naming the dimension id and the value', () => {
    const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'A; B'] }], platform_matrix: [] }
    const r = validateSpineShape(spine)
    expect(r.ok).toBe(false)
    expect(r.errors.join(' ')).toMatch(/object-type/)
    expect(r.errors.join(' ')).toMatch(/A; B/)
  })

  it('passes a clean pre-002 spine (ok:true, errors:[]) — additive warnings do not affect ok/errors', () => {
    const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'Attribute'] }], platform_matrix: [] }
    const r = validateSpineShape(spine)
    expect(r.ok).toBe(true)
    expect(r.errors).toEqual([])
  })
})

describe('validateSpineShape — pre-002 grandfathering (criteria 12/13)', () => {
  const pre002 = {
    feature_key: 'X',
    dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
    platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
    unconfirmed: [{ id: 'a:b', reason: 'r' }],
  }

  it('a spine with no spine_contract_version validates ok:true — the exact call refine.mjs:515 makes (no context)', () => {
    expect(validateSpineShape(pre002).ok).toBe(true)
  })

  it('emits a SPINE_CONTRACT_PRE_002 warning without failing', () => {
    const r = validateSpineShape(pre002)
    expect(r.warnings.join(' ')).toMatch(/SPINE_CONTRACT_PRE_002/)
    expect(r.errors).toEqual([])
  })
})

describe('validateSpineShape — v2 enforcement is gated on the stamp (criterion 11)', () => {
  const v2Base = {
    spine_contract_version: 2,
    dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
    platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }],
    source_accounting: [
      { source: 'capability_matrix', outcome: 'not-applicable', evidence: 'p', reason: 'r' },
      { source: 'sibling_plans', outcome: 'empty', evidence: 'm', reason: 'r' },
      { source: 'taxonomy_backstop', outcome: 'used', evidence: 't' },
    ],
    taxonomy_dispositions: [
      { axis: 'object-type', disposition: 'not-applicable', reason: 'n' },
      { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'n' },
      { axis: 'render-mode', disposition: 'not-applicable', reason: 'n' },
      { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'n' },
    ],
  }
  const ctx = { featureType: 'enhancement', taxonomyAxisValues: AXIS_VALUES }

  it('a well-formed v2 spine passes and carries no SPINE_CONTRACT_PRE_002 warning', () => {
    const r = validateSpineShape(v2Base, ctx)
    expect(r.ok).toBe(true)
    expect(r.warnings.join(' ')).not.toMatch(/SPINE_CONTRACT_PRE_002/)
  })

  it('a v2 spine missing source_accounting fails ok:false', () => {
    const { source_accounting, ...noSa } = v2Base
    expect(validateSpineShape(noSa, ctx).ok).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs`
Expected: FAIL — the v2/grandfather cases fail (no `warnings`, no v2 enforcement yet).

- [ ] **Step 3: Add the imports**

In `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs`, after the existing `import { SPINE_DISPOSITION_KEYS } from './spineCoverageValidator.mjs'` line, add:

```javascript
import { SPINE_CONTRACT_VERSION, validateSpineV2 } from './spineCompletenessContract.mjs'
```

(Task 7 extends this line with `deriveSourceAccounting` when the wiring needs it.)

- [ ] **Step 4: Replace the validateSpineShape function**

Replace the whole `validateSpineShape` function (currently lines 172-193) with:

```javascript
// Structural + v2 completeness validation of what the agent wrote. The v1 checks
// (dimensions/platform_matrix array shape, ";"-in-value lint, SPINE_DISPOSITION_KEYS
// reason enforcement) are byte-preserved and run for every spine. The v2 checks
// (taxonomy completeness, source_accounting, parity gate) run ONLY when
// spine_contract_version >= 2; an unstamped spine is grandfathered with a loud
// SPINE_CONTRACT_PRE_002 warning (ADR 0020). The return gains an additive
// `warnings[]` array; existing `.ok`/`.errors` consumers (runPhase2_5.mjs,
// refine.mjs:515) are unaffected. Exported for refine.mjs's re-resolution leg.
export function validateSpineShape(spine, context = {}) {
  if (!spine || typeof spine !== 'object') return { ok: false, errors: ['spine is not an object'], warnings: [] }
  const errors = [...validateSpineV1(spine)]
  const warnings = []
  if ((Number(spine.spine_contract_version) || 0) >= SPINE_CONTRACT_VERSION) {
    const v2 = validateSpineV2(spine, context)
    errors.push(...v2.errors)
    warnings.push(...v2.warnings)
  } else {
    warnings.push('SPINE_CONTRACT_PRE_002: no spine_contract_version stamp; v2 completeness/source/parity checks skipped (grandfathered)')
  }
  return { ok: errors.length === 0, errors, warnings }
}

// The pre-002 (v1) structural checks — dispositions kebab-case per
// SPINE_DISPOSITION_KEYS with a non-empty `reason`, no ";" in a dimension value.
// Unchanged from item 001; extracted so validateSpineShape can compose it with
// the v2 checks additively.
function validateSpineV1(spine) {
  const errors = []
  if (spine.dimensions !== undefined && !Array.isArray(spine.dimensions)) errors.push('dimensions must be an array')
  if (spine.platform_matrix !== undefined && !Array.isArray(spine.platform_matrix)) errors.push('platform_matrix must be an array')
  for (const dim of Array.isArray(spine.dimensions) ? spine.dimensions : []) {
    for (const value of Array.isArray(dim?.values) ? dim.values : []) {
      if (typeof value === 'string' && value.includes(';')) {
        errors.push(`dimension "${dim?.id ?? '(missing id)'}" value "${value}" contains ";" which is unrepresentable in the Iterates: grammar`)
      }
    }
  }
  for (const key of SPINE_DISPOSITION_KEYS) {
    const rows = spine[key]
    if (rows === undefined) continue
    if (!Array.isArray(rows)) { errors.push(`${key} must be an array`); continue }
    for (const row of rows) {
      if (!row || !row.reason) errors.push(`disposition "${key}" row ${row?.id ?? '(missing id)'} is missing a justification reason`)
    }
  }
  return errors
}
```

- [ ] **Step 5: Run the validateSpineShape tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs`
Expected: PASS (all four describe blocks).

- [ ] **Step 6: Prove no refine regression (criterion 13)**

Run the refine spine-resolve subprocess suite — its `STALE_SPINE`/`FRESH_RESOLVED_SPINE` are pre-002, so validateSpineShape must still return `ok:true` for them:

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.spineResolve.test.mjs`
Expected: PASS (unchanged — the grandfather path preserves `.ok`).

- [ ] **Step 7: NUL-guard + commit**

```bash
tr -cd '\000' < skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs | wc -c
git add skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs
git commit -m "feat(qa-plan-orchestrator): item 002 validateSpineShape delegates v2 checks + grandfathers pre-002 spines (ADR 0020)"
```
Expected: the `tr` line prints `0`.

---

## Task 6: I/O edge — readSpineContractInputs

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs` (imports + two new functions)
- Create: `skills/qa-plan-orchestrator/scripts/test/spineContractInputs.test.mjs`

**Interfaces:**
- Consumes: `parseTaxonomyAxisValues` (Task 1); existing `readOptional`, `capabilityArticleCandidatePath`, `resolveKnowledgeDir`, `getSkillRoot`.
- Produces: `readSpineContractInputs({ featureId, runDir, routing, parityMapEntry, capabilityMatrixPaths, stanzas, dimensions, env? }) -> { sourceInputs, taxonomyAxisValues, featureType }` where `sourceInputs` is the exact shape `deriveSourceAccounting` consumes (Task 3), all evidence paths repo-root-relative POSIX.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/spineContractInputs.test.mjs`:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readSpineContractInputs } from '../lib/spineResolverInputs.mjs'
import { deriveSourceAccounting } from '../lib/spineCompletenessContract.mjs'

describe('readSpineContractInputs (I/O edge, RD-Q8 repo-relative pointers)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-contract-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  function seed(featureId, manifest) {
    const runDir = join(base, featureId)
    const dir = join(runDir, 'context', `sibling_plans_${featureId}`)
    mkdirSync(dir, { recursive: true })
    if (manifest) writeFileSync(join(dir, '_fetch.json'), JSON.stringify(manifest))
    return runDir
  }

  it('reads an empty sibling manifest, a used taxonomy backstop, and a not-applicable capability; pointers are repo-relative', async () => {
    const runDir = seed('BCIN-CT1', { outcome: 'empty', filter: [], selected: [], count: 0 })
    const { sourceInputs, taxonomyAxisValues, featureType } = await readSpineContractInputs({
      featureId: 'BCIN-CT1', runDir, routing: { feature_type: 'parity-port' }, parityMapEntry: null,
      capabilityMatrixPaths: [], stanzas: [], dimensions: [],
    })
    expect(featureType).toBe('parity-port')
    expect(taxonomyAxisValues['data-type']).toContain('integer')
    expect(sourceInputs.taxonomy.readable).toBe(true)
    expect(sourceInputs.taxonomy.path).toBe('skills/qa-plan-orchestrator/references/interrogation-taxonomy.md')
    expect(sourceInputs.sibling.manifest.outcome).toBe('empty')
    expect(sourceInputs.sibling.manifestPath.endsWith('/context/sibling_plans_BCIN-CT1/_fetch.json')).toBe(true)
    expect(sourceInputs.capability.slug).toBe(null)

    // Composes with deriveSourceAccounting into a complete block.
    const sa = deriveSourceAccounting(sourceInputs)
    expect(sa.find((e) => e.source === 'sibling_plans').outcome).toBe('empty')
    expect(sa.find((e) => e.source === 'capability_matrix').outcome).toBe('not-applicable')
    expect(sa.find((e) => e.source === 'taxonomy_backstop').outcome).toBe('used')
  })

  it('treats an absent sibling manifest as manifest:null (-> not-applicable downstream)', async () => {
    const runDir = seed('BCIN-CT2', null)
    const { sourceInputs } = await readSpineContractInputs({
      featureId: 'BCIN-CT2', runDir, routing: {}, parityMapEntry: null, capabilityMatrixPaths: [], stanzas: [], dimensions: [],
    })
    expect(sourceInputs.sibling.manifest).toBe(null)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineContractInputs.test.mjs`
Expected: FAIL — `readSpineContractInputs is not a function`.

- [ ] **Step 3: Extend the imports in spineResolverInputs.mjs**

Change the top-of-file imports:
- Line 4 `import { readFile, access } from 'node:fs/promises'` — unchanged.
- Line 5 `import { join } from 'node:path'` → `import { join, relative, sep } from 'node:path'`
- After `import { getSkillRoot } from './workflowState.mjs'`, add:

```javascript
import { parseTaxonomyAxisValues } from './spineCompletenessContract.mjs'
```

- [ ] **Step 4: Add the helper + edge at the end of spineResolverInputs.mjs**

Append to `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs`:

```javascript
// I/O edge: read + JSON.parse, degrading a missing/malformed file to null (reuses
// readOptional's ENOENT-silent / non-ENOENT-loud behaviour).
async function readJsonOrNull(path) {
  const raw = await readOptional(path)
  if (raw == null) return null
  try {
    return JSON.parse(raw)
  } catch (err) {
    console.warn(`[phase2.5] ${path} is not valid JSON (${err.message}) — treating as absent (degraded, not silent)`)
    return null
  }
}

// I/O edge (item 002): assemble the inputs deriveSourceAccounting + the v2
// validation context need — the sibling _fetch.json manifest, the taxonomy
// reference (readability + parsed axis values), and the capability slug/paths.
// Every evidence pointer is relativized to a repo-root-relative POSIX string
// (RD-Q8: never leak an absolute homedir into the committed per-run spine).
export async function readSpineContractInputs({ featureId, runDir, routing, parityMapEntry, capabilityMatrixPaths, stanzas, dimensions, env = process.env }) {
  const repoRoot = join(getSkillRoot(), '..', '..')
  const rel = (abs) => relative(repoRoot, abs).split(sep).join('/')

  const manifestAbs = join(runDir, 'context', `sibling_plans_${featureId}`, '_fetch.json')
  const manifest = await readJsonOrNull(manifestAbs)

  const slug = (parityMapEntry && parityMapEntry.capability_matrix) || null
  const resolvedAbs = Array.isArray(capabilityMatrixPaths) ? capabilityMatrixPaths[0] : null
  const candidateAbs = capabilityArticleCandidatePath(slug, resolveKnowledgeDir(env))
  const expectedPath = slug && candidateAbs ? rel(candidateAbs) : 'skills/qa-plan-orchestrator/references/parity-map.json'

  const taxonomyAbs = join(getSkillRoot(), 'references', 'interrogation-taxonomy.md')
  const taxonomyText = await readOptional(taxonomyAbs)
  const taxonomyAxisValues = taxonomyText != null ? parseTaxonomyAxisValues(taxonomyText) : null

  return {
    sourceInputs: {
      sibling: { manifest, manifestPath: rel(manifestAbs) },
      capability: { slug, resolvedPath: resolvedAbs ? rel(resolvedAbs) : null, expectedPath, dimensions, stanzas },
      taxonomy: { readable: taxonomyText != null, path: rel(taxonomyAbs), reason: taxonomyText != null ? undefined : 'interrogation-taxonomy.md unreadable' },
    },
    taxonomyAxisValues,
    featureType: routing?.feature_type ?? null,
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineContractInputs.test.mjs`
Expected: PASS.

- [ ] **Step 6: NUL-guard + commit**

```bash
tr -cd '\000' < skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs | wc -c
git add skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs skills/qa-plan-orchestrator/scripts/test/spineContractInputs.test.mjs
git commit -m "feat(qa-plan-orchestrator): item 002 readSpineContractInputs I/O edge (repo-relative evidence pointers)"
```
Expected: the `tr` line prints `0`.

---

## Task 7: Orchestrator wiring + existing-fixture migration + integration/subprocess tests

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs:108-123` (the expand → validate → merge block)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs` — add `readSpineContractInputs` to the exports imported by runPhase2_5 (already exported in Task 6; here just import it in runPhase2_5).
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs` (fixture migration + criterion-8 test)
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs` (resume fixture migration + criterion-10 stderr assertion)
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase2_5.routingHalt.test.mjs` (ONE fresh-run fixture migration — the grandfathered `wasFinalized` tests need no change)

**Interfaces:**
- Consumes: `readSpineContractInputs` (Task 6), `deriveSourceAccounting` + `SPINE_CONTRACT_VERSION` (already imported Task 5), `validateSpineShape` (Task 5).
- Produces: a fresh-authoring spine on disk carrying `spine_contract_version: 2` + a complete `source_accounting[]`, validated with `context = { featureType, capabilityEvidenceConsumed, taxonomyAxisValues }`, with `warnings[]` printed via `console.warn`.

- [ ] **Step 1: Migrate the existing runPhase2_5 fixtures (RED expected first)**

In `skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs`, add a shared v2 disposition helper right after the imports (before `makeRunDir`):

```javascript
// Item 002: on the FRESH path the orchestrator stamps v2, so a fixture that
// reaches validation must carry a v2-complete shape. These fixtures represent the
// resolver's post-002 output. Disposing all six axes trivially satisfies
// completeness regardless of mechanical coverage; the unconfirmed row satisfies the
// parity gate for parity-port fixtures with no capability evidence.
const AXIS_DISPOSITIONS = [
  { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
]
```

Then update `BASELINE_SPINE` (lines 23-27) to:

```javascript
const BASELINE_SPINE = {
  feature_key: 'X',
  dimensions: [],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
  taxonomy_dispositions: AXIS_DISPOSITIONS,
  unconfirmed: [{ id: 'parity-gap', reason: 'no capability evidence for this fixture' }],
}
```

In the two BCIN-8337 expansion fixtures (the `writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ ... }))` objects at ~lines 196 and 222), add `taxonomy_dispositions: AXIS_DISPOSITIONS,` as a top-level key alongside `dimensions`/`platform_matrix`. (Capability is `used` for BCIN-8337 — dims match the real stanza — so the parity gate does not fire; no `unconfirmed` is needed there.)

- [ ] **Step 2: Migrate the smoke resume fixture**

In `skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs`, update the resume fixture (lines 40-45) to add the v2 blocks inline:

```javascript
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      feature_key: 'BCIN-P25-2',
      dimensions: [],
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
      taxonomy_dispositions: [
        { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
      ],
      unconfirmed: [{ id: 'parity-gap', reason: 'no capability evidence for this fixture' }],
      operator_overrides: { added: [], excluded: [] },
    }))
```

In that same resume test (`it('resume: a pre-written coverage_spine.json fixture -> completes and merges overrides', ...)`), after the existing `expect(res.stdout).toMatch(/PHASE_2_5_COMPLETE/)` assertion, add the criterion-10 stderr proof (this fixture is parity-port with no capability evidence but an `unconfirmed[]` admission → warning, not a hard fail):

```javascript
    // Criterion 10 (subprocess): the parity-evidence gate prints loudly on stderr.
    expect(res.stderr).toMatch(/SPINE_PARITY_EVIDENCE_MISSING/)
```

Also assert the fresh v2 stamp landed on disk — after the existing `const spine = JSON.parse(...)` / `expect(spine.operator_overrides)...` lines, add:

```javascript
    expect(spine.spine_contract_version).toBe(2)
    expect(spine.source_accounting.map((e) => e.source).sort()).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
```

- [ ] **Step 3: Add the criterion-8 (source_accounting injection) integration test**

Append to `skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs`:

```javascript
describe('runPhase2_5 item 002 — v2 stamp + source_accounting injection (criteria 8, 11)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-v2-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  function seedSibling(runDir, featureId, manifest) {
    const dir = join(runDir, 'context', `sibling_plans_${featureId}`)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '_fetch.json'), JSON.stringify(manifest))
  }

  it('criterion 8/11: a fresh run stamps spine_contract_version 2 and injects a complete source_accounting; an empty sibling manifest becomes an "empty" (not absent) entry', async () => {
    const runDir = makeRunDir(base, 'BCIN-V2A')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(BASELINE_SPINE))
    seedSibling(runDir, 'BCIN-V2A', { outcome: 'empty', filter: [], selected: [], count: 0 })

    await runPhase2_5('BCIN-V2A', runDir, { FQPO_FEATURE_TYPE: 'parity of Workstation' })

    const spine = readSpine(runDir)
    expect(spine.spine_contract_version).toBe(2)
    expect(spine.source_accounting.map((e) => e.source).sort()).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
    const sib = spine.source_accounting.find((e) => e.source === 'sibling_plans')
    expect(sib.outcome).toBe('empty')
    expect(sib.evidence).not.toMatch(/^\//) // repo-relative, never an absolute homedir path
  })
})
```

(Criterion 10 — the loud `SPINE_PARITY_EVIDENCE_MISSING` on stderr — is proven by the subprocess assertion added to the smoke resume test in Step 2, matching the spec's "(subprocess)" requirement.)

- [ ] **Step 3b: Migrate the ONE fresh-run routingHalt fixture**

`runPhase2_5.routingHalt.test.mjs`'s `wasFinalized` tests (current_phase `phase_7_finalization`) are grandfathered — they need NO change and prove the grandfather path end-to-end. The ONE exception is the final test, `it('fresh run (no return_to_phase): a T3 re-resolution is still adopted unchanged...')` (~line 212, current_phase `phase_2_artifact_index` = fresh authoring). Update its `coverage_spine.json` fixture (the `writeFileSync(join(dir, 'coverage_spine.json'), ...)` at ~line 217) so the fresh-stamped v2 spine passes T-lane completeness (its routing is T3/null, so no parity gate — no `unconfirmed` needed):

```javascript
    writeFileSync(join(dir, 'coverage_spine.json'), JSON.stringify({
      feature_key: featureId,
      dimensions: [],
      platform_matrix: [],
      taxonomy_dispositions: [
        { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
      ],
    }))
```

- [ ] **Step 4: Run the tests to verify they FAIL (wiring absent)**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase2_5.routingHalt.test.mjs`
Expected: FAIL — the migrated fixtures now expect `spine_contract_version`/`source_accounting`/the parity warning that the orchestrator does not yet produce; several existing fixtures also fail validation because v2 is not stamped/injected consistently. (This RED is expected. The grandfathered routingHalt tests should still pass.)

- [ ] **Step 5: Wire the orchestrator**

In `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs`, first extend the `spineCompletenessContract.mjs` import (added in Task 5) to include `deriveSourceAccounting`:

```javascript
import { SPINE_CONTRACT_VERSION, validateSpineV2, deriveSourceAccounting } from './spineCompletenessContract.mjs'
```

Then add `readSpineContractInputs` to the `spineResolverInputs.mjs` import block (the block at lines 15-24):

```javascript
import {
  buildSpineResolverPrompt,
  readRoutingEvidence,
  resolveCapabilityMatrixPaths,
  applySpineValueSanitizer,
  sanitizePlatformMatrixTokens,
  readParityEvidenceText,
  readCapabilityMatrixStanzas,
  expandPerAxisDimensions,
  readSpineContractInputs,
} from './spineResolverInputs.mjs'
```

Then replace the block currently at lines 108-123 (from `const stanzas = ...` through `await writeJsonAtomic(spinePath, fullySanitized)`) with:

```javascript
  const stanzas = await readCapabilityMatrixStanzas(capabilityMatrixPaths)
  const expandedSpine = expandPerAxisDimensions(sanitizedSpine, stanzas)

  // Item 002 (ADR 0020, RD-Q5): on the FRESH-authoring path (!wasFinalized — a
  // first run OR a --resume of the resolver's just-written spine), stamp the v2
  // contract version and inject the mechanically-derived source_accounting so no
  // contract source can be silently skipped; validateSpineShape then enforces the
  // completeness/parity contract. A wasFinalized re-entry into an already-finalized
  // plan loads a genuinely pre-002 spine and grandfathers it (no stamp, warning only).
  const freshAuthoring = !wasFinalized
  let finalizedSpine = expandedSpine
  let validationContext = {}
  // Guard the null-spine case (a stub bridge can return with no file written) —
  // leave it to validateSpineShape(null), which throws PHASE_2_5_INVALID_SPINE.
  if (freshAuthoring && expandedSpine && typeof expandedSpine === 'object') {
    const { sourceInputs, taxonomyAxisValues, featureType } = await readSpineContractInputs({
      featureId,
      runDir,
      routing,
      parityMapEntry: evidence.parityMapEntry,
      capabilityMatrixPaths,
      stanzas,
      dimensions: expandedSpine.dimensions,
      env,
    })
    const sourceAccounting = deriveSourceAccounting(sourceInputs)
    const capabilityEntry = sourceAccounting.find((e) => e.source === 'capability_matrix')
    finalizedSpine = { ...expandedSpine, spine_contract_version: SPINE_CONTRACT_VERSION, source_accounting: sourceAccounting }
    validationContext = { featureType, capabilityEvidenceConsumed: capabilityEntry?.outcome === 'used', taxonomyAxisValues }
  }
  await writeJsonAtomic(spinePath, finalizedSpine)

  const validation = validateSpineShape(finalizedSpine, validationContext)
  for (const warning of validation.warnings || []) console.warn(`[phase2.5] ${warning}`)
  if (!validation.ok) {
    throw new Error(`PHASE_2_5_INVALID_SPINE: ${validation.errors.join('; ')}\nExpected at ${spinePath}; feature ${featureId}; re-run with --resume after the resolver produces a corrected file.`)
  }

  const merged = mergeOperatorOverrides({ ...finalizedSpine, ...routing }, finalizedSpine.operator_overrides || { added: [], excluded: [] })
  // Fix round 1, Finding 4: sanitize platform_matrix[].token AFTER the merge —
  // operator-override-added tokens enter the spine here and bypass
  // applySpineValueSanitizer entirely (which only ever covered dimensions[].values[]).
  const fullySanitized = sanitizePlatformMatrixTokens(merged)
  await writeJsonAtomic(spinePath, fullySanitized)
```

(Key deltas vs. pre-002: `expandedSpine` is no longer written before validation — `finalizedSpine` is; validation takes `validationContext` and prints `warnings[]`; and the merge spreads `finalizedSpine` so the v2 stamp + `source_accounting` survive to the final on-disk spine.)

- [ ] **Step 6: Run the full runPhase2_5 + smoke + routingHalt suites**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase2_5.routingHalt.test.mjs`
Expected: PASS — the migrated fixtures validate under v2, the criterion-8/10 tests pass, and the existing routing/override/expansion/grandfather tests stay green.

- [ ] **Step 7: NUL-guard + commit**

```bash
tr -cd '\000' < skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs | wc -c
git add skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase2_5.routingHalt.test.mjs
git commit -m "feat(qa-plan-orchestrator): item 002 wire v2 stamp + source_accounting injection into phase-2.5 fresh-authoring path"
```
Expected: the `tr` line prints `0`.

---

## Task 8: Resolver agent contract + byte-identical mirror

**Files:**
- Modify: `.github/agents/qa-spine-resolver.agent.md`
- Modify (mirror): `.claude/agents/qa-spine-resolver.agent.md`
- Modify: `skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs`

**Interfaces:**
- Produces: agent-contract text documenting the `taxonomy_dispositions[]` schema + the "COVERAGE is computed by the orchestrator" contract (criterion 5). No code interface.

- [ ] **Step 1: Write the failing test**

In `skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs`, add this `it` inside the existing describe (before the byte-identity `it`):

```javascript
  it('documents the taxonomy_dispositions[] schema + orchestrator-computed coverage (criterion 5)', () => {
    expect(gh).toMatch(/taxonomy_dispositions/)
    expect(gh).toMatch(/not-applicable/)
    expect(gh).toMatch(/COVERAGE is computed/i)
  })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs`
Expected: FAIL — the new `it` fails (contract text absent).

- [ ] **Step 3: Edit the .github contract**

In `.github/agents/qa-spine-resolver.agent.md`, add a `taxonomy_dispositions` line to the schema JSON. Change the `"unconfirmed": [ ... ]` line (currently line 85) so it ends with a comma and a new key follows:

Replace:
```
  "unconfirmed": [ { "id": "…", "reason": "no evidence found; needs operator confirmation" } ]
```
with:
```
  "unconfirmed": [ { "id": "…", "reason": "no evidence found; needs operator confirmation" } ],
  "taxonomy_dispositions": [ { "axis": "render-mode", "disposition": "not-applicable", "reason": "feature does not change render mode" } ]
```

Then, immediately AFTER the `# Rules` section (after its last bullet, currently line 98 `- Output ONLY the JSON file body via Write. No commentary, no fences.`), append a new section:

```markdown

# Taxonomy dispositions (item 002)

Emit a top-level `taxonomy_dispositions[]` array. Emit ONE row for EVERY
interrogation-taxonomy axis (`data-type`, `object-type`, `structure-permutation`,
`render-mode`, `settings-persistence`, `platform-leg`) that your dimensions do NOT
cover, with `disposition` `not-applicable` (the axis has no meaning for this feature)
or `deferred` (it applies but is intentionally postponed) and a non-empty `reason`.

Row shape: `{ "axis": "<one of the six axis ids>", "disposition": "not-applicable" | "deferred", "reason": "<why>" }`.

COVERAGE is computed mechanically by the orchestrator (normalized value-overlap
between your dimensions/platform_matrix and the taxonomy reference), so you NEVER
have to declare a `covered` axis — omit rows for axes your dimensions already cover.
`source_accounting[]` and `spine_contract_version` are likewise injected by the
orchestrator; do NOT author them.
```

- [ ] **Step 4: Mirror byte-identically to .claude**

Run:
```bash
cp .github/agents/qa-spine-resolver.agent.md .claude/agents/qa-spine-resolver.agent.md
diff .github/agents/qa-spine-resolver.agent.md .claude/agents/qa-spine-resolver.agent.md && echo MIRROR_IDENTICAL
```
Expected: `MIRROR_IDENTICAL` (no diff output).

- [ ] **Step 5: NUL-guard both files**

Run:
```bash
for f in .github/agents/qa-spine-resolver.agent.md .claude/agents/qa-spine-resolver.agent.md; do echo -n "$f: "; tr -cd '\000' < "$f" | wc -c; done
```
Expected: each prints `0`.

- [ ] **Step 6: Run the contract test**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs`
Expected: PASS (the new `it` + the existing substring/byte-identity assertions).

- [ ] **Step 7: Commit**

```bash
git add .github/agents/qa-spine-resolver.agent.md .claude/agents/qa-spine-resolver.agent.md skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs
git commit -m "docs(qa-plan-orchestrator): item 002 resolver contract documents taxonomy_dispositions[] schema (byte-identical mirror)"
```

---

## Final verification — the spec's 15 acceptance criteria

Run each from the **repo root**. Together these are the item-002 acceptance gate.

- [ ] **Full vitest suite green (criterion 15):**

Run: `npm run test:vitest`
Expected: all test files pass, including the four new/extended files and every pre-existing `runPhase2_5*`, `refine.*`, and `validateSpineShape` file.

- [ ] **Full test target green (criterion 15, vitest + bash):**

Run: `npm test`
Expected: PASS through `test:vitest`, `test:bash`, `test:bash:cleanup`.

- [ ] **Criteria 1-9 (T/S/P lanes):**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs`
Expected: PASS — enum (1), completeness headline (2), mechanical coverage incl. platform-leg via token (3), covered/reason rules (4), source-accounting shape headline (6), derivation branches (7), parity gate both branches (9).

- [ ] **Criterion 5 (resolver contract + byte mirror):**

Run:
```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs
diff .github/agents/qa-spine-resolver.agent.md .claude/agents/qa-spine-resolver.agent.md && echo MIRROR_IDENTICAL
```
Expected: PASS + `MIRROR_IDENTICAL`.

- [ ] **Criteria 8 + 10 (wiring, source_accounting injection, parity warning printed):**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase2_5.routingHalt.test.mjs skills/qa-plan-orchestrator/scripts/test/spineContractInputs.test.mjs`
Expected: PASS.

- [ ] **Criteria 11 + 12 + 13 (version gating, grandfather, no refine regression):**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs skills/qa-plan-orchestrator/scripts/test/refine.spineResolve.test.mjs`
Expected: PASS — pre-002 spines grandfather to `ok:true` with a `SPINE_CONTRACT_PRE_002` warning; the refine subprocess suite (pre-002 spines) is unchanged.

- [ ] **Criterion 14 (purity / no golden or grammar edits):**

Run:
```bash
git diff --name-only main...HEAD 2>/dev/null || git diff --name-only HEAD~8
```
Expected: touched paths are limited to `skills/qa-plan-orchestrator/scripts/lib/{spineCompletenessContract,runPhase2_5,spineResolverInputs}.mjs`, `skills/qa-plan-orchestrator/scripts/test/*`, and `.github|.claude/agents/qa-spine-resolver.agent.md`. NONE of `phase4a.mjs`, `phase4a-contract.md`, `phase4b.mjs`, `graderPrompts/goldenOracle.md`, `benchmarks/qa-plan-v2/lib/goldenOracle.mjs`, any golden xmind/`qa_plan_final.md`/plan-snapshot/calibration JSON appears. `drafts/inbox.md` and `qa-plan-orchestrator-workflow.html` were never staged.

- [ ] **Criterion 15 (NUL guard on every authored file):**

Run:
```bash
for f in \
  skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs \
  skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs \
  skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs \
  skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/spineContractInputs.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs \
  .github/agents/qa-spine-resolver.agent.md \
  .claude/agents/qa-spine-resolver.agent.md; do echo -n "$f: "; tr -cd '\000' < "$f" | wc -c; done
```
Expected: every line prints `0`.

---

## Notes for the implementer

- **Branch:** work on the item-002 branch off `autodev/parity-recall-fix-feature` (item 001 is merged there). ADR 0020 + the CONTEXT.md glossary terms are already committed on that branch — do not re-author them.
- **Do not move `validateSpineShape`'s export** out of `runPhase2_5.mjs`; `refine.mjs:17` imports it from there.
- **`refine.mjs` is out of scope** (OQ-6). Its spine leg carries no v2 stamp → grandfathered → provably no regression (Task 5 Step 6). Do not wire `source_accounting`/v2 into refine.
- **Fixture migration is intentional, not a weakening** (RD-Q5): fresh authoring always stamps v2, so every fixture reaching validation must be v2-complete. It represents the resolver's post-002 output.
- **`readSpineContractInputs` may throw `TAXONOMY_AXIS_UNRESOLVED`** if `interrogation-taxonomy.md` headings are renamed incompatibly — that is the intended RD-Q3 fail-loud; do not swallow it.
