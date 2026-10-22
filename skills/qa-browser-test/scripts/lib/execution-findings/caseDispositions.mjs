import { createHash } from 'node:crypto'
import { captureExecutionFinding } from './lifecycle.mjs'

const identity = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24)
const reasonText = (reason) => typeof reason === 'string' ? reason : typeof reason?.detail === 'string'
  ? reason.detail : 'Unavailable — the scheduler has not supplied a human explanation yet.'
const plannedSteps = (scenario) => [...(scenario.setup_steps ?? []), ...(scenario.steps ?? []), ...(scenario.checks ?? [])]
const actionText = (step) => typeof step === 'string' ? step : step.action ?? step.description
const intendedSteps = (scenario) => plannedSteps(scenario).filter((step) => !step.done).map(actionText).filter(Boolean)
function evidenceLimits(scenario) {
  const completed = plannedSteps(scenario).filter((step) => step.done).map(actionText).filter(Boolean)
  return `Plan and dispatch progress are not browser evidence; browser trial counts, actions and current UI state are unavailable from scheduling and require observation.${completed.length
    ? ` The progress record marks these actions completed: ${completed.join('; ')}. Their browser execution is unverified here.` : ''}`
}
const exclusions = new Set(['out_of_scope', 'skipped', 'deferred', 'manual_only', 'manual-only', 'unsupported'])
export const isExcludedDisposition = (scenario) => exclusions.has(scenario.status)

export async function captureCaseDisposition({ runDir, scenario, reason, category = 'blocker',
  context = {}, details = {}, relatedRecords = [], now, secrets, onFailure }) {
  const name = scenario.title ?? scenario.name ?? 'Unavailable — full case name has not been supplied.'
  const explanation = reasonText(reason)
  const finding = { category, record_id: identity(category, scenario.id, reason?.code ?? scenario.status),
    title: `${name} — ${category === 'blocker' ? 'execution prevented' : scenario.status}`,
    context: { mode: 'normal', ...context, unit_id: scenario.id },
    affected_cases: [{ id: scenario.id, name }], original_disposition: scenario.status ?? 'pending',
    decision_reason: explanation, related_records: relatedRecords,
    prerequisites: scenario.prerequisites, object_names: scenario.object_names,
    intended_steps: intendedSteps(scenario), expected: scenario.expected,
    actual: `${category === 'blocker' ? 'Execution prevented' : 'Deliberately unexecuted'}: ${explanation}`,
    disposition: `${scenario.status ?? 'pending'}; ${explanation}`,
    observation: `${explanation} ${evidenceLimits(scenario)}`, ...details }
  return captureExecutionFinding({ runDir, finding: { ...finding,
    observation_id: details.observation_id ?? identity(finding.record_id, finding) }, now, secrets, onFailure })
}

// A caller must supply the shared observation explicitly; similar scheduler strings
// alone never establish that two cases have the same cause.
export async function captureObservedOutage({ runDir, issue, cases, now, secrets, onFailure }) {
  const saved = await captureExecutionFinding({ runDir, now, secrets, onFailure,
    finding: { ...issue, category: 'issue', affected_cases: cases.map(({ scenario }) =>
      ({ id: scenario.id, name: scenario.title ?? scenario.name })) } })
  const relatedRecords = [{ record_id: saved.record_id, category: 'issue', title: issue.title }]
  const blockers = []
  for (const item of cases) blockers.push(await captureCaseDisposition({
    ...item, runDir, relatedRecords, now, secrets, onFailure }))
  return { issue: saved, blockers }
}
