// skills/qa-browser-test/scripts/lib/run-reporting/finalReportScenarios.mjs
// Split out of run-reporting/finalReportStage.mjs's runFinalReport: which scenarios the
// final report counts, and how they tally. Slice 6 (Task 11) of the runStage.mjs
// decomposition (see docs/2026-07-27-qa-browser-test-runstage-decomposition/) relocated
// the whole driver verbatim; this is the D3 / fix A1 / fix A2 denominator logic lifted
// back out of it, with the two decisions that were previously unreachable from a unit
// test — the synthesis of a missing unit's entry, and the status tally — now pure.
import { readJson } from '../../../../../lib/json-io.mjs'
import { scenarioContainerDir, unitResultPath, listUnitDirNames } from '../unit-commit/unitContainer.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'
import { isSchedulingBlocked } from '../coverage-contract/unitScheduling.mjs'
import { assertScenarioResultShape } from './scenarioResultShape.mjs'

// I/O: every unit's committed result.json, in sorted unit-directory order. Per-unit
// rework: results live under scenarios/<id>/result.json. A unit directory that produced
// no result.json contributes nothing — the planned-vs-actual reconciliation below is what
// stops it from silently vanishing from the report.
//
// Each result is shape-checked as it is read (issue #473). This is the earliest point that
// knows BOTH the bytes and the unit they came from, which is exactly what the bare
// `TypeError: (r.observations || []).map is not a function` that killed Stage 8 could not say.
export async function readUnitScenarioResults(runDir) {
  const ids = (await listUnitDirNames(runDir)).sort()
  const results = await Promise.all(ids.map(async (id) => {
    const result = await readJson(unitResultPath(scenarioContainerDir(runDir, id)), null)
    return result === null ? null : assertScenarioResultShape(result, id)
  }))
  return results.filter(Boolean)
}

// Pure: D3 + fix A2 (Task 5) — one synthesized entry per PLANNED scenario that produced no
// result.json, so a scenario stranded by an executor crash, an exhausted retry cap or a
// failed dependency still lands in the report's Total instead of disappearing from it and
// making a partially-broken run look clean.
//
// A unit the execution stage itself already persisted 'blocked' for, with a structured
// (machine-readable) status_reason, renders that reason verbatim; one with a genuinely
// absent result and no persisted reason keeps the generic synthesis.
export function synthesizeMissingResults({ plannedScenarios, resultIds }) {
  return plannedScenarios
    .filter((s) => !resultIds.has(s.id))
    .map((s) => (isSchedulingBlocked(s)
      ? {
          scenario_id: s.id,
          status: 'blocked',
          status_reason: s.status_reason,
          steps_pass: 0,
          steps_total: s.steps_total ?? 0,
          observations: [`Scenario blocked before dispatch: ${JSON.stringify(s.status_reason)}`],
        }
      : {
          scenario_id: s.id,
          status: 'blocked',
          status_reason: 'no result.json produced',
          steps_pass: 0,
          steps_total: s.steps_total ?? 0,
          observations: ['Scenario produced no result.json (executor crash, retry-cap exhausted, or stranded dependency) — counted as blocked.'],
        }))
}

// Pure: D3 — the report's Pass/Fail/Blocked tally. resolveScenarioStatus coerces a missing
// or off-enum status to 'blocked', never silently to 'pass', and it returns nothing outside
// that three-key enum, so every bucket the reduce touches is already seeded.
export function countScenarioStatuses(scenarioResults) {
  return scenarioResults.reduce((acc, r) => {
    const { status } = resolveScenarioStatus(r.status)
    return { ...acc, [status]: acc[status] + 1 }
  }, { pass: 0, fail: 0, blocked: 0 })
}

// I/O: the report's whole scenario picture — the results actually on disk, the planned set
// they are measured against, and the tally over both.
//
// Fix A1 (Task 2): for a v2 run the planned set resolves against the frozen manifest
// (resolvePlannedScenarios), never verbatim off task.scenarios, so a truncated or stale
// task.json projection can never undercount the report's denominator. v1 is byte-identical:
// with no manifest, resolvePlannedScenarios returns taskScenarios unchanged.
//
// `scenarioResults` is returned alongside `allScenarioResults` because the coverage wiring
// needs the REAL results only — a synthesized blocked entry has no check_results to flatten.
export async function collectScenarioTally({ runDir, taskScenarios, coverageManifest }) {
  const { resolvePlannedScenarios } = await import('./finalReportBuilder.mjs')
  const scenarioResults = await readUnitScenarioResults(runDir)
  const resultIds = new Set(scenarioResults.map((r) => r.scenario_id))
  const plannedScenarios = resolvePlannedScenarios({ manifest: coverageManifest, taskScenarios })
  const allScenarioResults = [...scenarioResults, ...synthesizeMissingResults({ plannedScenarios, resultIds })]
  return { scenarioResults, allScenarioResults, counts: countScenarioStatuses(allScenarioResults) }
}
