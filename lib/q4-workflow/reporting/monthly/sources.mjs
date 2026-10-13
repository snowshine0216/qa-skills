import { readSources } from '../shared/sources.mjs'
import { readReport } from '../shared/workflow.mjs'
import { requireReport } from '../shared/contract.mjs'

export async function readMonthlySources(references, dependencies) {
  const records = await readSources(references, dependencies)
  return Promise.all(records.map(async record => {
    if (record.kind !== 'weekly-report') return record
    const ref = references.find(item => item.id === record.id)
    const checked = await readReport({ id: record.id, revision: ref.revisionId }, dependencies)
    requireReport(checked.exitCode === 0 && checked.sourceReconciliation.state !== 'required', 'STALE_EVIDENCE')
    return { ...record, review: checked.review, binding: { ...record.binding, review: checked.review } }
  }))
}
export function weeklyFactReuse(records, bindings, asOf) {
  const reports = records.filter(record => record.kind === 'weekly-report' && record.review.state === 'accepted' &&
    record.integrity.reviewable && Date.parse(record.review.reviewedAt) <= Date.parse(asOf))
  const facts = reports.flatMap(record => record.snapshot.projection.bindings).filter(old => old.review.state === 'accepted' &&
    Date.parse(old.review.reviewedAt) <= Date.parse(asOf)).filter(old => bindings.some(ref => ref.id === old.id &&
      ref.revisionId === old.revisionId && ref.digest === old.digest))
  return { bindings: facts, reportIds: reports.map(record => record.id), factIds: [...new Set(facts.map(ref => ref.id))] }
}
