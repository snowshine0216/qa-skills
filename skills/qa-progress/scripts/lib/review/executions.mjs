const tcKeys = ['pass', 'fail', 'blocked', 'notRun', 'total']
const fingerprint = tc => JSON.stringify(tcKeys.map(key => tc?.[key] ?? null))
export function featureExecutions(items) {
  const ids = [...new Set(items.map(item => item.lineage?.executionId ?? item.key))].sort()
  return ids.map(id => {
    const views = items.filter(item => (item.lineage?.executionId ?? item.key) === id)
    const orphan = views.every(item => ['reclassification', 'reclassification-view'].includes(item.lineage?.relation))
    const conflict = new Set(views.map(item => fingerprint(item.summary.tc))).size > 1
    return { id, views: views.map(item => ({ key: item.key, sourceRef: item.sourcePath ?? null,
      relation: item.lineage?.relation ?? 'execution', tc: { ...item.summary.tc } })),
    tc: conflict || orphan ? null : { ...views[0].summary.tc }, conflict, orphan, inProgress: !orphan && views.some(item => item.inProgress),
    retestDossiers: [...new Set(views.flatMap(item => item.lineage?.retestDossiers ?? []))].sort() }
  })
}
export const lineageGaps = executions => executions.filter(item => item.conflict || item.orphan).map(item => ({
  code: item.orphan ? 'feature-lineage-orphan' : 'feature-lineage-conflict', sourceId: 'qa-plans', key: item.id,
  message: item.orphan ? 'Reclassification has no authoritative execution view; TC totals unavailable. Retain views and retest dossiers without a new execution population.' : 'Execution has conflicting report classifications; TC totals unavailable until authority is established.',
  sourceRefs: item.views.map(view => view.sourceRef) }))
