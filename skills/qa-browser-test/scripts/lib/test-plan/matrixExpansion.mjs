// Pure: expand a scenario's surface×mode matrix into execution units. The
// browser allowlist is keyed on the token's first "-"-segment ALONE (ADR 0015),
// never a read of QPO run artifacts — qa-browser-test stays decoupled. Non-browser
// platforms (Workstation desktop, Developer, iOS, Android) become manual execution
// units. `Webstation` is the browser SPA at `/MicroStrategyLibrary/apps/workstation`
// (admin-modeling), driven via the `webstation` role URL — a genuine browser surface,
// distinct from the `Workstation` desktop client which stays manual.
export const BROWSER_PLATFORMS = new Set(['Library', 'BIWeb', 'Webstation'])

export function platformOf(surface) {
  return String(surface || '').split('-')[0]
}

export function expandMatrix(scenario) {
  const matrix = (scenario && scenario.matrix) || []
  if (matrix.length === 0) return [{ surface: null, mode: null, execution: 'browser' }]
  return matrix.map(({ surface, mode }) => ({
    surface, mode,
    execution: BROWSER_PLATFORMS.has(platformOf(surface)) ? 'browser' : 'manual',
  }))
}
