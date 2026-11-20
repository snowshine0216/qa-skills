// `schedule due` fileReady (SPEC-actions F4 "Ready"), I/O edge: the profile's run folders reviewed in the
// last FILE_READY_DAYS days, each read as the report reads it (cases + this run's hand checks + the action
// inputs → indicators), then file/ready.mjs. Nothing is ready while handoff.jira lacks project / issueType,
// and nothing while approvals.jsonl or outcomes.jsonl is unreadable (read as empty it could hide a filed
// ticket and send session C to file it again). A run folder without a readable run.json or cases is skipped.
import { join } from 'node:path'
import { AREVIEW_OUTPUT_DIR } from '../../../../../lib/qa-review/dataRoot.mjs'
import { parseRunId } from '../../../../../lib/qa-review/index.mjs'
import { readActionInputs } from '../actions/inputsIo.mjs'
import { withIndicators } from '../actions/indicators.mjs'
import { runFoldersNewestFirst } from '../cli/knownCandidates.mjs'
import { jiraConfigured } from '../handoff/policy.mjs'
import { withHandChecks } from '../render/handCheck.mjs'
import { daysBetween } from '../rules/dates.mjs'
import { readCases, readJsonOrNull } from '../runstate/runFiles.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { reviewDateIn } from '../runstate/runId.mjs'
import { FILE_READY_DAYS, fileReadyOf } from './ready.mjs'

const recent = (today) => (folder) => {
  const days = daysBetween(folder.slice(0, 10), today)
  return days !== null && days >= 0 && days <= FILE_READY_DAYS
}

const casesOrNull = (runDir) => readCases(runDir).catch(() => null)

const indicatedRun = async ({ runDir, profile, dataRoot }) => {
  const run = await readJsonOrNull(join(runDir, 'run.json'))
  const cases = run?.apiVersion === 'automation-review/v1' ? await casesOrNull(runDir) : null
  if (!cases) return null
  const inputs = await readActionInputs({ runDir, run, cases, dataRoot })
  if (inputs.invalid.length > 0) return { invalid: true }
  const indicated = withIndicators(withHandChecks(cases, run.hand?.results ?? []), inputs, profile)
  return { runId: run.runId, runDir, reviewDate: parseRunId(run.runId)?.reviewDate ?? null, cases: indicated }
}

/** @returns {Promise<{ runId, runDir, caseId, tcId, evidence }[]>} newest run first */
export const fileReadyFor = async ({ dataRoot, profile, now }) => {
  if (!jiraConfigured(profile)) return []
  const today = reviewDateIn(now, profile.timeZone)
  const dir = join(dataRoot, AREVIEW_OUTPUT_DIR, profile.id)
  const folders = runFoldersNewestFirst(await listNames(dir)).filter(recent(today))
  const runs = await Promise.all(folders.map((f) => indicatedRun({ runDir: join(dir, f), profile, dataRoot })))
  if (runs.some((r) => r?.invalid)) return []
  return fileReadyOf(runs.filter(Boolean), today)
}
