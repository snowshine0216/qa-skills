const terminal = new Set(['awaiting-review', 'partial', 'failed', 'interrupted'])
export const aggregateTargetStatus = results => {
  const statuses = results.map(result => result.status)
  if (statuses.length && statuses.every(status => status === 'awaiting-review')) return 'awaiting-review'
  if (statuses.length && statuses.every(status => status === 'failed')) return 'failed'
  return 'partial'
}
export const classifySyncRun = run => {
  if (run.scope === 'all-releases' || run.scope === 'release') return Object.freeze({ ...run, scope_label: run.scope === 'release' ? run.selected_release : 'All releases', target_count: run.total_targets ?? run.targets?.length ?? 0, legacy: false })
  if (run.scope === 'all-configured-sources') return Object.freeze({ ...run, scope: 'all-releases', scope_label: 'All releases', target_count: run.total_sources ?? run.children?.length ?? 0, legacy: true })
  if (run.source_id && run.release) return Object.freeze({ ...run, scope: 'release', selected_release: run.release, scope_label: run.release, target_count: 1, legacy: true })
  return Object.freeze({ ...run, scope_label: 'Unknown', target_count: 0, legacy: true })
}
export const isTerminalTarget = result => terminal.has(result.status)
