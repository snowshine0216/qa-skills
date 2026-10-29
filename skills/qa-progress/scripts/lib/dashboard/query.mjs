import { automationSummary } from '../review/automation.mjs'
import { reviewGaps } from './gaps.mjs'
import { currentItems } from './revisions.mjs'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
export { calendarDays, calendarRange, shanghaiToday } from './calendar/dates.mjs'
export { calendarStateQuery, parseCalendarState } from './calendar/url.mjs'
export { projectCalendar } from './calendar/projection.mjs'
export function periodWindow(period, date) {
  if (!period || period === 'all') return null
  if (!['daily', 'week', 'month', 'quarter'].includes(period) || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) throw new Error('INVALID_PERIOD')
  const start = new Date(`${date}T00:00:00+08:00`)
  if (!Number.isFinite(+start)) throw new Error('INVALID_PERIOD')
  const local = new Date(`${date}T00:00:00Z`)
  if (local.toISOString().slice(0, 10) !== date) throw new Error('INVALID_PERIOD')
  if (period === 'week') local.setUTCDate(local.getUTCDate() - (local.getUTCDay() + 6) % 7)
  if (period === 'month') local.setUTCDate(1)
  if (period === 'quarter') { local.setUTCDate(1); local.setUTCMonth(Math.floor(local.getUTCMonth() / 3) * 3) }
  const end = new Date(local)
  if (period === 'daily' || period === 'week') end.setUTCDate(end.getUTCDate() + (period === 'daily' ? 1 : 7))
  else end.setUTCMonth(end.getUTCMonth() + (period === 'month' ? 1 : 3))
  return { start: new Date(+local - 8 * 3600000).toISOString(), end: new Date(+end - 8 * 3600000).toISOString(), timeZone: 'Asia/Shanghai' }
}
export function queryIndex({ dbPath, period = 'all', date, stream = '', search = '' }) {
  const window = periodWindow(period, date)
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(assertNoLinks(dbPath), { readOnly: true })
  try {
    const meta = JSON.parse(db.prepare('SELECT json FROM meta').get().json)
    const sources = db.prepare('SELECT json FROM sources ORDER BY id').all().map(row => JSON.parse(row.json))
    const all = db.prepare("SELECT json FROM items WHERE (? = '' OR stream = ?) ORDER BY id").all(stream, stream).map(row => JSON.parse(row.json))
    const items = currentItems(all).filter(item => (!stream || item.stream === stream) &&
      (!window || !item.eventTime || (Date.parse(item.eventTime) >= Date.parse(window.start) && Date.parse(item.eventTime) < Date.parse(window.end))) &&
      (!search || JSON.stringify(item).toLowerCase().includes(search.toLowerCase())))
    return { schema: 'qa-progress-review-query/v1', ...meta, period, window, sources, items, automationSummary: automationSummary(items), gaps: reviewGaps(sources, items),
      qualification: 'Untimed known membership remains visible in every period; it does not establish an event total.' }
  } finally { db.close() }
}
