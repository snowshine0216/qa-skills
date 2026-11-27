// The backfill's runs (design-backfill.md T34): readStamps-shaped stamps → one entry per (skill, run folder)
// of the five newly adopted skills, its sessions in start order. Pure. A qa-wdio-fix-jobs --case folder is
// skipped (automation-review's script_fix records cover it); isCase defaults to the path rule of
// qa-wdio-fix-jobs' isCaseFolder, and the I/O edge may pass isCaseRunDir to add the plan's approval mode.
import { isCaseFolder } from '../../../../qa-wdio-fix-jobs/scripts/lib/metrics/caseFolder.mjs'
import { runSkillOf } from '../readers/usage/stamps.mjs'

export const BACKFILL_SKILLS = Object.freeze(['qa-test-plan', 'qa-test-run', 'qa-wdio-author', 'qa-wdio-fix-jobs', 'defect-verify'])

const pathIsCase = (runDir) => isCaseFolder({ runDir, plan: null })
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const earliest = (a, b) => (a === null ? b : b === null ? a : a < b ? a : b)
const latest = (a, b) => (a === null ? b : b === null ? a : a > b ? a : b)

const sessionOf = (stamp) => ({ runtime: stamp.runtime, sessionId: stamp.sessionId, startedAt: stamp.startedAt ?? null, endedAt: stamp.endedAt ?? null })
const sessionKey = (s, index) => (s.sessionId === null ? `#${index}` : `${s.runtime}:${s.sessionId}`)

// Stamps of one session in one folder (a renamed skill can stamp it twice) → one session, its widest window.
const mergeSessions = (sessions) => [...sessions.reduce((acc, s, index) => {
  const key = sessionKey(s, index)
  const seen = acc.get(key)
  const merged = seen ? { ...seen, startedAt: earliest(seen.startedAt, s.startedAt), endedAt: latest(seen.endedAt, s.endedAt) } : s
  return new Map(acc).set(key, merged)
}, new Map()).values()]

const byStart = (a, b) => byText(a.startedAt ?? '￿', b.startedAt ?? '￿') || byText(a.sessionId ?? '', b.sessionId ?? '')

/** stamps → [{ skill, runDir, sessions: [{ runtime, sessionId, startedAt, endedAt }] }], by skill then runDir. */
export const groupRuns = (stamps, { isCase = pathIsCase } = {}) => {
  const own = stamps
    .map((s) => ({ ...s, skill: runSkillOf(s.skill, s.runDir) }))
    .filter((s) => BACKFILL_SKILLS.includes(s.skill) && !isCase(s.runDir))
  const groups = Map.groupBy(own, (s) => `${s.skill}\u0000${s.runDir}`)
  return [...groups.values()]
    .map((list) => ({ skill: list[0].skill, runDir: list[0].runDir, sessions: mergeSessions(list.map(sessionOf)).sort(byStart) }))
    .sort((a, b) => byText(a.skill, b.skill) || byText(a.runDir, b.runDir))
}
