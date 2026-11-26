// A hand verdict given for one call after its run's own check, pure: one a person reported (`outcome add`, source
// person), or the hand check of a LATER run that settled this call (source hand-check whose ref names another run: an
// earlier open call checked by that run, or an inherited sibling; #1265, the earlier run re-rendered by that
// hand-resume). The hand-check outcomes of the call's own run are not read here (this run's hand results come from
// run.json). It wins over this run's hand check and the decide-time result when it is conclusive and as new or newer,
// or inconclusive (BLOCKED (…) / INCONCLUSIVE (…)) and strictly newer: the person (or the later check) looked after the
// agent (e.g. the owner updated the Spectre baseline and calls the failure expected → PASS), so the page, the action
// gate and `file` read it. Two such verdicts of one call: the later `when`, then the later observedAt.
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { isConclusive } from '../rules/hand.mjs'

const isVerdictOf = (caseId) => (o) =>
  o?.event === 'hand-verdict' && o.settles === caseId && Boolean(o.value?.verdict && o.value?.when)

const isPersonVerdict = (caseId) => (o) => isVerdictOf(caseId)(o) && o.source?.kind === 'person'

const refRunId = (o) => String(o.source?.ref ?? '').split(' ')[0]

const isLaterHandCheck = (caseId) => (o) =>
  isVerdictOf(caseId)(o) && o.source?.kind === 'hand-check' && refRunId(o) !== '' && refRunId(o) !== runIdOfCaseId(caseId)

const newestFirst = (a, b) =>
  (a.value.when < b.value.when ? 1 : a.value.when > b.value.when ? -1 : String(b.observedAt).localeCompare(String(a.observedAt)))

/** The newest person-reported hand-verdict Outcome settling `caseId`, or null. */
export const personVerdictOf = (caseId, outcomes = []) => outcomes.filter(isPersonVerdict(caseId)).toSorted(newestFirst)[0] ?? null

/** The newest hand-verdict Outcome of a later run's hand check settling `caseId`, or null. */
export const laterHandVerdictOf = (caseId, outcomes = []) => outcomes.filter(isLaterHandCheck(caseId)).toSorted(newestFirst)[0] ?? null

const currentHand = (kase) => [kase.handCheck, kase.hand].find((h) => h?.verdict && h?.when) ?? null

const replaces = (verdict, current) => {
  if (!current) return true
  return isConclusive(verdict.verdict) ? verdict.when >= current.when : verdict.when > current.when
}

const shownBy = (o) => (o.source.kind === 'person' ? { by: 'person' } : { by: 'hand', run: refRunId(o) })

/**
 * The case with the later verdict as `handCheck` { verdict, when, by: 'person' } or { …, by: 'hand', run: <runId> };
 * the same object when none applies.
 */
export const withPersonVerdict = (kase, outcomes = []) => {
  const later = [personVerdictOf(kase.caseId, outcomes), laterHandVerdictOf(kase.caseId, outcomes)].filter(Boolean).toSorted(newestFirst)[0]
  if (!later) return kase
  if (!replaces(later.value, currentHand(kase))) return kase
  return { ...kase, handCheck: { verdict: later.value.verdict, when: later.value.when, ...shownBy(later) } }
}
