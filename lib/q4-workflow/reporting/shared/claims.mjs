import { digestValue } from '../../evidence/codec.mjs'
import { meaningful } from '../../review/contract.mjs'
import { requireReport } from './contract.mjs'

export function validateSelections(authored, projection) {
  requireReport(Array.isArray(authored.selectedResults) && authored.selectedResults.length <= 3, 'INVALID_SELECTED_RESULT')
  requireReport(new Set(authored.selectedResults.map(item => item.id)).size === authored.selectedResults.length, 'INVALID_SELECTED_RESULT')
  authored.selectedResults.forEach(item => {
    const source = projection.reviewedResults.find(row => row.id === item.id && row.revisionId === item.revisionId && row.digest === item.digest)
    requireReport(source && meaningful(item.decisionRelevance) && item.value &&
      ['known', 'unknown', 'not-applicable'].includes(item.value.state) &&
      (source.verdict !== 'confirmed' || source.verifiedConfirmation), 'INVALID_SELECTED_RESULT')
  })
  requireReport(Array.isArray(authored.claims), 'INVALID_REPORT_CLAIM')
  authored.claims.forEach(claim => {
    const metric = projection.goals.find(goal => goal.id === claim.goalId)?.metrics.find(item => item.id === claim.metricId)
    requireReport(claim.kind === 'source-declared-measure' && metric?.ratio.state === 'source-declared' &&
      digestValue(claim.value) === digestValue(metric.ratio.value), 'INVALID_REPORT_CLAIM')
  })
}
export function validateTextClaims(text) {
  const claims = /all (?:six )?goals (?:are )?(?:achieved|attained)|(?:customer recovery|actual bill|cost saving|effort saving|full coverage|all-clear) (?:is )?(?:confirmed|measured|established|achieved)|100% (?:coverage|attainment)|combined (?:ai )?success score|weighted performance rating/i
  const negated = /\b(?:no|not|unknown|unestablished|withheld|unverified|never|cannot)\b/i
  requireReport(text.split(/[.!?\n]/).every(sentence => !claims.test(sentence) || negated.test(sentence)), 'INVALID_REPORT_CLAIM')
}
