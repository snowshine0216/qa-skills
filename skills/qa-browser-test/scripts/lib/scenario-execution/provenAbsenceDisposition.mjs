import { nowIso } from '../../../../../lib/json-io.mjs'
import { updateScenarioStatus } from '../run-context/workflowState.mjs'
import { isSchedulingBlocked } from '../coverage-contract/unitScheduling.mjs'
import { commitSyntheticScenario } from '../unit-commit/syntheticScenarioCommit.mjs'
import { attemptScratchDir } from '../unit-commit/unitContainer.mjs'
import { classifyProvenAbsence } from './provenAbsence.mjs'
import { persistExecutionScenarioSidecars } from './executionRequests.mjs'

function absenceReason(citation) {
  return {
    code: 'PROVEN_ABSENCE',
    detail: `Skipped browser dispatch because ${citation.proving_unit} already proved this control absent.`,
    proving_unit: citation.proving_unit,
    evidence: citation.evidence,
  }
}

function syntheticAbsenceResult(scenario, classification, recordedAt) {
  const statusReason = absenceReason(classification.citation)
  return {
    scenario_id: scenario.id,
    status: 'fail',
    failure_kind: 'product_assertion',
    status_reason: statusReason,
    started_at: recordedAt,
    completed_at: recordedAt,
    steps_total: classification.droppedChecks.length,
    steps_pass: 0,
    observations: [statusReason.detail],
    errors: [{
      code: 'UI_CONTROL_ABSENT',
      detail: statusReason.detail,
      proving_unit: classification.citation.proving_unit,
      evidence: classification.citation.evidence,
      dropped_checks: classification.droppedChecks,
    }],
  }
}

function syntheticAbsenceMeta(scenario, recordedAt) {
  return {
    scenario_id: scenario.id,
    agent_name: 'orchestrator',
    agent_runtime: 'synthetic',
    fallback_used: false,
    attempt: 0,
    synthetic: true,
    started_at: recordedAt,
    completed_at: recordedAt,
    findings_before: 0,
    findings_after: 0,
    findings_captured: 0,
    findings_synced_files: [],
    screenshots_count: 0,
    result_path: `scenarios/${scenario.id}/result.json`,
    usage_path: null,
    written_at: recordedAt,
  }
}

async function writeSyntheticAbsence(runDir, scenario, classification, recordedAt, generation) {
  await commitSyntheticScenario({
    runDir, scenario, generation, recordedAt,
    result: syntheticAbsenceResult(scenario, classification, recordedAt),
    meta: syntheticAbsenceMeta(scenario, recordedAt),
  })
}

function projectedScenario(scenario, classification) {
  if (classification.kind !== 'mixed') return scenario
  return {
    ...classification.scenario,
    proven_absence_projection: {
      schema_version: 1,
      dropped_checks: classification.droppedChecks,
      citation: classification.citation,
    },
  }
}

export async function applyProvenAbsenceSelection({
  runDir, task, eligible, registry, laneCount, generationFor = () => 1, now = nowIso(),
}) {
  const selections = eligible.reduce((state, scenario) => {
    const classification = classifyProvenAbsence(scenario, registry)
    if (classification.kind === 'skip') {
      return { ...state, synthetic: [...state.synthetic, { scenario, classification }] }
    }
    if (state.selected.length >= laneCount) return state
    return { ...state, selected: [...state.selected, projectedScenario(scenario, classification)] }
  }, { selected: [], synthetic: [] })

  let projectedTask = task
  for (const { scenario, classification } of selections.synthetic) {
    await writeSyntheticAbsence(runDir, scenario, classification, now, generationFor(scenario.id))
    projectedTask = updateScenarioStatus(projectedTask, scenario.id, 'fail', {
      status_reason: absenceReason(classification.citation),
    })
  }
  await persistExecutionScenarioSidecars(selections.selected.map((scenario) => ({
    scenario,
    scratchDir: attemptScratchDir(runDir, 'scenario', scenario.id, generationFor(scenario.id)),
  })))
  return {
    selected: selections.selected,
    synthetic: selections.synthetic.map(({ scenario }) => scenario),
    task: projectedTask,
  }
}

export function clearStaleSchedulingBlocks(task, selected, coverageManifest) {
  return selected.reduce((acc, scenario) => {
    const current = (acc.scenarios || []).find(({ id }) => id === scenario.id)
    if (!current || !isSchedulingBlocked(current)) return acc
    return updateScenarioStatus(acc, scenario.id, 'pending', { status_reason: undefined },
      coverageManifest ? { manifest: coverageManifest } : {})
  }, task)
}
