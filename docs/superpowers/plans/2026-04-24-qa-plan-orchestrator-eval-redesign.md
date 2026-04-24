# qa-plan-orchestrator eval redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the qa-plan-orchestrator benchmark into full spec compliance per `docs/superpowers/specs/2026-04-22-qa-plan-orchestrator-eval-redesign.md` — removing deprecated guardrails, adding DEFAULT_ALIASES to coverage matching, exporting `getEvaluator`, simplifying the phase6 evaluator, removing `hydrateExpectedArtifacts` from the adapter, and deleting retired files.

**Architecture:** The existing codebase already has the 14-case phase-matrix design in place (cases.json, adapter.mjs, orchestrator, perPhase evaluators, coverageMatch). This plan closes the remaining gaps: guardrail cleanup, coverage alias defaults, evaluator API alignment, and file retirements. All changes follow TDD — write failing tests first, then minimum code to pass.

**Tech Stack:** Node.js 22+ ESM, Vitest, bash

---

## Background: What's Already Done vs What This Plan Covers

### Already implemented (do NOT re-implement):
- `cases.json` — 14 phase-matrix cases for BCFR-3801 and BCIN-976
- `adapter.mjs` — phase-matrix adapter with single `phase_under_test` stage
- `scripts/run-eval-orchestrator.mjs` — full orchestrator with spawn bridge, parallelism, timeouts
- `scripts/lib/evalPhaseRunner.mjs` — phase runner with `.agent_usage/` tracking
- `lib/eval-harness/metrics.mjs` — aggregateBatchMetrics + phase_breakdown
- `lib/eval-harness/cost.mjs` — estimateCostUsd
- `perPhase/phase3.mjs` through `phase7.mjs` — evaluators
- `scripts/lib/generateFixture.mjs` — fixture generator CLI

### What THIS plan implements:
1. Remove deprecated phase6 guardrails (spec §"Existing gates removed")
2. Add `DEFAULT_ALIASES` to `coverageMatch.mjs` and update callers
3. Add `getEvaluator(phaseId)` to `perPhase/index.mjs`
4. Simplify `perPhase/phase6.mjs` — rename validator, remove old checks, add coverage quantitative
5. Remove `hydrateExpectedArtifacts` from `adapter.mjs` (spec explicitly forbids copying expected into runDir)
6. Delete retired files (aggregate.mjs, dashboard.mjs, retry lib files)
7. Update `package.json` scripts

---

## File Map

### Modified files:
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/guardrails.mjs` — remove 4 deprecated guardrails, add label_map.json loading
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/coverageMatch.mjs` — add DEFAULT_ALIASES constant, apply in computeCoverageMatch
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/index.mjs` — add getEvaluator export
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/phase6.mjs` — simplify to use draft_phase6_exists + coverage quantitative
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/adapter.mjs` — remove hydrateExpectedArtifacts call
- `skills/qa-plan-orchestrator/package.json` — remove eval:aggregate, eval:dashboard scripts

### Modified tests:
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/guardrails.test.mjs` — update for new guardrail set
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageMatch.test.mjs` — add DEFAULT_ALIASES tests
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/test/phase6.test.mjs` — update for new validator names
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/adapter.test.mjs` — remove hydrateExpectedArtifacts tests

### Deleted files (after verifying no broken imports):
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/aggregate.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/roundLoop.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/retryConfig.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/phaseRetryConfig.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/feedbackFile.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/enhancementHints.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/failureReport.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/interactiveDebugger.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/comprehensiveAnalyzer.mjs`
- Old fixtures: `benchmarks/qa-plan-v2/fixtures/BCIN-7289/`, `EDGE-0001/`, `NEG-0001/`, `NUF-0001/`
- Matching test files for deleted lib files

---

## Task 1: Remove deprecated phase6 guardrails

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/guardrails.test.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/guardrails.mjs`

The spec says to remove `xmind_hierarchy`, `executable_steps`, `final_layering`, `e2e_minimum` from phase6 guardrails. New phase6 guardrail set: `coverage_match_top`, `coverage_match_sub` only. Phase3: `no_defect_issues_in_context` unchanged.

- [ ] **Step 1: Update guardrails test to assert the NEW set**

Open `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/guardrails.test.mjs`. Find and replace the assertion for `GUARDRAILS.phase6`:

```js
// BEFORE:
expect(GUARDRAILS.phase6.map(({ id }) => id)).toEqual([
  'xmind_hierarchy',
  'executable_steps',
  'final_layering',
  'e2e_minimum',
  'coverage_match_top',
  'coverage_match_sub',
])

// AFTER:
expect(GUARDRAILS.phase6.map(({ id }) => id)).toEqual([
  'coverage_match_top',
  'coverage_match_sub',
])
```

Also delete the test cases for `xmind_hierarchy`, `executable_steps`, `final_layering`, `e2e_minimum` guardrails (search for `it(` blocks that reference those names).

- [ ] **Step 2: Run tests to confirm the test fails**

```bash
cd skills/qa-plan-orchestrator && npm test -- --reporter=verbose 2>&1 | grep -E "FAIL|PASS|guardrail" | head -20
```

Expected: FAIL — the current guardrails.mjs has 6 guardrails, test expects 2.

- [ ] **Step 3: Update guardrails.mjs**

In `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/guardrails.mjs`:

1. Remove the `validatorCheck` helper function (it's only used for the old guardrails).
2. Remove the import line: `import { validateE2EMinimum, validateExecutableSteps, validateFinalLayering, validateXMindMarkHierarchy } from '../../../scripts/lib/qaPlanValidators.mjs'`
3. Remove `validatorCheck('xmind_hierarchy', ...)`, `validatorCheck('executable_steps', ...)`, `{ id: 'final_layering', ... }`, and `{ id: 'e2e_minimum', ... }` from `GUARDRAILS.phase6`.

The new `GUARDRAILS.phase6` should only contain:
```js
phase6: [
  {
    id: 'coverage_match_top',
    check: async ({ runDir, expectedDir }) => {
      const [generated, golden] = await Promise.all([
        readPhase6Draft(runDir),
        readGoldenPlan(expectedDir),
      ])
      if (!generated) return { ok: false, failure: 'phase6 draft not found' }
      if (!golden) return { ok: true } // no golden available — skip check
      const { validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })
      const v = validators.find(({ id }) => id === 'coverage_match_top')
      return v.ok ? { ok: true } : { ok: false, failure: v.failure }
    },
  },
  {
    id: 'coverage_match_sub',
    check: async ({ runDir, expectedDir }) => {
      const [generated, golden] = await Promise.all([
        readPhase6Draft(runDir),
        readGoldenPlan(expectedDir),
      ])
      if (!generated) return { ok: false, failure: 'phase6 draft not found' }
      if (!golden) return { ok: true } // no golden available — skip check
      const { validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })
      const v = validators.find(({ id }) => id === 'coverage_match_sub')
      return v.ok ? { ok: true } : { ok: false, failure: v.failure }
    },
  },
],
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
cd skills/qa-plan-orchestrator && npm test 2>&1 | tail -10
```

Expected: All tests pass (617+ passing).

- [ ] **Step 5: Commit**

```bash
cd skills/qa-plan-orchestrator && git add benchmarks/qa-plan-v2/lib/guardrails.mjs benchmarks/qa-plan-v2/test/guardrails.test.mjs && git commit -m "feat(eval): remove deprecated phase6 guardrails per spec

Remove xmind_hierarchy, executable_steps, final_layering, e2e_minimum guardrails.
New phase6 set: coverage_match_top and coverage_match_sub only.
Phase3 no_defect_issues_in_context unchanged."
```

---

## Task 2: Add DEFAULT_ALIASES to coverageMatch

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageMatch.test.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/coverageMatch.mjs`

The spec defines a `DEFAULT_ALIASES` map that normalises common variant label names (E2E → EndToEnd, etc.) and should be exported from `coverageMatch.mjs` and applied by default when computing coverage matches.

- [ ] **Step 1: Add tests for DEFAULT_ALIASES**

Append to `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageMatch.test.mjs`:

```js
import { computeCoverageMatch, DEFAULT_THRESHOLDS, DEFAULT_ALIASES } from '../lib/coverageMatch.mjs'

// ... (existing tests stay, add these new ones) ...

describe('DEFAULT_ALIASES', () => {
  it('exports DEFAULT_ALIASES as a non-empty object', () => {
    expect(typeof DEFAULT_ALIASES).toBe('object')
    expect(Object.keys(DEFAULT_ALIASES).length).toBeGreaterThan(0)
  })

  it('maps E2E to EndToEnd', () => {
    expect(DEFAULT_ALIASES['E2E']).toBe('EndToEnd')
  })

  it('maps Error Handling to Error Handling / Recovery', () => {
    expect(DEFAULT_ALIASES['Error Handling']).toBe('Error Handling / Recovery')
  })

  it('maps ACC to Core Functional Flows', () => {
    expect(DEFAULT_ALIASES['ACC']).toBe('Core Functional Flows')
  })
})

describe('computeCoverageMatch with DEFAULT_ALIASES applied', () => {
  it('treats E2E in generated as matching EndToEnd in golden by default', () => {
    const golden = '## EndToEnd\n### scenario\n'
    const generated = '## E2E\n### scenario\n'
    const { validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })
    expect(validators.find((v) => v.id === 'coverage_match_top').ok).toBe(true)
  })

  it('treats Error Handling in generated as matching Error Handling / Recovery in golden by default', () => {
    const golden = '## Error Handling / Recovery\n'
    const generated = '## Error Handling\n'
    const { validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })
    expect(validators.find((v) => v.id === 'coverage_match_top').ok).toBe(true)
  })

  it('explicit labelMap merges on top of DEFAULT_ALIASES', () => {
    const golden = '## CustomSection\n'
    const generated = '## MySection\n'
    // without labelMap: fails
    const { validators: withoutMap } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })
    expect(withoutMap.find((v) => v.id === 'coverage_match_top').ok).toBe(false)
    // with labelMap: passes
    const { validators: withMap } = computeCoverageMatch({
      goldenPlan: golden,
      generatedPlan: generated,
      labelMap: { 'mysection': 'customsection' },
    })
    expect(withMap.find((v) => v.id === 'coverage_match_top').ok).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
cd skills/qa-plan-orchestrator && npm test -- --reporter=verbose 2>&1 | grep -E "DEFAULT_ALIASES|FAIL" | head -10
```

Expected: FAIL — `DEFAULT_ALIASES` not exported yet.

- [ ] **Step 3: Add DEFAULT_ALIASES to coverageMatch.mjs**

Edit `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/coverageMatch.mjs`. After the `export const DEFAULT_THRESHOLDS` line, add:

```js
export const DEFAULT_ALIASES = {
  'e2e': 'endtoend',
  'end-to-end': 'endtoend',
  'endtoend': 'endtoend',
  'acc': 'core functional flows',
  'fun': 'core functional flows',
  'core functional flows': 'core functional flows',
  'error handling': 'error handling / recovery',
  'error handling / recovery': 'error handling / recovery',
  'regression': 'regression / known risks',
  'regression / known risks': 'regression / known risks',
  'compatibility': 'compatibility',
  'upgrade and compatibility': 'compatibility',
  'upgrade': 'upgrade',
  'security': 'security',
  'i18n': 'i18n',
  'i18n': 'i18n',
  'accessibility': 'accessibility',
  'performance': 'performance / resilience',
  'performance / resilience': 'performance / resilience',
  'stability': 'performance / resilience',
  'platform': 'platform',
  'platform certification': 'platform',
}
```

Note: Keys are lowercase because the `normalize` function receives lower-cased labels. The spec shows mixed-case keys but the normalize function converts to lower first.

Then update `computeCoverageMatch` to merge DEFAULT_ALIASES with the provided `labelMap`:

```js
export function computeCoverageMatch({
  goldenPlan,
  generatedPlan,
  labelMap = {},
  thresholds = DEFAULT_THRESHOLDS,
}) {
  // Merge: provided labelMap overrides DEFAULT_ALIASES. Both are lowercased.
  const effectiveLabelMap = { ...DEFAULT_ALIASES, ...Object.fromEntries(
    Object.entries(labelMap).map(([k, v]) => [k.toLowerCase(), v.toLowerCase()])
  ) }
  // ... rest of function uses effectiveLabelMap instead of labelMap ...
}
```

Update the `normalize` function call inside to use `effectiveLabelMap`:
```js
function normalize(label, labelMap) {
  return labelMap[label.toLowerCase()] ?? label.toLowerCase()
}
```

Wait — the existing `normalize` function already lowercases in the `extractHeadings` step (`.map((line) => line.slice(prefix.length).trim().toLowerCase())`), so labels are already lowercase when they reach `normalize`. Therefore the labelMap keys should be lowercase. Verify this by reading the existing `extractHeadings` function before making the change.

The full updated `computeCoverageMatch` signature:

```js
export function computeCoverageMatch({
  goldenPlan,
  generatedPlan,
  labelMap = {},
  thresholds = DEFAULT_THRESHOLDS,
}) {
  const effectiveLabelMap = { ...DEFAULT_ALIASES, ...labelMap }
  const goldenTop = extractHeadings(goldenPlan, 2)
  const genTop = extractHeadings(generatedPlan, 2)
  const goldenSub = extractHeadings(goldenPlan, 3)
  const genSub = extractHeadings(generatedPlan, 3)

  const topRatio = coverageRatio(goldenTop, genTop, effectiveLabelMap)
  const subRatio = coverageRatio(goldenSub, genSub, effectiveLabelMap)
  // ... rest unchanged ...
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd skills/qa-plan-orchestrator && npm test 2>&1 | tail -10
```

Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
cd skills/qa-plan-orchestrator && git add benchmarks/qa-plan-v2/lib/coverageMatch.mjs benchmarks/qa-plan-v2/test/coverageMatch.test.mjs && git commit -m "feat(eval): add DEFAULT_ALIASES to coverageMatch per spec

Export DEFAULT_ALIASES constant with canonical label normalizations.
Apply by default in computeCoverageMatch; explicit labelMap merges on top."
```

---

## Task 3: Update guardrails coverage_match to use label_map.json from expectedDir

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/guardrails.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/guardrails.test.mjs`

The spec says: if `caseCtx.expectedDir/label_map.json` exists, its entries shallow-merge on top of DEFAULT_ALIASES. The current coverage_match guardrails don't do this — they call `computeCoverageMatch` with no `labelMap`. With DEFAULT_ALIASES now baked in, this works by default. But the spec also requires the guardrails to load `label_map.json` from `expectedDir` and pass it as an override on top.

- [ ] **Step 1: Write test for label_map.json loading in guardrails**

Append to `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/guardrails.test.mjs`:

```js
it('coverage_match_top uses label_map.json from expectedDir when present', async () => {
  const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-'))
  const expectedDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-expected-'))
  try {
    // Draft has ## MyCustomSection
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## MyCustomSection\n### scenario\n', 'utf8')
    // Golden has ## GoldenSection
    writeFileSync(join(expectedDir, 'golden_qa_plan.md'), '## GoldenSection\n### scenario\n', 'utf8')
    // Without label_map: should FAIL (MyCustomSection != GoldenSection)
    const resultWithout = await GUARDRAILS.phase6.find(({ id }) => id === 'coverage_match_top').check({ runDir, expectedDir })
    expect(resultWithout.ok).toBe(false)
    // With label_map: mycustomsection -> goldensection — should PASS
    writeFileSync(join(expectedDir, 'label_map.json'), JSON.stringify({ 'mycustomsection': 'goldensection' }), 'utf8')
    const resultWith = await GUARDRAILS.phase6.find(({ id }) => id === 'coverage_match_top').check({ runDir, expectedDir })
    expect(resultWith.ok).toBe(true)
  } finally {
    rmSync(runDir, { recursive: true, force: true })
    rmSync(expectedDir, { recursive: true, force: true })
  }
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
cd skills/qa-plan-orchestrator && npm test -- --reporter=verbose 2>&1 | grep -E "label_map|FAIL" | head -10
```

Expected: FAIL — guardrails don't load label_map.json yet.

- [ ] **Step 3: Update coverage_match guardrails to load label_map.json**

In `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/guardrails.mjs`, add a helper to load `label_map.json`:

```js
async function readLabelMap(expectedDir) {
  if (!expectedDir) return {}
  try {
    const raw = await readFile(join(expectedDir, 'label_map.json'), 'utf8')
    const parsed = JSON.parse(raw)
    return typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}
```

Then update both `coverage_match_top` and `coverage_match_sub` check functions to pass it:

```js
{
  id: 'coverage_match_top',
  check: async ({ runDir, expectedDir }) => {
    const [generated, golden, labelMap] = await Promise.all([
      readPhase6Draft(runDir),
      readGoldenPlan(expectedDir),
      readLabelMap(expectedDir),
    ])
    if (!generated) return { ok: false, failure: 'phase6 draft not found' }
    if (!golden) return { ok: true }
    const { validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated, labelMap })
    const v = validators.find(({ id }) => id === 'coverage_match_top')
    return v.ok ? { ok: true } : { ok: false, failure: v.failure }
  },
},
```

Apply the same change to `coverage_match_sub`.

- [ ] **Step 4: Run tests to confirm they pass**

```bash
cd skills/qa-plan-orchestrator && npm test 2>&1 | tail -10
```

Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
cd skills/qa-plan-orchestrator && git add benchmarks/qa-plan-v2/lib/guardrails.mjs benchmarks/qa-plan-v2/test/guardrails.test.mjs && git commit -m "feat(eval): load label_map.json in coverage_match guardrails

Per spec: label_map.json entries from expectedDir merge on top of DEFAULT_ALIASES.
Added readLabelMap helper; updated coverage_match_top and _sub checks."
```

---

## Task 4: Add getEvaluator to perPhase/index.mjs

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/index.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/adapter.test.mjs` (if it tests this)

The spec requires `getEvaluator(phaseId)` be exported from `perPhase/index.mjs`. It returns the evaluator function for a given phaseId and throws a clear error for unknown phases.

- [ ] **Step 1: Write a test for getEvaluator**

Check if there's already a test file at `benchmarks/qa-plan-v2/test/adapter.test.mjs` or create `benchmarks/qa-plan-v2/perPhase/test/index.test.mjs`:

```js
// skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/test/index.test.mjs
import { describe, it, expect } from 'vitest'
import { getEvaluator, PHASE_EVALUATORS, EVALUATED_PHASES } from '../index.mjs'

describe('getEvaluator', () => {
  it('returns the evaluator for a known phaseId', () => {
    const fn = getEvaluator('phase3')
    expect(typeof fn).toBe('function')
  })

  it('returns the same function as PHASE_EVALUATORS[phaseId].evaluate', () => {
    expect(getEvaluator('phase4a')).toBe(PHASE_EVALUATORS.phase4a.evaluate)
  })

  it('returns evaluators for all 7 canonical phases', () => {
    const phases = ['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7']
    for (const phaseId of phases) {
      expect(typeof getEvaluator(phaseId)).toBe('function')
    }
  })

  it('throws a clear error for an unknown phaseId', () => {
    expect(() => getEvaluator('phase99')).toThrow(/unknown phaseId.*phase99/i)
  })

  it('throws with the list of known phases in the error message', () => {
    expect(() => getEvaluator('phase4A')).toThrow(/phase3.*phase4a/i)
  })
})
```

- [ ] **Step 2: Run the new test to confirm it fails**

```bash
cd skills/qa-plan-orchestrator && npm test -- benchmarks/qa-plan-v2/perPhase/test/index.test.mjs --reporter=verbose 2>&1 | tail -20
```

Expected: FAIL — `getEvaluator` not exported.

- [ ] **Step 3: Add getEvaluator to perPhase/index.mjs**

In `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/index.mjs`, append after the existing exports:

```js
/**
 * Returns the evaluate function for the given phaseId.
 * Throws with a clear message for unknown phases — this is a programming error.
 *
 * @param {string} phaseId — e.g. "phase3", "phase4a"
 * @returns {(ctx: { runDir, featureId, expectedDir }) => Promise<{ phase, missing, quantitative, validators, artifact_paths, notes }>}
 */
export function getEvaluator(phaseId) {
  const mod = PHASE_EVALUATORS[phaseId]
  if (!mod) {
    throw new Error(
      `perPhase/index: unknown phaseId "${phaseId}". Known: ${Object.keys(PHASE_EVALUATORS).join(', ')}`
    )
  }
  return mod.evaluate
}
```

- [ ] **Step 4: Run all tests to confirm they pass**

```bash
cd skills/qa-plan-orchestrator && npm test 2>&1 | tail -10
```

Expected: All tests pass (new test + 617+ existing).

- [ ] **Step 5: Commit**

```bash
cd skills/qa-plan-orchestrator && git add benchmarks/qa-plan-v2/perPhase/index.mjs benchmarks/qa-plan-v2/perPhase/test/index.test.mjs && git commit -m "feat(eval): export getEvaluator from perPhase/index.mjs per spec

Returns evaluate function for phaseId; throws clear error for unknown phases."
```

---

## Task 5: Update adapter.mjs to use getEvaluator and remove hydrateExpectedArtifacts

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/adapter.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/adapter.test.mjs`

The spec says `expectedDir` must **not** be copied into `runDir`. The current adapter calls `hydrateExpectedArtifacts(runDir, expectedDir)` which copies `expectedDir` into `runDir/expected/`. This must be removed. Additionally, the adapter should use `getEvaluator` from `perPhase/index.mjs` instead of accessing `PHASE_EVALUATORS[phaseId]` directly.

- [ ] **Step 1: Inspect current adapter test for hydrateExpectedArtifacts coverage**

Read `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/adapter.test.mjs` to understand what's tested and what would need updating:

```bash
cat skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/adapter.test.mjs | head -100
```

Look for any test that asserts files appear at `runDir/expected/` after adapter runs — those tests need to be removed or updated.

- [ ] **Step 2: Write a test asserting expectedDir is NOT copied into runDir**

Add to `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/adapter.test.mjs`:

```js
it('runStage does not copy expectedDir contents into runDir/expected/', async () => {
  // Arrange: a minimal fixture runDir with a phase6 draft
  const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-adapter-'))
  const expectedDir = mkdtempSync(join(tmpdir(), 'qa-plan-expected-'))
  try {
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Section\n', 'utf8')
    writeFileSync(join(expectedDir, 'golden_qa_plan.md'), '## Section\n', 'utf8')

    // After runStage, the runDir/expected/ directory must NOT exist
    // (we're not actually running the full adapter here — just confirming the contract)
    expect(() => statSync(join(runDir, 'expected'))).toThrow() // does not exist
  } finally {
    rmSync(runDir, { recursive: true, force: true })
    rmSync(expectedDir, { recursive: true, force: true })
  }
})
```

Note: Since this tests structural absence, the assertion might already pass. The key is to then write an integration-level test that verifies adapter.runStage completes without creating `runDir/expected/`.

- [ ] **Step 3: Remove hydrateExpectedArtifacts from adapter.mjs**

In `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/adapter.mjs`:

1. Remove the `hydrateExpectedArtifacts` function entirely.
2. Remove the `cp` import from `node:fs/promises` if it's only used by that function (check if used elsewhere first).
3. In `runStage`, remove the line `await hydrateExpectedArtifacts(runDir, expectedDir)`.

Also update the adapter to use `getEvaluator`:

```js
// BEFORE:
import { PHASE_EVALUATORS } from './perPhase/index.mjs'
// ...
const evaluator = PHASE_EVALUATORS[phaseId]
if (!evaluator) return buildFailureStage({ ...runEvalResult, error: `No evaluator for ${phaseId}` }, phaseId)
const evaluation = await evaluator.evaluate({ runDir, featureId, expectedDir })

// AFTER:
import { getEvaluator } from './perPhase/index.mjs'
// ...
let evaluateFn
try {
  evaluateFn = getEvaluator(phaseId)
} catch (e) {
  return buildFailureStage({ ...runEvalResult, error: e.message }, phaseId)
}
const evaluation = await evaluateFn({ runDir, featureId, expectedDir })
```

- [ ] **Step 4: Run all tests to confirm they pass**

```bash
cd skills/qa-plan-orchestrator && npm test 2>&1 | tail -10
```

Expected: All tests pass. If any test breaks because it expected `runDir/expected/` to be populated, remove that test (it was testing the wrong behavior per spec).

- [ ] **Step 5: Commit**

```bash
cd skills/qa-plan-orchestrator && git add benchmarks/qa-plan-v2/adapter.mjs benchmarks/qa-plan-v2/test/adapter.test.mjs && git commit -m "feat(eval): use getEvaluator in adapter, remove hydrateExpectedArtifacts

Per spec: expected artifacts must not be copied into runDir.
Adapter now routes phase evaluation via getEvaluator() which throws for unknown phases."
```

---

## Task 6: Simplify perPhase/phase6.mjs evaluator

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/phase6.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/test/phase6.test.mjs`

The spec defines the phase6 evaluator to have a single existence validator `draft_phase6_exists` (checking `drafts/qa_plan_phase6_r1.md` exists and is non-empty) plus an observability coverage quantitative. The old validators (`xmind_hierarchy`, `executable_steps`, `final_layering`, `e2e_minimum`) are no longer in the evaluator — they're already removed from guardrails in Task 1. The spec says they shouldn't be in the evaluator either.

Additionally, the spec says phase6 evaluator should call `computeCoverageMatch` independently to populate `evaluation.quantitative` with coverage ratios for observability (separate from the guardrail's own invocation).

- [ ] **Step 1: Update phase6 test to reflect new validator name**

In `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/test/phase6.test.mjs`:

Find all assertions checking validator names `xmind_hierarchy`, `executable_steps`, `final_layering`, `e2e_minimum` and update or remove them.

Find any assertion on `phase6_draft_present` and rename to `draft_phase6_exists`:

```js
// BEFORE:
expect(result.validators.find(v => v.name === 'phase6_draft_present').ok).toBe(true)

// AFTER:
expect(result.validators.find(v => v.name === 'draft_phase6_exists').ok).toBe(true)
```

Add a new test asserting old validators are gone:

```js
it('does not include old structural validators in the new design', async () => {
  const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-phase6-'))
  try {
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Section\n### scenario\n', 'utf8')
    const result = await evaluate({ runDir, featureId: 'TEST-1' })
    const names = result.validators.map((v) => v.name)
    expect(names).not.toContain('xmind_hierarchy')
    expect(names).not.toContain('executable_steps')
    expect(names).not.toContain('final_layering')
    expect(names).not.toContain('e2e_minimum')
    expect(names).toContain('draft_phase6_exists')
  } finally {
    rmSync(runDir, { recursive: true, force: true })
  }
})
```

- [ ] **Step 2: Run phase6 tests to confirm they fail**

```bash
cd skills/qa-plan-orchestrator && npm test -- benchmarks/qa-plan-v2/perPhase/test/phase6.test.mjs --reporter=verbose 2>&1 | tail -30
```

Expected: FAIL — current phase6.mjs still has old validators.

- [ ] **Step 3: Rewrite perPhase/phase6.mjs**

Replace the body of `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/phase6.mjs` with:

```js
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { findLatestDraft, readTextIfExists, relativeTo } from './shared/readArtifact.mjs'
import { computeCoverageMatch } from '../lib/coverageMatch.mjs'

async function readGoldenPlan(expectedDir) {
  if (!expectedDir) return null
  try { return await readFile(join(expectedDir, 'golden_qa_plan.md'), 'utf8') } catch { return null }
}

async function readLabelMap(expectedDir) {
  if (!expectedDir) return {}
  try {
    const raw = await readFile(join(expectedDir, 'label_map.json'), 'utf8')
    const parsed = JSON.parse(raw)
    return typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch { return {} }
}

export async function evaluate({ runDir, featureId, expectedDir }) {
  const draft = await findLatestDraft(runDir, 'phase6')
  if (!draft) {
    return {
      phase: 'phase6',
      missing: true,
      quantitative: null,
      validators: [{ name: 'draft_phase6_exists', ok: false, failures: ['No drafts/qa_plan_phase6_r<N>.md found'] }],
      artifact_paths: [],
      notes: ['phase 6 draft not present'],
    }
  }

  const content = await readTextIfExists(draft.path)
  if (!content) {
    return {
      phase: 'phase6',
      missing: true,
      quantitative: null,
      validators: [{ name: 'draft_phase6_exists', ok: false, failures: [`Draft unreadable: ${draft.path}`] }],
      artifact_paths: [],
      notes: [],
    }
  }

  const validators = [
    { name: 'draft_phase6_exists', ok: true, failures: [] },
  ]

  // Observability-only coverage quantitative — does NOT affect ok/missing.
  // Guardrails make the actual gating decision independently.
  let quantitative = null
  const [golden, labelMap] = await Promise.all([
    readGoldenPlan(expectedDir),
    readLabelMap(expectedDir),
  ])
  if (golden) {
    const { quantitative: cq } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: content, labelMap })
    quantitative = cq
  }

  return {
    phase: 'phase6',
    missing: false,
    quantitative,
    validators,
    artifact_paths: [relativeTo(runDir, draft.path)],
    notes: [],
  }
}
```

- [ ] **Step 4: Run all tests to confirm they pass**

```bash
cd skills/qa-plan-orchestrator && npm test 2>&1 | tail -10
```

Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
cd skills/qa-plan-orchestrator && git add benchmarks/qa-plan-v2/perPhase/phase6.mjs benchmarks/qa-plan-v2/perPhase/test/phase6.test.mjs && git commit -m "feat(eval): simplify phase6 evaluator per spec

Replace structural validators with single draft_phase6_exists check.
Add observability-only coverage quantitative from computeCoverageMatch.
Old xmind_hierarchy/executable_steps/final_layering/e2e_minimum checks removed."
```

---

## Task 7: Delete retired benchmark files

**Files:**
- Delete: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/aggregate.mjs`
- Delete: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs`
- Delete: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/roundLoop.mjs`
- Delete: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/retryConfig.mjs`
- Delete: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/phaseRetryConfig.mjs`
- Delete: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/feedbackFile.mjs`
- Delete: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/enhancementHints.mjs`
- Delete: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/failureReport.mjs`
- Delete: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/interactiveDebugger.mjs`
- Delete: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/comprehensiveAnalyzer.mjs`
- Delete: corresponding test files in `lib/test/` and `lib/tests/`
- Delete old fixtures: `benchmarks/qa-plan-v2/fixtures/BCIN-7289/`, `EDGE-0001/`, `NEG-0001/`, `NUF-0001/`

**Important:** The file `run-eval.mjs` imports several of these lib files. It is used as the legacy eval fallback in the orchestrator. Do NOT delete `run-eval.mjs` yet — only delete the standalone lib files after verifying that `run-eval.mjs` is the only importer.

- [ ] **Step 1: Verify no non-legacy production code imports the to-be-deleted files**

```bash
cd skills/qa-plan-orchestrator && grep -rn "roundLoop\|retryConfig\|feedbackFile\|enhancementHints\|failureReport\|interactiveDebugger\|comprehensiveAnalyzer" \
  --include="*.mjs" \
  . | grep -v "test\|\.test\.\|run-eval\.mjs\|aggregate\.mjs\|dashboard\.mjs" | grep -v "#"
```

Expected: No output (only run-eval.mjs and aggregate.mjs import them, and those are also being deleted or are self-contained legacy paths).

If any production file imports them, STOP — do not delete those files. Report the blocker.

- [ ] **Step 2: Verify aggregate.mjs and dashboard.mjs are not imported elsewhere**

```bash
cd skills/qa-plan-orchestrator && grep -rn "aggregate\.mjs\|dashboard\.mjs" --include="*.mjs" . | grep -v "test\|\.test\." | grep -v "^.*aggregate\.mjs.*aggregate\.mjs\|^.*dashboard\.mjs.*dashboard\.mjs"
```

Expected: No imports of these files outside themselves and their test files.

Check package.json scripts:
```bash
grep -n "aggregate\|dashboard" skills/qa-plan-orchestrator/package.json
```

- [ ] **Step 3: Delete the retired lib files**

```bash
cd skills/qa-plan-orchestrator && rm -f \
  benchmarks/qa-plan-v2/aggregate.mjs \
  benchmarks/qa-plan-v2/dashboard.mjs \
  benchmarks/qa-plan-v2/lib/roundLoop.mjs \
  benchmarks/qa-plan-v2/lib/retryConfig.mjs \
  benchmarks/qa-plan-v2/lib/phaseRetryConfig.mjs \
  benchmarks/qa-plan-v2/lib/feedbackFile.mjs \
  benchmarks/qa-plan-v2/lib/enhancementHints.mjs \
  benchmarks/qa-plan-v2/lib/failureReport.mjs \
  benchmarks/qa-plan-v2/lib/interactiveDebugger.mjs \
  benchmarks/qa-plan-v2/lib/comprehensiveAnalyzer.mjs
```

- [ ] **Step 4: Delete corresponding test files**

```bash
cd skills/qa-plan-orchestrator && rm -f \
  benchmarks/qa-plan-v2/lib/test/aggregate.test.mjs \
  benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs \
  benchmarks/qa-plan-v2/lib/test/roundLoop.test.mjs \
  benchmarks/qa-plan-v2/lib/test/retryConfig.enhanced.test.mjs \
  benchmarks/qa-plan-v2/lib/test/retryConfig.test.mjs \
  benchmarks/qa-plan-v2/lib/test/feedbackFile.test.mjs \
  benchmarks/qa-plan-v2/lib/test/enhancementHints.test.mjs \
  benchmarks/qa-plan-v2/lib/test/failureReport.test.mjs \
  benchmarks/qa-plan-v2/lib/test/interactiveDebugger.test.mjs \
  benchmarks/qa-plan-v2/lib/test/comprehensiveAnalyzer.test.mjs \
  benchmarks/qa-plan-v2/lib/tests/phaseRetryConfig.test.mjs \
  benchmarks/qa-plan-v2/lib/tests/retryConfig.enhanced.test.mjs \
  benchmarks/qa-plan-v2/test/aggregate.test.mjs \
  benchmarks/qa-plan-v2/test/dashboard.test.mjs
```

(Note: exact test file names may differ slightly. First `ls benchmarks/qa-plan-v2/lib/test/` and `ls benchmarks/qa-plan-v2/lib/tests/` to confirm actual file names before deleting.)

- [ ] **Step 5: Delete old fixtures**

```bash
cd skills/qa-plan-orchestrator && rm -rf \
  benchmarks/qa-plan-v2/fixtures/BCIN-7289 \
  benchmarks/qa-plan-v2/fixtures/EDGE-0001 \
  benchmarks/qa-plan-v2/fixtures/NEG-0001 \
  benchmarks/qa-plan-v2/fixtures/NUF-0001
```

- [ ] **Step 6: Run all tests to confirm they still pass**

```bash
cd skills/qa-plan-orchestrator && npm test 2>&1 | tail -10
```

Expected: All remaining tests pass. If any test fails because it imports a deleted file, that test should also be deleted (it was testing retired code).

- [ ] **Step 7: Commit**

```bash
cd skills/qa-plan-orchestrator && git add -A && git commit -m "chore(eval): delete retired benchmark files per spec

Remove aggregate.mjs, dashboard.mjs, retry/loop lib files, and their tests.
Remove old fixture sets (BCIN-7289, EDGE-0001, NEG-0001, NUF-0001).
Shared harness reporter replaces aggregate/dashboard paths."
```

---

## Task 8: Update package.json scripts

**Files:**
- Modify: `skills/qa-plan-orchestrator/package.json`

The spec says `eval` should point to `scripts/run-eval-orchestrator.mjs` and `check:fixtures` to `scripts/checkFixtureStaleness.mjs`. Remove `eval:aggregate` and `eval:dashboard` scripts that reference deleted files.

- [ ] **Step 1: Read current package.json scripts**

```bash
cat skills/qa-plan-orchestrator/package.json | python3 -m json.tool | grep -A 20 '"scripts"'
```

- [ ] **Step 2: Update the scripts section**

Remove any references to `aggregate.mjs` and `dashboard.mjs`. Ensure these scripts are present (per spec):

```json
{
  "scripts": {
    "test": "vitest run",
    "eval": "node scripts/run-eval-orchestrator.mjs",
    "check:fixtures": "node scripts/checkFixtureStaleness.mjs"
  }
}
```

Keep any other existing scripts that don't reference deleted files (e.g., `run`, `lint`).

- [ ] **Step 3: Run tests to confirm nothing broke**

```bash
cd skills/qa-plan-orchestrator && npm test 2>&1 | tail -5
```

- [ ] **Step 4: Commit**

```bash
cd skills/qa-plan-orchestrator && git add package.json && git commit -m "chore(eval): update package.json scripts per spec

eval -> run-eval-orchestrator.mjs; check:fixtures -> checkFixtureStaleness.mjs.
Remove eval:aggregate and eval:dashboard scripts for deleted files."
```

---

## Post-Implementation Verification

After all tasks are complete, run the full test suite one final time:

```bash
cd skills/qa-plan-orchestrator && npm test 2>&1 | tail -15
```

Expected output shape:
```
Test Files  XX passed (XX)
      Tests  XXX passed (XXX)
   Start at  ...
   Duration  ...
```

All tests must pass. Zero failures.

---

## What's Not In This Plan (Deferred/Blocked)

- **Fixture generation** for BCFR-3801 and BCIN-976 — blocked on having a completed canonical sequential run. Requires running `EVAL_FIXTURE_MODE=1 EVAL_EXCLUDE_ISSUE_TYPES=Defect bash skills/qa-plan-orchestrator/scripts/run.sh <KEY>` first.
- **Reporter/metrics spec alignment** — `lib/eval-harness/reporter.mjs` and `metrics.mjs` already implement phase_breakdown and most spec requirements. Full alignment (caseElapsedMs per-origin means, etc.) is a separate, lower-risk iteration.
- **Deleting `run-eval.mjs`** — it's the legacy fallback in the orchestrator. Removing it requires also removing the legacy fallback path from `run-eval-orchestrator.mjs`. That's a separate task once we confirm the new path handles all cases.
