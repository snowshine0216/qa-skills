// Weekday slots (SPEC-scheduler "Owner change 2026-11-19"). Pure. A slot is an enabled weekday at
// `at`, both in the profile's time zone, as an ISO-8601 UTC instant. Shared by automation-review (the
// gate and `schedule status`) and harness-scorecard (areview.on-schedule).
// History: each settings line puts its weekday slots in effect from its changedAt (a slot exactly at
// a changedAt belongs to the new line) until the next line; before the first line, or with no line at
// all, the given defaults are in effect. A disabled period has no slots.
import { parseClock } from './plist.mjs'
import { WEEKDAYS } from './settings.mjs'

const DAY_MS = 24 * 3600 * 1000
const WEEK_SPAN_MS = 8 * DAY_MS

const msOf = (t) => (typeof t === 'number' ? t : Date.parse(t))
const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z')

const localParts = (ms, timeZone) => {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const p = Object.fromEntries(format.formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]))
  return { year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute, second: p.second }
}

const offsetAt = (ms, timeZone) => {
  const p = localParts(ms, timeZone)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000
}

/** { year, month (1-12), day, hour, minute } local to `timeZone` → epoch ms. */
export const zonedTime = ({ year, month, day, hour, minute }, timeZone) => {
  const guess = Date.UTC(year, month - 1, day, hour, minute)
  return guess - offsetAt(guess - offsetAt(guess, timeZone), timeZone)
}

// Local calendar days covering [fromMs, toMs], one day of margin each side.
const localDays = (fromMs, toMs, timeZone) => {
  const first = localParts(fromMs, timeZone)
  const count = Math.ceil((toMs - fromMs) / DAY_MS) + 3
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(first.year, first.month - 1, first.day - 1 + i)))
}

const weekdayOf = (utcDate) => WEEKDAYS[(utcDate.getUTCDay() + 6) % 7]

// Slot instants (ms) of one settings value with lo <= slot < hiExclusive.
const settingsSlots = (settings, timeZone, lo, hiExclusive) => {
  const clock = parseClock(settings.at)
  if (!settings.enabled || !clock || lo >= hiExclusive) return []
  return localDays(lo, hiExclusive, timeZone)
    .filter((d) => settings.days.includes(weekdayOf(d)))
    .map((d) => zonedTime({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), ...clock }, timeZone))
    .filter((ms) => ms >= lo && ms < hiExclusive)
}

const segments = (history, defaults) => {
  const sorted = history.toSorted((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt))
  const startOf = (i) => (i < sorted.length ? Date.parse(sorted[i].changedAt) : Infinity)
  return [{ settings: defaults, start: -Infinity, end: startOf(0) }, ...sorted.map((line, i) => ({ settings: line, start: startOf(i), end: startOf(i + 1) }))]
}

/** Slots from..to (both inclusive) under the settings history of one profile → ISO UTC instants, ascending. */
export const slotsBetween = (history, timeZone, from, to, defaults) => {
  const [fromMs, toMs] = [msOf(from), msOf(to)]
  return segments(history, defaults)
    .flatMap((s) => settingsSlots(s.settings, timeZone, Math.max(s.start, fromMs), Math.min(s.end, toMs + 1)))
    .toSorted((a, b) => a - b)
    .map(iso)
}

/** The latest slot of one settings value at or before `at`, or null (disabled). */
export const latestSlotAtOrBefore = (settings, timeZone, at) => {
  const atMs = msOf(at)
  return settingsSlots(settings, timeZone, atMs - WEEK_SPAN_MS, atMs + 1).map(iso).at(-1) ?? null
}

/** The first slot of one settings value strictly after `at`, or null (disabled). */
export const nextSlotAfter = (settings, timeZone, at) => {
  const atMs = msOf(at)
  return settingsSlots(settings, timeZone, atMs + 1, atMs + WEEK_SPAN_MS).map(iso)[0] ?? null
}
