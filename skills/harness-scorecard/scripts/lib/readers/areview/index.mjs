// readAreview: <dataRoot>/output/automation-review (run folders + the registry's outcomes.jsonl,
// approvals.jsonl and schedule-log.jsonl) → { rows, quarantine, warnings, receipts, notes }.
// I/O edge, read-only; the data root is the primary checkout (the scorecard's dataPaths root).
// Registry paths come from automation-review itself, so the two skills cannot drift apart.
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { outcomesPath } from '../../../../../automation-review/scripts/lib/outcomes/events.mjs'
import { approvalsPath } from '../../../../../automation-review/scripts/lib/handoff/io.mjs'
import { AREVIEW_DIR, readLines, readRuns } from './files.mjs'
import { assembleAreview } from './assemble.mjs'

export const SCHEDULE_LOG_FILE = 'schedule-log.jsonl'

const readRegistry = (dataRoot) => ({
  outcomes: readLines(dataRoot, outcomesPath(dataRoot), 'outcome', 'INVALID_OUTCOME'),
  approvals: readLines(dataRoot, approvalsPath(dataRoot), 'approval', 'INVALID_APPROVAL'),
  scheduleLog: readLines(dataRoot, join(dirname(outcomesPath(dataRoot)), SCHEDULE_LOG_FILE), 'schedule', 'INVALID_SCHEDULE_LINE'),
})

export const readAreview = ({ dataRoot, readAt = new Date().toISOString() }) => {
  const startedAt = new Date().toISOString()
  const runs = readRuns(dataRoot)
  const registry = readRegistry(dataRoot)
  const rootMissing = !existsSync(join(dataRoot, AREVIEW_DIR))
  return assembleAreview({ runs, registry, rootMissing, readAt, startedAt, finishedAt: new Date().toISOString() })
}
