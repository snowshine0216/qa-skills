import { actualInstant } from '../../review/contract.mjs'
import { sourceUsable, mappingUsable, category } from './mapping.mjs'

function pagesComplete(history) {
  if (!Number.isInteger(history.total) || history.total < 0 || !Array.isArray(history.pages) || !history.pages.length) return false
  const pages = [...history.pages].sort((a, b) => a.startAt - b.startAt)
  const coverage = pages.reduce((result, page) => ({ count: result.count + (page.events?.length ?? 0),
    valid: result.valid && Number.isInteger(page.startAt) && page.startAt === result.count &&
      page.total === history.total && Array.isArray(page.events) && (history.total === 0 || page.events.length > 0) }),
  { count: 0, valid: true })
  const events = pages.flatMap(page => page.events ?? [])
  return coverage.valid && coverage.count === history.total && (history.total !== 0 || pages.length === 1) &&
    new Set(events.map(event => event.id)).size === events.length &&
    events.every(event => typeof event.id === 'string' && event.id && actualInstant(event.at) &&
      Date.parse(event.at) <= Date.parse(history.observedThrough) &&
      event.changes && typeof event.changes === 'object' && !Array.isArray(event.changes))
}

export function historyComplete(issue, snapshot, cutoff) {
  const history = issue.history
  return Boolean(history?.authoritative === true && history.status === 'complete' &&
    sourceUsable(snapshot, history.sourceId, true) && mappingUsable(snapshot) &&
    issue.creationSource?.authoritative === true && sourceUsable(snapshot, issue.creationSource.sourceId) &&
    actualInstant(issue.created) && actualInstant(history.initial?.at) &&
    Date.parse(history.initial.at) === Date.parse(issue.created) && actualInstant(history.observedThrough) &&
    Date.parse(history.observedThrough) >= Date.parse(cutoff) && pagesComplete(history))
}

export function knownCutoffState(issue, snapshot, cutoff, states) {
  if (!historyComplete(issue, snapshot, cutoff)) return null
  const relevant = states.filter(state => Date.parse(state.at) <= Date.parse(cutoff))
  if (relevant.some(state => !category(snapshot.mapping, state.fields.statusId))) return null
  const events = (issue.history.pages ?? []).flatMap(page => page.events)
    .filter(event => Date.parse(event.at) <= Date.parse(cutoff))
  const conflict = events.some((event, index) => events.slice(index + 1).some(other =>
    Date.parse(event.at) === Date.parse(other.at) && Object.keys(event.changes).some(key =>
      Object.hasOwn(other.changes, key) && JSON.stringify(event.changes[key]) !== JSON.stringify(other.changes[key]))))
  return conflict ? null : relevant.at(-1) ?? null
}
