import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { outcomeOfLabels } from '../ai-verify.mjs'
import { verificationEvent, verificationInstant } from './event.mjs'

const signals = ['ai-verify-pass', 'ai-fix-confirmation', 'ai-verify-failed', 'ai-verify-blocked']
const relevant = labels => [...new Set((Array.isArray(labels) ? labels : []).filter(label => signals.includes(label)))].sort()
const same = (left, right) => JSON.stringify(relevant(left)) === JSON.stringify(relevant(right))
function labelList(value) {
  if (value == null || value === '') return []
  if (typeof value !== 'string' || !/^[\w, -]+$/.test(value)) return null
  return value.split(/[,\s]+/).filter(Boolean)
}

function transitionsOf(observation) {
  if ((observation.history?.entries ?? []).some(entry => entry.items != null && !Array.isArray(entry.items))) return null
  const transitions = (observation.history?.entries ?? []).flatMap(entry => (entry.items ?? [])
    .filter(item => typeof item?.field === 'string' && item.field.toLowerCase() === 'labels').map(item => ({
      at: verificationInstant(entry.created), from: labelList(item.fromString), to: labelList(item.toString), id: entry.id ?? null,
    })))
  const observed = verificationInstant(observation.observedAt)
  if (transitions.some(item => item.at == null || !item.from || !item.to || (observed != null && item.at > observed))) return null
  if (new Set(transitions.map(item => item.at)).size !== transitions.length) return null
  return transitions.toSorted((left, right) => right.at - left.at)
}

function closedEpisodes(observation, transitions) {
  let state = observation.issue.fields?.labels ?? [], episodes = []
  for (const [index, transition] of transitions.entries()) {
    if (!same(state, transition.to)) return null
    episodes = [...episodes, { labels: transition.from, end: transition.at,
      start: transitions[index + 1]?.at ?? -Infinity, historyId: transition.id }]
    state = transition.from
  }
  return episodes
}

export function historicalVerificationEvents(observation, identity) {
  if (!observation.history?.terminalReached || observation.history.status !== 'complete' ||
    !observation.comments?.terminalReached) return { events: [], gaps: [] }
  const transitions = transitionsOf(observation)
  const episodes = transitions && closedEpisodes(observation, transitions)
  if (!episodes) return { events: [], gaps: [{ code: 'historical-label-association-unproven',
    action: 'Inspect provider label-history shape/chronology; no historical event inferred.' }] }
  const events = episodes.flatMap(episode => {
    if (!outcomeOfLabels(episode.labels)) return []
    const entries = observation.comments.entries.filter(comment => {
      const at = verificationInstant(comment.created, comment.createdPrecision)
      return at == null || (at > episode.start && at < episode.end)
    })
    if (!entries.length) return []
    const snapshot = { ...observation, recordId: undefined, physicalRecordIds: [], issue: { ...observation.issue,
      fields: { ...observation.issue.fields, labels: episode.labels } }, comments: { ...observation.comments, entries } }
    const event = verificationEvent(snapshot, identity)
    return [{ ...event, proofRefs: [{ sourceId: observation.sourceId, sha256: digestValue(observation),
      commentId: event.proofRefs[0].commentId, historyId: episode.historyId }], original: observation, currentLabels: observation.issue.fields.labels,
      association: { kind: 'provider-label-history', historyId: episode.historyId, boundaryIsNotEventTime: true } }]
  })
  return { events, gaps: [] }
}
