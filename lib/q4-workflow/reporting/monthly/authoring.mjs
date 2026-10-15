import { buildDispatchRequest } from '../../../dispatchEnvelope.mjs'
import { censusRows, requiredFacts } from '../shared/detail.mjs'

export function monthlyAuthoringManifest(snapshot) {
  return { requests: [buildDispatchRequest({ args: { label: 'Monthly scorecard and shared evidence', output_format: 'markdown',
    task: `Author COMPLETE FINAL monthly manager scorecard and Outcome and Evidence Record Markdown from this projection only.\n` +
      `Six-goal scorecard: all six rows with baseline/current/accepted target basis/bounded judgment, population/numerator/denominator/sample, source/review/asOf/detail/gaps. Six rows are not a three-highlight quota.\n` +
      `Sections: Six-goal scorecard; October–December trends; Milestones; Census and sources; Resources and claim gates; Decisions and review; Evidence links.\n` +
      `Detail sections: Initiative and scope; People and alignment; Baseline and measurement; Acceptance; Results and resources; Adoption retrieval and release; Limitations; Decision and next step; Evidence links.\n` +
      `FACT_CENSUS\n${censusRows(snapshot.projection).join('\n')}\nEND_CENSUS\n` +
      `Required facts: ${JSON.stringify(requiredFacts(snapshot.projection))}\nMonthly: ${JSON.stringify(snapshot.projection.monthly)}\n` +
      `Retain full adverse/pending/rejected/interrupted/no-output/no-artifact/outside-Library/uncaptured/unknown populations, exact period and clocks, partial/frozen/addendum lineage. Late review supplies no reviewed-at-asOf credit.\n` +
      `Reuse unchanged weekly reviewed facts. Monthly review has no target/cap; actual effort and owning raw all-actor/meter/shared allocations remain visible, never additive. Weekly ten-minute target never waives proof.\n` +
      `Preserve strict latest Fixed proxy versus unchanged Fix lead time, complete source/review/scope/equal-maturity/severity-product gates. Month-end is not mature Q4 or completed follow-up.\n` +
      `Preserve AI three scenarios/20-case 5/15 quality/no-critical-error/seven-day follow-up; retrieval three types/30-query 6/24/eight per type/reference truth/Hit@5/MRR@5/census/usefulness; actual allowed/denied/revoked principal/policy/path/copy/cache gates; prevention sole approver/one trial/verification/adoption/recurrence/exposure/maturity; training/CI/negative feedback.\n` +
      `Declarations/import/rendering establish no attainment, benefit, bill, customer recovery, send/ack/usefulness/action, campaign or access proof. No weighted rating/combined AI score. Unknowns and zero/NA/no-qualifying remain distinct; empty denominator yields no ratio.\n` +
      `Supply monthly/detail exact bytes/digests, honest supplied or agent-authored origin and exact binding. No script-generated narrative.\nBinding: ${JSON.stringify(snapshot.authoringBinding)}\nProjection: ${JSON.stringify(snapshot.projection)}` } })] }
}
