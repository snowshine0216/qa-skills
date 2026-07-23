// Task 10 — real-plan smoke: proves the coverage-contract v2 chain against REAL
// BCIN-8337 / BCIN-8171 qa-plan-orchestrator plans.
//
// FIXTURE SOURCE (drift-remediation plan §2.3/§2.4): the plans are read from
// COMMITTED, checksummed fixtures under
// `fixtures/coverage-contract-real-plans/<KEY>/`, never from the developer's
// mutable `output/qa-plan-orchestrator/` tree.
//
// The previous form read that live output tree and used `it.skipIf(!planExists)`
// so it "passed" by silently skipping. On any checkout without those local run
// artifacts — including this one — the entire suite evaporated: ten assertions
// reported green while proving nothing. A contract test that cannot fail is not
// a contract test, so the skip is gone: the fixtures are committed, so absence
// is now a hard error.
//
// Each fixture carries an adjacent `provenance.json` recording the reviewed
// source artifact, its SHA-256, and the pins below. `fixtureProvenance.test.mjs`
// fails if fixture bytes and that record ever diverge. Refresh is manual and
// diff-reviewed via `scripts/refreshCoverageContractFixtures.mjs` — never by a
// test run.
//
// The pins are NOT copied blindly from the old mutable-output run. They were
// recomputed mechanically from these frozen bytes by the shared
// `support/coverageContractPins.mjs` module (the same one the refresh tool
// prints for review) and came out identical to the previously asserted figures,
// which is what identifies these bytes as the artifact the shipped contract was
// reviewed against.
//
// Their objects_to_create.json files do NOT carry v2 fixture bindings
// (pre-existing QPO plans predating this feature; regenerating them is
// explicitly out of scope) — so:
//
//   Section 1 (pure parse, no bindings needed) — computable from parseQaPlan
//     alone: source scenario count, Applies-to/Iterates declaration-line counts,
//     browser vs unsupported unit counts, declaring-scenario count, and
//     raw/deduplicated (dimension, value) member counts.
//   Section 2 (full manifest, needs bindings) — SYNTHESIZES a complete,
//     deterministic bindings set (one fixture per unique dimension) covering
//     every declared member from the REAL parsed plan, validated via
//     validateFixtureCoverage before buildManifest runs. This is TEST-ONLY
//     SYNTHESIZED DATA: it exercises buildManifest's master/secondary split and
//     per-check fixture binding (which depend on real scenario/matrix/iterates
//     data, not on which fixture name is used). It is NOT real Stage-2 output
//     and must never be mistaken for one.
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseQaPlan } from '../lib/test-plan/parseQaPlan.mjs'
import {
  computePins,
  dedupeMembers,
  buildSmokeManifest,
  validateSmokeCoverage,
} from './support/coverageContractPins.mjs'

// File-relative: identical whether the run starts at the repository root or in
// skills/qa-browser-test (drift-remediation plan §3.2). Never process.cwd().
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const FIXTURE_ROOT = join(SCRIPT_DIR, 'fixtures', 'coverage-contract-real-plans')

function loadFixturePlan(featureKey) {
  const dir = join(FIXTURE_ROOT, featureKey)
  const provenancePath = join(dir, 'provenance.json')
  // Hard failure, never a skip: these fixtures are committed, so a missing one
  // is a broken checkout or a bad merge — exactly what this test should catch.
  if (!existsSync(provenancePath)) {
    throw new Error(`Missing committed fixture provenance for ${featureKey} at ${provenancePath}`)
  }
  const provenance = JSON.parse(readFileSync(provenancePath, 'utf8'))
  const planPath = join(dir, provenance.fixture_file)
  if (!existsSync(planPath)) {
    throw new Error(`Missing committed fixture plan for ${featureKey} at ${planPath}`)
  }
  return { planText: readFileSync(planPath, 'utf8'), provenance }
}

function realPlanSuite(label, pins) {
  describe(`real-plan smoke — ${label} (committed fixture)`, () => {
    const { planText, provenance } = loadFixturePlan(label)

    it(`${label}: the committed fixture is the one this suite pins`, () => {
      expect(provenance.feature_key).toBe(label)
      // The pins asserted below must be the pins the provenance record approved.
      expect(provenance.pins).toEqual(pins)
    })

    it(`Section 1 (pure parse): ${label} matches the documented source/Applies-to/unit pins`, () => {
      const computed = computePins(planText)
      expect(computed.sourceScenarios).toBe(pins.sourceScenarios)
      expect(computed.appliesToLines).toBe(pins.appliesToLines)
      expect(computed.browserUnits).toBe(pins.browserUnits)
      expect(computed.unsupportedUnits).toBe(pins.unsupportedUnits)
    })

    it(`Section 1 (pure parse): ${label} matches the documented declaring-scenario / member-dedup pins`, () => {
      const computed = computePins(planText)
      expect(computed.declaringScenarios).toBe(pins.declaringScenarios)
      expect(computed.declarationLines).toBe(pins.declarationLines)
      expect(computed.rawMembers).toBe(pins.rawMembers)
      expect(computed.dedupedMembers).toBe(pins.dedupedMembers)
    })

    it(`Section 2 (synthesized bindings): ${label}'s synthesized fixture coverage validates ok`, () => {
      const coverage = validateSmokeCoverage(parseQaPlan(planText))
      expect(coverage.missing).toEqual([])
      expect(coverage.dangling).toEqual([])
      expect(coverage.ok).toBe(true)
    })

    it(`Section 2 (synthesized bindings): ${label} produces the documented master/secondary unit split`, () => {
      const manifest = buildSmokeManifest(parseQaPlan(planText))
      expect(manifest.expected_counts.source_scenarios).toBe(pins.sourceScenarios)
      expect(manifest.expected_counts.browser_units).toBe(pins.browserUnits)
      expect(manifest.expected_counts.unsupported_units).toBe(pins.unsupportedUnits)
      expect(manifest.expected_counts.master_units).toBe(pins.masterUnits)
      expect(manifest.expected_counts.secondary_units).toBe(pins.secondaryUnits)
    })

    it(`Section 2 (synthesized bindings): ${label} — every master check has a fixture_name and a check_id`, () => {
      const manifest = buildSmokeManifest(parseQaPlan(planText))

      // Fix A3 part 2 (Task 7): real production plans have plenty of zero-iteration
      // scenarios (no Iterates: declaration) whose Given/When/Then steps now also
      // generate ACCEPTANCE checks (check_kind: 'acceptance') alongside the pre-existing
      // iteration checks — on a master unit, both kinds share coverage_depth: 'master'.
      // synthesizeBindings (this suite's TEST-ONLY fixture data) only ever populates
      // iteration_fixture_bindings, never acceptance_fixture_bindings, so every
      // acceptance check here is legitimately unbound (fixture_name: null) — that is not
      // a defect, see fixtureCoverage.test.mjs's "unbound zero-iteration scenario is
      // legal" coverage. This assertion is about iteration checks' fixture-binding
      // invariant specifically, so it scopes to check_kind === 'iteration'.
      const masterChecks = manifest.checks.filter((c) => c.coverage_depth === 'master' && c.check_kind === 'iteration')
      expect(masterChecks.length).toBeGreaterThan(0)
      for (const check of masterChecks) {
        expect(check.check_id).toMatch(/^[0-9a-f]{64}$/)
        expect(check.fixture_name).toBeTruthy()
        expect(check.unit_id).toBeTruthy()
      }

      // The secondary canary count is derived only after validated fixture
      // grouping (never estimated from source count) — every fixture_groups[]
      // entry's canary is one of its own requiredCheckIds, and every declared
      // secondary check belongs to exactly one group.
      const secondaryChecks = manifest.checks.filter((c) => c.coverage_depth === 'secondary' && c.check_kind === 'iteration')
      if (secondaryChecks.length > 0) {
        expect(manifest.fixture_groups.length).toBeGreaterThan(0)
        for (const group of manifest.fixture_groups) {
          expect(group.requiredCheckIds).toContain(group.canaryCheckId)
        }
      }
    })
  })
}

realPlanSuite('BCIN-8337', {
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

realPlanSuite('BCIN-8171', {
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
  const { planText } = loadFixturePlan('BCIN-8171')

  it('a scenario with a duplicated Iterates value emits ONE check per deduplicated member, not one per raw declaration', () => {
    const parsedPlan = parseQaPlan(planText)
    const manifest = buildSmokeManifest(parsedPlan)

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
