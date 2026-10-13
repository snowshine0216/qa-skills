import { digestValue } from '../../evidence/codec.mjs'
import { actualInstant } from '../../review/contract.mjs'
import { sourceUsable } from '../history/mapping.mjs'
import { quarters } from '../qualification/cohorts.mjs'

const completeQuarter = quarter => quarter.inventoryComplete && !quarter.unknownMembership && !quarter.unknownState &&
  !quarter.unknownDisposition && !quarter.missing && !quarter.invalid && quarter.mix.every(item => item.product && item.severity)

function assessmentMatches(snapshot, census) {
  const assessment = snapshot.comparability
  const source = snapshot.sources?.find(item => item.sourceId === assessment?.sourceId)
  return Boolean(source?.kind === 'comparability-review' && sourceUsable(snapshot, source.sourceId, true) &&
    assessment.scopeConsistent === true && assessment.sourceRulesDigest === digestValue(snapshot.sourceRules) &&
    assessment.mappingDigest === digestValue(snapshot.mapping) && assessment.mix?.acceptable === true &&
    typeof assessment.mix.reason === 'string' && assessment.mix.reason.trim() &&
    ['Q3', 'Q4'].every(key => assessment.mix[key] === digestValue(census[key].mix) &&
      Date.parse(assessment.cutoffs?.[key]) === Date.parse(census[key].cutoff)))
}

export function projectComparison(snapshot, census, reviewed = {}) {
  const periods = quarters(), baseline = census.Q3.median, current = census.Q4.median
  const maturity = census.Q3.maturity === 'mature' && census.Q4.maturity === 'mature' ? 'mature' : 'provisional'
  const equalMaturity = Date.parse(census.Q3.cutoff) - Date.parse(periods.Q3.start) ===
    Date.parse(census.Q4.cutoff) - Date.parse(periods.Q4.start)
  const exactReview = reviewed.review?.state === 'accepted' && reviewed.integrity?.valid === true &&
    reviewed.digest === digestValue(snapshot) && reviewed.review.digest === reviewed.digest &&
    reviewed.review.revisionId === reviewed.resultRevisionId && actualInstant(reviewed.review.reviewedAt)
  const reasons = [!exactReview && 'Exact-revision review required', !equalMaturity && 'Unequal elapsed maturity',
    !['Q3', 'Q4'].every(key => completeQuarter(census[key])) && 'Incomplete cohort/state/clock/mix evidence',
    !assessmentMatches(snapshot, census) && 'Consistent scope and severity/product comparability not established',
    !(baseline > 0) && 'No positive usable Q3 baseline', !(current >= 0 && current !== null) && 'No usable Q4 sample'].filter(Boolean)
  const percent = reasons.length ? null : (baseline - current) / baseline * 100
  return { status: percent === null ? 'withheld' : 'observed', formula: '(Q3 median - Q4 median) / Q3 median × 100%',
    percent, thresholdPercent: 10, targetMet: percent === null ? null : percent >= 10, maturity, equalMaturity, reasons,
    claim: 'Observational Jira proxy; no actual customer recovery or causal benefit implied' }
}
