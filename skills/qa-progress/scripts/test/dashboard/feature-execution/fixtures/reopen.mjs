import { readCalendarEvidence } from '../../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'
const [dbPath] = process.argv.slice(2)
if (!dbPath) throw new Error('OWNED_DB_REQUIRED')
console.log(JSON.stringify(projectCalendar({ ...readCalendarEvidence({ dbPath }), range: calendarRange('2026-10-27', '2026-10-29') })))
