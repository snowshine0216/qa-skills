import { digestValue } from '../../evidence/codec.mjs'
import { requireReport } from '../shared/contract.mjs'
import { readableTable } from './table.mjs'
import { validateKnownClaims, hasScalarClaim, inlineSummary } from './claims.mjs'
import { validateDeclaredScopeClaims } from './scope.mjs'

const fields = ['cutoff', 'maturity', 'eligible', 'fixed', 'fixedProportion', 'sample', 'median', 'p75',
  'measured', 'missing', 'invalid', 'unknownMembership', 'unknownState', 'unknownDisposition', 'unresolved', 'dispositions']
const quarterSummary = quarter => ({ ...Object.fromEntries(fields.map(field => [field, quarter?.[field]])),
  aging: (quarter?.issues ?? []).filter(issue => issue.clock?.state === 'unresolved')
    .map(issue => ({ key: issue.key, agingDays: issue.agingDays })) })
const summary = series => ({ metric: series.metric, version: series.version, sourceRules: series.sourceRules,
  mapping: series.mapping, quarters: Object.fromEntries(['Q3', 'Q4'].map(key => [key,
    quarterSummary(series.quarters?.[key])])), comparison: series.comparison })
export const visibleText = markdown => markdown.replace(/<!--[\s\S]*?-->/g, '').replace(/```[\s\S]*?```/g, '')

function displayedSeries(text) {
  return text.split('\n').filter(line => line.trim().startsWith('{')).flatMap(line => {
    try { const value = JSON.parse(line); return value.analyticSeries ? [value] : [] }
    catch { return [] }
  })
}
function originalSummary(detail, context) {
  const projection = context.projection, quarter = projection.quarters.Q3
  const labeled = detail.includes(`Q3 known eligible:${quarter.eligible}`) && detail.includes(`Q3 Fixed:${quarter.fixed}`) &&
    detail.includes(`Q3 valid sample:${quarter.sample}`) && detail.includes(`Q3 median/p75:${quarter.median}/${quarter.p75}`)
  const inline = inlineSummary(detail, quarter)
  const readable = hasScalarClaim(detail, projection.metric, `${quarter.median} days`) && (labeled || inline)
  return readable && displayedSeries(detail).some(value => digestValue(value.producerRef) === digestValue({ id: context.ref.id,
    revisionId: context.ref.revisionId, digest: context.ref.digest }) &&
    digestValue(summary(value.analyticSeries)) === digestValue(summary(projection)))
}
function compactSummary(detail, context) {
  const p = context.projection, comparison = p.comparison
  return detail.includes(p.metric) && detail.includes(p.version) &&
    detail.includes(`${p.sourceRules.id}@${p.sourceRules.version}`) && detail.includes(`${p.mapping.id}@${p.mapping.version}`) &&
    detail.includes(`${context.resultRevisionId}#${context.resultDigest}`) && detail.includes(`review: ${context.review.state}`) &&
    readableTable(detail, p) && detail.toLowerCase().includes(`comparison: ${comparison.status}`) &&
    comparison.reasons.every(reason => detail.toLowerCase().includes(reason.toLowerCase())) &&
    (comparison.percent === null || detail.includes(`percent: ${comparison.percent}`))
}
export function validateCustomerDocuments(documents, contexts, main) {
  for (const context of contexts) {
    const detail = visibleText(documents.detail.markdown), text = visibleText(documents[main].markdown)
    const projection = context.projection
    const link = `q4:${context.ref.id}@${context.ref.revisionId}#${context.ref.digest}`
    requireReport(text.includes(projection.metric) && text.includes(link) && detail.includes(link), 'INVALID_CUSTOMER_SUMMARY')
    requireReport(originalSummary(text, context) || /\[[^\]]+\]\((?:[^)]*detail\.md(?:#[^)]*)?|#baseline-and-measurement)\)/.test(text), 'INVALID_CUSTOMER_SUMMARY')
    validateKnownClaims(text, projection); validateKnownClaims(detail, projection)
    validateDeclaredScopeClaims(text, context.declarationScopes); validateDeclaredScopeClaims(detail, context.declarationScopes)
    requireReport(originalSummary(detail, context) || compactSummary(detail, context), 'INVALID_CUSTOMER_SUMMARY')
  }
}
