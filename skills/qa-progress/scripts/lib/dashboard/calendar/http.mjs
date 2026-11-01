import { readCalendarEvidence } from '../record-store.mjs'
import { calendarRange } from './dates.mjs'
import { projectCalendar } from './projection.mjs'

const clientErrors = new Set(['INVALID_CALENDAR_DATE', 'REVERSED_CALENDAR_RANGE'])

export function calendarHttpResponse(req, url, options) {
  if (url.pathname !== '/api/calendar') return null
  if (req.method !== 'GET') return { status: 405, body: { error: 'METHOD_NOT_ALLOWED' } }
  try {
    const range = calendarRange(url.searchParams.get('start'), url.searchParams.get('end'))
    const evidence = readCalendarEvidence({ dbPath: options.appDbPath })
    return { status: 200, body: projectCalendar({ ...evidence, range, now: (options.calendarClock ?? (() => new Date().toISOString()))() }) }
  } catch (error) {
    if (clientErrors.has(error.message)) return { status: 400, body: { error: error.message } }
    throw error
  }
}
