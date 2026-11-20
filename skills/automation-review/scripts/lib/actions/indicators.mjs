// The page's view of the action indicators (SPEC-actions F3 "Where it shows"), pure: each case gets
// `indicators` { ticket, fix, evidence } from actionsFor and the run's action inputs (actions/inputsIo.mjs):
// { approvals, outcomes, results: caseId → { jira, fix }, repro: caseKey → 'hand/<slug>/REPRO.md' }.
// The hand result is this run's hand check when there is one, else the decide-time result.
import { actionsFor } from './actionsFor.mjs'

const handOf = (kase) => [kase.handCheck, kase.hand].find((h) => h?.verdict && h?.when) ?? null

const indicatorsOf = (kase, inputs, profile) => ({
  ...actionsFor({
    kase, hand: handOf(kase), approvals: inputs.approvals ?? [], outcomes: inputs.outcomes ?? [],
    results: inputs.results?.[kase.caseId] ?? {}, profile,
  }),
  evidence: inputs.repro?.[kase.caseKey] ?? null,
})

/** Cases with `indicators` attached (new objects; the inputs are not touched). */
export const withIndicators = (cases, inputs = {}, profile = {}) =>
  cases.map((kase) => ({ ...kase, indicators: indicatorsOf(kase, inputs, profile) }))
