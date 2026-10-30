import { readCalendarEvidence, listRetainedRecords } from '../../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'
const [dbPath] = process.argv.slice(2)
const records = listRetainedRecords({ dbPath })
const views = ['25', '26', '27'].map(day => projectCalendar({ ...readCalendarEvidence({ dbPath }),
  range: calendarRange(`2026-10-${day}`, `2026-10-${day}`) }))
console.log(JSON.stringify({ records, views }))
