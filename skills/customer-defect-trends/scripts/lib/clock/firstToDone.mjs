import { isChangelogProvided, statusEvents } from './changelog.mjs'
import { defaultStatusMapping, doneStatusNameSet } from './mapping.mjs'
import { isIsoLike } from './parse.mjs'

const completionCreated = (events, doneNames) => events
  .filter((event) => doneNames.has(event.toString))
  .map((event) => event.created)

const reopenCountFrom = (events, doneNames) => events.filter(
  (event) => doneNames.has(event.fromString) && !doneNames.has(event.toString),
).length

const fallbackCompletion = (historyComplete, statusCategory, resolutiondate) => {
  if (!historyComplete || statusCategory !== 'done' || !isIsoLike(resolutiondate)) return null
  return resolutiondate
}

const clocksFromCompletions = (createdTimes, fallback, historyComplete, reopenCount) => {
  if (createdTimes.length > 0) {
    return {
      firstCompletionAt: createdTimes[0],
      latestCompletionAt: createdTimes[createdTimes.length - 1],
      firstCompletionProvenance: 'changelog',
      historyComplete,
      reopenCount,
    }
  }
  return {
    firstCompletionAt: fallback,
    latestCompletionAt: fallback,
    firstCompletionProvenance: fallback ? 'resolutiondate-fallback' : 'none',
    historyComplete,
    reopenCount,
  }
}

export function deriveCompletions({
  statusCategory,
  changelog,
  resolutiondate,
  mapping = defaultStatusMapping(),
} = {}) {
  const historyComplete = isChangelogProvided(changelog)
  const doneNames = doneStatusNameSet(mapping)
  const events = historyComplete ? statusEvents(changelog) : []
  return clocksFromCompletions(
    completionCreated(events, doneNames),
    fallbackCompletion(historyComplete, statusCategory, resolutiondate),
    historyComplete,
    reopenCountFrom(events, doneNames),
  )
}

export function firstToDoneAt(input = {}) {
  return deriveCompletions(input).firstCompletionAt
}
