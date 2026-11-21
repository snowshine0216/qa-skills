// The profile's runs of the open-call window, each read as the report reads it (cases + this run's hand checks
// + the action inputs → indicators), I/O edge shared by session C's fileReady and session D's fixReady
// (SPEC-actions F4 / F5). A run folder without a readable run.json or cases is skipped. Any unreadable
// approvals.jsonl / outcomes.jsonl makes the whole read `invalid` (read as empty it could hide a filed ticket
// or an open PR and send a session to act on it again). The registries are read once per call (Checkpoint F O3).
import { join } from 'node:path'
import { AREVIEW_OUTPUT_DIR } from '../../../../../lib/qa-review/dataRoot.mjs'
import { parseRunId } from '../../../../../lib/qa-review/index.mjs'
import { runFoldersNewestFirst } from '../cli/knownCandidates.mjs'
import { OPEN_CALL_MAX_DAYS } from '../outcomes/openCalls.mjs'
import { withHandChecks } from '../render/handCheck.mjs'
import { daysBetween } from '../rules/dates.mjs'
import { readCases, readJsonOrNull } from '../runstate/runFiles.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { reviewDateIn } from '../runstate/runId.mjs'
import { readActionInputs, readActionRegistries } from './inputsIo.mjs'
import { withIndicators } from './indicators.mjs'

const recent = (today) => (folder) => {
  const days = daysBetween(folder.slice(0, 10), today)
  return days !== null && days >= 0 && days <= OPEN_CALL_MAX_DAYS
}

const casesOrNull = (runDir) => readCases(runDir).catch(() => null)

const indicatedRun = async ({ runDir, profile, dataRoot, registries }) => {
  const run = await readJsonOrNull(join(runDir, 'run.json'))
  const cases = run?.apiVersion === 'automation-review/v1' ? await casesOrNull(runDir) : null
  if (!cases) return null
  const inputs = await readActionInputs({ runDir, run, cases, dataRoot, registries })
  const indicated = withIndicators(withHandChecks(cases, run.hand?.results ?? []), inputs, profile)
  return { runId: run.runId, runDir, reviewDate: parseRunId(run.runId)?.reviewDate ?? null, cases: indicated, approvals: inputs.approvals }
}

/**
 * readRegistries: the registry reader (readActionRegistries; a seam for the read-once test).
 * @returns {Promise<{ today, runs: [{ runId, runDir, reviewDate, cases, approvals }], invalid: boolean }>} newest first
 */
export const recentIndicatedRuns = async ({ dataRoot, profile, now, readRegistries = readActionRegistries }) => {
  const today = reviewDateIn(now, profile.timeZone)
  const registries = await readRegistries(dataRoot)
  if (registries.invalid.length > 0) return { today, runs: [], invalid: true }
  const dir = join(dataRoot, AREVIEW_OUTPUT_DIR, profile.id)
  const folders = runFoldersNewestFirst(await listNames(dir)).filter(recent(today))
  const runs = await Promise.all(folders.map((f) => indicatedRun({ runDir: join(dir, f), profile, dataRoot, registries })))
  return { today, runs: runs.filter(Boolean), invalid: false }
}
