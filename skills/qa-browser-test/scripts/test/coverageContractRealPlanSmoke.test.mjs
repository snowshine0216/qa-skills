// Task 10 — guarded real-plan smoke: proves the coverage-contract v2 chain against the
// REAL BCIN-8337 / BCIN-8171 qa-plan-orchestrator artifacts, when present, and skips
// cleanly (never fails) when they are absent. Their objects_to_create.json files do NOT
// carry v2 fixture bindings (pre-existing QPO plans predating this feature; regenerating
// them is explicitly out of scope — see the plan's "Out of scope" list) — so:
//
//   Section 1 (pure parse, no bindings needed) — computable from parseQaPlan alone:
//     source scenario count, Applies-to/Iterates declaration-line counts, browser vs
//     unsupported unit counts (matrixExpansion.expandMatrix), declaring-scenario count,
//     and raw/deduplicated (dimension, value) member counts.
//   Section 2 (full manifest, needs bindings) — this file SYNTHESIZES a complete,
//     deterministic bindings set (one fixture per unique dimension) covering every
//     declared member from the REAL parsed plan, validated via validateFixtureCoverage
//     before buildManifest runs. This is TEST-ONLY SYNTHESIZED DATA — it exists only to
//     exercise buildManifest's master/secondary split and per-check fixture binding
//     (which depend on real scenario/matrix/iterates data, not on which fixture name is
//     used) — it is NOT real Stage-2 output and must never be mistaken for one.
//
// All numeric pins below are the exact figures already documented in the design spec's
// own Context section (see task-10-brief.md, "Whole-feature verification" pins 3-4).
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseQaPlan } from '../lib/parseQaPlan.mjs'
import { expandMatrix } from '../lib/matrixExpansion.mjs'
import { APPLIES_TO_RE } from '../lib/planGrammar.mjs'
import { validateFixtureCoverage } from '../lib/coverage-contract/fixtureCoverage.mjs'
import { buildManifest } from '../lib/coverage-contract/manifestBuilder.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')

const BCIN_8337_PATH = join(REPO_ROOT, 'output', 'qa-plan-orchestrator', 'BCIN-8337', 'qa_plan_final.md')
const BCIN_8171_PATH = join(REPO_ROOT, 'output', 'qa-plan-orchestrator', 'BCIN-8171', 'qa_plan_final.md')

// Pure: count `Applies to:` bullet lines in the raw markdown, reusing the real
// APPLIES_TO_RE grammar constant (planGrammar.mjs) rather than a hand-rolled pattern.
function countAppliesToLines(markdownText) {
  return markdownText.split('\n').filter((line) => {
    const m = line.match(/^\s*[-*]\s+(.*)$/)
    return m !== null && APPLIES_TO_RE.test(m[1])
  }).length
}

// Pure: mirrors manifestBuilder.mjs's collectMembers (not exported — this is a
// diagnostic count over the PARSED plan alone, independent of any manifest/binding
// concern; Section 2 below reuses this SAME function for its own synthesis so there is
// only ever one dedup algorithm in this file, per the task's "do not hand-roll a second
// dedup algorithm" instruction). Same dedup key as the real implementation: exact
// (dimension, value) match, first-declaration order preserved, per scenario.
function dedupeMembers(scenario) {
  const declared = (scenario.iterates || []).flatMap((iter) =>
    (iter.values || []).map((value) => ({ dimension: iter.dimension, value })))
  const seen = new Set()
  const members = []
  for (const m of declared) {
    const key = JSON.stringify([m.dimension, m.value])
    if (seen.has(key)) continue
    seen.add(key)
    members.push(m)
  }
  return { raw: declared.length, deduped: members }
}

function planWideMemberCounts(parsedPlan) {
  let raw = 0
  let deduped = 0
  for (const scenario of parsedPlan.scenarios) {
    const d = dedupeMembers(scenario)
    raw += d.raw
    deduped += d.deduped.length
  }
  return { raw, deduped }
}

// Test-only: one synthetic fixture per unique Iterates dimension (documented choice —
// fixture GROUPING, not fixture existence, is what drives the master/secondary split
// this section exercises; grouping itself derives from real matrix/masterMode data, not
// from which fixture name is used). NOT real Stage-2 output.
function slugFixtureName(dimension) {
  return `QA-Synthetic-${dimension.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`
}

function synthesizeBindings(parsedPlan) {
  const valuesByDimension = new Map()
  for (const scenario of parsedPlan.scenarios) {
    for (const iter of scenario.iterates || []) {
      const set = valuesByDimension.get(iter.dimension) || new Set()
      for (const v of iter.values || []) set.add(v)
      valuesByDimension.set(iter.dimension, set)
    }
  }
  const strategy_objects = [...valuesByDimension.entries()].map(([dimension, values]) => ({
    name: slugFixtureName(dimension),
    covers_iterates: [{ dimension, values: [...values] }],
  }))

  const seenBindingKeys = new Set()
  const iteration_fixture_bindings = []
  for (const scenario of parsedPlan.scenarios) {
    for (const iter of scenario.iterates || []) {
      for (const value of iter.values || []) {
        const key = JSON.stringify([scenario.id, iter.dimension, value])
        if (seenBindingKeys.has(key)) continue
        seenBindingKeys.add(key)
        iteration_fixture_bindings.push({
          source_scenario_id: scenario.id, dimension: iter.dimension, value,
          fixture_name: slugFixtureName(iter.dimension),
        })
      }
    }
  }
  return { standalone_files: [], strategy_objects, iteration_fixture_bindings }
}

function realPlanSuite(label, planPath, pins) {
  const planExists = existsSync(planPath)

  describe(`real-plan smoke — ${label} (${planExists ? 'present' : 'ABSENT — skipping'})`, () => {
    let planText
    let parsedPlan
    if (planExists) planText = readFileSync(planPath, 'utf8')

    it.skipIf(!planExists)(`Section 1 (pure parse): ${label} matches the documented source/Applies-to/unit pins`, () => {
      parsedPlan = parseQaPlan(planText)
      expect(parsedPlan.scenarios).toHaveLength(pins.sourceScenarios)

      const appliesToLines = countAppliesToLines(planText)
      expect(appliesToLines).toBe(pins.appliesToLines)

      const allUnits = parsedPlan.scenarios.flatMap((s) => expandMatrix(s))
      const browserUnits = allUnits.filter((u) => u.execution === 'browser').length
      const unsupportedUnits = allUnits.filter((u) => u.execution !== 'browser').length
      expect(browserUnits).toBe(pins.browserUnits)
      expect(unsupportedUnits).toBe(pins.unsupportedUnits)
    })

    it.skipIf(!planExists)(`Section 1 (pure parse): ${label} matches the documented declaring-scenario / member-dedup pins`, () => {
      parsedPlan = parseQaPlan(planText)
      const declaringScenarios = parsedPlan.scenarios.filter((s) => (s.iterates || []).length > 0)
      const declarationLines = declaringScenarios.reduce((sum, s) => sum + s.iterates.length, 0)
      expect(declaringScenarios).toHaveLength(pins.declaringScenarios)
      expect(declarationLines).toBe(pins.declarationLines)

      const { raw, deduped } = planWideMemberCounts(parsedPlan)
      expect(raw).toBe(pins.rawMembers)
      expect(deduped).toBe(pins.dedupedMembers)
    })

    it.skipIf(!planExists)(`Section 2 (synthesized bindings): ${label}'s synthesized fixture coverage validates ok`, () => {
      parsedPlan = parseQaPlan(planText)
      const objects = synthesizeBindings(parsedPlan)
      const coverage = validateFixtureCoverage(parsedPlan, objects)
      expect(coverage.missing).toEqual([])
      expect(coverage.dangling).toEqual([])
      expect(coverage.ok).toBe(true)
    })

    it.skipIf(!planExists)(`Section 2 (synthesized bindings): ${label} produces the documented master/secondary unit split`, () => {
      parsedPlan = parseQaPlan(planText)
      const objects = synthesizeBindings(parsedPlan)
      const manifest = buildManifest({
        parsedPlan, objectsToCreate: objects, envBuildIdentity: { env: 'real-plan-smoke', build: 'n/a' },
        policy: {}, contractVersion: 2,
      })

      expect(manifest.expected_counts.source_scenarios).toBe(pins.sourceScenarios)
      expect(manifest.expected_counts.browser_units).toBe(pins.browserUnits)
      expect(manifest.expected_counts.unsupported_units).toBe(pins.unsupportedUnits)
      expect(manifest.expected_counts.master_units).toBe(pins.masterUnits)
      expect(manifest.expected_counts.secondary_units).toBe(pins.secondaryUnits)
    })

    it.skipIf(!planExists)(`Section 2 (synthesized bindings): ${label} — every master check has a fixture_name and a check_id`, () => {
      parsedPlan = parseQaPlan(planText)
      const objects = synthesizeBindings(parsedPlan)
      const manifest = buildManifest({
        parsedPlan, objectsToCreate: objects, envBuildIdentity: { env: 'real-plan-smoke', build: 'n/a' },
        policy: {}, contractVersion: 2,
      })

      const masterChecks = manifest.checks.filter((c) => c.coverage_depth === 'master')
      expect(masterChecks.length).toBeGreaterThan(0)
      for (const check of masterChecks) {
        expect(check.check_id).toMatch(/^[0-9a-f]{64}$/)
        expect(check.fixture_name).toBeTruthy()
        expect(check.unit_id).toBeTruthy()
      }

      // The secondary canary count is derived only after validated fixture grouping
      // (never estimated from source count) — every fixture_groups[] entry's canary is
      // one of its own requiredCheckIds, and every declared secondary check belongs to
      // exactly one group.
      const secondaryChecks = manifest.checks.filter((c) => c.coverage_depth === 'secondary')
      if (secondaryChecks.length > 0) {
        expect(manifest.fixture_groups.length).toBeGreaterThan(0)
        for (const group of manifest.fixture_groups) {
          expect(group.requiredCheckIds).toContain(group.canaryCheckId)
        }
      }
    })
  })
}

realPlanSuite('BCIN-8337', BCIN_8337_PATH, {
  sourceScenarios: 77,
  appliesToLines: 77,
  browserUnits: 244,
  unsupportedUnits: 3,
  declaringScenarios: 48,
  declarationLines: 48,
  rawMembers: 54,
  dedupedMembers: 54,
  masterUnits: 143,
  secondaryUnits: 101,
})

realPlanSuite('BCIN-8171', BCIN_8171_PATH, {
  sourceScenarios: 59,
  appliesToLines: 51,
  browserUnits: 62,
  unsupportedUnits: 5,
  declaringScenarios: 20,
  declarationLines: 22,
  rawMembers: 73,
  dedupedMembers: 70,
  masterUnits: 62,
  secondaryUnits: 0,
})

// Duplicate-declaration pin (BCIN-8171): assert duplicate warnings don't duplicate
// checks. This is necessarily SCENARIO-SCOPED, not plan-wide: BCIN-8171 has three
// scenarios (scenario-31/36/37) whose master mode spans TWO browser surfaces
// (Library-Report AND Library-Dashboard, both mode=authoring) — each of those
// scenarios' deduplicated members get emitted once PER master unit, so a plan-wide
// "total master checks" sum is not directly comparable to the plan-wide "70
// deduplicated members" figure (that figure is a per-scenario dedup sum, Section 1).
// The two scenarios that actually carry a duplicate_declaration warning
// (scenario-12, scenario-25) have exactly ONE master unit each, so their own
// checks.length is a clean, unconfounded proof that a duplicate declaration collapses
// to ONE check, never two.
describe('real-plan smoke — BCIN-8171 duplicate-declaration pin', () => {
  const planExists = existsSync(BCIN_8171_PATH)

  it.skipIf(!planExists)('a scenario with a duplicated Iterates value emits ONE check per deduplicated member, not one per raw declaration', () => {
    const planText = readFileSync(BCIN_8171_PATH, 'utf8')
    const parsedPlan = parseQaPlan(planText)
    const objects = synthesizeBindings(parsedPlan)
    const manifest = buildManifest({
      parsedPlan, objectsToCreate: objects, envBuildIdentity: { env: 'real-plan-smoke', build: 'n/a' },
      policy: {}, contractVersion: 2,
    })

    const duplicateWarnings = manifest.warnings.filter((w) => w.kind === 'duplicate_declaration')
    expect(duplicateWarnings.length).toBeGreaterThan(0)

    const scenarioIdsWithDuplicates = [...new Set(duplicateWarnings.map((w) => w.source_scenario_id))]
    for (const scenarioId of scenarioIdsWithDuplicates) {
      const scenario = parsedPlan.scenarios.find((s) => s.id === scenarioId)
      const { raw, deduped } = dedupeMembers(scenario)
      expect(raw).toBeGreaterThan(deduped.length)

      const scenarioMasterChecks = manifest.checks.filter(
        (c) => c.source_scenario_id === scenarioId && c.coverage_depth === 'master')
      const masterUnitCount = new Set(scenarioMasterChecks.map((c) => c.unit_id)).size
      // Unconfounded only when this scenario has exactly one master unit — both
      // scenario-12 and scenario-25 (the two BCIN-8171 scenarios that actually
      // trigger this warning) satisfy that.
      expect(masterUnitCount).toBe(1)
      expect(scenarioMasterChecks.length).toBe(deduped.length)
      expect(scenarioMasterChecks.length).not.toBe(raw)
    }
  })
})
