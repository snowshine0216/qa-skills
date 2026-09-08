import { summarizeLeadTimes } from '../clock/leadTime.mjs'
import {
  assignmentBuckets,
  diffCalendarPolicies,
  rebuildGeneratedSeries,
} from '../series/calendarMigration.mjs'
import { CURRENT_CALENDAR_POLICY } from '../series/calendarPolicy.mjs'

const keysOf = (bundle) => {
  if (Array.isArray(bundle?.keys)) return [...bundle.keys].toSorted()
  return [...new Set((bundle?.records ?? []).map((record) => record.key))].toSorted()
}

const byKey = (records = []) => Object.fromEntries(records.map((record) => [record.key, record]))

const countBy = (keys, keyOf) => keys.reduce((counts, key) => {
  const name = keyOf(key)
  return Object.assign(Object.create(null), counts, { [name]: (counts[name] ?? 0) + 1 })
}, Object.create(null))

export function diffPopulation(before, after) {
  const left = keysOf(before)
  const right = keysOf(after)
  const rightSet = new Set(right)
  const leftSet = new Set(left)
  return {
    added: right.filter((key) => !leftSet.has(key)),
    removed: left.filter((key) => !rightSet.has(key)),
    unchanged: left.filter((key) => rightSet.has(key)),
  }
}

export function diffCalendar(before, after) {
  const beforePolicy = before?.calendarPolicy ?? CURRENT_CALENDAR_POLICY
  const afterPolicy = after?.calendarPolicy ?? CURRENT_CALENDAR_POLICY
  const beforeRecords = before?.records ?? []
  const afterRecords = after?.records ?? []
  const policyRecords = afterRecords.length > 0 ? afterRecords : beforeRecords
  return {
    beforePolicy,
    afterPolicy,
    policyDiff: diffCalendarPolicies(policyRecords, beforePolicy, afterPolicy),
    assignment: {
      before: assignmentBuckets(beforeRecords),
      after: assignmentBuckets(afterRecords),
    },
    generated: {
      before: rebuildGeneratedSeries(beforeRecords, beforePolicy),
      after: rebuildGeneratedSeries(afterRecords, afterPolicy),
    },
  }
}

export function diffTiming(before, after) {
  const beforeRecords = before?.records ?? []
  const afterRecords = after?.records ?? []
  const left = byKey(beforeRecords)
  const right = byKey(afterRecords)
  const shared = keysOf(before).filter((key) => Object.hasOwn(right, key))
  const firstToDoneAtChanges = shared.flatMap((key) => {
    const from = left[key]?.firstToDoneAt ?? null
    const to = right[key]?.firstToDoneAt ?? null
    return from === to ? [] : [{ key, before: from, after: to }]
  })
  return {
    before: summarizeLeadTimes(beforeRecords),
    after: summarizeLeadTimes(afterRecords),
    firstToDoneAtChanges,
  }
}

const stateOf = (bundle, key) => {
  const raw = bundle?.decisions?.[key]
  if (typeof raw === 'string') return raw
  return raw?.state ?? 'proposed'
}

const valueChangesOf = (before, after) => {
  const left = byKey(before?.records)
  const right = byKey(after?.records)
  const fields = ['rcaClass', 'deliverySurface', 'capability']
  return keysOf(before).filter((key) => Object.hasOwn(right, key)).flatMap((key) => (
    fields.flatMap((field) => {
      const from = left[key]?.[field] ?? null
      const to = right[key]?.[field] ?? null
      return JSON.stringify(from) === JSON.stringify(to) ? [] : [{ key, field, before: from, after: to }]
    })
  ))
}

export function diffClassification(before, after) {
  return {
    beforeCounts: countBy(keysOf(before), (key) => stateOf(before, key)),
    afterCounts: countBy(keysOf(after), (key) => stateOf(after, key)),
    valueChanges: valueChangesOf(before, after),
  }
}

const completenessOf = (bundle, key) => {
  const raw = bundle?.evidence?.[key]
  const status = typeof raw === 'string' ? raw : raw?.status ?? 'unknown'
  return status === 'unavailable' ? 'optional-unavailable' : status
}

const COMPLETENESS = ['complete', 'truncated', 'unknown', 'optional-unavailable']

const completenessCounts = (bundle) => {
  const counts = Object.fromEntries(COMPLETENESS.map((name) => [name, 0]))
  for (const key of keysOf(bundle)) {
    const status = completenessOf(bundle, key)
    counts[status] = (counts[status] ?? 0) + 1
  }
  return counts
}

const digestOfKey = (bundle, key) => {
  const raw = bundle?.evidence?.[key]
  return raw && typeof raw === 'object' ? raw.digest ?? null : null
}

export function evidenceDigestChanged(before, after) {
  if ((before?.receiptDigest ?? null) !== (after?.receiptDigest ?? null)) return true
  return keysOf(before).some((key) => digestOfKey(before, key) !== digestOfKey(after, key))
}

const classificationEvidenceChanged = (before, after) => {
  const right = new Set(keysOf(after))
  const shared = keysOf(before).filter((key) => right.has(key))
  const changed = shared.filter((key) => stateOf(before, key) !== stateOf(after, key))
  const valueKeys = valueChangesOf(before, after).map((row) => row.key)
  return [...changed, ...valueKeys].some((key) => digestOfKey(before, key) !== digestOfKey(after, key))
}

export function diffSourceCompleteness(before, after) {
  return {
    beforeCounts: completenessCounts(before),
    afterCounts: completenessCounts(after),
  }
}

export function diffAxes(before = {}, after = {}) {
  return {
    population: diffPopulation(before, after),
    calendar: diffCalendar(before, after),
    timing: diffTiming(before, after),
    classification: diffClassification(before, after),
    'source-completeness': diffSourceCompleteness(before, after),
    evidenceDigestChanged: evidenceDigestChanged(before, after),
    classificationEvidenceChanged: classificationEvidenceChanged(before, after),
  }
}
