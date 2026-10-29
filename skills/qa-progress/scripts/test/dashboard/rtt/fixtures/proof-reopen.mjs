import { listRetainedRecords, readCalendarEvidence } from '../../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'
const [dbPath] = process.argv.slice(2)
console.log(JSON.stringify({records:listRetainedRecords({dbPath}),
  view:projectCalendar({...readCalendarEvidence({dbPath}),range:calendarRange('2026-10-26','2026-10-27')})}))
