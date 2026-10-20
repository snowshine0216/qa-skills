import { readJson } from '../../../../../lib/json-io.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { scenarioContainerDir, unitResultPath } from '../unit-commit/unitContainer.mjs'
import {
  noResultProjection, pendingProjection, projectResult, statusText, stripLegacyResultStubs,
} from './progressGroundTruth.mjs'
import { parseTestProgress } from './parseTestProgress.mjs'
import {
  UNIT_STATUS_LABEL, tickUnitSetupSteps, updateCheckBoxById, updateScenarioStatus,
  updateScenarioStepBoxes, updateStatusSummary, updateUnitStatus,
} from './progressMdWriter.mjs'
import { readProgress, writeLegacyProgress } from './progressRepository.mjs'
import { mutateProgressUnit } from './progressStore.mjs'
import { filterCurrentGenerationResults } from '../unit-commit/currentGenerationFence.mjs'

async function loadUnitProjections(runDir, units) {
  const events = await readEvents(runDir, { strict: true })
  const dispatched = new Set(events
    .filter((event) => event.kind === 'scenario_start' && event.stage === 'execution')
    .map((event) => event.scenario_id))
  const candidates = await Promise.all(units.map(async (unit) => {
    const containerDir = scenarioContainerDir(runDir, unit.id)
    const result = await readJson(unitResultPath(containerDir), null)
    return { id: unit.id, unit, result }
  }))
  const admitted = await filterCurrentGenerationResults({
    kind: 'scenario', results: candidates.filter(({ result }) => result), events,
  })
  const resultByUnitId = new Map(admitted.map(({ id, result }) => [id, result]))
  const entries = candidates.map(({ unit }) => {
    const result = resultByUnitId.get(unit.id)
    if (!result && dispatched.has(unit.id)) return [unit.id, noResultProjection()]
    if (!result && !['pending', 'skipped', 'reference'].includes(unit.status)) {
      return [unit.id, pendingProjection()]
    }
    if (!result) return null
    return [unit.id, projectResult(result)]
  })
  return new Map(entries.filter(Boolean))
}

function applyProjectionToMonolith(markdown, unitId, projection) {
  const label = UNIT_STATUS_LABEL[projection.status]
  const withStatus = updateScenarioStatus(markdown, unitId, statusText(label, projection.reason))
  const withSteps = updateScenarioStepBoxes(withStatus, unitId, {
    status: projection.status,
    stepsTotal: projection.stepsTotal,
    stepsPass: projection.stepsPass,
  })
  return projection.checkResults.reduce(
    (text, check) => updateCheckBoxById(text, check.check_id, check.status),
    withSteps,
  )
}

export async function reconcileV2Monolith(runDir, markdown, parsed) {
  const projections = await loadUnitProjections(runDir, parsed.scenarios)
  const reconciled = [...projections.entries()].reduce(
    (text, [unitId, projection]) => applyProjectionToMonolith(text, unitId, projection),
    stripLegacyResultStubs(markdown),
  )
  const counts = parseTestProgress(reconciled).status_summary
  const withSummary = updateStatusSummary(reconciled, {
    total: counts.total,
    completed: counts.completed,
    failed: counts.failed,
    blocked: counts.blocked,
    noResult: counts.no_result,
    pending: counts.pending,
  })
  await writeLegacyProgress(runDir, withSummary)
  return { scenariosUpdated: projections.size, counts }
}

function applyProjectionToBlock(block, projection, options) {
  const withStatus = updateUnitStatus(block, projection.status, projection.reason)
  const withSteps = tickUnitSetupSteps(withStatus, {
    status: projection.status, stepsPass: projection.stepsPass,
  })
  return projection.checkResults.reduce(
    (text, check) => updateCheckBoxById(text, check.check_id, check.status, options),
    withSteps,
  )
}

export async function reconcileSharded(runDir, parsed) {
  const progress = await readProgress(runDir)
  const projections = await loadUnitProjections(runDir, parsed.scenarios)
  const alreadyTerminal = parsed.scenarios.filter(
    (unit) => !projections.has(unit.id) && unit.status !== 'pending',
  ).length
  for (const [unitId, projection] of projections) {
    await mutateProgressUnit(runDir, unitId, 'runtime', (block) =>
      applyProjectionToBlock(block, projection, { ...progress, unitId }))
  }
  const { parsed: finalParsed } = await readProgress(runDir)
  return {
    scenariosUpdated: projections.size + alreadyTerminal,
    counts: finalParsed.status_summary,
  }
}
