import { badge, empty, escapeHtml } from './renderShared.js'
import { presentSyncRun, presentSyncTarget } from './syncPresentation.js'

const statusTone = status => ['awaiting-review', 'unchanged', 'completed'].includes(status) ? 'good' : ['blocked', 'conflict', 'failed', 'partial'].includes(status) ? 'bad' : 'warn'

const runScopeLabel = run => run.scope_label ?? (run.scope === 'release' ? run.selected_release : run.scope === 'all-releases' ? 'All releases' : run.release ?? 'Unknown')
const runTargetCount = run => run.target_count ?? run.total_targets ?? run.targets?.length ?? run.total_sources ?? run.children?.length ?? (run.release ? 1 : 0)
const runCompletedCount = run => run.completed_targets ?? run.completed_sources ?? 0
const runItems = run => run.target_results ?? run.items ?? []
const scopeOptions = state => state.syncScan?.releases ?? []
const scopeOption = (release, selected) => `<option value="${escapeHtml(release)}"${release === selected ? ' selected' : ''}>${escapeHtml(release)}</option>`
const filterRuns = (runs, scope) => scope === 'all' ? runs : runs.filter(run => runScopeLabel(run) === scope)
const scanCount = (scan, state) => scan[state] ?? (scan.items ?? []).filter(item => item.state === state).length
const configuredCount = scan => scan.configured_count ?? new Set((scan.items ?? []).map(item => item.source_id)).size

const scanSummary = state => state.syncScan ? `<section class="sync-scan panel"><div><p class="eyebrow">NON-MUTATING SCAN</p><h2>All configured sources</h2><p>${escapeHtml(configuredCount(state.syncScan))} configured · ${escapeHtml(scanCount(state.syncScan, 'changed'))} changed · ${escapeHtml(scanCount(state.syncScan, 'unchanged'))} unchanged</p></div><button data-action="scan-sync">Scan again</button></section>` : `<section class="sync-scan panel"><div><p class="eyebrow">NON-MUTATING SCAN</p><h2>Inspect every configured source</h2><p>Calculate changes without writing knowledge or creating a run.</p></div><button data-action="scan-sync">Scan all sources</button></section>`

const runButton = (run, selected) => `<button class="sync-run-row ${selected ? 'selected' : ''}" data-action="sync-run" data-id="${escapeHtml(run.run_id)}"><span><strong>${escapeHtml(run.run_id)}</strong><small>${escapeHtml(run.created_at)}</small></span><span class="sync-run-meta">${badge(runScopeLabel(run), 'scope-badge scope')}${badge(run.status, statusTone(run.status))}</span><span>${escapeHtml(runCompletedCount(run))}/${escapeHtml(runTargetCount(run))} targets</span></button>`

const itemRow = item => {
  const target = presentSyncTarget(item)
  const id = target.id
  const status = target.status
  return `<button id="sync-item-${escapeHtml(id.replaceAll(':', '-'))}" class="sync-item-row" data-action="sync-item" data-id="${escapeHtml(id)}"><span><strong>${escapeHtml(item.title ?? id)}</strong><small>${escapeHtml(item.source_id)} · release ${escapeHtml(item.release)}</small></span>${badge(status, statusTone(status))}<span>${escapeHtml(item.produced_artifacts?.length ?? 0)} artifacts</span><span aria-hidden="true">›</span></button>`
}

const recoveryAction = run => run.recovery.retryEligible ? '<button data-action="retry-sync">Retry failed items</button>' : ''
const runDetail = rawRun => {
  if (!rawRun) return empty('Run a release-scoped synchronization to see durable progress and every target result.')
  const run = presentSyncRun(rawRun)
  return `<section class="sync-run-detail"><header><div><p class="eyebrow">PARENT RUN · ${escapeHtml(runScopeLabel(run).toUpperCase())}</p><h2>${escapeHtml(run.run_id)}</h2><p>${escapeHtml(runCompletedCount(run))}/${escapeHtml(runTargetCount(run))} targets · ${escapeHtml(run.percent ?? 0)}% · ${escapeHtml(run.status)}</p></div>${recoveryAction(run)}</header><div class="sync-items"><div class="sync-items-head"><strong>Every synchronized target</strong><span>${escapeHtml(run.targets.length)} retained results</span></div>${run.targets.length ? run.targets.map(itemRow).join('') : empty('Items appear as the run advances.')}</div></section>`
}

export const syncRuns = state => {
  const runs = state.syncRuns ?? []
  const selected = state.selectedSync ?? runs[0] ?? null
  const visibleRuns = filterRuns(runs, state.syncHistoryScope ?? 'all')
  const selectedScope = state.syncScope ?? 'all-releases'
  const actionLabel = selectedScope === 'all-releases' ? 'Sync all releases' : `Sync ${selectedScope}`
  const releases = scopeOptions(state).map(({ release }) => release)
  return `<section class="sync-page"><div class="title-row"><div><p class="eyebrow">SCAN · RUN · DIAGNOSE</p><h1>Synchronize knowledge</h1><p>Synchronize every discovered source for one release, or every discovered release at once.</p></div><div class="sync-scope-controls"><label>Release scope<select id="sync-scope" aria-label="Release scope"><option value="all-releases"${selectedScope === 'all-releases' ? ' selected' : ''}>All releases</option>${releases.map(release => scopeOption(release, selectedScope)).join('')}</select></label><button class="primary" data-action="sync" ${state.sync && ['queued', 'running'].includes(state.sync.status) ? 'disabled' : ''}>${escapeHtml(actionLabel)}</button></div></div>${scanSummary(state)}<div class="sync-layout"><aside class="sync-history"><header><strong>Run history</strong><span>${escapeHtml(visibleRuns.length)}</span></header><label class="sync-history-filter">History scope<select id="sync-history-scope" aria-label="History scope"><option value="all"${(state.syncHistoryScope ?? 'all') === 'all' ? ' selected' : ''}>All scopes</option><option value="All releases"${state.syncHistoryScope === 'All releases' ? ' selected' : ''}>All releases</option>${releases.map(release => scopeOption(release, state.syncHistoryScope)).join('')}</select></label>${visibleRuns.length ? visibleRuns.map(run => runButton(run, run.run_id === selected?.run_id)).join('') : empty('No sync runs in this scope yet.')}</aside>${runDetail(selected)}</div></section>`
}
