export const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
})[character])

export const badge = (text, tone = '') => `<span class="badge ${tone}">${escapeHtml(text)}</span>`

export const tags = values => `<span class="tags">${(values ?? []).map(value => badge(value)).join('')}</span>`

export const empty = text => `<div class="empty">${escapeHtml(text)}</div>`

const activeRun = state => state.sync && ['queued', 'running'].includes(state.sync.status)

export const header = state => `<header class="topbar">
  <div class="brand"><span class="brand-mark">K</span><span><strong>QA Knowledge</strong><small>Corpus operations</small></span></div>
  <div class="top-status">
    ${badge(state.sync?.status ?? 'ready', activeRun(state) ? 'warn' : 'good')}
    ${badge(state.summary.latest_evaluation ? `Eval ${state.summary.latest_evaluation.passed_cases}/${state.summary.latest_evaluation.case_count}` : 'Eval not run', state.summary.latest_evaluation?.passed ? 'good' : '')}
    <button class="theme-toggle" data-action="theme" aria-label="${state.theme === 'light' ? 'Switch to black theme' : 'Switch to white theme'}" aria-pressed="${state.theme === 'light'}"><span aria-hidden="true">${state.theme === 'light' ? '☾' : '☀'}</span></button>
    <button class="primary" data-action="sync" ${activeRun(state) ? 'disabled' : ''}>${activeRun(state) ? 'Syncing…' : `Sync ${escapeHtml(state.release.release)}`}</button>
  </div>
</header>`

const views = [
  ['overview', 'Overview'], ['release', 'Release inventory'], ['artifacts', 'Knowledge artifacts'],
  ['evaluation', 'Evaluation'], ['retrieval', 'Retrieval lab'], ['feedback', 'Feedback'], ['usage', 'Usage & Introduction'],
]

export const nav = state => `<nav class="nav" aria-label="Dashboard sections">${views
  .map(([id, label]) => `<button data-action="nav" data-view="${id}" ${state.view === id ? 'aria-current="page"' : ''}>${label}</button>`)
  .join('')}</nav>`

export const syncPanel = state => !state.sync ? '' : `<section class="sync-panel" aria-label="Sync progress">
  <div><strong>${escapeHtml(state.sync.stage)}</strong><span>${escapeHtml(state.sync.completed)}/${escapeHtml(state.sync.total || '?')} · ${escapeHtml(state.sync.percent)}%</span></div>
  <progress max="100" value="${escapeHtml(state.sync.percent)}">${escapeHtml(state.sync.percent)}%</progress>
  <small>Run ${escapeHtml(state.sync.run_id)} · page 4 · attachment 2 · XMind 2 workers</small>
  ${state.sync.error ? `<p class="error">${escapeHtml(state.sync.error)}</p>` : ''}
  ${['failed', 'partial'].includes(state.sync.status) ? '<button data-action="retry-sync">Retry failed</button>' : ''}
  ${['failed', 'interrupted'].includes(state.sync.status) ? '<button data-action="resume-sync">Resume</button>' : ''}
</section>`
