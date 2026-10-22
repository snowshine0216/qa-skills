import { validateFinding } from '../execution-findings/validation.mjs'
import { restoreFindingMetadata } from '../execution-findings/recordIdentity.mjs'
import { findingMatchesUnit, routingMetadata } from '../execution-findings/unitIdentity.mjs'
import { readExecutionFindings } from '../execution-findings/storage.mjs'
import { renderFinding } from '../execution-findings/presentation.mjs'
import { findingReadiness } from '../execution-findings/model.mjs'
import { redactReportValue } from './reportRedaction.mjs'
import { runtimeSecrets } from '../execution-findings/redaction.mjs'

export const EXECUTION_FINDING_REPORT_RULES = `Execution findings are operational history, independent of test status and coverage.
Include an Execution findings section linking the run-relative index and every applicable record, including recovered/resolved issues.
Re-verification dossiers retain their failed/blocked scope; recovered passing cases and exclusions need no new dossier.
Every detailed reproduction/resume manifest account and applicable dossier must stand alone: full observed object/folder/filter names,
exact safe URL, actual observed username/role, environment/project/build, prerequisites and current state;
one action per numbered step with literal UI labels, menu paths and values; expected and actual results inline;
reset/cleanup, exact next action, original disposition/reason, qualified trial counts, controls and limitations.
Repeat necessary case context for blockers/exclusions even when a shared issue is linked. Separate actual actions from intended unattempted steps.
Internal IDs remain metadata; unexplained observation IDs, fixture aliases, acceptance codes or a shared contract cannot replace prose.
Supporting Evidence links are optional proof; understanding and executing the account must not require opening them.
State unavailable facts and why; partial readiness is advisory and never a new executor pause gate. Do not invent facts or counts.
For reconstructed observations, identify source paths/hashes and observation versus reconstruction times; preserve unknowns.
Use credential source references, never credential values; preserve explicit [REDACTED] URL components.
Do not rewrite historical results, frozen artifacts or test outcomes to add links. Readability and UI exactness require separate semantic review.`

export function collectExecutionFindingReport(runDir) {
  const stored = readExecutionFindings(runDir)
  const index = redactReportValue(stored, runtimeSecrets({ runDir }))
  return { ...index, index_path: 'execution-findings/index.md', schema_version: 'qbt-execution-findings-index/v1', records: index.records.map((record, index) => ({ ...restoreFindingMetadata(stored.records[index], record, stored.records, validateFinding(runDir, stored.records[index])),
    ...routingMetadata(stored.records[index]), readiness: findingReadiness(record) })) }
}

export function executionFindingsForUnit(index, unitId) {
  const records = index.records.filter((record) => findingMatchesUnit(record, unitId))
  return { ...index, records, unresolved: records.filter((record) => !['recovered', 'resolved', 'closed'].includes(record.state)).length }
}

export function formatExecutionFindingReport(index) {
  if (!index || !index.records.length && !index.errors.length && !index.failures.length) return ''
  const failures = [...index.errors, ...index.failures].map((row) =>
    `- Findings availability: ${row.code ?? row.operation ?? 'capture paused'}; next action: ${row.next_action ?? 'Inspect the findings store; unavailable records cannot be inferred.'}`)
  const accounts = index.records.map((record) =>
    `[${record.title}](${record.record_path})\n\n${renderFinding(record).replace(/^#/gm, '##').replace(/\]\(\.\.\/(issues|blockers|excluded-cases)\//g, '](execution-findings/$1/')}`)
  const navigation = index.records.length ? `[Index](${index.index_path})` : 'Index unavailable — no readable record projection'
  return `## Execution findings\n\n${navigation} — ${index.unresolved} unresolved; recovered/resolved history retained.\n\n${[...failures, ...accounts].join('\n\n')}\n`
}
