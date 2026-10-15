import { timeline } from '../history/timeline.mjs'
import { knownCutoffState } from '../history/completeness.mjs'
import { category } from '../history/mapping.mjs'
import { actualInstant } from '../../review/contract.mjs'

export function fixedClock(issue, snapshot, cutoff) {
  const events = (issue.history?.pages ?? []).flatMap(page => page.events ?? [])
  if ((issue.created != null && !actualInstant(issue.created)) || events.some(event => event.at != null && !actualInstant(event.at))) {
    return { state: 'invalid', cutoffState: 'unknown', reason: 'Invalid actual creation/history clock' }
  }
  const mapping = snapshot.mapping, states = timeline(issue), current = knownCutoffState(issue, snapshot, cutoff, states)
  if (!current) return { state: 'missing', cutoffState: 'unknown', reason: 'Complete authoritative cutoff history/mapping required' }
  if (category(mapping, current.fields.statusId) !== 'done') return { state: 'unresolved', cutoffState: 'known' }
  if (typeof current.fields.resolution !== 'string' || !current.fields.resolution.trim()) {
    return { state: 'unknown-disposition', cutoffState: 'known', reason: 'Resolution classification missing' }
  }
  if (current.fields.resolution !== 'Fixed') return { state: 'non-fixed', cutoffState: 'known', disposition: current.fields.resolution }
  const done = states.findLast((state, index) => index > 0 && Date.parse(state.at) <= Date.parse(cutoff) &&
    mapping.statuses?.[state.fields.statusId] === 'done' && mapping.statuses?.[states[index - 1].fields.statusId] !== 'done')
  if (!done) return { state: 'missing', cutoffState: 'known', fixed: true, reason: 'No evidenced Done entry' }
  const days = (Date.parse(done.at) - Date.parse(issue.created)) / 86400000
  return Number.isFinite(days) && days >= 0 ? { state: 'measured', cutoffState: 'known', fixed: true, days, at: done.at } :
    { state: 'invalid', cutoffState: 'known', fixed: true, reason: 'Negative or invalid clock', at: done.at }
}
