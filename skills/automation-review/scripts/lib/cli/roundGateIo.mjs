// I/O half of the round gate of `schedule due` (SPEC D2, T6): read the profile's views and the round through the
// same Jenkins IO as `run` (the profile proxy), against the pipeline's own run folders (builds already reviewed).
// Read-only. TEST SEAM (honoured only under AUTOMATION_REVIEW_TEST_SEAMS=1, like the other test seams):
// AUTOMATION_REVIEW_TEST_ROUND_FILE names a JSON file holding the round, so tests never reach Jenkins.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AREVIEW_OUTPUT_DIR } from '../../../../../lib/qa-review/dataRoot.mjs'
import { testSeamsOn } from '../../../../../lib/qa-review/testSeams.mjs'
import { roundGate } from '../schedule/roundGate.mjs'
import { preselectRound } from '../runstate/roundPreselect.mjs'
import { runDefaults, withHome } from './runDeps.mjs'

const seamFile = (env) => (testSeamsOn(env) && env?.AUTOMATION_REVIEW_TEST_ROUND_FILE ? env.AUTOMATION_REVIEW_TEST_ROUND_FILE : null)

/** @returns {Promise<object>} a selectRound result; throws when Jenkins cannot be read */
export const readRoundLive = async (c, d) => {
  const file = seamFile(d.env)
  if (file) return JSON.parse(await readFile(file, 'utf8'))
  const run = runDefaults({ env: d.env })
  const profile = withHome(c.profile, run.home)
  const pre = await preselectRound({ profile, io: { jenkins: run.makeJenkinsIo(profile, d.env) }, profileDir: join(c.dataRoot, AREVIEW_OUTPUT_DIR, profile.id) })
  if (pre.error) throw pre.error
  return pre.round
}

const summary = (round, verdict) => ({
  ...verdict, roundId: round.roundId ?? null, platformVersion: round.platformVersion ?? null,
  pending: (round.pending ?? []).length, jobs: (round.jobs ?? []).length, alreadyReviewed: (round.alreadyReviewed ?? []).length,
})

/**
 * The gate verdict for a due profile: { proceed, reason, … }. A round that cannot be read never blocks (the run reports the
 * environment error itself): { proceed: true, reason: 'round-unread', error }.
 */
export const roundVerdict = async (c, d, { slot, now }) => {
  try {
    const round = await (d.readRound ?? readRoundLive)(c, d)
    return summary(round, roundGate({ round, deadline: c.profile.schedule?.roundDeadline, timeZone: c.profile.timeZone, now, slot }))
  } catch (error) {
    return { proceed: true, reason: 'round-unread', error: error.message }
  }
}
