import { targetKey } from './syncTargets.mjs'

const terminal = new Set(['awaiting-review', 'partial', 'failed', 'interrupted'])
const retryable = new Set(['partial', 'failed', 'interrupted'])

const legacyTargetResults = run => run.source_id && run.release
  ? [{ target_key: targetKey(run), source_id: run.source_id, release: run.release, status: run.status }]
  : []

export const classifiedTargetResults = run => Array.isArray(run.target_results)
  ? run.target_results
  : legacyTargetResults(run)

const recoveryFor = (run, results) => {
  const interrupted = run.status === 'interrupted' || results.some(result => result.status === 'interrupted')
  const resume_target_keys = interrupted ? results.filter(result => result.resume_eligible === true).map(result => result.target_key) : []
  const retry_target_keys = results.filter(result => result.retry_eligible === true && retryable.has(result.status)).map(result => result.target_key)
  return Object.freeze({
    resume_eligible: resume_target_keys.length > 0,
    retry_eligible: retry_target_keys.length > 0,
    resume_target_keys: Object.freeze(resume_target_keys),
    retry_target_keys: Object.freeze(retry_target_keys),
  })
}

const scopeFields = run => {
  if (run.scope === 'all-releases' || run.scope === 'release') return { scope_label: run.scope === 'release' ? run.selected_release : 'All releases', target_count: run.total_targets ?? run.targets?.length ?? 0, legacy: false }
  if (run.scope === 'all-configured-sources') return { scope: 'all-releases', scope_label: 'All releases', target_count: run.total_sources ?? run.children?.length ?? 0, legacy: true }
  if (run.source_id && run.release) return { scope: 'release', selected_release: run.release, scope_label: run.release, target_count: 1, legacy: true }
  return { scope_label: 'Unknown', target_count: 0, legacy: true }
}

export const aggregateTargetStatus = results => {
  const statuses = results.map(result => result.status)
  if (statuses.length && statuses.every(status => status === 'awaiting-review')) return 'awaiting-review'
  if (statuses.length && statuses.every(status => status === 'failed')) return 'failed'
  return 'partial'
}

export const classifySyncRun = run => {
  const target_results = classifiedTargetResults(run)
  return Object.freeze({ ...run, ...scopeFields(run), recovery: recoveryFor(run, target_results) })
}

export const isTerminalTarget = result => terminal.has(result.status)
