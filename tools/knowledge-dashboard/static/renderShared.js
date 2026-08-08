export const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
})[character])

export const badge = (text, tone = '') => `<span class="badge ${tone}">${escapeHtml(text)}</span>`

export const tags = values => `<span class="tags">${(values ?? []).map(value => badge(value)).join('')}</span>`

export const empty = text => `<div class="empty">${escapeHtml(text)}</div>`

const themeIcon = theme => theme === 'dark'
  ? '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path>'
  : '<path d="M20.5 14.2A8 8 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z"></path>'

export const header = state => `<header class="topbar">
  <div class="brand"><span class="brand-mark">K</span><span class="brand-copy"><strong>Knowledge Ops</strong><small>QA corpus control room</small></span></div>
  <div class="top-status">
    <button id="inventory-search-trigger" class="global-search" data-action="focus-search"><span>Search inventory</span><kbd>⌘K</kbd></button>
    <button class="theme-toggle" data-action="theme" aria-label="${themeToggleLabel(state.theme)}" aria-pressed="${state.theme === 'light'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">${themeIcon(state.theme)}</svg></button>
    <button id="help-trigger" class="quiet" data-action="help">Help</button>
  </div>
</header>`

const labels = Object.freeze({ inventory: 'Inventory', 'review-center': 'Review Center', sync: 'Sync', evaluation: 'Evaluations', golden: 'Golden Plans', retrieval: 'Retrieval lab', glossary: 'Glossary', activity: 'Activity' })

export const nav = state => `<nav class="nav" aria-label="Knowledge Ops destinations">${NAVIGATION_IDS
  .map(id => `<button data-action="nav" data-view="${id}" ${state.view === id ? 'aria-current="page"' : ''}>${labels[id]}</button>`)
  .join('')}</nav>`

export const syncPanel = state => !state.sync ? '' : `<section class="sync-panel" aria-label="Sync progress">
  <div><strong>${escapeHtml(state.sync.phase_name ?? state.sync.stage ?? state.sync.status)}</strong><span>${escapeHtml(state.sync.completed ?? 0)}/${escapeHtml(state.sync.total || '?')} · ${escapeHtml(state.sync.percent ?? 0)}%</span></div>
  <progress max="100" value="${escapeHtml(state.sync.percent ?? 0)}">${escapeHtml(state.sync.percent ?? 0)}%</progress>
  <small>Run ${escapeHtml(state.sync.run_id)} · ${escapeHtml(state.sync.status)} · page 4 · attachment 2 · XMind 2 workers</small>
  ${state.sync.error ? `<p class="error">${escapeHtml(state.sync.error)}</p>` : ''}
  ${['failed', 'partial'].includes(state.sync.status) ? '<button data-action="retry-sync">Retry failed</button>' : ''}
  ${['failed', 'interrupted'].includes(state.sync.status) ? '<button data-action="resume-sync">Resume</button>' : ''}
</section>`
import { themeToggleLabel } from './theme.js'
import { NAVIGATION_IDS } from './viewState.js'
