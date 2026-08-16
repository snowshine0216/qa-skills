import { evaluateSourceMembership } from '../source-policy.mjs'
import { eventTime, isNoProgress14Days, lifecycleGenerationId, toEpochMs } from './identity.mjs'
import { deriveMeaningfulProgress } from './progress.mjs'

const QUALIFYING_JIRA_KINDS = new Set([
  'status_transition', 'resolution_transition', 'assignee_change', 'processed_by_change',
])
const QUALIFYING_JIRA_FIELDS = new Set(['status', 'resolution', 'assignee', 'processedBy'])

const hasSnapshot = (item) => item?.issue && typeof item.issue === 'object'
const membershipKnown = (item) => typeof item?.inTriage === 'boolean' || hasSnapshot(item)

const membershipOf = (item, previous) => {
  if (typeof item?.inTriage === 'boolean') return item.inTriage
  if (hasSnapshot(item)) {
    return evaluateSourceMembership({
      issue: item.issue, comments: item.comments ?? [], policy: item.policy,
    }).inTriage
  }
  return previous
}

const laterTimestamp = (left, right) => {
  const leftMs = toEpochMs(left)
  const rightMs = toEpochMs(right)
  if (leftMs == null) return right ?? null
  if (rightMs == null) return left
  return rightMs > leftMs ? right : left
}

const isQualifyingJiraEvent = (item) => QUALIFYING_JIRA_KINDS.has(item?.kind) || QUALIFYING_JIRA_FIELDS.has(item?.field)

const nextExitAt = (history, fromItem) => {
  const sorted = sortHistory(history)
  const fromIndex = sorted.indexOf(fromItem)
  const later = fromIndex >= 0 ? sorted.slice(fromIndex + 1) : sorted
  const exit = later.find((item) => membershipKnown(item) && membershipOf(item, true) === false)
  return exit ? eventTime(exit) : null
}

const earliestQualifyingJiraAt = (history, untilAt) => {
  const untilMs = toEpochMs(untilAt)
  const times = history
    .filter((item) => isQualifyingJiraEvent(item) && toEpochMs(item.at) != null)
    .filter((item) => untilMs == null || toEpochMs(item.at) <= untilMs)
    .map((item) => item.at)
  return times.reduce((earliest, at) => toEpochMs(at) < toEpochMs(earliest) ? at : earliest, times[0])
}

const backfillEnteredAt = (history, fromItem) => {
  const createdAt = history.find((item) => item?.createdAt != null)?.createdAt ?? null
  return laterTimestamp(createdAt, earliestQualifyingJiraAt(history, nextExitAt(history, fromItem)))
}

const issueKeyOf = (history) => history.find((item) => item?.issueKey)?.issueKey ??
  history.find((item) => item?.issue?.key)?.issue?.key ?? null

const sortHistory = (history) => [...history].sort((left, right) =>
  (toEpochMs(eventTime(left)) ?? Number.NEGATIVE_INFINITY) - (toEpochMs(eventTime(right)) ?? Number.NEGATIVE_INFINITY))

const openGeneration = (issueKey, enteredAt, lifecycleGeneration) => Object.freeze({
  generationId: lifecycleGenerationId({ issueKey, enteredAt }), lifecycleGeneration, enteredAt, exitedAt: null,
})

const enterGeneration = ({ item, seenMembership, history, issueKey, lifecycleGeneration }) => {
  const enteredAt = item.enteredAt ?? (seenMembership ? eventTime(item) : backfillEnteredAt(history, item))
  return openGeneration(issueKey, enteredAt, lifecycleGeneration)
}

const applyMembership = (state, item, history, issueKey) => {
  const next = membershipOf(item, state.inTriage)
  const entered = !state.inTriage && next
  const exited = state.inTriage && !next && state.current
  const closed = exited ? Object.freeze({ ...state.current, exitedAt: eventTime(item) }) : null
  return {
    generations: closed ? [...state.generations, closed] : state.generations,
    current: entered ? enterGeneration({
      item, seenMembership: state.seenMembership, history, issueKey,
      lifecycleGeneration: state.generations.length + 1,
    }) : exited ? null : state.current,
    inTriage: next,
    seenMembership: true,
  }
}

const reduceGenerations = (history, issueKey) => {
  const folded = sortHistory(history).filter(membershipKnown).reduce(
    (state, item) => applyMembership(state, item, history, issueKey),
    { generations: [], current: null, inTriage: false, seenMembership: false },
  )
  return Object.freeze(folded.current ? [...folded.generations, folded.current] : folded.generations)
}

const inGeneration = (enteredAt, exitedAt, time) => {
  const at = toEpochMs(time)
  const start = toEpochMs(enteredAt)
  if (at == null || start == null || at < start) return false
  const end = toEpochMs(exitedAt)
  return end == null || at <= end
}

const windowed = (items, enteredAt, exitedAt) => items.filter((item) => inGeneration(enteredAt, exitedAt, eventTime(item)))

const emptyGeneration = Object.freeze({
  generationId: null, lifecycleGeneration: null, enteredAt: null, exitedAt: null,
})

export const reduceLifecycle = ({ sourceHistory, observations = [], commands = [], now }) => {
  const history = Array.isArray(sourceHistory) ? sourceHistory : []
  const issueKey = issueKeyOf(history)
  const generations = reduceGenerations(history, issueKey)
  const current = generations.at(-1) ?? emptyGeneration
  const progress = deriveMeaningfulProgress({
    enteredAt: current.enteredAt,
    events: windowed(history, current.enteredAt, current.exitedAt),
    observations: windowed(observations, current.enteredAt, current.exitedAt),
    commands: windowed(commands, current.enteredAt, current.exitedAt),
  })
  const open = current.enteredAt != null && current.exitedAt == null
  return Object.freeze({
    issueKey,
    generationId: current.generationId,
    lifecycleGeneration: current.lifecycleGeneration,
    enteredAt: current.enteredAt,
    exitedAt: current.exitedAt,
    lastMeaningfulProgressAt: progress.lastMeaningfulProgressAt,
    noProgress14Days: open && isNoProgress14Days({
      lastMeaningfulProgressAt: progress.lastMeaningfulProgressAt, now,
    }),
    generations,
  })
}
