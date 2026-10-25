import { definitionsFor, withRunQuery } from '../sources/definitions.mjs'
import { newYorkLowerBound, newYorkWallTime } from '../core/ny-time.mjs'
// Provider date precision is deliberately wider; admission always uses exact instants.
function bounded(definition, window) {
  const from = newYorkLowerBound(window.start)
  const to = newYorkWallTime(new Date(Date.parse(window.end) + 7200000).toISOString())
  if (definition.kind === 'pull-request') return { ...definition,
    query: `${definition.query} is:merged merged:${window.start.slice(0, 10)}..${window.end.slice(0, 10)}` }
  if (!['ai-close', 'ai-label'].includes(definition.kind)) return definition
  const field = definition.kind === 'ai-close' ? 'resolved' : 'created'
  const base = definition.query.replace(/ AND (?:created|resolved) >= "[^"]+"/, '').replace(/ ORDER BY .+$/, '')
  return { ...definition, query: `${base} AND ${field} >= "${from}" AND ${field} < "${to}" ORDER BY ${field} ASC` }
}
export const dailyDefinitions = (sources, window) => definitionsFor(sources).map(definition => {
  // The miss scan uses strict AFTER; read the previous minute so exact-start events survive provider precision.
  const periodStart = definition.kind === 'ai-close' && definition.signal === 'miss-scan'
    ? new Date(Date.parse(window.start) - 60000).toISOString() : window.start
  return bounded(withRunQuery(definition, { periodStart, cursor: null }), window)
})
