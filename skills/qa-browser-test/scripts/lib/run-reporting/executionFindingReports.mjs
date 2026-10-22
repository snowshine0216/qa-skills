import { validateFinding } from '../execution-findings/validation.mjs'
import { restoreFindingMetadata } from '../execution-findings/recordIdentity.mjs'
import { findingMatchesUnit, routingMetadata } from '../execution-findings/unitIdentity.mjs'
import { readExecutionFindings } from '../execution-findings/storage.mjs'
import { renderFinding } from '../execution-findings/presentation.mjs'
import { CATEGORY_DIRS, findingReadiness } from '../execution-findings/model.mjs'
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

// The repository-admitted index is the data boundary. Restore only structural
// metadata bound to canonical record identities; prose and evidence stay scrubbed.
const canonicalPath = (record) => `execution-findings/${CATEGORY_DIRS[record.category]}/${record.record_id}.md`
function canonicalRecord(record) {
  return record?.schema_version === 'qbt-execution-finding/v1'
    && Object.hasOwn(CATEGORY_DIRS, record.category)
    && typeof record.record_id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(record.record_id)
    && record.record_path === canonicalPath(record) && Array.isArray(record.history)
}
const confinedReference = (source) => typeof source === 'string' && !source.startsWith('/') && !source.includes('\\')
  && !source.includes('[REDACTED]') && source.split('/').every((part) => part && !['.', '..'].includes(part))
function withholdChangedReferences(original, redacted) {
  const evidence = (original.evidence ?? []).filter((ref, i) => confinedReference(ref) && ref === redacted.evidence?.[i])
  const source = original.provenance?.source_path
  const withheldSource = original.provenance && (!confinedReference(source) || source !== redacted.provenance?.source_path)
  const withheld = evidence.length !== (original.evidence ?? []).length || withheldSource
  return { ...redacted, ...(original.evidence ? { evidence } : {}),
    ...(withheldSource ? { provenance: { ...redacted.provenance, source_path: 'Unavailable — source reference withheld after credential redaction or reference validation.' } } : {}),
    ...(withheld ? { limitations: `${redacted.limitations ?? ''} Supporting reference withheld after credential redaction or reference validation.`.trim() } : {}) }
}
function restoreReportProvenance(original, redacted) {
  const provenance = original.provenance
  const valid = provenance?.kind === 'reconstructed' && /^[a-f0-9]{64}$/.test(provenance.source_sha256 ?? '')
    && confinedReference(provenance.source_path)
  const safe = withholdChangedReferences(original, redacted)
  return { ...safe, ...(valid ? { provenance: { ...safe.provenance,
    kind: 'reconstructed', source_sha256: provenance.source_sha256 } } : {}),
    ...(Array.isArray(original.history) ? { history: redacted.history.map((row, i) => restoreReportProvenance(original.history[i], row)) } : {}) }
}
function restoreReportRecord(original, redacted, records, runId) {
  const safe = restoreReportProvenance(original, restoreFindingMetadata(original, redacted, records,
    original.context?.run_id === runId ? runId : undefined))
  const related = safe.related_records?.filter((row) => records.some((record) =>
    record.record_id === row.record_id && record.category === row.category))
  return { ...safe, record_path: canonicalPath(original),
    ...(related ? { related_records: related } : {}), readiness: findingReadiness(safe) }
}
export function redactExecutionFindingReport(index, secrets = [], runId) {
  if (!index) return index
  const redacted = redactReportValue(index, secrets)
  if (index.schema_version !== 'qbt-execution-findings-index/v1'
    || index.index_path !== 'execution-findings/index.md' || !Array.isArray(index.records)) return redacted
  const records = index.records.filter(canonicalRecord)
  return { ...redacted, schema_version: 'qbt-execution-findings-index/v1', index_path: 'execution-findings/index.md',
    records: records.map((record) => restoreReportRecord(record, redacted.records[index.records.indexOf(record)], records, runId)) }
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
