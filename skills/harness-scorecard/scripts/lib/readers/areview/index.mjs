// readAreview: <dataRoot>/output/automation-review (run folders + the registry's outcomes.jsonl,
// approvals.jsonl, schedule-log.jsonl and schedule-settings.jsonl) → { rows, quarantine, warnings, receipts, notes }.
// I/O edge, read-only; the data root is the primary checkout (the scorecard's dataPaths root).
// Registry paths come from the shared data-root layout (lib/qa-review/dataRoot.mjs) that
// automation-review writes by, so the two skills cannot drift apart.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { approvalsPath, outcomesPath, scheduleLogPath, scheduleSettingsPath } from '../../../../../../lib/qa-review/dataRoot.mjs'
import { AREVIEW_DIR, readLines, readRuns } from './files.mjs'
import { assembleAreview } from './assemble.mjs'

const readRegistry = (dataRoot) => ({
  outcomes: readLines(dataRoot, outcomesPath(dataRoot), 'outcome', 'INVALID_OUTCOME'),
  approvals: readLines(dataRoot, approvalsPath(dataRoot), 'approval', 'INVALID_APPROVAL'),
  scheduleLog: readLines(dataRoot, scheduleLogPath(dataRoot), 'schedule', 'INVALID_SCHEDULE_LINE'),
  scheduleSettings: readLines(dataRoot, scheduleSettingsPath(dataRoot), 'settings', 'INVALID_SCHEDULE_SETTINGS_LINE'),
})

export const readAreview = ({ dataRoot, readAt = new Date().toISOString() }) => {
  const startedAt = new Date().toISOString()
  const runs = readRuns(dataRoot)
  const registry = readRegistry(dataRoot)
  const rootMissing = !existsSync(join(dataRoot, AREVIEW_DIR))
  return assembleAreview({ runs, registry, rootMissing, readAt, startedAt, finishedAt: new Date().toISOString() })
}
