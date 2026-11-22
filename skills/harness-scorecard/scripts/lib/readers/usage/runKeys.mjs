// Which run a session stamp belongs to, for run-cost rows (SPEC-verify-areview-cost §4.8). Pure.
// A run is (skill, run folder): its key is the run folder, plus `#<suffix>` for a stage that shares
// its folder with another (automation-review hand and file), so each stage gets its own row. A stamp
// whose config names another run for its folder (qa-wdio-fix-jobs --case inside an automation-review
// fix folder) is read as that run, so one fix is one run however many skills stamped it.
import { currentSkill } from './stamps.mjs'

const runSkillOf = (skill, runDir, config) => {
  const under = Object.entries(config[skill]?.runSkillUnder ?? {}).find(([prefix]) => runDir.startsWith(prefix))
  return under ? under[1] : skill
}

export const runKeyOf = (skill, runDir, config) => {
  const suffix = config[skill]?.runSuffix
  return suffix ? `${runDir}#${suffix}` : runDir
}

// stamps: [{ skill, runDir, startedAt, endedAt, … }] → the configured ones, each with its run skill and key.
export const configuredRuns = (stamps, config) => stamps
  .map((s) => ({ ...s, skill: runSkillOf(currentSkill(s.skill), s.runDir, config) }))
  .filter((s) => config[s.skill])
  .map((s) => ({ ...s, key: runKeyOf(s.skill, s.runDir, config) }))
