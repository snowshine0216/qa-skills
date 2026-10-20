import { summarizeProgressStatuses } from './progressStatus.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { deriveCheckResults, effectiveCheckStatus } from '../coverage-contract/checkResult.mjs'
import { scenarioContainerDir, unitCheckJournalPath } from '../unit-commit/unitContainer.mjs'

export function unitCreditStatus(checks, historical) {
  const required = checks.filter((c) => c.status_kind !== 'conditional' || effectiveCheckStatus(c) !== 'conditional')
  if (!required.length) return checks.length ? 'conditional' : historical
  if (required.some((c) => ['pending', 'in_progress', 'invalidated'].includes(effectiveCheckStatus(c)))) return 'pending'
  if (required.some((c) => ['fail', 'flaky'].includes(effectiveCheckStatus(c)))) return 'fail'
  if (required.some((c) => effectiveCheckStatus(c) === 'blocked')) return 'blocked'
  return required.every((c) => effectiveCheckStatus(c) === 'pass') ? 'pass' : 'pending'
}
export async function projectCheckpointCredit(runDir, parsed, context) {
  const scenarios = await Promise.all(parsed.scenarios.map(async (scenario) => {
    const journal = await readJson(unitCheckJournalPath(scenarioContainerDir(runDir, scenario.id)), [])
    if (!context.checkpointPresentation && !journal.some((event) => event.presentation_provenance)) return scenario
    const manifest = { ...context.coverageManifest, checks: context.coverageManifest.checks.filter((c) => c.unit_id === scenario.id) }
    const checks = deriveCheckResults(journal, manifest, context)
    const byId = new Map(checks.map((c) => [c.check_id, c]))
    return { ...scenario, credit_status: unitCreditStatus(checks, scenario.status),
      checks: scenario.checks.map((c) => ({ ...c, credit_status: byId.get(c.check_id)?.credit_status ?? 'pending',
        presentation_compatibility: byId.get(c.check_id)?.presentation_compatibility ?? 'unobserved' })) }
  }))
  return { ...parsed, scenarios, status_summary: summarizeProgressStatuses(scenarios.map((s) => ({ ...s, status: s.credit_status ?? s.status }))) }
}
export async function currentCheckpointResults(runDir, manifest, context = {}) {
  const groups = await Promise.all((manifest.execution_units || []).filter((u) => u.kind === 'browser').map(async (u) => {
    const journal = await readJson(unitCheckJournalPath(scenarioContainerDir(runDir, u.id)), [])
    return deriveCheckResults(journal, { ...manifest, checks: manifest.checks.filter((c) => c.unit_id === u.id) }, context)
  }))
  return groups.flat()
}

// Refresh only units with presentation-aware authority. Unaffected legacy result
// rows remain supported even when their original journals are unavailable.
export async function refreshCheckpointResults(runDir, manifest, cached, progress) {
  const credited = new Set((progress?.parsed?.scenarios || [])
    .filter((scenario) => scenario.credit_status !== undefined).map((scenario) => scenario.id))
  const checks = new Map((manifest.checks || []).map((check) => [check.check_id, check]))
  const recorded = new Set(cached.filter((row) => row.presentation_provenance)
    .map((row) => row.unit_id ?? checks.get(row.check_id)?.unit_id))
  const units = (manifest.execution_units || []).filter((unit) => unit.kind === 'browser'
    && (progress?.checkpointPresentation || credited.has(unit.id) || recorded.has(unit.id)))
  if (!units.length) return cached
  const refreshing = new Set(units.map((unit) => unit.id))
  const retained = cached.filter((row) => !refreshing.has(row.unit_id ?? checks.get(row.check_id)?.unit_id))
  const fresh = await currentCheckpointResults(runDir, { ...manifest, execution_units: units }, progress ?? {})
  return [...retained, ...fresh]
}

export function refreshTaskCredit(task, progress) {
  const current = new Map((progress?.parsed?.scenarios || []).map((s) => [s.id, s]))
  return (task.scenarios || []).map((s) => {
    const { credit_status: cached, ...historical } = s
    const fresh = current.get(s.id)
    return fresh?.credit_status !== undefined ? { ...historical, credit_status: fresh.credit_status } : historical
  })
}

export function effectiveSetupJournal(journal, manifest, { checkpointPresentation = null } = {}) {
  if (!checkpointPresentation) return journal.map((event) => event.presentation_provenance ? { ...event, status: 'pending' } : event)
  const byId = new Map((manifest?.checks || []).map((check) => [check.check_id, check]))
  return journal.map((event) => {
    const check = byId.get(event.check_id)
    const row = check ? deriveCheckResults([event], { ...manifest, checks: [check] }, { checkpointPresentation })[0] : null
    return { ...event, status: effectiveCheckStatus(row) ?? 'pending' }
  })
}
