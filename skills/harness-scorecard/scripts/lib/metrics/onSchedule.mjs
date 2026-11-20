// areview.on-schedule (SPEC-scorecard-areview §4; slots per SPEC-scheduler "Owner change 2026-11-19",
// T23). Pure. Due slots per profile: the weekday slots rebuilt from its settings history
// (areview-schedule-settings rows: each line's weekdays at its time from its changedAt; disabled =
// none), before the first line (or with no settings file) the default Mon / Wed / Fri at the time of
// day of the profile's earliest logged slot; from that earliest logged slot (the first trigger after
// install always logs a line) up to the end of the as-of day, in Asia/Shanghai (the profiles' zone).
// A slot is met (hit) when a line of that profile and slot reached rendered or later with endedAt
// within SLOT_WINDOW_HOURS of the slot (a review session's line: A or B; sessions C and D act on earlier runs,
// SPEC-actions F4 / F5, so their lines never meet a slot). Unmet: pending while its window can still be open on the as-of
// day (it ends after the day starts), else a miss; a slot with no line at all (the Mac was off) is a
// miss. No areview-schedule row at all = no schedule log yet: unavailable NO_SCHEDULE_LOG, never 0.
import { SLOT_MET_STATES, SLOT_WINDOW_HOURS } from '../../../../../lib/qa-review/scheduleLog.mjs'
import { DEFAULT_DAYS } from '../../../../../lib/schedule/settings.mjs'
import { slotsBetween } from '../../../../../lib/schedule/slots.mjs'
import { rowId } from '../../../../../lib/scorecard-ledger/rowId.mjs'
import { catalogEntry } from './catalog.mjs'
import { byLane, unit } from './joins.mjs'
import { buildResult, buildUnavailable } from './result.mjs'

const ID = 'areview.on-schedule'
const HOUR_MS = 3600000
const TIME_ZONE = 'Asia/Shanghai'
const WINDOW_MS = SLOT_WINDOW_HOURS * HOUR_MS
const LOG_REF = 'output/automation-review/registry/schedule-log.jsonl'

const dayStartMs = (day) => Date.parse(`${day}T00:00:00+08:00`)
const shanghaiDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(ms))
const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z')

const shanghaiClock = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms))

// The profile's settings lines oldest first; a tie in changedAt goes to the later file line.
const historyOf = (settingsRows) => settingsRows.map((r) => r.facts)
  .toSorted((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt) || a.line - b.line)

const dueSlots = (anchorMs, endMs, settingsRows) => {
  const defaults = { enabled: true, days: [...DEFAULT_DAYS], at: shanghaiClock(anchorMs) }
  return slotsBetween(historyOf(settingsRows), TIME_ZONE, anchorMs, endMs - 1, defaults).map(Date.parse)
}

const REVIEW_SESSIONS = Object.freeze(['A', 'B'])

const metBy = (line, slotMs) =>
  REVIEW_SESSIONS.includes(line.facts.session) && Date.parse(line.facts.slot) === slotMs && SLOT_MET_STATES.includes(line.facts.state) && Date.parse(line.facts.endedAt) <= slotMs + WINDOW_MS

// One synthetic row per due slot, so a missed slot with no line still has a row to trace and filter.
const slotRow = (profile, slotMs, lines) => {
  const mine = lines.filter((l) => Date.parse(l.facts.slot) === slotMs)
  return {
    id: rowId('areview-schedule', profile, iso(slotMs)), lane: 'areview-schedule', date: shanghaiDay(slotMs),
    project: null, view: null, job: null, model: null,
    facts: { profile, slot: iso(slotMs), lines: mine.map((l) => l.id), states: mine.map((l) => l.facts.state) },
    source: mine[0]?.source ?? { kind: 'areview-schedule', ref: LOG_REF, hash: null, readAt: null },
    corrections: [], verdictOverride: null,
  }
}

const hitOf = (slotMs, lines, asOfStartMs) => {
  if (lines.some((l) => metBy(l, slotMs))) return true
  return slotMs + WINDOW_MS > asOfStartMs ? null : false
}

const profileUnits = (profile, lines, settingsRows, asOf) => {
  const anchor = Math.min(...lines.map((l) => Date.parse(l.facts.slot)))
  const start = dayStartMs(asOf)
  return dueSlots(anchor, start + 24 * HOUR_MS, settingsRows).map((slotMs) => unit(slotRow(profile, slotMs, lines), hitOf(slotMs, lines, start)))
}

/** Every due slot of every profile as a unit (hit true / false / null = window open), by profile then slot. */
export const slotUnits = (rows, asOf) => {
  const byProfile = Map.groupBy(byLane(rows, 'areview-schedule'), (r) => r.facts.profile)
  const settings = Map.groupBy(byLane(rows, 'areview-schedule-settings'), (r) => r.facts.profile)
  return [...byProfile.keys()].sort().flatMap((profile) => profileUnits(profile, byProfile.get(profile), settings.get(profile) ?? [], asOf))
}

const onSchedule = (rows, ctx) => {
  const entry = catalogEntry(ID)
  if (byLane(rows, 'areview-schedule').length === 0) return buildUnavailable(entry, 'NO_SCHEDULE_LOG', ctx)
  return buildResult(entry, slotUnits(rows, ctx.asOf), ctx)
}

export const ON_SCHEDULE_METRICS = Object.freeze({ [ID]: onSchedule })
