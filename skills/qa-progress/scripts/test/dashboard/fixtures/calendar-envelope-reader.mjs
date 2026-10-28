import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'

process.stdout.write(JSON.stringify(readCalendarEvidence({ dbPath: process.argv[2] })))
