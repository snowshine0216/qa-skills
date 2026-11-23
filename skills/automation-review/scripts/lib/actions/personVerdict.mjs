// A hand verdict a person reported for one call (`outcome add`, source person), pure. It wins over this run's
// hand check and the decide-time result when it is as new or newer: the person looked after the agent (e.g. the
// owner updated the Spectre baseline and calls the failure expected → PASS), so the page, the action gate and
// `file` read the person's word.
const isPersonVerdict = (caseId) => (o) =>
  o?.event === 'hand-verdict' && o.source?.kind === 'person' && o.settles === caseId && Boolean(o.value?.verdict && o.value?.when)

const newestFirst = (a, b) =>
  (a.value.when < b.value.when ? 1 : a.value.when > b.value.when ? -1 : String(b.observedAt).localeCompare(String(a.observedAt)))

/** The newest person-reported hand-verdict Outcome settling `caseId`, or null. */
export const personVerdictOf = (caseId, outcomes = []) => outcomes.filter(isPersonVerdict(caseId)).toSorted(newestFirst)[0] ?? null

const currentHand = (kase) => [kase.handCheck, kase.hand].find((h) => h?.verdict && h?.when) ?? null

/** The case with the person's verdict as `handCheck` { verdict, when, by: 'person' }; the same object when none applies. */
export const withPersonVerdict = (kase, outcomes = []) => {
  const person = personVerdictOf(kase.caseId, outcomes)
  if (!person) return kase
  const current = currentHand(kase)
  if (current && person.value.when < current.when) return kase
  return { ...kase, handCheck: { verdict: person.value.verdict, when: person.value.when, by: 'person' } }
}
