import { escapeHtml } from '../escape.mjs'

const TABS = Object.freeze([
  { id: 'statistics', label: 'Statistics' },
  { id: 'origins', label: 'Customer origins' },
  { id: 'changes', label: 'Released changes' },
  { id: 'investigation', label: 'Investigation' },
])

const tabButton = (tab, current) => {
  const selected = tab.id === current
  return `<button type="button" role="tab" data-view-choice="${tab.id}" aria-selected="${selected}" aria-current="${selected ? 'page' : 'false'}">${escapeHtml(tab.label)}</button>`
}

export function renderNavigation(state = {}) {
  const current = state.view ?? 'statistics'
  return `
    <nav data-destinations role="tablist" aria-label="Customer Defect Trends destinations">
      ${TABS.map((tab) => tabButton(tab, current)).join('')}
    </nav>
  `
}

export function renderNavigationAlert(state = {}) {
  if (state.invalidSelection) {
    return `<p data-invalid-selection role="alert">This URL is not a valid destination, report-build, origin, or case selection.</p>`
  }
  if (state.originStatus?.kind === 'loading' || state.caseStatus?.kind === 'loading') {
    return `<p data-origin-loading aria-live="polite">Loading customer origins…</p>`
  }
  if (state.originStatus?.kind === 'stale' || state.caseStatus?.kind === 'stale') {
    return `<p data-origin-stale role="alert">${escapeHtml(state.originStatus?.message ?? state.caseStatus?.message ?? 'Origin membership pin changed. Refresh to load current members.')}</p>`
  }
  if (state.originStatus?.kind === 'error' || state.caseStatus?.kind === 'error') {
    return `<p data-origin-error role="alert">${escapeHtml(state.originStatus?.message ?? state.caseStatus?.message ?? 'Origin request failed.')}</p>`
  }
  return ''
}
