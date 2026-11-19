// `schedule due --profile <p> [--force]` (T24, SPEC-scheduler "Headless sessions"): the gate
// scheduled.sh asks before it starts a scheduled session. Read-only: the settings in effect, the
// profile's newest run.json files and the clock. Output: the gate verdict (due.mjs), the slot a log
// line serves (logSlot), when a run last reached rendered, the unfinished run of the current slot
// to resume (open) and the newest run (latest).
import { join } from 'node:path'
import { AREVIEW_OUTPUT_DIR } from '../../../../../lib/qa-review/dataRoot.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { due } from '../schedule/due.mjs'
import { lastRenderedAt, logSlot, openRun, runFacts } from '../schedule/gateRuns.mjs'
import { runFoldersNewestFirst } from './knownCandidates.mjs'

const RUN_LIMIT = 20

/** The newest runs of a profile as runFacts, newest first (folders without a readable run.json skipped). */
export const profileRunFacts = async (dataRoot, profile) => {
  const dir = join(dataRoot, AREVIEW_OUTPUT_DIR, profile)
  const folders = runFoldersNewestFirst(await listNames(dir)).slice(0, RUN_LIMIT)
  const runs = await Promise.all(folders.map(async (f) => ({ runDir: join(dir, f), run: await readJsonOrNull(join(dir, f, 'run.json')) })))
  return runs.filter((r) => r.run?.apiVersion === 'automation-review/v1').map((r) => runFacts(r.run, r.runDir))
}

/** c: { profile, dataRoot, settings } (schedule.mjs context); d: { now }. */
export const scheduleDue = async (c, d, args) => {
  const now = d.now()
  const facts = await profileRunFacts(c.dataRoot, c.profile.id)
  const lastRendered = lastRenderedAt(facts)
  const gate = due({ settings: c.settings, timeZone: c.profile.timeZone, lastRendered, now: now.getTime(), force: args.force })
  const slotForLog = logSlot(c.settings, c.profile.timeZone, now.getTime())
  return {
    exitCode: 0, command: 'schedule due', profile: c.profile.id, timeZone: c.profile.timeZone, settings: c.settings,
    due: gate.due, reason: gate.reason, slot: gate.slot, logSlot: slotForLog, lastRendered,
    open: gate.due ? openRun(facts, gate.slot ?? slotForLog) : null, latest: facts[0] ?? null,
  }
}
