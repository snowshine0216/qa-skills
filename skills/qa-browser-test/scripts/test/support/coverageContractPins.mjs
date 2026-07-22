// ONE implementation of the coverage-contract pin arithmetic, shared by:
//
//   - coverageContractRealPlanSmoke.test.mjs (asserts the committed pins), and
//   - scripts/refreshCoverageContractFixtures.mjs (recomputes them for review).
//
// Sharing matters: the pins in the test are only trustworthy if the number the
// refresh tool prints for review is produced by the SAME arithmetic. Two copies
// would let a reviewer approve a pin the test never actually computes.
//
// Everything here is pure — parse/expand/count over an in-memory plan string.
// No filesystem, no fixture paths, no committed-expectation writes.

import { parseQaPlan } from '../../lib/test-plan/parseQaPlan.mjs'
import { expandMatrix } from '../../lib/test-plan/matrixExpansion.mjs'
import { APPLIES_TO_RE } from '../../lib/test-plan/planGrammar.mjs'
import { validateFixtureCoverage } from '../../lib/coverage-contract/fixtureCoverage.mjs'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'

/**
 * Count `Applies to:` bullet lines in raw markdown, reusing the real
 * APPLIES_TO_RE grammar constant rather than a hand-rolled pattern.
 */
export function countAppliesToLines(markdownText) {
  return markdownText.split('\n').filter((line) => {
    const m = line.match(/^\s*[-*]\s+(.*)$/)
    return m !== null && APPLIES_TO_RE.test(m[1])
  }).length
}

/**
 * Mirrors manifestBuilder.mjs's collectMembers (not exported). Same dedup key as
 * the real implementation: exact (dimension, value) match, first-declaration
 * order preserved, per scenario.
 */
export function dedupeMembers(scenario) {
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

export function planWideMemberCounts(parsedPlan) {
  let raw = 0
  let deduped = 0
  for (const scenario of parsedPlan.scenarios) {
    const d = dedupeMembers(scenario)
    raw += d.raw
    deduped += d.deduped.length
  }
  return { raw, deduped }
}

function slugFixtureName(dimension) {
  return `QA-Synthetic-${dimension.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`
}

/**
 * Test-only: one synthetic fixture per unique Iterates dimension (documented
 * choice — fixture GROUPING, not fixture existence, drives the master/secondary
 * split; grouping derives from real matrix/masterMode data, not from which
 * fixture name is used). NOT real Stage-2 output.
 */
export function synthesizeBindings(parsedPlan) {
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

export function buildSmokeManifest(parsedPlan) {
  return buildManifest({
    parsedPlan,
    objectsToCreate: synthesizeBindings(parsedPlan),
    envBuildIdentity: { env: 'real-plan-smoke', build: 'n/a' },
    policy: {},
    contractVersion: 2,
  })
}

export function validateSmokeCoverage(parsedPlan) {
  return validateFixtureCoverage(parsedPlan, synthesizeBindings(parsedPlan))
}

/**
 * The complete pin set for one plan's bytes. This is the single definition of
 * "the pinned counts" — the test asserts against it, the refresh tool prints it.
 */
export function computePins(planText) {
  const parsedPlan = parseQaPlan(planText)
  const allUnits = parsedPlan.scenarios.flatMap((s) => expandMatrix(s))
  const declaringScenarios = parsedPlan.scenarios.filter((s) => (s.iterates || []).length > 0)
  const { raw, deduped } = planWideMemberCounts(parsedPlan)
  const manifest = buildSmokeManifest(parsedPlan)

  return {
    sourceScenarios: parsedPlan.scenarios.length,
    appliesToLines: countAppliesToLines(planText),
    browserUnits: allUnits.filter((u) => u.execution === 'browser').length,
    unsupportedUnits: allUnits.filter((u) => u.execution !== 'browser').length,
    declaringScenarios: declaringScenarios.length,
    declarationLines: declaringScenarios.reduce((sum, s) => sum + s.iterates.length, 0),
    rawMembers: raw,
    dedupedMembers: deduped,
    masterUnits: manifest.expected_counts.master_units,
    secondaryUnits: manifest.expected_counts.secondary_units,
  }
}
