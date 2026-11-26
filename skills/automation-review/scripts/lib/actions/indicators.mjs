// The page's view of the action indicators (SPEC-actions F3 "Where it shows"), pure: each case gets
// `indicators` { ticket, fix, evidence } from actionsFor and the run's action inputs (actions/inputsIo.mjs):
// { approvals, outcomes, results: caseId → { jira, fix }, repro: caseKey → 'hand/<slug>/REPRO.md' }.
// The hand result is a later verdict (a person's, outcome add, or a later run's hand check; personVerdict.mjs) when
// there is one, else this run's hand check, else the decide-time result.
import { actionsFor } from './actionsFor.mjs'
import { withPersonVerdict } from './personVerdict.mjs'

const handOf = (kase) => [kase.handCheck, kase.hand].find((h) => h?.verdict && h?.when) ?? null

const indicatorsOf = (kase, inputs, profile) => ({
  ...actionsFor({
    kase, hand: handOf(kase), approvals: inputs.approvals ?? [], outcomes: inputs.outcomes ?? [],
    results: inputs.results?.[kase.caseId] ?? {}, profile,
  }),
  evidence: inputs.repro?.[kase.caseKey] ?? null,
})

/** Cases with `indicators` attached, a later verdict as `handCheck` (new objects; the inputs are not touched). */
export const withIndicators = (cases, inputs = {}, profile = {}) =>
  cases.map((kase) => withPersonVerdict(kase, inputs.outcomes ?? [])).map((kase) => ({ ...kase, indicators: indicatorsOf(kase, inputs, profile) }))
