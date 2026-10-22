import { collectExecutionFindingReport, formatExecutionFindingReport } from './executionFindingReports.mjs'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import {
  scenarioContainerDir, unitResultPath,
} from '../unit-commit/unitContainer.mjs'
import {
  readUnitScenarioResults, synthesizeMissingResults,
} from './finalReportScenarios.mjs'

export function authoringSiblingIds(selectedIds) {
  const ids = Array.isArray(selectedIds) ? selectedIds : []
  const selected = new Set(ids)
  return [...new Set(
    ids
      .filter((id) => typeof id === 'string' && id.includes('--consumption'))
      .map((id) => id.replace('--consumption', '--authoring'))
      .filter((id) => !selected.has(id)),
  )]
}

export async function admitReproScenarioResults({ runDir, taskScenarios, selectedScenarios }) {
  const selectedIds = selectedScenarios.map((scenario) => scenario.id)
  const admittedResults = await readUnitScenarioResults(runDir, {
    unitIds: [...selectedIds, ...authoringSiblingIds(selectedIds)],
  })
  const admittedIds = new Set(admittedResults.map((result) => result.scenario_id))
  const rejectedScenarios = selectedScenarios.filter((scenario) => (
    existsSync(unitResultPath(scenarioContainerDir(runDir, scenario.id)))
      && !admittedIds.has(scenario.id)
  ))
  const rejectedResults = synthesizeMissingResults({
    plannedScenarios: rejectedScenarios,
    resultIds: new Set(),
  })
  const rejectedIds = new Set(rejectedResults.map((result) => result.scenario_id))
  const reportScenarios = taskScenarios.map((scenario) => ({
    ...scenario,
    ...(rejectedIds.has(scenario.id) ? { status: 'blocked' } : {}),
  }))
  const resultsById = new Map(
    [...admittedResults, ...rejectedResults].map((result) => [result.scenario_id, result]),
  )
  return { reportScenarios, resultsById }
}

export async function writeNoFailuresReproReport({ runId, runDir, reportPath }) {
  await mkdir(runDir, { recursive: true })
  const findings = formatExecutionFindingReport(collectExecutionFindingReport(runDir))
  await writeFile(reportPath, `# QA Re-verification Report — ${runId}\n\nNo failed or blocked scenarios in this run.\n\n${findings}`, 'utf8')
  return { manifestPath: null, reportPath }
}
