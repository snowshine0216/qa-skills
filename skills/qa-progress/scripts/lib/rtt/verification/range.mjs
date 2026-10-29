import { countOutcomes, normalizeVerifyCode } from '../ai-verify.mjs'
import { identityKey } from './identity.mjs'
import { verificationInstant } from './event.mjs'
import { canRefinePartial } from './proof-refinement.mjs'
import { provedOutside, eventFamily, localEventGaps } from './relevance.mjs'
import { eventCopies, selectIssue, effectiveEvent, eventSignature } from './selection.mjs'
import { qualifyVerificationOutcome } from './outcome.mjs'
import { qualifyCommentEdits } from './comment-edits.mjs'

export const RTT_RANGE_MEANING = 'latest verification per issue in the selected range'
const dayOf = event => new Date(verificationInstant(event.eventTime) + 8 * 3600000).toISOString().slice(0, 10)
const inRange = (event, window) => verificationInstant(event.eventTime) >= verificationInstant(window.start) &&
  verificationInstant(event.eventTime) < verificationInstant(window.end)

function reasonGroups(selected) {
  const keys = [...new Set(selected.map(event => JSON.stringify([event.outcome, event.code])))]
  return keys.map(key => {
    const matching = selected.filter(event => JSON.stringify([event.outcome, event.code]) === key)
    return { outcome: matching[0].outcome, code: matching[0].code, count: matching.length,
      recordIds: matching.flatMap(event => event.recordIds ?? [event.recordId]), eventIds: matching.map(event => event.eventId) }
  })
}

function detailSelection(event, { selectedIssues, resolved, gaps, window, events }) {
  if (!event.identity) return 'identity-unproven'
  if (provedOutside(eventFamily(event, resolved), window)) return 'outside-range'
  if (events.some(candidate => canRefinePartial(effectiveEvent(event), effectiveEvent(candidate)))) return 'superseded-partial-proof'
  if (gaps.some(gap => gap.issueKey === identityKey(event.identity))) return 'qualified'
  const equivalent = candidate => candidate.eventId === event.eventId &&
    eventSignature(candidate) === eventSignature(effectiveEvent(event))
  if (selectedIssues.some(equivalent)) return 'selected'
  if (resolved.some(candidate => candidate.eventId === event.eventId) && !resolved.some(equivalent)) return 'superseded-revision'
  if (!event.eventTime) return 'untimed'
  return inRange(event, window) ? 'earlier-in-range' : 'outside-range'
}

export function projectRttRange({ events: retainedEvents, window, coverage = [] }) {
  const events = qualifyCommentEdits(retainedEvents)
  const resolved = eventCopies(events.map(effectiveEvent)).map(qualifyVerificationOutcome)
  const keys = [...new Set(resolved.filter(event => event.identity).map(event => identityKey(event.identity)))]
  const selections = keys.map(key => selectIssue(resolved, key, window))
  const selectedFacts = selections.flatMap(selection => selection.selected ? [selection.selected] : [])
  const selectedIssues = selectedFacts.map(event => ({ ...event, code: normalizeVerifyCode(event.outcome, event.code) }))
  const gaps = selections.flatMap(selection => selection.gap ? [selection.gap] : [])
  const days = window.days.map(date => {
    const selected = selectedIssues.filter(event => dayOf(event) === date)
    return { date, components: countOutcomes(selected), reasons: reasonGroups(selected), recordIds: selected.flatMap(event => event.recordIds ?? [event.recordId]) }
  })
  const details = events.map(event => ({ ...event, gaps: localEventGaps(event, resolved), effectiveOutcome: effectiveEvent(event).outcome,
    selection: detailSelection(event, { selectedIssues: selectedFacts, resolved, gaps, window, events }) }))
  return { schema: 'qa-progress-rtt-range/v1', meaning: RTT_RANGE_MEANING, selectedIssues,
    components: countOutcomes(selectedIssues), reasons: reasonGroups(selectedIssues), days, details, coverage, gaps, completeTotal: null }
}
