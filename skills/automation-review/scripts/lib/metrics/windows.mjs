// Session windows of a run (SPEC D4). Pure. A receipt stamp is one window of one session in one role:
// 'run' (automation-review and any other skill stamp of the run folder), 'hand' (automation-review-hand)
// or 'fix' (a fix folder's stamps, fixCaseId set). A session that works in two roles at overlapping times
// is costed once: a window that overlaps a higher-priority window of the same session (run, hand, fix) is
// dropped, its cost staying in the higher one, so no dollar is counted twice.
const PRIORITY = Object.freeze({ run: 0, hand: 1, fix: 2 })

// Only the skill's own stamps count; automation-review-file (the Jira filing window) is not attributed in v2.0.0.
const ROLE_OF_SKILL = Object.freeze({ 'automation-review': 'run', 'automation-review-hand': 'hand', 'automation-review-fix': 'fix' })

export const roleOf = (stamp) => ROLE_OF_SKILL[stamp.skill] ?? null

const startMs = (w) => Date.parse(w.startedAt)
const endMs = (w) => (w.endedAt ? Date.parse(w.endedAt) : Infinity)
const overlaps = (a, b) => startMs(a) <= endMs(b) && startMs(b) <= endMs(a)

const usable = (w) => roleOf(w) !== null && typeof w.sessionId === 'string' && Number.isFinite(startMs(w)) && (!w.endedAt || Number.isFinite(endMs(w)))

const sameSession = (a) => (b) => b.sessionId === a.sessionId

/** @param {{ sessionId, runtime, skill, startedAt, endedAt, fixCaseId? }[]} stamps → windows { …, role }, oldest first */
export const windowsOf = (stamps) => {
  const all = stamps.filter(usable).map((s) => ({ ...s, role: roleOf(s) }))
    .toSorted((a, b) => PRIORITY[a.role] - PRIORITY[b.role] || startMs(a) - startMs(b))
  return all.reduce((kept, w) => {
    const clash = kept.some((k) => sameSession(w)(k) && overlaps(w, k) && (PRIORITY[k.role] < PRIORITY[w.role] || (k.role === w.role && k.fixCaseId === w.fixCaseId)))
    return clash ? kept : [...kept, w]
  }, [])
}
