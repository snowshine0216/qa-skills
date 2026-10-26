const tcKeys = ['pass', 'fail', 'blocked', 'notRun', 'total']
const fingerprint = tc => JSON.stringify(tcKeys.map(key => tc?.[key] ?? null))
export function featureExecutions(items) {
  const ids = [...new Set(items.map(item => item.lineage?.executionId ?? item.key))].sort()
  return ids.map(id => {
    const views = items.filter(item => (item.lineage?.executionId ?? item.key) === id)
    const conflict = new Set(views.map(item => fingerprint(item.summary.tc))).size > 1
    return { id, views: views.map(item => ({ key: item.key, sourceRef: item.sourcePath ?? null,
      relation: item.lineage?.relation ?? 'execution', tc: { ...item.summary.tc } })),
    tc: conflict ? null : { ...views[0].summary.tc }, conflict, inProgress: views.some(item => item.inProgress),
    retestDossiers: [...new Set(views.flatMap(item => item.lineage?.retestDossiers ?? []))].sort() }
  })
}
export const lineageGaps = executions => executions.filter(item => item.conflict).map(item => ({
  code: 'feature-lineage-conflict', sourceId: 'qa-plans', key: item.id,
  message: 'Execution has conflicting report classifications; TC totals unavailable until authority is established.',
  sourceRefs: item.views.map(view => view.sourceRef) }))
