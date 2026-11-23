// A hand verdict a person reported for one call (`outcome add`, source person), pure. It wins over this run's
// hand check and the decide-time result when it is conclusive and as new or newer, or inconclusive (BLOCKED (…) /
// INCONCLUSIVE (…)) and strictly newer: the person looked after the agent (e.g. the owner updated the Spectre
// baseline and calls the failure expected → PASS), so the page, the action gate and `file` read the person's word.
// Two person verdicts of one call: the later `when`, then the later observedAt.
import { isConclusive } from '../rules/hand.mjs'

const isPersonVerdict = (caseId) => (o) =>
  o?.event === 'hand-verdict' && o.source?.kind === 'person' && o.settles === caseId && Boolean(o.value?.verdict && o.value?.when)

const newestFirst = (a, b) =>
  (a.value.when < b.value.when ? 1 : a.value.when > b.value.when ? -1 : String(b.observedAt).localeCompare(String(a.observedAt)))

/** The newest person-reported hand-verdict Outcome settling `caseId`, or null. */
export const personVerdictOf = (caseId, outcomes = []) => outcomes.filter(isPersonVerdict(caseId)).toSorted(newestFirst)[0] ?? null

const currentHand = (kase) => [kase.handCheck, kase.hand].find((h) => h?.verdict && h?.when) ?? null

const replaces = (verdict, current) => {
  if (!current) return true
  return isConclusive(verdict.verdict) ? verdict.when >= current.when : verdict.when > current.when
}

/** The case with the person's verdict as `handCheck` { verdict, when, by: 'person' }; the same object when none applies. */
export const withPersonVerdict = (kase, outcomes = []) => {
  const person = personVerdictOf(kase.caseId, outcomes)
  if (!person) return kase
  if (!replaces(person.value, currentHand(kase))) return kase
  return { ...kase, handCheck: { verdict: person.value.verdict, when: person.value.when, by: 'person' } }
}
