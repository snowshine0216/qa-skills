export const applyNoProgressSearch = (document, value) => {
  const term = String(value ?? '').trim().toLowerCase()
  const sectionCounts = [...document.querySelectorAll('.qe-section')].map((section) => {
    const keys = new Set()
    for (const row of section.querySelectorAll('[data-row-key]')) {
      row.hidden = !row.dataset.search.includes(term)
      if (!row.hidden) keys.add(row.dataset.rowKey)
    }
    section.hidden = keys.size === 0
    section.querySelector('[data-count]').textContent = `${keys.size} ${keys.size === 1 ? 'issue' : 'issues'}`
    const jump = [...document.querySelectorAll('[data-jump]')].find((node) => node.dataset.jump === section.dataset.section)
    if (jump) {
      jump.querySelector('em').textContent = keys.size
      jump.hidden = !keys.size
    }
    return keys
  })
  const membershipCount = sectionCounts.reduce((sum, keys) => sum + keys.size, 0)
  const uniqueCount = new Set(sectionCounts.flatMap((keys) => [...keys])).size
  const status = document.querySelector('[data-search-status]')
  if (status) status.textContent = term
    ? `Showing ${membershipCount} QE memberships across ${uniqueCount} matching unique issues · JQL scope is unchanged`
    : `Showing all ${membershipCount} QE memberships across ${uniqueCount} unique issues`
  const empty = document.querySelector('[data-empty]')
  if (empty) empty.hidden = uniqueCount > 0
}

export const restoreSearchFocus = (document, active) => {
  if (!active) return
  const input = document.getElementById('np-search')
  input?.focus({ preventScroll: true })
  if (input && active.start != null) input.setSelectionRange(active.start, active.end)
}
export const searchFocusOf = (document) => document.activeElement?.id === 'np-search'
  ? { start: document.activeElement.selectionStart, end: document.activeElement.selectionEnd } : null
