import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { featureRecordId } from './evidence.mjs'
export function retainedViews(records, sources) {
  const native = sources.filter(source => source.envelope?.featureEvidence?.schema === 'qa-progress-feature-capture/v1')
  const results = records.filter(record => record.stream === 'feature-testing' && record.kind === 'feature-execution').map(record => {
    const selected = record.sourceRevisions.filter(revision => record.selection.candidates.some(candidate => candidate.revision === revision.revision))
    const bound = selected.length && selected.every(revision => native.some(source => source.id === revision.sourceId &&
      source.sha256 === revision.sourceSha256 && source.path === revision.sourcePath &&
      source.envelope.featureEvidence.recordIds.includes(record.id)))
    const view = record.rawValue
    const starts = record.sourceRevisions.map(revision => revision.item.featureExecution?.startedAt).filter(Boolean)
    const code = !bound ? 'FEATURE_NATIVE_CAPTURE_REQUIRED' : record.selection.state === 'ambiguous' ? 'FEATURE_OBSERVATION_AMBIGUOUS' :
      !view || record.id !== featureRecordId(view.namespace, view.key) ? 'FEATURE_NATIVE_CAPTURE_REQUIRED' : new Set(starts.map(value => Date.parse(value))).size > 1 ? 'FEATURE_RUN_START_CONFLICT' : null
    return { record, view, code }
  })
  const trusted = results.filter(result => result.view && result.code !== 'FEATURE_NATIVE_CAPTURE_REQUIRED')
  const groups = [...new Set(trusted.map(({ view }) => canonicalJson([view.namespace, view.lineage?.executionId ?? view.key])))].sort()
  const executions = groups.map(id => {
    const members = trusted.filter(result => result.view && canonicalJson([result.view.namespace, result.view.lineage?.executionId ?? result.view.key]) === id)
    const original = members.filter(member => member.view.lineage?.relation !== 'reclassification')
    const tc = members.map(member => canonicalJson(member.view.summary.tc))
    const code = members.find(member => member.code)?.code ?? (!original.length ? 'FEATURE_LINEAGE_ORPHAN' :
      original.length !== 1 ? 'FEATURE_LINEAGE_CONFLICT' : new Set(tc).size > 1 ? 'FEATURE_SUMMARY_CONFLICT' : null)
    const first = original[0] ?? members[0]
    return { id, code, key: first.view.key, namespace: first.view.namespace, startedAt: original[0]?.view.startedAt ?? null,
      runState: original[0]?.view.runState ?? null, tc: code ? null : first.view.summary.tc,
      parentExecutionId: first.view.lineage?.parentExecutionId ?? null,
      recordIds: members.map(member => member.record.id), views: members.map(member => ({ ...member.view, recordId: member.record.id,
        observedAt: member.record.observedAt, evidence: member.record.evidence })),
      retestDossiers: [...new Set(members.flatMap(member => member.view.lineage?.retestDossiers ?? []))].sort() }
  })
  const exclusions = [...results.filter(result => !result.view || result.code === 'FEATURE_NATIVE_CAPTURE_REQUIRED').map(({ record, code }) => ({ id: record.id, code })),
    ...executions.filter(execution => execution.code).map(execution => ({ id: execution.key, code: execution.code })),
    ...native.flatMap(source => source.envelope.featureEvidence.skipped)]
  return { executions, exclusions }
}
