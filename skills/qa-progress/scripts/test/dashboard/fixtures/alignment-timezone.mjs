import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'

process.stdout.write(JSON.stringify(calendarRange('2026-10-27', '2026-10-27')))
