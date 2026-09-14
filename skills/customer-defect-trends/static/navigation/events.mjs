export function attachNavigationEvents(ctx) {
  ctx.app.addEventListener('click', (event) => {
    const tab = event.target.closest?.('[data-view-choice]')
    if (tab) {
      void ctx.goTo({ view: tab.getAttribute('data-view-choice') })
      return
    }
    const report = event.target.closest?.('[data-report-build-choice]')
    if (!report) return
    const value = report.getAttribute('data-report-build-choice')
    void ctx.goTo({ view: ctx.getState().view, reportBuild: value === '' ? null : value })
  })
  window.addEventListener('popstate', () => {
    void ctx.goToLocation(window.location, 'popstate', window.history.state)
  })
}

export function applyHistory(history) {
  if (!history || history.type === 'none') return
  const url = history.url ?? '/'
  const payload = history.state ?? {}
  if (history.type === 'replace') window.history.replaceState(payload, '', url)
  if (history.type === 'push') window.history.pushState(payload, '', url)
}
