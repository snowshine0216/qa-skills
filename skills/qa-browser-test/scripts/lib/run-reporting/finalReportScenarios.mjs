// skills/qa-browser-test/scripts/lib/run-reporting/finalReportScenarios.mjs
// Split out of run-reporting/finalReportStage.mjs's runFinalReport: which scenarios the
// final report counts, and how they tally. Slice 6 (Task 11) of the runStage.mjs
// decomposition (see docs/2026-07-27-qa-browser-test-runstage-decomposition/) relocated
// the whole driver verbatim; this is the D3 / fix A1 / fix A2 denominator logic lifted
// back out of it, with the two decisions that were previously unreachable from a unit
// test — the synthesis of a missing unit's entry, and the status tally — now pure.
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { scenarioContainerDir, unitResultPath, listUnitDirNames } from '../unit-commit/unitContainer.mjs'
import { V3_JOURNAL_FILENAME } from '../coverage-contract/v3ExecutionRuntime.mjs'
import { resolveScenarioStatus, SCENARIO_RESULT_STATUSES } from '../scenario-execution/scenarioStatus.mjs'
import { isSchedulingBlocked } from '../coverage-contract/unitScheduling.mjs'
import { assertScenarioResultShape } from './scenarioResultShape.mjs'
import { resolvePlannedScenarios } from './plannedScenarios.mjs'
import { buildReportFamilies } from './reportFamilies.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { filterCurrentGenerationResults } from '../unit-commit/currentGenerationFence.mjs'

// I/O: every unit's committed result.json, in sorted unit-directory order. Per-unit
// rework: results live under scenarios/<id>/result.json. A unit directory that produced
// no result.json contributes nothing — the planned-vs-actual reconciliation below is what
// stops it from silently vanishing from the report.
//
// Each result is shape-checked as it is read (issue #473). This is the earliest point that
// knows BOTH the bytes and the unit they came from, which is exactly what the bare
// `TypeError: (r.observations || []).map is not a function` that killed Stage 8 could not say.
export async function readUnitScenarioResults(runDir, { unitIds = null } = {}) {
  const selectedIds = unitIds === null ? null : new Set(unitIds)
  const ids = (await listUnitDirNames(runDir))
    .filter((id) => selectedIds === null || selectedIds.has(id))
    .sort()
  const candidates = await Promise.all(ids.map(async (id) => ({
    id,
    result: await readJson(unitResultPath(scenarioContainerDir(runDir, id)), null),
  })))
  const admitted = await filterCurrentGenerationResults({
    kind: 'scenario', results: candidates, events: await readEvents(runDir),
  })
  return admitted
    .map(({ id, result }) => assertScenarioResultShape(result, id))
    .filter(Boolean)
}

// Pure (#470): the canaries that correctly NEVER RAN — declared `conditional` in the frozen
// manifest and carrying ZERO journal events. A mandatory canary unlocks only on its master's
// pass (campaignScheduler.activationEventsAfterMasterPass); when the master never passes, the
// canary stays dormant, and `conditional` is deliberately excluded from the completion
// blockers because that is an expected terminal state, not a failure.
//
// Zero events is the tell that separates this from a crash: a crashed executor leaves a
// scenario_start with no matching scenario_end, so it has events. BCIN-8194's CMP-8:canary-1
// had none at all — across all 452 journal events — and was still reported as MISSING_RESULT
// with an "executor crash" guess attached.
export function dormantConditionalCanaries({ coverageManifest, journalEvents }) {
  const journaled = new Set((journalEvents ?? []).map((e) => e.unit_id))
  return (coverageManifest?.execution_units ?? [])
    .filter((u) => u.role === 'canary' && u.initial_status === 'conditional' && !journaled.has(u.unit_id))
    .map((u) => ({ unit_id: u.unit_id, master_unit_id: `${u.campaign_id}:master` }))
}

// Pure: D3 + fix A2 (Task 5) — one synthesized entry per PLANNED scenario that produced no
// result.json, so a scenario stranded by an executor crash, an exhausted retry cap or a
// failed dependency still lands in the report's Total instead of disappearing from it and
// making a partially-broken run look clean.
//
// Three branches, because "no result.json" has three different meanings:
//   dormant canary  — it was never supposed to run (#470). Named as CONDITIONAL, with the
//                     master that did not pass, and NO crash speculation.
//   scheduling-blocked — the execution stage already persisted a structured, machine-readable
//                     status_reason; render it verbatim.
//   genuinely absent — keep the generic synthesis, speculation included. That speculation is
//                     correct here and must not be softened into a blanket excuse.
export function synthesizeMissingResults({ plannedScenarios, resultIds, dormantCanaries = [] }) {
  const dormantByUnitId = new Map(dormantCanaries.map((d) => [d.unit_id, d.master_unit_id]))
  return plannedScenarios
    .filter((s) => !resultIds.has(s.id))
    .map((s) => {
      // `result_absent` marks every entry this function invents, on all three
      // branches. It is what lets a report builder tell "this scenario ran and
      // recorded nothing" — a finding about the executor — from "this scenario
      // never ran", which is a finding about the schedule and has no executor to
      // blame. The Verification Detail section reported BCIN-8194's gap as 21 of
      // 23 when 7 of those never ran; the real executor gap was 14 of 16.
      //
      // An EXPLICIT marker rather than an inference from `status_reason`: that
      // field belongs to the workflow state (task.scenarios), a real result.json
      // has never carried it, and keying on "a field results happen not to have"
      // is a rule that goes wrong silently the first time one does.
      const base = { scenario_id: s.id, result_absent: true, steps_pass: 0, steps_total: s.steps_total ?? 0 }
      if (s.status === 'out_of_scope') {
        return {
          ...base,
          status: 'out_of_scope',
          status_reason: s.status_reason ?? 'excluded by frozen execution scope',
          observations: ['Scenario was excluded by the frozen execution scope; no result.json was expected.'],
        }
      }
      if (dormantByUnitId.has(s.id)) {
        const master = dormantByUnitId.get(s.id)
        return {
          ...base,
          status: 'conditional',
          status_reason: `never unlocked — master ${master} did not pass`,
          observations: [`Conditional canary never activated: its master ${master} never reached master_pass, so it was never dispatched. Not a failure — no result.json was ever expected.`],
        }
      }
      if (isSchedulingBlocked(s)) {
        return {
          ...base,
          status: 'blocked',
          status_reason: s.status_reason,
          observations: [`Scenario blocked before dispatch: ${JSON.stringify(s.status_reason)}`],
        }
      }
      return {
        ...base,
        status: 'blocked',
        status_reason: 'no result.json produced',
        observations: ['Scenario produced no result.json (executor crash, retry-cap exhausted, or stranded dependency) — counted as blocked.'],
      }
    })
}

// Pure: D3 — the report's status tally. Buckets are seeded from the legal result enum plus
// `conditional`, rather than a hardcoded three-key literal: `unsupported` became a legal
// result status under #469 and `conditional` is synthesized above, and a literal would have
// tallied either onto `undefined + 1` = NaN. resolveScenarioStatus still coerces a missing or
// off-enum status to 'blocked', never silently to 'pass'.
const REPORTED_STATUSES = [...SCENARIO_RESULT_STATUSES, 'conditional', 'out_of_scope']

export function countScenarioStatuses(scenarioResults) {
  const seeded = Object.fromEntries(REPORTED_STATUSES.map((s) => [s, 0]))
  return scenarioResults.reduce((acc, r) => {
    // A synthesized dormant canary is not an executor verdict, so it never goes through
    // resolveScenarioStatus (which would coerce it to 'blocked' — the #470 misreport).
    const status = ['conditional', 'out_of_scope'].includes(r.status)
      ? r.status
      : resolveScenarioStatus(r.status).status
    return { ...acc, [status]: acc[status] + 1 }
  }, seeded)
}

// Pure: capture failures are instrumentation evidence, never scenario outcomes. Count only
// the committed arrays on real results; synthesized missing-result entries contribute zero.
export function countCaptureFailures(scenarioResults) {
  return scenarioResults.reduce(
    (count, result) => count + (Array.isArray(result.capture_failures) ? result.capture_failures.length : 0),
    0,
  )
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
  const scenarioResults = await readUnitScenarioResults(runDir)
  const resultIds = new Set(scenarioResults.map((r) => r.scenario_id))
  const plannedScenarios = resolvePlannedScenarios({ manifest: coverageManifest, taskScenarios })
  // The v3 journal is what distinguishes a dormant canary from a crash (#470). Absent for a
  // v1/v2 run, which yields no dormant canaries and the pre-#470 behaviour exactly.
  const journal = await readJson(join(runDir, V3_JOURNAL_FILENAME), null)
  const dormantCanaries = dormantConditionalCanaries({
    coverageManifest, journalEvents: journal?.events ?? [],
  })
  const allScenarioResults = [
    ...scenarioResults,
    ...synthesizeMissingResults({ plannedScenarios, resultIds, dormantCanaries }),
  ]
  return {
    scenarioResults,
    allScenarioResults,
    counts: countScenarioStatuses(allScenarioResults),
    captureFailureCount: countCaptureFailures(scenarioResults),
    // S5.1 (qbt-report-families/v1): pure, from values already read — no new I/O.
    families: buildReportFamilies({ coverageManifest, plannedScenarios }),
  }
}
