import { listAttempts } from '../../../../lib/dashboard/sync/read.mjs'
import { listRetainedRecords, readCalendarEvidence } from '../../../../lib/dashboard/record-store.mjs'
const [dbPath] = process.argv.slice(2)
console.log(JSON.stringify({ attempts: listAttempts(dbPath), records: listRetainedRecords({ dbPath }),
  evidence: readCalendarEvidence({ dbPath }) }))
