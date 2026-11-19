// areview.field-completeness and areview.rule-share (SPEC-scorecard-areview §4, T21). Pure:
// (tcs) → units, over automation-review pipeline rows (pipeline.mjs scopes them by origin).
// field-completeness: every POSSIBLE PROD first call; hit = every STR field of its case resolved. A
// call whose case file was quarantined (fieldsComplete null) is pending: unknown, never a miss.
// rule-share: every assessed first call (not NOT ASSESSED); hit = decidedBy family `rule`. Higher is
// better: it measures efficiency (decided without the LLM), not accuracy.
import { unit } from './joins.mjs'

const firstCalls = (tcs) => tcs.filter((r) => r.facts.inSummary !== false)

export const AREVIEW_UNITS = Object.freeze({
  'field-completeness': (tcs) => firstCalls(tcs).filter((r) => r.facts.triage === 'possible-prod')
    .map((r) => unit(r, typeof r.facts.fieldsComplete === 'boolean' ? r.facts.fieldsComplete : null)),
  'rule-share': (tcs) => firstCalls(tcs).filter((r) => r.facts.triage !== 'not-assessed').map((r) => unit(r, r.facts.decidedBy === 'rule')),
})
