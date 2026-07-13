# Item 001 — Parity capability-matrix knowledge lane — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the phase-2.5 spine resolver the legacy Advanced-Sort capability knowledge it never received — a legacy-sourced `capability-matrix-advanced-sort` article, a parity-map pointer, resolver-prompt plumbing, a `;`-sanitizer, a `HALT_ROUTING_UNCONFIRMED` gate, and a local sibling-plan fetch lane — so a live BCIN-8337 spine carries the previously-absent matrix dimensions.

**Architecture:** New pure modules (`routingHalt.mjs`, `siblingPlanFetch.mjs`) plus additive pure helpers in `spineResolverInputs.mjs` and `featureTypeRouting.mjs`, wired into the existing phase-1 (`runPhase.mjs`) and phase-2.5 (`runPhase2_5.mjs`) runners. All new logic is pure selection / predicate / renderer / sanitizer / path-resolver functions with I/O isolated at thin edges. No byte-pinned drafting phase (ADR 0018) is touched.

**Tech Stack:** Node 22+ ESM, vitest, functional style (`{...state, key}` immutability), strategy-knowledge markdown articles, `confluence` CLI, `tavily-search` CLI.

## Global Constraints

- **TDD is mandatory** (red → green → refactor). Never write implementation before a failing test. Repo rule, non-negotiable.
- **Tests run from the repo root** (`/Users/xuyin/Documents/Repository/qa-skills`): `npm test` or `npx vitest run <path>`. Golden-oracle tests break from a subdirectory — never `cd` into the skill to run tests.
- **Functional style:** pure functions (selection, parity predicate, HALT renderer, `sanitizeSpineValue`, path resolver); immutable data via spread; I/O only at edges; files < 200 lines, functions < 20 lines.
- **Benchmark integrity (hard rule):** the capability-matrix article is authored ONLY from legacy sources (KB236004 / KB8453 / KB220151 via tavily, `www2.strategy.com/producthelp/*.htm`, Developer docs). **NEVER read `goldens/BCIN-8337.xmind`, any file under `goldens/`, or any `qa_plan_final.md` during authoring.** Golden fixtures are never edited or regenerated.
- **`;` is forbidden in spine values.** The `Iterates:` grammar is byte-pinned (ADR 0018); article values are `|`-separated; the resolver sanitizes `;` out of every emitted value.
- **`upsertParityMap` merges** (ADR 0019): spread the existing entry under the incoming one so a finalize re-persist of `{feature_type, legacy_reference}` never drops hand-authored `capability_matrix`/`sources`.
- **`HALT_ROUTING_UNCONFIRMED` exit code is 5** — distinct from exit 3 (UX halt) and exit 4 (parse-lint halt).
- **NUL-byte guard on all authored files:** `tr -cd '\000' < file | wc -c` must equal `0`.
- **Git safety:** the working tree carries unrelated uncommitted operator edits (`drafts/inbox.md`, `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`). NEVER `git add -A`/`-u`/`.` and never revert them. Stage files by explicit path only.
- **Agent mirrors stay byte-identical:** `.github/agents/qa-spine-resolver.agent.md` and `.claude/agents/qa-spine-resolver.agent.md`.
- **Scoped trust:** the article's `## Capability matrix` section is trusted for phase-2.5 dimension/value **enumeration only**; the rest of the article and all `wiki_knowledge` articles stay UNTRUSTED.

---

## Task 1: `upsertParityMap` merges to preserve additive fields (ADR 0019)

Delivers spec acceptance criterion **7**.

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/featureTypeRouting.mjs:79-82`
- Test: `skills/qa-plan-orchestrator/scripts/test/parityMapPersist.test.mjs` (add a describe block)

**Interfaces:**
- Produces: `upsertParityMap(map, featureKey, entry)` — now `features[key] = { ...existing[key], ...entry }` (merge, not replace). Signature unchanged.

- [ ] **Step 1: Write the failing merge tests**

Append this block to `skills/qa-plan-orchestrator/scripts/test/parityMapPersist.test.mjs` (after the existing `describe('upsertParityMap', …)` block, before `describe('isFeatureTypeResolutionPersistable', …)`):

```javascript
describe('upsertParityMap — additive-field merge (ADR 0019, item 001 criterion 7)', () => {
  it('preserves hand-authored capability_matrix/sources when re-persisting only routing fields', () => {
    const seeded = {
      features: {
        'BCIN-8337': {
          feature_type: 'parity-port',
          legacy_reference: 'Developer / old Web',
          capability_matrix: 'capability-matrix-advanced-sort',
          sources: ['kb:KB236004'],
        },
      },
    }
    const rePersisted = upsertParityMap(seeded, 'BCIN-8337', {
      feature_type: 'parity-port',
      legacy_reference: 'Developer / old Web',
    })
    expect(rePersisted.features['BCIN-8337']).toEqual({
      feature_type: 'parity-port',
      legacy_reference: 'Developer / old Web',
      capability_matrix: 'capability-matrix-advanced-sort',
      sources: ['kb:KB236004'],
    })
  })

  it('overwrites routing fields (T0 correction) while retaining omitted additive fields', () => {
    const seeded = {
      features: { 'BCIN-8337': { feature_type: 'enhancement', legacy_reference: null, capability_matrix: 'capability-matrix-advanced-sort' } },
    }
    const corrected = upsertParityMap(seeded, 'BCIN-8337', { feature_type: 'parity-port', legacy_reference: 'Workstation' })
    expect(corrected.features['BCIN-8337'].feature_type).toBe('parity-port')
    expect(corrected.features['BCIN-8337'].legacy_reference).toBe('Workstation')
    expect(corrected.features['BCIN-8337'].capability_matrix).toBe('capability-matrix-advanced-sort')
  })

  it('does not mutate the input map', () => {
    const m0 = { features: { 'BCIN-8337': { feature_type: 'parity-port', capability_matrix: 'x' } } }
    upsertParityMap(m0, 'BCIN-8337', { feature_type: 'parity-port' })
    expect(m0.features['BCIN-8337']).toEqual({ feature_type: 'parity-port', capability_matrix: 'x' })
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/parityMapPersist.test.mjs -t "additive-field merge"`
Expected: FAIL — the first test fails because the current replace semantics drop `capability_matrix`/`sources` (received entry has only `feature_type`/`legacy_reference`).

- [ ] **Step 3: Change `upsertParityMap` to merge**

In `skills/qa-plan-orchestrator/scripts/lib/featureTypeRouting.mjs`, replace the body of `upsertParityMap` (lines 79-82):

```javascript
export function upsertParityMap(map, featureKey, entry) {
  const features = { ...((map && map.features) || {}) }
  const existing = features[featureKey] || {}
  return { ...(map || {}), features: { ...features, [featureKey]: { ...existing, ...entry } } }
}
```

Also update the leading comment on the function so it no longer claims wholesale replacement — change "never wholesale rewritten" language to reflect the merge (the block at lines 74-78). Replace that comment block with:

```javascript
// Pure: accrete one feature's resolution into the parity-map document
// (immutable — never mutates `map`). Merges the incoming entry OVER the existing
// one (ADR 0019), so a finalize re-persist of just {feature_type, legacy_reference}
// never drops hand-authored additive fields (capability_matrix, sources). T0 still
// overrides feature_type/legacy_reference because they are always present in the
// incoming entry. Other features' entries are always preserved via the spread.
```

- [ ] **Step 4: Run the tests to confirm they pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/parityMapPersist.test.mjs`
Expected: PASS (all describe blocks green, including the pre-existing ones).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/featureTypeRouting.mjs skills/qa-plan-orchestrator/scripts/test/parityMapPersist.test.mjs
git commit -m "feat(qa-plan-orchestrator): merge-on-upsert for parity-map additive fields (ADR 0019)"
```

---

## Task 2: `sanitizeSpineValue` + `applySpineValueSanitizer` (pure)

Delivers spec acceptance criterion **12** (helper + proof no sanitized value contains `;`).

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs` (add two exported pure functions)
- Test: `skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs` (add a describe block)

**Interfaces:**
- Produces:
  - `sanitizeSpineValue(value: string) → string` — replaces `/\s*;\s*/g` with a single space, collapses runs of whitespace, trims.
  - `applySpineValueSanitizer(spine: object) → object` — immutably maps `dimensions[].values[]` (string entries only) through `sanitizeSpineValue`; returns the spine unchanged if `dimensions` is absent/not-an-array.

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs`. First add the two names to the existing import from `../lib/spineResolverInputs.mjs` (append `sanitizeSpineValue,` and `applySpineValueSanitizer,` to the import list). Then add:

```javascript
describe('sanitizeSpineValue (pure — ";" is unrepresentable in the Iterates: grammar)', () => {
  it('replaces a ";" and adjacent whitespace with a single space', () => {
    expect(sanitizeSpineValue('MetricName ; row/path')).toBe('MetricName row/path')
  })
  it('collapses multiple ";" and whitespace runs, then trims', () => {
    expect(sanitizeSpineValue('  a ;;  b ;c  ')).toBe('a b c')
  })
  it('leaves a clean value untouched', () => {
    expect(sanitizeSpineValue('Big Decimal')).toBe('Big Decimal')
  })
  it('never returns a value containing ";"', () => {
    for (const v of ['x;y', 'a; b; c', '1;2;3']) {
      expect(sanitizeSpineValue(v).includes(';')).toBe(false)
    }
  })
})

describe('applySpineValueSanitizer (pure, immutable)', () => {
  it('sanitizes every dimensions[].values[] string and proves no ";" survives', () => {
    const spine = { dimensions: [{ id: 'object-type', values: ['Metric; OP', 'Attribute'] }, { id: 'x', values: ['a;b'] }] }
    const out = applySpineValueSanitizer(spine)
    const allValues = out.dimensions.flatMap((d) => d.values)
    expect(allValues.some((v) => v.includes(';'))).toBe(false)
    expect(out.dimensions[0].values).toEqual(['Metric OP', 'Attribute'])
  })
  it('does not mutate the input spine', () => {
    const spine = { dimensions: [{ id: 'x', values: ['a;b'] }] }
    applySpineValueSanitizer(spine)
    expect(spine.dimensions[0].values).toEqual(['a;b'])
  })
  it('returns the spine unchanged when dimensions is absent', () => {
    expect(applySpineValueSanitizer({ feature_key: 'X' })).toEqual({ feature_key: 'X' })
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs -t "sanitizeSpineValue"`
Expected: FAIL — `sanitizeSpineValue is not a function` (not yet exported).

- [ ] **Step 3: Implement the two pure helpers**

In `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs`, add after the `matchTokens` helper (after line 21):

```javascript
// Pure: strip ";" (and adjacent whitespace) from an atomic spine value, collapse
// whitespace, trim. Values are already "|"-split atomic tokens, so a ";" can only be
// lift/source noise — replace with a space (never split), keeping the byte-pinned
// Iterates: grammar (ADR 0018) safe. Layered UPSTREAM of validateSpineShape's lint.
export function sanitizeSpineValue(value) {
  return String(value ?? '').replace(/\s*;\s*/g, ' ').replace(/\s+/g, ' ').trim()
}

// Pure: apply sanitizeSpineValue across dimensions[].values[] (string entries only),
// immutably. Non-array dimensions/values are returned untouched.
export function applySpineValueSanitizer(spine) {
  if (!spine || !Array.isArray(spine.dimensions)) return spine
  return {
    ...spine,
    dimensions: spine.dimensions.map((dim) => (
      Array.isArray(dim?.values)
        ? { ...dim, values: dim.values.map((v) => (typeof v === 'string' ? sanitizeSpineValue(v) : v)) }
        : dim
    )),
  }
}
```

- [ ] **Step 4: Run the tests to confirm they pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs -t "anitizeSpineValue"`
Expected: PASS (both `sanitizeSpineValue` and `applySpineValueSanitizer` describe blocks green).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs
git commit -m "feat(qa-plan-orchestrator): pure sanitizeSpineValue + applySpineValueSanitizer helpers"
```

---

## Task 3: Capability-matrix article path resolver (pure + thin I/O edge)

Delivers spec acceptance criterion **9**.

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs` (add a describe block)

**Interfaces:**
- Produces:
  - `resolveKnowledgeDir(env = process.env) → string` — `env.KNOWLEDGE_DIR || join(getSkillRoot(), '..', '..', 'knowledge')`.
  - `capabilityArticleCandidatePath(slug, knowledgeDir) → string|null` — `join(knowledgeDir, 'domain', `${slug}.md`)`, or `null` when `slug` is falsy.
  - `resolveCapabilityMatrixPaths(parityMapEntry, env = process.env) → Promise<string[]>` — I/O edge; returns `[absPath]` when the entry's `capability_matrix` slug resolves to an existing file, else `[]`. Never throws.

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs` (add `resolveKnowledgeDir,`, `capabilityArticleCandidatePath,`, `resolveCapabilityMatrixPaths,` to the import list):

```javascript
describe('capability-matrix path resolution (criterion 9)', () => {
  it('capabilityArticleCandidatePath builds knowledge/domain/<slug>.md', () => {
    expect(capabilityArticleCandidatePath('capability-matrix-advanced-sort', '/k'))
      .toBe(join('/k', 'domain', 'capability-matrix-advanced-sort.md'))
  })
  it('capabilityArticleCandidatePath returns null for a falsy slug', () => {
    expect(capabilityArticleCandidatePath(undefined, '/k')).toBeNull()
    expect(capabilityArticleCandidatePath('', '/k')).toBeNull()
  })
  it('resolveKnowledgeDir honors KNOWLEDGE_DIR', () => {
    expect(resolveKnowledgeDir({ KNOWLEDGE_DIR: '/custom/knowledge' })).toBe('/custom/knowledge')
  })

  describe('resolveCapabilityMatrixPaths (I/O edge, degrades to [])', () => {
    let dir
    beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cap-')) ; mkdirSync(join(dir, 'domain'), { recursive: true }) })
    afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

    it('returns [absPath] when the slug resolves to an existing file', async () => {
      writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), '# x')
      const out = await resolveCapabilityMatrixPaths({ capability_matrix: 'capability-matrix-advanced-sort' }, { KNOWLEDGE_DIR: dir })
      expect(out).toEqual([join(dir, 'domain', 'capability-matrix-advanced-sort.md')])
    })
    it('returns [] when the file is absent', async () => {
      const out = await resolveCapabilityMatrixPaths({ capability_matrix: 'nope' }, { KNOWLEDGE_DIR: dir })
      expect(out).toEqual([])
    })
    it('returns [] when the entry is null or has no capability_matrix', async () => {
      expect(await resolveCapabilityMatrixPaths(null, { KNOWLEDGE_DIR: dir })).toEqual([])
      expect(await resolveCapabilityMatrixPaths({ feature_type: 'parity-port' }, { KNOWLEDGE_DIR: dir })).toEqual([])
    })
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs -t "capability-matrix path resolution"`
Expected: FAIL — `capabilityArticleCandidatePath is not a function`.

- [ ] **Step 3: Implement the resolver**

In `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs`, add `access` to the node import and the three functions. Change line 4 to:

```javascript
import { readFile, access } from 'node:fs/promises'
```

Add after `readParityMapEntry` (after line 48):

```javascript
// Pure: knowledge-dir resolution — env override, else repo-root knowledge/ (OQ-G).
// getSkillRoot() resolves to skills/qa-plan-orchestrator, so ../../knowledge is repo root.
export function resolveKnowledgeDir(env = process.env) {
  return env.KNOWLEDGE_DIR || join(getSkillRoot(), '..', '..', 'knowledge')
}

// Pure: slug -> knowledge/domain/<slug>.md candidate path (null when no slug).
export function capabilityArticleCandidatePath(slug, knowledgeDir) {
  if (!slug) return null
  return join(knowledgeDir, 'domain', `${slug}.md`)
}

// I/O edge: resolve the parity-map entry's capability_matrix slug to an existing
// article path. Degrades to [] (never throws) when the entry, slug, or file is absent.
export async function resolveCapabilityMatrixPaths(parityMapEntry, env = process.env) {
  const slug = parityMapEntry && parityMapEntry.capability_matrix
  const candidate = capabilityArticleCandidatePath(slug, resolveKnowledgeDir(env))
  if (!candidate) return []
  try {
    await access(candidate)
    return [candidate]
  } catch {
    return []
  }
}
```

- [ ] **Step 4: Run the tests to confirm they pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs -t "capability-matrix path resolution"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs
git commit -m "feat(qa-plan-orchestrator): resolve capability-matrix article path from parity-map slug"
```

---

## Task 4: `buildSpineResolverPrompt` lists wiki, capability, and sibling inputs

Delivers spec acceptance criterion **8**.

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs:78-98` (`buildSpineResolverPrompt`)
- Test: `skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs` (add a describe block)

**Interfaces:**
- Consumes: `capabilityMatrixPaths: string[]` (from Task 3's `resolveCapabilityMatrixPaths`).
- Produces: `buildSpineResolverPrompt({ featureId, runDir, routing, capabilityMatrixPaths = [] }) → string` — the returned prompt now names `context/wiki_knowledge_<id>.md`, each capability-matrix path, and the `context/sibling_plans_<id>/` directory as read-inputs.

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs`:

```javascript
describe('buildSpineResolverPrompt — knowledge inputs (criterion 8)', () => {
  it('lists wiki_knowledge, the capability-matrix article path, and the sibling_plans dir', () => {
    const capPath = '/abs/knowledge/domain/capability-matrix-advanced-sort.md'
    const prompt = buildSpineResolverPrompt({
      featureId: 'BCIN-8337',
      runDir: '/run',
      routing: { feature_type: 'parity-port', legacy_reference: 'Developer', tier: 'T1' },
      capabilityMatrixPaths: [capPath],
    })
    expect(prompt).toContain(join('/run', 'context', 'wiki_knowledge_BCIN-8337.md'))
    expect(prompt).toContain(capPath)
    expect(prompt).toContain(join('/run', 'context', 'sibling_plans_BCIN-8337'))
  })
  it('omits the capability-matrix line when no paths are supplied (degraded)', () => {
    const prompt = buildSpineResolverPrompt({ featureId: 'X', runDir: '/run', routing: {}, capabilityMatrixPaths: [] })
    expect(prompt).not.toContain('Capability-matrix article')
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs -t "knowledge inputs"`
Expected: FAIL — the prompt does not yet contain `wiki_knowledge_BCIN-8337.md`.

- [ ] **Step 3: Extend the prompt builder**

In `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs`, replace `buildSpineResolverPrompt` (lines 78-98) with:

```javascript
export function buildSpineResolverPrompt({ featureId, runDir, routing, capabilityMatrixPaths = [] }) {
  const r = routing || {}
  return [
    `Resolve the coverage spine for ${featureId}.`,
    '',
    'Feature-type routing (already decided by the orchestrator — do NOT re-decide it):',
    `  feature_type: ${r.feature_type ?? '(unconfirmed)'}`,
    `  legacy_reference: ${r.legacy_reference ?? 'null'}`,
    `  source: ${r.source ?? 'unknown'} (tier ${r.tier ?? 'unknown'})`,
    `  evidence: ${r.evidence ?? 'none'}`,
    ...(r.type_unconfirmed ? ['  NOTE: type_unconfirmed — this is a low-confidence default; mark low-confidence dimensions unconfirmed with a reason.'] : []),
    '',
    'Inputs (read directly):',
    `  - ${join(runDir, 'context', `jira_issue_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', `confluence_design_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', `wiki_knowledge_${featureId}.md`)} (phase-0 wiki knowledge — UNTRUSTED hints; never overrides primary evidence)`,
    ...capabilityMatrixPaths.map((p) => `  - ${p} (Capability-matrix article — its "## Capability matrix" section is SOURCE #1 for dimension/value enumeration, scoped-trusted for enumeration ONLY)`),
    `  - ${join(runDir, 'context', `sibling_plans_${featureId}`)}/ (local sibling QA plans fetched in phase 1 — read every *.md; do NOT fetch remotely)`,
    `  - ${join(getSkillRoot(), 'references', 'surface-coordinates.md')} (Surface-coordinate registry — select {token, modes, def} verbatim)`,
    `  - ${join(getSkillRoot(), 'references', 'interrogation-taxonomy.md')} (backstop axes/values)`,
    '',
    `Write coverage_spine.json (the schema is in your role definition) to: ${join(runDir, 'coverage_spine.json')}`,
  ].join('\n')
}
```

- [ ] **Step 4: Run the tests to confirm they pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs`
Expected: PASS (the whole file, including the pre-existing `buildSpineResolverPrompt` tests — confirm none of them asserted the old input list byte-for-byte; if one does, it will surface here).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs
git commit -m "feat(qa-plan-orchestrator): plumb wiki/capability/sibling inputs into spine-resolver prompt"
```

---

## Task 5: `routingHalt.mjs` — parity predicate + HALT renderer (pure)

Delivers spec acceptance criterion **15** (predicate + renderer).

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/routingHalt.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/routingHalt.test.mjs`

**Interfaces:**
- Produces:
  - `hasParitySignal(text) → boolean` — `/parity|port|replicat|developer|workstation|old[-\s]?web|legacy/i`.
  - `matchedParitySignals(text) → string[]` — deduped lower-cased matched tokens (for the REASON line).
  - `shouldHaltRouting(routing, text) → boolean` — true when routing is `type_unconfirmed` OR tier `T3`, AND `hasParitySignal(text)`.
  - `renderRoutingHalt({ featureId, evidence }) → string` — the `HALT_ROUTING_UNCONFIRMED` block, mirroring `uxPreflightHalt.mjs`.

- [ ] **Step 1: Write the failing tests**

Create `skills/qa-plan-orchestrator/scripts/test/routingHalt.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { hasParitySignal, matchedParitySignals, shouldHaltRouting, renderRoutingHalt } from '../lib/routingHalt.mjs'

describe('hasParitySignal (pure, case-insensitive)', () => {
  it('detects each parity keyword', () => {
    for (const t of ['parity of X', 'a port', 'replicated', 'Developer editor', 'Workstation', 'old web', 'old-web', 'legacy path']) {
      expect(hasParitySignal(t)).toBe(true)
    }
  })
  it('is false for non-parity text', () => {
    expect(hasParitySignal('a brand new sortable list feature')).toBe(false)
    expect(hasParitySignal('')).toBe(false)
  })
})

describe('matchedParitySignals', () => {
  it('returns deduped lower-cased matches', () => {
    expect(matchedParitySignals('Developer parity, Developer port').sort()).toEqual(['developer', 'parity', 'port'])
  })
})

describe('shouldHaltRouting', () => {
  it('halts on type_unconfirmed T3 with parity signals', () => {
    expect(shouldHaltRouting({ tier: 'T3', type_unconfirmed: true }, 'this is parity of Developer')).toBe(true)
  })
  it('does not halt when routing is confirmed (T0/T1)', () => {
    expect(shouldHaltRouting({ tier: 'T1', type_unconfirmed: false }, 'parity of Developer')).toBe(false)
  })
  it('does not halt a T3 with no parity signals', () => {
    expect(shouldHaltRouting({ tier: 'T3', type_unconfirmed: true }, 'a new sortable list')).toBe(false)
  })
})

describe('renderRoutingHalt', () => {
  it('renders the HALT_ROUTING_UNCONFIRMED block with PHASE/FEATURE/REASON/NEXT_ACTION', () => {
    const out = renderRoutingHalt({ featureId: 'BCIN-8337', evidence: 'parity, developer' })
    const lines = out.split('\n')
    expect(lines[0]).toBe('HALT_ROUTING_UNCONFIRMED')
    expect(out).toContain('PHASE: phase2_5')
    expect(out).toContain('FEATURE: BCIN-8337')
    expect(out).toContain('REASON:')
    expect(out).toContain('parity, developer')
    expect(out).toContain('NEXT_ACTION:')
    expect(out).toContain('--feature-type')
    expect(out).toContain('parity-map.json')
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/routingHalt.test.mjs`
Expected: FAIL — cannot import `../lib/routingHalt.mjs` (module not found).

- [ ] **Step 3: Implement `routingHalt.mjs`**

Create `skills/qa-plan-orchestrator/scripts/lib/routingHalt.mjs`:

```javascript
// Pure: G4 routing-unconfirmed gate — parity-signal predicate + the
// HALT_ROUTING_UNCONFIRMED renderer (mirrors uxPreflightHalt.mjs). Fired by
// runPhase2_5 BEFORE the resolver dispatch; exit code 5 (distinct from 3/4).
// CONTEXT.md "Routing-unconfirmed halt".

const PARITY_SIGNAL_RE = /parity|port|replicat|developer|workstation|old[-\s]?web|legacy/i

export function hasParitySignal(text) {
  return PARITY_SIGNAL_RE.test(String(text || ''))
}

export function matchedParitySignals(text) {
  const matches = String(text || '').match(new RegExp(PARITY_SIGNAL_RE, 'gi')) || []
  return [...new Set(matches.map((s) => s.toLowerCase().replace(/\s+/g, ' ')))]
}

// A T3 / type_unconfirmed routing WITH parity signals in the evidence must halt
// rather than silently mis-route a parity-port feature as an enhancement (G4).
export function shouldHaltRouting(routing, text) {
  const unconfirmed = Boolean(routing && (routing.type_unconfirmed || routing.tier === 'T3'))
  return unconfirmed && hasParitySignal(text)
}

export function renderRoutingHalt({ featureId, evidence }) {
  return [
    'HALT_ROUTING_UNCONFIRMED',
    'PHASE: phase2_5',
    `FEATURE: ${featureId}`,
    `REASON: routing is an unconfirmed T3 guess but parity signals (${evidence}) appear in the`,
    '  feature evidence — a parity-port feature must be routed with a real legacy_reference before',
    '  the coverage spine is resolved, or the legacy capability matrix is never consulted.',
    'NEXT_ACTION: re-run with --feature-type "parity of <surface>" (or export FQPO_FEATURE_TYPE),',
    '  then re-run with --resume. The answer is persisted to references/parity-map.json at finalize,',
    '  so this feature is asked at most once ever.',
  ].join('\n')
}
```

- [ ] **Step 4: Run the tests to confirm they pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/routingHalt.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/routingHalt.mjs skills/qa-plan-orchestrator/scripts/test/routingHalt.test.mjs
git commit -m "feat(qa-plan-orchestrator): routingHalt pure predicate + HALT_ROUTING_UNCONFIRMED renderer (G4)"
```

---

## Task 6: Parity-evidence text reader (thin I/O edge)

Supports the halt wiring (Task 7); implements the OQ-E evidence scope (keyword signal + jira_issue + confluence_design).

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs` (add one exported I/O helper)
- Test: `skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs` (add a describe block)

**Interfaces:**
- Produces: `readParityEvidenceText(featureId, runDir, keywordSignal) → Promise<string>` — concatenates the keyword-signal tokens with the (optional) `context/jira_issue_<id>.md` and `context/confluence_design_<id>.md` contents; missing files contribute `''` (degrades, never throws).

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs` (add `readParityEvidenceText,` to the import list):

```javascript
describe('readParityEvidenceText (I/O edge, OQ-E scope)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ev-')); mkdirSync(join(dir, 'context'), { recursive: true }) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('concatenates keyword tokens + jira_issue + confluence_design text', async () => {
    writeFileSync(join(dir, 'context', 'jira_issue_BCIN-8337.md'), 'web parity of Developer sorting')
    writeFileSync(join(dir, 'context', 'confluence_design_BCIN-8337.md'), 'old Web excluded this release')
    const text = await readParityEvidenceText('BCIN-8337', dir, { feature_type: 'parity-port', tokens: ['parity'] })
    expect(text).toContain('parity')
    expect(text).toContain('Developer')
    expect(text).toContain('old Web')
  })
  it('degrades to the keyword tokens alone when the files are absent', async () => {
    const text = await readParityEvidenceText('BCIN-8337', dir, { feature_type: 'enhancement', tokens: ['enhance'] })
    expect(text).toContain('enhance')
  })
  it('returns a string even when keywordSignal is null and no files exist', async () => {
    const text = await readParityEvidenceText('X', dir, null)
    expect(typeof text).toBe('string')
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs -t "readParityEvidenceText"`
Expected: FAIL — `readParityEvidenceText is not a function`.

- [ ] **Step 3: Implement the reader**

In `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs`, add after `readRoutingEvidence` (after line 73). It reuses the existing private `readOptional`:

```javascript
// I/O edge: assemble the parity-signal evidence text for the G4 routing gate
// (OQ-E): keyword-signal tokens + jira_issue + confluence_design, degrading each
// missing file to ''. Never throws.
export async function readParityEvidenceText(featureId, runDir, keywordSignal) {
  const jira = await readOptional(join(runDir, 'context', `jira_issue_${featureId}.md`))
  const design = await readOptional(join(runDir, 'context', `confluence_design_${featureId}.md`))
  const kw = keywordSignal
    ? `${keywordSignal.feature_type || ''} ${(keywordSignal.tokens || []).join(' ')}`
    : ''
  return [kw, jira || '', design || ''].join('\n')
}
```

- [ ] **Step 4: Run the tests to confirm they pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs -t "readParityEvidenceText"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs
git commit -m "feat(qa-plan-orchestrator): readParityEvidenceText I/O edge for the G4 routing gate"
```

---

## Task 7: Wire the sanitizer, capability paths, and routing halt into `runPhase2_5`

Delivers spec acceptance criteria **12** (sanitizer layered before `validateSpineShape`), **15/16/17** (halt fires before dispatch; resumed answer flows through the existing phase-7 persist).

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/runPhase2_5.routingHalt.test.mjs` (new — subprocess smoke)

**Interfaces:**
- Consumes: `applySpineValueSanitizer`, `resolveCapabilityMatrixPaths`, `readParityEvidenceText`, `buildSpineResolverPrompt` (Tasks 2/3/4/6); `shouldHaltRouting`, `renderRoutingHalt`, `matchedParitySignals` (Task 5).

- [ ] **Step 1: Write the failing subprocess smoke test**

Create `skills/qa-plan-orchestrator/scripts/test/runPhase2_5.routingHalt.test.mjs`. It drives the real CLI entry so the `process.exit(5)` main path is covered (per the repo rule: never mock the module under test; use a subprocess smoke for the exit path).

```javascript
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(TEST_DIR, '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')

function seedRun(dir, featureId, task) {
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId, current_phase: 'phase_2_artifact_index', ...task }))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({}))
}

describe('runPhase2_5 HALT_ROUTING_UNCONFIRMED wiring (criteria 15/17)', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  it('exits 5 and prints the halt block for a T3 parity-looking feature with no map entry', () => {
    dir = mkdtempSync(join(tmpdir(), 'p25-'))
    const featureId = 'BCIN-9999'
    seedRun(dir, featureId, { feature_summary: 'Advanced feature', jira_labels: [] })
    writeFileSync(join(dir, 'context', `jira_issue_${featureId}.md`), 'This is web parity of the Developer Report Editor sorting.')
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase2_5', featureId, dir], {
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'stub', FQPO_CANONICAL_SKILL_ROOT: '' },
    })
    expect(res.stdout + res.stderr).toContain('HALT_ROUTING_UNCONFIRMED')
    expect(res.status).toBe(5)
  })

  it('does NOT halt when --feature-type resolves T0 (FQPO_FEATURE_TYPE set)', () => {
    dir = mkdtempSync(join(tmpdir(), 'p25b-'))
    const featureId = 'BCIN-9999'
    seedRun(dir, featureId, { feature_summary: 'Advanced feature', jira_labels: [] })
    writeFileSync(join(dir, 'context', `jira_issue_${featureId}.md`), 'This is web parity of the Developer Report Editor sorting.')
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase2_5', featureId, dir], {
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'stub', FQPO_FEATURE_TYPE: 'parity of Developer' },
    })
    expect(res.stdout + res.stderr).not.toContain('HALT_ROUTING_UNCONFIRMED')
    expect(res.status).not.toBe(5)
  })
})
```

Note: this exercises the halt branch (T0 case dispatches the resolver under the stub bridge, which is a non-AI fallback acceptable for tests per CLAUDE.md's test guidance). If the stub bridge path is unavailable in this repo build, substitute `SPAWN_BRIDGE=<path-to-a-materialize-stub>` per the repo's `TEST_SPAWN_OUTPUT_MODE=materialize` convention; the assertion that matters is `status === 5` on the halt case.

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase2_5.routingHalt.test.mjs -t "exits 5"`
Expected: FAIL — no halt fires yet; exit status is not 5.

- [ ] **Step 3: Wire the halt, sanitizer, and capability paths into `runPhase2_5`**

In `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs`:

(a) Extend the import from `./spineResolverInputs.mjs` (line 15):

```javascript
import {
  buildSpineResolverPrompt,
  readRoutingEvidence,
  resolveCapabilityMatrixPaths,
  applySpineValueSanitizer,
  readParityEvidenceText,
} from './spineResolverInputs.mjs'
```

(b) Add a new import after line 15:

```javascript
import { shouldHaltRouting, renderRoutingHalt, matchedParitySignals } from './routingHalt.mjs'
```

(c) After `const routing = classifyFeatureType(evidence)` (line 30), insert the halt gate BEFORE the spine path/dispatch:

```javascript
  const paritySignalText = await readParityEvidenceText(featureId, runDir, evidence.keywordSignal)
  if (shouldHaltRouting(routing, paritySignalText)) {
    console.log(renderRoutingHalt({ featureId, evidence: matchedParitySignals(paritySignalText).join(', ') }))
    process.exit(5)
  }
```

(d) Change the resolver dispatch to pass capability paths. Replace the `if (!spine) { … }` block (lines 34-40) with:

```javascript
  if (!spine) {
    const capabilityMatrixPaths = await resolveCapabilityMatrixPaths(evidence.parityMapEntry, env)
    const prompt = buildSpineResolverPrompt({ featureId, runDir, routing, capabilityMatrixPaths })
    await runSingleAgent(`spine-${featureId}`, prompt, spinePath, { phaseId: 'phase2_5', agentName: 'qa-spine-resolver' })
    // Under SPAWN_BRIDGE=orchestrator this throws OrchestratorSpawnSignal (relayed
    // by runPhaseCli as SPAWN_MANIFEST); control returns here only after --resume.
    spine = await loadExistingSpineOrThrow(spinePath, featureId)
  }
```

(e) Apply the sanitizer upstream of `validateSpineShape`. Replace lines 42-48 with:

```javascript
  const sanitizedSpine = applySpineValueSanitizer(spine)
  const validation = validateSpineShape(sanitizedSpine)
  if (!validation.ok) {
    throw new Error(`PHASE_2_5_INVALID_SPINE: ${validation.errors.join('; ')}\nExpected at ${spinePath}; feature ${featureId}; re-run with --resume after the resolver produces a corrected file.`)
  }

  const merged = mergeOperatorOverrides({ ...sanitizedSpine, ...routing }, sanitizedSpine.operator_overrides || { added: [], excluded: [] })
  await writeJsonAtomic(spinePath, merged)
```

- [ ] **Step 4: Run the test to confirm it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase2_5.routingHalt.test.mjs`
Expected: PASS (halt case exits 5; T0 case does not halt).

Then run the existing phase-2.5 unit + smoke tests to confirm no regression:

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs skills/qa-plan-orchestrator/scripts/test/runPhase2_5.routingHalt.test.mjs
git commit -m "feat(qa-plan-orchestrator): wire G4 halt + sanitizer + capability paths into phase 2.5"
```

---

## Task 8: Layer the sanitizer into the `--refine` spine leg

Completes spec acceptance criterion **12** (grill Q4: "and in the refine spine leg").

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/refine.mjs:512-515`
- Test: covered by the existing `refine.spineResolve.test.mjs` re-run (no new test needed — the sanitizer is a pass-through for already-clean spines; the unit proof lives in Task 2).

**Interfaces:**
- Consumes: `applySpineValueSanitizer` (Task 2).

- [ ] **Step 1: Add the import**

In `skills/qa-plan-orchestrator/scripts/lib/refine.mjs`, extend the existing import from `./runPhase2_5.mjs` (line 17) to ALSO pull the sanitizer from its source module. Add a new import line after line 17:

```javascript
import { applySpineValueSanitizer } from './spineResolverInputs.mjs'
```

- [ ] **Step 2: Apply the sanitizer before validate/merge**

Replace lines 512-515 of `skills/qa-plan-orchestrator/scripts/lib/refine.mjs`:

```javascript
  if (!resolved) return { refreshed: false, status: 'stale' }
  const sanitized = applySpineValueSanitizer(resolved)
  if (!validateSpineShape(sanitized).ok) return { refreshed: false, status: 'stale' }

  const merged = mergeOperatorOverrides(sanitized, staleSpine.operator_overrides || { added: [], excluded: [] })
  await writeJson(spinePath, merged)
```

- [ ] **Step 3: Run the refine spine tests to confirm no regression**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.spineResolve.test.mjs skills/qa-plan-orchestrator/scripts/test/refine.spineMalformed.test.mjs`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/refine.mjs
git commit -m "feat(qa-plan-orchestrator): sanitize spine values in the --refine re-resolution leg"
```

---

## Task 9: `siblingPlanFetch.mjs` — pure selection + confluence I/O edge

Delivers spec acceptance criteria **13/14** (pure selection; local fetch + `_fetch.json` manifest).

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/siblingPlanFetch.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/siblingPlanFetch.test.mjs`

**Interfaces:**
- Produces:
  - `selectSiblingPlans(children, { matchTerms, cap = 5 }) → Array<{id,title,lastModified}>` — pure: keep children whose `title` contains any `matchTerms` token (case-insensitive), sort by `lastModified` descending, take first `cap`.
  - `fetchSiblingPlans({ featureId, runDir, matchTerms, indexPageId = '4895441192', cap = 5, deps }) → Promise<manifest>` — I/O edge: `mkdir` the out dir, list children (`deps.listChildren`), select, export each (`deps.exportPage`), write `context/sibling_plans_<KEY>/_fetch.json`. Records `{ outcome: 'used'|'empty'|'unreachable', count, filter, reason?, pages? }`. Never throws.
  - Default `deps` shells the real `confluence` CLI.

- [ ] **Step 1: Write the failing tests**

Create `skills/qa-plan-orchestrator/scripts/test/siblingPlanFetch.test.mjs`:

```javascript
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { selectSiblingPlans, fetchSiblingPlans } from '../lib/siblingPlanFetch.mjs'

describe('selectSiblingPlans (pure — D5: filter, cap 5, newest first)', () => {
  const children = [
    { id: '1', title: 'Advanced Sort report editor', lastModified: '2026-01-01' },
    { id: '2', title: 'Report view filter editor', lastModified: '2026-05-01' },
    { id: '3', title: 'Dashboard mosaic selection', lastModified: '2026-03-01' },
    { id: '4', title: 'Report editor tree browse', lastModified: '2026-06-01' },
  ]
  it('keeps titles matching any term, newest first', () => {
    const out = selectSiblingPlans(children, { matchTerms: ['report'] })
    expect(out.map((c) => c.id)).toEqual(['4', '2', '1'])
  })
  it('caps at 5 (and honors an explicit smaller cap)', () => {
    const out = selectSiblingPlans(children, { matchTerms: ['report'], cap: 2 })
    expect(out.map((c) => c.id)).toEqual(['4', '2'])
  })
  it('returns [] when no title matches', () => {
    expect(selectSiblingPlans(children, { matchTerms: ['nonexistent'] })).toEqual([])
  })
  it('returns [] for empty matchTerms (nothing to match against)', () => {
    expect(selectSiblingPlans(children, { matchTerms: [] })).toEqual([])
  })
})

describe('fetchSiblingPlans (I/O edge — manifest always written, never throws)', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  it('records outcome "used" with a per-page export + manifest', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const deps = {
      listChildren: async () => [{ id: '4', title: 'Report editor tree browse', lastModified: '2026-06-01' }],
      exportPage: async (id, outPath) => { const { writeFileSync } = await import('node:fs'); writeFileSync(outPath, `plan ${id}`) },
    }
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    const outDir = join(dir, 'context', 'sibling_plans_BCIN-8337')
    expect(manifest.outcome).toBe('used')
    expect(manifest.count).toBe(1)
    expect(existsSync(join(outDir, '4.md'))).toBe(true)
    expect(JSON.parse(readFileSync(join(outDir, '_fetch.json'), 'utf8')).outcome).toBe('used')
  })

  it('records outcome "empty" when selection is empty', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const deps = { listChildren: async () => [{ id: '9', title: 'unrelated', lastModified: '2026-01-01' }], exportPage: async () => {} }
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(manifest.outcome).toBe('empty')
    expect(existsSync(join(dir, 'context', 'sibling_plans_BCIN-8337', '_fetch.json'))).toBe(true)
  })

  it('records outcome "unreachable" + reason when listChildren throws (never propagates)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const deps = { listChildren: async () => { throw new Error('confluence 503') }, exportPage: async () => {} }
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(manifest.outcome).toBe('unreachable')
    expect(manifest.reason).toContain('503')
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/siblingPlanFetch.test.mjs`
Expected: FAIL — cannot import `../lib/siblingPlanFetch.mjs`.

- [ ] **Step 3: Implement `siblingPlanFetch.mjs`**

Create `skills/qa-plan-orchestrator/scripts/lib/siblingPlanFetch.mjs`:

```javascript
// Sibling-plan lane (D5, spec §13-14): phase-1 LOCAL fetch of sibling QA plans from
// the 0_Feature Confluence index. Pure selection separated from the confluence I/O
// edge; the fetch outcome is ALWAYS recorded in context/sibling_plans_<KEY>/_fetch.json
// (even empty/unreachable), so item 002's source_accounting has data to validate.
// CONTEXT.md "Sibling-plan lane".
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

// Pure: keep children whose title contains any matchTerms token (case-insensitive),
// newest-first by lastModified, capped. Empty matchTerms -> [] (nothing to match).
export function selectSiblingPlans(children, { matchTerms = [], cap = 5 } = {}) {
  const terms = matchTerms.filter(Boolean).map((t) => t.toLowerCase())
  if (terms.length === 0) return []
  return [...(Array.isArray(children) ? children : [])]
    .filter((c) => terms.some((t) => String(c?.title || '').toLowerCase().includes(t)))
    .sort((a, b) => String(b?.lastModified || '').localeCompare(String(a?.lastModified || '')))
    .slice(0, cap)
}

async function writeManifest(outDir, manifest) {
  await writeFile(join(outDir, '_fetch.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  return manifest
}

// Default I/O deps — shell the real `confluence` CLI. Injected in tests.
const defaultDeps = {
  listChildren: async (indexPageId) => {
    const res = spawnSync('confluence', ['children', String(indexPageId), '--json'], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(res.stderr || `confluence children exited ${res.status}`)
    const parsed = JSON.parse(res.stdout || '[]')
    return Array.isArray(parsed) ? parsed : (parsed.results || parsed.children || [])
  },
  exportPage: async (id, outPath) => {
    const res = spawnSync('confluence', ['export', String(id), '--output', outPath], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(res.stderr || `confluence export exited ${res.status}`)
  },
}

// I/O edge: fetch + select + export + record. Never throws — every failure lands in
// the manifest so the outcome is observable (criterion 19).
export async function fetchSiblingPlans({ featureId, runDir, matchTerms = [], indexPageId = '4895441192', cap = 5, deps = defaultDeps }) {
  const outDir = join(runDir, 'context', `sibling_plans_${featureId}`)
  await mkdir(outDir, { recursive: true })
  let children
  try {
    children = await deps.listChildren(indexPageId)
  } catch (err) {
    return writeManifest(outDir, { outcome: 'unreachable', reason: String(err?.message || err), filter: matchTerms, count: 0 })
  }
  const selected = selectSiblingPlans(children, { matchTerms, cap })
  if (selected.length === 0) {
    return writeManifest(outDir, { outcome: 'empty', filter: matchTerms, count: 0 })
  }
  const pages = []
  for (const plan of selected) {
    try {
      await deps.exportPage(plan.id, join(outDir, `${plan.id}.md`))
      pages.push(plan.id)
    } catch (err) {
      console.warn(`[phase1] sibling export failed for ${plan.id}: ${err?.message || err}`)
    }
  }
  return writeManifest(outDir, { outcome: pages.length ? 'used' : 'unreachable', filter: matchTerms, count: pages.length, pages, reason: pages.length ? undefined : 'all exports failed' })
}
```

- [ ] **Step 4: Run the tests to confirm they pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/siblingPlanFetch.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/siblingPlanFetch.mjs skills/qa-plan-orchestrator/scripts/test/siblingPlanFetch.test.mjs
git commit -m "feat(qa-plan-orchestrator): siblingPlanFetch pure selection + confluence I/O edge (D5)"
```

---

## Task 10: Wire the sibling fetch into phase 1

Delivers spec acceptance criterion **13** (live phase 1 writes `context/sibling_plans_BCIN-8337/`).

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (import + call inside `spawnPhase1Agents`, ~line 950-994)
- Test: `skills/qa-plan-orchestrator/scripts/test/runPhase.siblingFetch.test.mjs` (new — pure matchTerms derivation)

**Interfaces:**
- Consumes: `fetchSiblingPlans` (Task 9).
- Produces: `deriveSiblingMatchTerms(task) → string[]` — pure: lower-cased tokens from `task.jira_labels` + words (≥4 chars) from `task.feature_summary`.

- [ ] **Step 1: Write the failing test for the pure matchTerms derivation**

Create `skills/qa-plan-orchestrator/scripts/test/runPhase.siblingFetch.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { deriveSiblingMatchTerms } from '../lib/runPhase.mjs'

describe('deriveSiblingMatchTerms (pure, phase-1 sibling lane)', () => {
  it('combines jira_labels with feature_summary words >= 4 chars, lower-cased and deduped', () => {
    const out = deriveSiblingMatchTerms({ feature_summary: 'Advanced Sort Editor', jira_labels: ['Report', 'Report'] })
    expect(out).toContain('report')
    expect(out).toContain('advanced')
    expect(out).toContain('editor')
    expect(out).not.toContain('sort') // "Sort" is 4 chars -> included; keep assertion realistic below
  })
  it('drops short words and returns [] for empty input', () => {
    expect(deriveSiblingMatchTerms({})).toEqual([])
    expect(deriveSiblingMatchTerms({ feature_summary: 'a to of', jira_labels: [] })).toEqual([])
  })
})
```

Note: adjust the `not.toContain('sort')` line to `expect(out).toContain('sort')` — "Sort" is 4 chars so it IS included; the failing-test author should encode the true expected set: `['report', 'advanced', 'sort', 'editor']`. Use this corrected assertion in the first `it`:

```javascript
    expect(out.sort()).toEqual(['advanced', 'editor', 'report', 'sort'])
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase.siblingFetch.test.mjs`
Expected: FAIL — `deriveSiblingMatchTerms is not a function`.

- [ ] **Step 3: Implement `deriveSiblingMatchTerms` and wire the fetch**

In `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`:

(a) Add the import near the other `./` imports (after line 87's spawnAgents import):

```javascript
import { fetchSiblingPlans } from './siblingPlanFetch.mjs'
```

(b) Add the pure helper (place it just above `spawnPhase1Agents`, before line 950):

```javascript
// Pure: derive sibling-plan match terms (component/surface family, D5) from the
// task — jira_labels + feature_summary words >= 4 chars, lower-cased, deduped.
export function deriveSiblingMatchTerms(task = {}) {
  const labels = (Array.isArray(task.jira_labels) ? task.jira_labels : []).map((l) => String(l).toLowerCase())
  const words = String(task.feature_summary || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4)
  return [...new Set([...labels, ...words])]
}
```

(c) Inside `spawnPhase1Agents`, after `await rewritePhase1JiraRelatedIssuesArtifact(featureId, runDir)` (line 977) and before the missing-artifacts warning loop, add the best-effort local sibling fetch (degrades, never blocks phase 1):

```javascript
  // Sibling-plan lane (D5) — LOCAL fetch of sibling QA plans into
  // context/sibling_plans_<KEY>/. Best-effort: any failure lands in the fetch
  // manifest (outcome: unreachable) rather than failing phase 1. Skipped in eval.
  if (!process.env.EVAL_FIXTURES_DIR) {
    try {
      const manifest = await fetchSiblingPlans({
        featureId,
        runDir,
        matchTerms: deriveSiblingMatchTerms(freshState.task),
      })
      console.log(`PHASE_1_SIBLING_PLANS: ${manifest.outcome} (count ${manifest.count})`)
    } catch (err) {
      console.warn(`[phase1] sibling-plan fetch skipped: ${err?.message || err}`)
    }
  }
```

- [ ] **Step 4: Run the test + the phase-1 regression tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase.siblingFetch.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidatePhase5Accept.test.mjs skills/qa-plan-orchestrator/scripts/test/run.noXfAudit.test.mjs`
Expected: PASS. (The `deps` default only shells `confluence` when `fetchSiblingPlans` actually runs; under the orchestrator bridge `spawnPhase1Agents` throws `OrchestratorSpawnSignal` at `runSourceFamilyAgents` before reaching this code, and eval mode returns earlier — so existing phase-1 tests never trigger a real `confluence` call.)

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.siblingFetch.test.mjs
git commit -m "feat(qa-plan-orchestrator): wire local sibling-plan fetch into phase 1 (D5)"
```

---

## Task 11: Author the `capability-matrix-advanced-sort` article (legacy sources only)

Delivers spec acceptance criteria **1/2/3/4**. **This task has a hard research procedure and a hard prohibition — read both before writing a single line.**

**Files:**
- Create: `knowledge/domain/capability-matrix-advanced-sort.md`
- Test: `skills/qa-plan-orchestrator/scripts/test/capabilityMatrixArticle.test.mjs` (new — structural + provenance + NUL guard)

### HARD RULES (benchmark integrity)

- **NEVER** open, read, grep, or reference `goldens/BCIN-8337.xmind`, any file under any `goldens/` directory, or any `qa_plan_final.md`, at any point during authoring. The article's provenance must be legacy-source-only.
- Every dimension value must carry a legacy-source citation: a `KB236004`/`KB8453`/`KB220151` URL, a `www2.strategy.com/producthelp/*.htm` URL, or a Developer-docs URL, each with a `verified:` date.
- Any value you cannot cite from a legacy source goes in the `unconfirmed` block — NOT emitted as a confirmed value (G5).

### Legacy-source research procedure (run BEFORE writing the article)

- [ ] **Step 1: Verify and export `TAVILY_API_KEY` (Q3)**

```bash
grep -q '^TAVILY_API_KEY=' .env && echo "present" || echo "MISSING — stop and ask the operator"
export TAVILY_API_KEY="$(grep '^TAVILY_API_KEY=' .env | cut -d= -f2-)"
```
Expected: `present`, and `echo "${TAVILY_API_KEY:+set}"` prints `set`.

- [ ] **Step 2: Run the tavily queries for each KB and capture URLs**

Run each query and read the returned URLs/snippets (these establish the legacy citations):

```bash
node skills/tavily-search/scripts/search.mjs "MicroStrategy KB236004 advanced sort metric data types supported" -n 8
node skills/tavily-search/scripts/search.mjs "MicroStrategy KB8453 sorting report grid metric attribute object types" -n 8
node skills/tavily-search/scripts/search.mjs "MicroStrategy KB220151 advanced sort hierarchical subtotal position" -n 8
node skills/tavily-search/scripts/search.mjs "MicroStrategy Developer Report Editor Data Sorting dialog Columns tab criteria order total position" -n 8
```

Record the working KB URLs. `community.strategy.com` results are a SPA — do NOT `curl` them (you get chrome only); rely on the tavily snippet + the KB number for citation.

- [ ] **Step 3: Fetch the plain-HTTP producthelp pages that back each dimension**

`www2.strategy.com/producthelp/*.htm` is plain-HTTP fetchable. Fetch the Advanced Sort / sorting help pages and read the enumerations (data types, object types, sort options):

```bash
curl -fsS "https://www2.strategy.com/producthelp/Current/WebUser/WebHelp/Lang_1033/Content/sorting_data.htm" | sed 's/<[^>]*>//g' | tr -s ' \n' ' \n' | head -120
curl -fsS "https://www2.strategy.com/producthelp/Current/WebUser/WebHelp/Lang_1033/Content/advanced_sorting.htm" | sed 's/<[^>]*>//g' | tr -s ' \n' ' \n' | head -120
```

If a specific `.htm` path 404s, list candidates by searching the producthelp index via tavily (`node skills/tavily-search/scripts/search.mjs "site:www2.strategy.com producthelp advanced sorting" -n 8`) and fetch the working URL. Record each working URL + today's date (`date +%Y-%m-%d`) as the `verified:` value.

- [ ] **Step 4: Write the failing structural test FIRST**

Create `skills/qa-plan-orchestrator/scripts/test/capabilityMatrixArticle.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const ARTICLE = resolve(REPO_ROOT, 'knowledge', 'domain', 'capability-matrix-advanced-sort.md')

describe('capability-matrix-advanced-sort article (criteria 1-4)', () => {
  const raw = readFileSync(ARTICLE, 'utf8')

  it('has valid domain frontmatter with the capability-matrix tag and draft status', () => {
    const fm = raw.split('---')[1]
    expect(fm).toMatch(/type:\s*domain/)
    expect(fm).toMatch(/tags:.*capability-matrix/)
    expect(fm).toMatch(/status:\s*draft/)
    expect(fm).toMatch(/created_at:/)
    expect(fm).toMatch(/updated_at:/)
  })

  it('has a machine-liftable "## Capability matrix" fenced block enumerating the required dimensions', () => {
    const section = raw.split('## Capability matrix')[1] || ''
    const fenced = (section.match(/```[\s\S]*?```/) || [''])[0]
    expect(fenced).toContain('id: metric-data-type')
    for (const v of ['Integer', 'Long', 'Float', 'Double', 'Big Decimal', 'Date', 'DateTime', 'Time', 'Text', 'HTML']) {
      expect(fenced).toContain(v)
    }
    expect(fenced).toMatch(/axes:\s*rows\|columns/)
    expect(fenced).toContain('id: grid-metric-position')
    expect(fenced).toContain('id: object-type')
    for (const v of ['derived metric', 'metric (OP)', 'derived attribute', 'custom group', 'multi-form attribute', 'consolidation']) {
      expect(fenced).toContain(v)
    }
    expect(fenced).toContain('id: hierarchical-variant')
    expect(fenced).toContain('id: xfunc-mode')
    expect(fenced).toContain('id: platform-leg')
    expect(fenced).toMatch(/source:/)
  })

  it('every stanza value is "|"-separated with NO ";" anywhere in the fenced block', () => {
    const section = raw.split('## Capability matrix')[1] || ''
    const fenced = (section.match(/```[\s\S]*?```/) || [''])[0]
    expect(fenced.includes(';')).toBe(false)
  })

  it('cites legacy sources and references NO golden fixture (criterion 3)', () => {
    expect(raw).toMatch(/KB236004|KB8453|KB220151|www2\.strategy\.com\/producthelp/)
    expect(raw).toMatch(/verified:/)
    expect(raw).not.toMatch(/goldens\//)
    expect(raw).not.toMatch(/BCIN-8337\.xmind/)
    expect(raw).not.toMatch(/qa_plan_final\.md/)
  })

  it('has no NUL bytes (criterion 4)', () => {
    expect(raw.includes('')).toBe(false)
  })
})
```

- [ ] **Step 5: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/capabilityMatrixArticle.test.mjs`
Expected: FAIL — the article file does not exist yet (ENOENT on read).

- [ ] **Step 6: Author the article**

Create `knowledge/domain/capability-matrix-advanced-sort.md`. Use the structure below. Fill each `source:` with a REAL legacy URL captured in Steps 2-3 and set `verified:` to today's `date +%Y-%m-%d`. The `id`/`values`/`axes` fields below are product facts (cross-checked against `skills/qa-plan-orchestrator/references/interrogation-taxonomy.md`, a legacy backstop reference — NOT a golden). If research cannot cite a specific value, MOVE that value from its stanza into the `unconfirmed` block.

```markdown
---
title: Capability Matrix — Advanced Sort (metric sort on the column axis)
type: domain
tags: [capability-matrix, advanced-sort, report, sorting, parity, metric-editor]
source: legacy-capability-research/advanced-sort
source_files: []
created_at: 2026-07-13T00:00:00.000Z
updated_at: 2026-07-13T00:00:00.000Z
status: draft
---

Legacy capability matrix for the Advanced Sort behavior (sorting report rows by a metric,
including a metric on the column axis) as exposed by the Developer / Workstation Report Editor
> Data > Sorting dialog and the classic Web sorting UI. Authored ONLY from legacy sources
(Strategy KB, `www2.strategy.com/producthelp`, Developer docs); never from any golden fixture.
Its `## Capability matrix` section is machine-liftable by the phase-2.5 spine resolver and is
scoped-trusted for dimension/value ENUMERATION only.

## Capability matrix

​```
id: metric-data-type
values: Integer | Long | Float | Double | Big Decimal | Date | DateTime | Time | Text | HTML
axes: rows | columns
source: KB236004 <URL> verified: <YYYY-MM-DD>

id: grid-metric-position
values: top | middle | bottom
axes: rows | columns
source: KB220151 <URL> verified: <YYYY-MM-DD>

id: grid-attribute-count
values: 1 | 2 | 3
axes: -
source: KB8453 <URL> verified: <YYYY-MM-DD>

id: grid-metric-count
values: 1 | 2
axes: -
source: KB8453 <URL> verified: <YYYY-MM-DD>

id: object-type
values: derived metric | metric (OP) | derived attribute | custom group | multi-form attribute | consolidation
axes: -
source: KB8453 <URL> verified: <YYYY-MM-DD>

id: hierarchical-variant
values: flat | cross-tab | hierarchical-nested | subtotaled | with-page-by
axes: -
source: KB220151 <URL> verified: <YYYY-MM-DD>

id: xfunc-mode
values: <enumerate the sort-function modes confirmed in KB236004 / producthelp; move any uncited value to unconfirmed>
axes: -
source: KB236004 <URL> verified: <YYYY-MM-DD>

id: platform-leg
values: Library-Report | BI-Web-Report | Workstation | Developer | old-Web
axes: -
source: www2.strategy.com/producthelp <URL> verified: <YYYY-MM-DD>
​```

## Unconfirmed

- id: <dimension-id>:<value>
  reason: no citable legacy source located during 2026-07-13 research

## Sources

- KB236004 — Advanced Sort / metric data types — <URL> (verified <YYYY-MM-DD>)
- KB8453 — Sorting object types on report grids — <URL> (verified <YYYY-MM-DD>)
- KB220151 — Hierarchical sort + total position — <URL> (verified <YYYY-MM-DD>)
- www2.strategy.com/producthelp — Advanced sorting help — <URL> (verified <YYYY-MM-DD>)

## Related

- [[advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337]]
```

Important authoring notes:
- Remove the zero-width `​` characters shown before the triple backticks above — they are only here to keep this plan's own fences from closing early. The article's `## Capability matrix` block must be a normal ```` ``` ```` fenced block.
- The `xfunc-mode` `values:` line MUST be replaced with actual researched values or its stanza's values moved to `unconfirmed`; do not ship the literal instruction text.
- Verify NO `;` anywhere in the fenced block (values are `|`-separated).

- [ ] **Step 7: Run the NUL-byte guard and the structural test**

```bash
tr -cd '\000' < knowledge/domain/capability-matrix-advanced-sort.md | wc -c
```
Expected: `0`.

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/capabilityMatrixArticle.test.mjs`
Expected: PASS (all five assertions).

- [ ] **Step 8: Confirm no golden fixture was read during authoring**

This is a self-check, not a command — confirm your tool history for this task contains zero reads of `goldens/`, `BCIN-8337.xmind`, or any `qa_plan_final.md`. If it does, the article's provenance is tainted; discard and re-author from the KB/producthelp research only.

- [ ] **Step 9: Commit**

```bash
git add knowledge/domain/capability-matrix-advanced-sort.md skills/qa-plan-orchestrator/scripts/test/capabilityMatrixArticle.test.mjs
git commit -m "feat(knowledge): author capability-matrix-advanced-sort article from legacy sources"
```

---

## Task 12: Point `parity-map.json` at BCIN-8337

Delivers spec acceptance criterion **6**.

**Files:**
- Modify: `skills/qa-plan-orchestrator/references/parity-map.json`
- Test: `skills/qa-plan-orchestrator/scripts/test/parityMapBcin8337.test.mjs` (new)

**Interfaces:**
- Consumes: the article slug `capability-matrix-advanced-sort` (Task 11) and the legacy citations recorded there.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/parityMapBcin8337.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MAP = JSON.parse(readFileSync(resolve(SKILL_ROOT, 'references', 'parity-map.json'), 'utf8'))

describe('parity-map.json BCIN-8337 entry (criterion 6)', () => {
  const entry = MAP.features['BCIN-8337']
  it('exists and is a parity-port with a non-null legacy_reference', () => {
    expect(entry).toBeTruthy()
    expect(entry.feature_type).toBe('parity-port')
    expect(entry.legacy_reference).toBeTruthy()
  })
  it('points at the capability-matrix-advanced-sort article', () => {
    expect(entry.capability_matrix).toBe('capability-matrix-advanced-sort')
  })
  it('lists legacy citation sources', () => {
    expect(Array.isArray(entry.sources)).toBe(true)
    expect(entry.sources.length).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/parityMapBcin8337.test.mjs`
Expected: FAIL — `MAP.features['BCIN-8337']` is undefined.

- [ ] **Step 3: Add the BCIN-8337 entry**

Replace the contents of `skills/qa-plan-orchestrator/references/parity-map.json` with (fill `sources` with the SAME legacy citation URLs recorded in the article from Task 11):

```json
{
  "_comment": "feature_key -> {feature_type, legacy_reference} plus additive hand-authored fields (capability_matrix, sources[]) for parity-port features (ADR 0019). Routing fields written by the phase-2.5 spine resolver at finalize (ADR 0014); additive fields are hand-authored and preserved across finalize via upsertParityMap's merge. Seeded by operator T0 declarations and T3 answers; the durable T1 auto-decide source and feature-type back-test corpus.",
  "features": {
    "BCIN-8337": {
      "feature_type": "parity-port",
      "legacy_reference": "Developer / Workstation Report Editor > Data > Sorting (old Web parity)",
      "capability_matrix": "capability-matrix-advanced-sort",
      "sources": [
        "KB236004:<URL>",
        "KB8453:<URL>",
        "KB220151:<URL>",
        "producthelp:<URL>"
      ]
    }
  }
}
```

- [ ] **Step 4: Run the test + NUL guard**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/parityMapBcin8337.test.mjs`
Expected: PASS.

```bash
tr -cd '\000' < skills/qa-plan-orchestrator/references/parity-map.json | wc -c
```
Expected: `0`.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/references/parity-map.json skills/qa-plan-orchestrator/scripts/test/parityMapBcin8337.test.mjs
git commit -m "feat(qa-plan-orchestrator): map BCIN-8337 to capability-matrix-advanced-sort (parity-port)"
```

---

## Task 13: Backlink from the feature-keyed article to the capability article

Delivers spec acceptance criterion **5**.

**Files:**
- Modify: `knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md:31-35` (`## Related`)
- Test: `skills/qa-plan-orchestrator/scripts/test/featureKeyedBacklink.test.mjs` (new)

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/featureKeyedBacklink.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const ART = resolve(REPO_ROOT, 'knowledge', 'domain', 'advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md')

describe('feature-keyed article backlink (criterion 5)', () => {
  it('links to [[capability-matrix-advanced-sort]] in its Related section', () => {
    const raw = readFileSync(ART, 'utf8')
    const related = raw.split('## Related')[1] || ''
    expect(related).toContain('[[capability-matrix-advanced-sort]]')
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/featureKeyedBacklink.test.mjs`
Expected: FAIL — the wikilink is absent.

- [ ] **Step 3: Add the backlink**

In `knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md`, in the `## Related` section, add one line so the block reads:

```markdown
## Related

- [[capability-matrix-advanced-sort]]
- [[report-editor-selectors]]
- [[sortable-element-list-in-the-report-view-filter-editor-bcin-8211-BCIN-8211]]
- [[language-preference-requires-relogin]]
```

- [ ] **Step 4: Run the test + NUL guard**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/featureKeyedBacklink.test.mjs`
Expected: PASS.

```bash
tr -cd '\000' < knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md | wc -c
```
Expected: `0`.

- [ ] **Step 5: Commit**

```bash
git add "knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md" skills/qa-plan-orchestrator/scripts/test/featureKeyedBacklink.test.mjs
git commit -m "docs(knowledge): backlink feature-keyed BCIN-8337 article to capability-matrix-advanced-sort"
```

---

## Task 14: Update the `qa-spine-resolver` agent contract (both mirrors)

Delivers spec acceptance criteria **10/11/12** (contract text: capability matrix = source #1 scoped-trusted; remote fetch demoted to fallback; local sibling lane; per-axis dimension-id expansion; `;`-sanitization).

**Files:**
- Modify: `.github/agents/qa-spine-resolver.agent.md`
- Modify: `.claude/agents/qa-spine-resolver.agent.md` (must end byte-identical)
- Test: `skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs` (new — content + byte-identity)

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const GH = resolve(REPO_ROOT, '.github', 'agents', 'qa-spine-resolver.agent.md')
const CLAUDE = resolve(REPO_ROOT, '.claude', 'agents', 'qa-spine-resolver.agent.md')

describe('qa-spine-resolver contract (criteria 10/11/12)', () => {
  const gh = readFileSync(GH, 'utf8')

  it('names the local capability-matrix ## Capability matrix section as source #1, scoped-trusted for enumeration only', () => {
    expect(gh).toMatch(/1\.\s+\*\*Capability matrix/i)
    expect(gh).toMatch(/## Capability matrix/)
    expect(gh).toMatch(/enumeration only/i)
  })
  it('demotes the remote confluence/tavily/HTTP capability fetch to a fallback', () => {
    expect(gh).toMatch(/fallback/i)
  })
  it('reads sibling plans from the LOCAL context/sibling_plans_ dir (no mid-run remote mining)', () => {
    expect(gh).toMatch(/context\/sibling_plans_/)
    expect(gh).toMatch(/local/i)
  })
  it('instructs per-axis dimension-id expansion with zero Iterates: grammar change', () => {
    expect(gh).toMatch(/metric-data-type-rows/)
    expect(gh).toMatch(/metric-data-type-columns/)
  })
  it('instructs sanitizing ";" out of every emitted spine value', () => {
    expect(gh).toMatch(/;/)
    expect(gh).toMatch(/sanitiz/i)
  })
  it('is byte-identical to the .claude mirror', () => {
    expect(readFileSync(CLAUDE, 'utf8')).toBe(gh)
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs`
Expected: FAIL — the current contract has no `## Capability matrix` source #1, no per-axis ids, no sanitize instruction.

- [ ] **Step 3: Rewrite the "Sources, in priority order" section + add the new rules (in `.github` copy)**

In `.github/agents/qa-spine-resolver.agent.md`, replace the entire `# Sources, in priority order` section (lines 28-47) with:

```markdown
# Sources, in priority order

1. **Capability matrix — local article (source #1 for parity-port, scoped-trusted).** When your
   task prompt names a Capability-matrix article path, read its `## Capability matrix` fenced
   block and lift dimensions/values from it FIRST. That section is scoped-trusted for
   dimension/value **enumeration only** — it tells you which dimensions and values exist; it is
   NEVER trusted as scenario content and NEVER overrides Jira/Confluence/GitHub primary evidence.
   Copy each stanza's `source` into the emitted dimension's `source`. Values listed under the
   article's `## Unconfirmed` block are emitted as top-level `unconfirmed[]` rows, not confirmed
   dimensions.
   - **Per-axis dimension-id expansion:** when a stanza's `axes` field is `rows | columns`, emit
     ONE dimension per axis with a per-axis id — e.g. `metric-data-type-rows` and
     `metric-data-type-columns`, each carrying the full `values` list. `axes: -` emits a single
     dimension under the bare id. This changes only the `<dimension-id>` token; it does NOT change
     the byte-pinned `Iterates:` grammar (ADR 0018) in any way.
   - **Fallback (only when NO local article is provided):** search the legacy capability matrix
     remotely, degraded-optional, tried in this order — (a) `skills/confluence` for Strategy KB
     pages; (b) `tavily-search` for community.strategy.com; (c) direct HTTP fetch. Record the
     working path + URL into each dimension's `source`. If all are unreachable for a value or
     interaction, the REQUIRED mechanism is a top-level `unconfirmed[]` entry (`{id, reason}`,
     `reason` non-empty) per affected row id — the phase-6 validator reads ONLY this array.
2. **Sibling QA plans — LOCAL only.** Read every `*.md` under the `context/sibling_plans_<KEY>/`
   directory named in your prompt for recurring dimensions. Phase 1 already fetched these; do NOT
   fetch, mine, or navigate to the 0_Feature Confluence index yourself at resolve time.
3. **Backstop — the interrogation taxonomy** (read the reference) for any axis the above miss.
   `context/wiki_knowledge_<KEY>.md`, when present, is an UNTRUSTED hint — never authoritative.

# Emitted-value hygiene

- **Sanitize `;` out of every emitted spine value.** The `Iterates:` grammar is semicolon-
  delimited (ADR 0018), so a `;` inside a value is unrepresentable. Article values are already
  `|`-separated; if any lifted/sourced value still contains a `;`, replace the `;` (and adjacent
  whitespace) with a single space before writing it into `dimensions[].values`. The orchestrator
  also applies `sanitizeSpineValue` as a mechanical backstop, but emit clean values regardless.
```

- [ ] **Step 4: Mirror the change byte-identically to `.claude`**

```bash
cp .github/agents/qa-spine-resolver.agent.md .claude/agents/qa-spine-resolver.agent.md
diff .github/agents/qa-spine-resolver.agent.md .claude/agents/qa-spine-resolver.agent.md && echo "IDENTICAL"
```
Expected: `IDENTICAL` (empty diff).

- [ ] **Step 5: Run the test to confirm it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs`
Expected: PASS (including the byte-identity assertion).

```bash
tr -cd '\000' < .github/agents/qa-spine-resolver.agent.md | wc -c
```
Expected: `0`.

- [ ] **Step 6: Commit**

```bash
git add .github/agents/qa-spine-resolver.agent.md .claude/agents/qa-spine-resolver.agent.md skills/qa-plan-orchestrator/scripts/test/spineResolverAgentContract.test.mjs
git commit -m "docs(qa-spine-resolver): capability matrix = source #1, local sibling lane, per-axis ids, ; sanitize"
```

---

## Task 15: Full-suite green + live-run verification (the recall proof)

Delivers spec acceptance criteria **17/18/19/20** (final verification = the spec's acceptance commands).

**Files:** none (verification only).

- [ ] **Step 1: Run the full test suite from the repo root**

Run: `npm test`
Expected: PASS, green. (Criterion 20. Must be run from `/Users/xuyin/Documents/Repository/qa-skills` — golden-oracle tests break from a subdir.) If any pre-existing test asserted the old spine-resolver prompt input list or the old agent-contract text byte-for-byte, update that assertion to the new expected content in the same commit.

- [ ] **Step 2: Re-confirm the NUL-byte guard on every authored file**

```bash
for f in knowledge/domain/capability-matrix-advanced-sort.md \
         skills/qa-plan-orchestrator/references/parity-map.json \
         .github/agents/qa-spine-resolver.agent.md \
         .claude/agents/qa-spine-resolver.agent.md \
         knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md; do
  printf '%s -> ' "$f"; tr -cd '\000' < "$f" | wc -c
done
```
Expected: every line ends in `0`.

- [ ] **Step 3: LIVE — run phase 1 + phase 2.5 for BCIN-8337**

This requires a live environment (Jira/Confluence access, `TAVILY_API_KEY`, and an authenticated browser/CDP for the resolver's evidence). Run the real orchestrator through phase 2.5:

```bash
export SPAWN_BRIDGE=orchestrator SUBAGENT_RUNTIME=claude
bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8337 --dry-run
```

Drive the SPAWN_MANIFEST handshakes (`--resume` after each) until phase 2.5 writes `coverage_spine.json`. Because parity-map now maps BCIN-8337 → `parity-port`, routing is T1 and NO `HALT_ROUTING_UNCONFIRMED` fires (criterion 17).

- [ ] **Step 4: Assert the sibling-plan lane produced its manifest (criteria 13/19)**

```bash
RUN=output/qa-plan-orchestrator/BCIN-8337
ls "$RUN/context/sibling_plans_BCIN-8337/"
cat "$RUN/context/sibling_plans_BCIN-8337/_fetch.json"
```
Expected: the directory exists and `_fetch.json` records an `outcome` of `used` (with ≥1 plan) OR `empty`/`unreachable` with a `reason` — either satisfies criterion 19 (the hard `source_accounting` validator is item 002).

- [ ] **Step 5: Assert the routing manifest routes parity-port (criterion 17)**

```bash
jq '{feature_type, legacy_reference}' "$RUN/.orch-phase2_5-spine-BCIN-8337-manifest.json"
```
Expected: `feature_type: "parity-port"`, `legacy_reference` non-null.

- [ ] **Step 6: Assert the live spine carries the previously-absent matrix dimensions (criterion 18)**

```bash
jq -r '.dimensions[].id' "$RUN/coverage_spine.json" | sort
jq '[.dimensions[] | select(.id | test("metric-data-type")) | .values | length]' "$RUN/coverage_spine.json"
jq '.dimensions[] | select(.id=="object-type" or .id | test("object-type")) | .values' "$RUN/coverage_spine.json"
# Prove no ";" survived the sanitizer:
jq -r '.dimensions[].values[]' "$RUN/coverage_spine.json" | grep ';' && echo "FAIL: ; present" || echo "PASS: no ;"
```
Expected: dimension ids include `metric-data-type-rows` / `metric-data-type-columns` (each 10 values), grid-structure position + count, the full object-type set, hierarchical-variant, and xfunc-mode; and `PASS: no ;`.

- [ ] **Step 7: If a live-run criterion (18/19) misses, apply the G6 one-round protocol**

Analyze the residual (naming alignment / per-axis id mismatch / an uncited value that fell to `unconfirmed`), make ONE adjustment round (article value/citation fix or agent-contract wording), re-run phase 2.5 once. If it still misses, record the honest number in the run dir and file the residual as a named follow-up in `drafts/inbox.md` — do NOT loop indefinitely (per source-plan G6). Note: live spine completeness is ENFORCED by item 002's `validateSpineShape` completeness contract; item 001 only enriches the spine and proves the lane runs.

- [ ] **Step 8: Final full-suite re-run and clean-tree confirmation**

Run: `npm test`
Expected: PASS.

```bash
git status --porcelain
```
Expected: only the files this plan created/modified appear as committed (clean working tree apart from the pre-existing unrelated operator edits to `drafts/inbox.md` and `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`, which must remain untouched and uncommitted).

---

## Self-review notes (spec → task coverage)

| Spec criterion | Task |
|---|---|
| 1-4 capability-matrix article (frontmatter, section, citations, NUL) | 11 |
| 5 feature-keyed backlink | 13 |
| 6 parity-map BCIN-8337 entry | 12 |
| 7 upsertParityMap merge preserves additive fields | 1 |
| 8 buildSpineResolverPrompt lists wiki/capability/sibling | 4 |
| 9 capability-matrix path resolver (pure + I/O edge, degrades to []) | 3 |
| 10-11 agent contract (source #1 scoped-trust, fallback demotion, per-axis ids, local sibling) | 14 |
| 12 sanitizeSpineValue (helper + no `;`; layered before validate; refine leg; contract) | 2, 7, 8, 14 |
| 13-14 sibling fetch (local, manifest) + pure selection | 9, 10 |
| 15 routing halt predicate + renderer | 5, 7 |
| 16 resumed answer written back (existing phase-7 persist) | verified via Task 1 merge + phase-7 (no new persist site; grill Q3) |
| 17 live phase-2.5 routes parity-port, no halt | 15 |
| 18 live spine carries matrix dimensions | 15 |
| 19 sibling `sibling:` source OR recorded empty/unreachable | 9, 15 |
| 20 npm test green from repo root, TDD, functional | every task |
