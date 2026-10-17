// Pure verified-source adapter. No plan coverage is claimed here.
import { createHash } from 'node:crypto'
import { canonical } from '../spineEvidence/spineProjectionSchema.mjs'
import { validateTraceabilityTableContract, exactTraceabilityTable } from '../context/traceabilityRowContract.mjs'
import { generatorVisibleTraceabilityRows, parseGithubTraceabilityRows } from './githubTraceability.mjs'
import { mintFindings } from './mintFindings.mjs'
import { repoForChangeId } from '../automationSuggestions/githubRepo.mjs'
export const digest = value => createHash('sha256').update(value).digest('hex')

export function buildProjectedChangeSourceContext({ verifiedInputs }) {
  const input = verifiedInputs ?? {}
  const { sourceManifest, sourceBytesById = {}, receipt = {}, obligationLedger, spine } = input
  const failures = generationFailures(input)
  if (!sourceManifest || sourceManifest.feature_id !== receipt.feature_id) failures.push('missing/mismatched source manifest')
  if (digest(input.dependencyBytes?.source_manifest ?? '') !== receipt.source_manifest_sha256) failures.push('source manifest generation mismatch')
  for (const [role,key] of Object.entries({source_manifest:'sourceManifest',spine:'spine',bindings:'bindings',obligations:'obligationLedger',raw_decisions:'decisions'})) {
    try { if (canonical(JSON.parse(String(input.dependencyBytes?.[role]))) !== canonical(input[key])) failures.push(`verified input bytes differ: ${role}`) } catch { failures.push(`missing verified input bytes: ${role}`) }
  }
  const entries = sourceManifest?.sources ?? []
  const ids = entries.map(row => row.source_id)
  if (new Set(ids).size !== ids.length) failures.push('duplicate captured source identity')
  for (const source of entries) if (sourceBytesById[source.source_id] == null || digest(sourceBytesById[source.source_id]) !== source.sha256) failures.push(`captured source hash mismatch: ${source.source_id}`)
  const trace = sourceBytesById['github:traceability'] ?? ''
  const diff = sourceBytesById['github:diff'] ?? ''
  for (const id of ['github:traceability', 'github:diff']) if (!ids.includes(id)) failures.push(`missing verified source: ${id}`)
  if (!exactTraceabilityTable(trace)) failures.push('missing exact traceability table')
  failures.push(...validateTraceabilityTableContract(trace).failures)
  const traceRows = generatorVisibleTraceabilityRows(trace)
  const allRows=parseGithubTraceabilityRows(trace)
  if (new Set(allRows.map(row => row.change_id)).size !== allRows.length) failures.push('duplicate trace change ID')
  const grouped = traceRows.map(row => sourceGroup(row, entries, obligationLedger))
  const sourceGroups = grouped.map(result=>result.group)
  failures.push(...grouped.flatMap(result=>result.failures))
  const atoms = mintFindings(traceRows, spine?.platform_matrix ?? [])
  return { ok: failures.length === 0, failures, header: { schema: 'qpo-projected-change-source-context/v1', feature_id: receipt.feature_id,
    source_manifest_sha256: receipt.source_manifest_sha256, traceability_source_id: 'github:traceability', traceability_sha256: digest(trace), diff_source_id: 'github:diff', diff_sha256: digest(diff) },
    traceRows, atoms, sourceGroups, repoByChangeId: Object.fromEntries(traceRows.map(row => [row.change_id, repoForChangeId(diff, row.change_id)])), verifiedInputs: input }
}

function sourceGroup(row, entries, ledger) {
  const failures=[]
  const source = entries.find(item => item.source_id === `github:${row.change_id}`)
  if (!source || source.source_family !== 'github') failures.push(`unmapped captured GitHub source: ${row.change_id}`)
  const obligations = (ledger?.obligations ?? []).filter(item => (item.source_refs ?? []).some(ref => ref.source_id === source?.source_id && ref.sha256 === source.sha256))
  if (!obligations.length) failures.push(`empty source obligation group: ${row.change_id}`)
  return { failures, group: { change_id: row.change_id, source_id: source?.source_id, sha256: source?.sha256, obligation_ids: obligations.map(item => item.obligation_id).sort() } }
}

function generationFailures(input) {
  const failures=[]
  try { if (canonical(JSON.parse(String(input.receiptBytes)))!==canonical(input.receipt)) failures.push('receipt byte generation mismatch') } catch { failures.push('missing verified receipt bytes') }
  for (const role of ['source_manifest','obligations','bindings','spine','decision_snapshot','raw_decisions']) {
    const key=`${role==='decision_snapshot'?'decisions':role}_sha256`
    if (!input.dependencyBytes?.[role] || digest(input.dependencyBytes[role])!==input.receipt?.[key]) failures.push(`receipt dependency digest mismatch: ${role}`)
  }
  try { if (canonical(JSON.parse(String(input.dependencyBytes?.decision_snapshot)).decisions)!==canonical(input.decisions)) failures.push('decision snapshot differs from current parsed decisions') } catch { failures.push('invalid current decision snapshot') }
  return failures
}
