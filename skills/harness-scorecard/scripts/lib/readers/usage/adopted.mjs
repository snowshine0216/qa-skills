// Skills that write their own qa-task-metrics/v1 files (SPEC D6). Their cost and time come from the
// `taskmetrics` source, so the usage reader no longer prices their stamps from transcripts. Pure.
// A stage of an adopted skill is named `<skill>-<stage>` (automation-review-hand, -file, -fix).
// T37 adopted the four pipeline skills: their stamps and usage rows are dropped here too.
import { runSkillOf } from './stamps.mjs'

export const ADOPTED_SKILLS = Object.freeze(['automation-review', 'defect-verify', 'qa-test-plan', 'qa-test-run', 'qa-wdio-author', 'qa-wdio-fix-jobs'])

// `adopted` defaults to ADOPTED_SKILLS; readUsage passes its own input through (the log readers' tests pass the
// pre-T37 list until T41 deletes those readers).

/** A stamp skill name (or run skill) of an adopted skill or one of its stages. */
export const isAdoptedSkill = (skill, adopted = ADOPTED_SKILLS) => typeof skill === 'string' && adopted.some((a) => skill === a || skill.startsWith(`${a}-`))

/** A stamp ({ skill, runDir }): a qa-wdio-fix-jobs --case stamp inside an automation-review fix folder is that fix. */
export const isAdoptedStamp = (stamp, adopted = ADOPTED_SKILLS) => isAdoptedSkill(runSkillOf(stamp.skill, stamp.runDir), adopted)

/** A usage row (session-usage or run-cost) that only pays adopted skills' runs: never written (scheduled session logs create such rows). */
export const isAdoptedUsageRow = (row, adopted = ADOPTED_SKILLS) => {
  if (row.lane === 'run-cost') return isAdoptedSkill(row.facts?.skill, adopted)
  const runs = row.lane === 'session-usage' && Array.isArray(row.facts?.runs) ? row.facts.runs : []
  return runs.length > 0 && runs.every((r) => isAdoptedStamp(r, adopted))
}
