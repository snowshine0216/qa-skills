import { deriveCompletions } from './firstToDone.mjs'
import { defaultStatusMapping } from './mapping.mjs'
import { elapsedDays } from './parse.mjs'
import { TIMING_SCHEMA_VERSION, validateTiming } from './timingSchema.mjs'

export { TIMING_SCHEMA_VERSION }

const durationFields = (created, firstCompletionAt, statusCategory) => {
  if (statusCategory !== 'done') {
    return { durationDays: null, durationStatus: 'not-applicable' }
  }
  if (firstCompletionAt == null) {
    return { durationDays: null, durationStatus: 'missing' }
  }
  const days = elapsedDays(created, firstCompletionAt)
  if (days === null || days < 0) {
    return { durationDays: null, durationStatus: 'invalid' }
  }
  return { durationDays: days, durationStatus: 'measured' }
}

const openAgeDays = (created, snapshotAt, statusCategory) => {
  if (statusCategory === 'done') return null
  const days = elapsedDays(created, snapshotAt)
  if (days === null || days < 0) return null
  return days
}

export function deriveTiming({
  key,
  created,
  statusCategory,
  statusName,
  changelog,
  resolutiondate,
  snapshotAt,
  mapping = defaultStatusMapping(),
} = {}) {
  void statusName
  const completions = deriveCompletions({
    statusCategory,
    changelog,
    resolutiondate,
    mapping,
  })
  const duration = durationFields(created, completions.firstCompletionAt, statusCategory)
  return validateTiming({
    schemaVersion: TIMING_SCHEMA_VERSION,
    key,
    snapshotAt,
    firstCompletionAt: completions.firstCompletionAt,
    latestCompletionAt: completions.latestCompletionAt,
    reopenCount: completions.reopenCount,
    currentStatusCategory: statusCategory ?? null,
    openAgeDays: openAgeDays(created, snapshotAt, statusCategory),
    firstCompletionProvenance: completions.firstCompletionProvenance,
    durationDays: duration.durationDays,
    durationStatus: duration.durationStatus,
    historyComplete: completions.historyComplete,
  })
}
