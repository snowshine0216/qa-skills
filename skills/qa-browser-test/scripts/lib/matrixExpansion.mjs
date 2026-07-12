// Pure: expand a scenario's surface×mode matrix into execution units. The
// browser allowlist is keyed on the token's first "-"-segment ALONE (ADR 0015),
// never a read of QPO run artifacts — qa-browser-test stays decoupled. Non-browser
// platforms (Workstation, Developer, iOS, Android) become manual execution units.
export const BROWSER_PLATFORMS = new Set(['Library', 'BIWeb'])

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
