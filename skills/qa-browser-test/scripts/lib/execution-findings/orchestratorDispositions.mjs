import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
import { captureCaseDisposition, isExcludedDisposition } from './caseDispositions.mjs'
import { describeSchedulingReason } from './dispositionReasons.mjs'
import { authoredDispositionReasons } from './authoredDispositionReasons.mjs'

async function captureAffected(input) {
  try { return await captureCaseDisposition(input) }
  catch (error) {
    if (error.code !== 'EXECUTION_FINDINGS_CAPTURE_PAUSED') throw error
    // The shared capture boundary persists and prints the bounded pause notice.
    // This case is already prevented/excluded; unrelated cases remain runnable.
    return { paused: true, unit_id: input.scenario.id }
  }
}
const originalReason = (scenario) => scenario.status_reason ?? scenario.skipped_reason ?? scenario.reason
  ?? (typeof scenario.testable === 'string' ? scenario.testable : undefined)
function exclusionReason(scenario, scope, candidates) {
  if (scenario.status === 'out_of_scope' && scope) {
    const names = candidates.filter((row) => scope.selected_ids.includes(row.id)).map((row) => row.title).filter(Boolean)
    return { code: 'EXECUTION_SCOPE_EXCLUDED', detail: `This run’s frozen scope selects ${names.join('; ') || 'Unavailable — selected full case names not supplied'}; this case was not selected.` }
  }
  if (originalReason(scenario) === 'producer_expected_absent') {
    return 'A prerequisite producer intentionally tests an absent control, so this dependent case will not receive its required output.'
  }
  return originalReason(scenario)
}

async function dispositionScenarios({ runDir, task, scenarios, scope, coverageManifest }) {
  const progress = await readProgressOrNull(runDir)
  const authored = authoredDispositionReasons(progress?.assembledText)
  const parsed = (progress?.parsed?.scenarios ?? []).map((row) => ({ ...row,
    reason: row.reason ?? row.skipped_reason ?? authored[row.id] }))
  const byId = new Map([...parsed, ...scenarios].map((row) => [row.id, row]))
  const taskById = new Map(task.scenarios.map((row) => [row.id, row]))
  for (const unit of coverageManifest?.execution_units ?? []) {
    if (unit.kind !== 'unsupported' || byId.has(unit.id)) continue
    const source = coverageManifest.source_scenarios?.find((row) => row.id === unit.source_scenario_id)
    byId.set(unit.id, { ...unit, title: source?.title, status: 'unsupported', reason: unit.reason })
  }
  return [...byId.values()].map((row) => {
    const current = taskById.get(row.id)
    if (isExcludedDisposition(row)) return row
    if (current?.status === 'out_of_scope') return { ...row, ...current }
    if (current && isExcludedDisposition(current)) return { ...row, ...current }
    if (scope && scope.selector?.kind !== 'all' && !scope.selected_ids.includes(row.id)) {
      return { ...row, status: 'out_of_scope', reason: `Excluded by frozen execution scope ${scope.expression}.` }
    }
    return row
  })
}

export async function captureOrchestratorDispositions({ runDir, task, scenarios, scope, coverageManifest, blocked = new Map(), now }) {
  const candidates = await dispositionScenarios({ runDir, task, scenarios, scope, coverageManifest })
  const results = []
  for (const scenario of candidates) {
    const category = isExcludedDisposition(scenario) ? 'excluded_case' : 'blocker'
    const scheduling = category === 'blocker' ? describeSchedulingReason(blocked.get(scenario.id), candidates) : null
    if (category === 'blocker' && !scheduling) continue
    const reason = scheduling ? { ...blocked.get(scenario.id), detail: scheduling.explanation } : exclusionReason(scenario, scope, candidates)
    results.push(await captureAffected({ runDir, scenario, category, reason, now,
      context: { run_id: task.run_id, mode: 'normal' },
      details: { next_action: scheduling?.next_action
        ?? `Resolve the deliberate ${scenario.status} decision for ${scenario.title ?? 'this case'} through its existing approval policy, then perform its intended actions.`,
      prerequisites: scenario.prerequisites } }))
  }
  return results
}
