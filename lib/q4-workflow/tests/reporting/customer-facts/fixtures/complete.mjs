import { analyticFactBlock } from './analytic-facts.mjs'
import { sha } from './installation.mjs'

export function legacyInlinePair(original) {
  const { analytic } = original, q = analytic.result.projection.quarters.Q3
  const entries = q.issues.filter(issue => issue.membership.state === 'eligible' && issue.clock.fixed && issue.clock.state === 'measured')
    .map(issue => `${issue.key}@${issue.clock.at}`).join(', ') || 'unknown'
  const inline = `Jira Fixed closure time (customer-resolution proxy): ${q.median} days. ` +
    `Separate legacy first-Done Fix lead time:${analytic.legacy.summary.medianDays} days. ` +
    `Synthetic Q3 known eligible${q.eligible}, Fixed${q.fixed}, valid sample${q.sample}, median/p75=${q.median}/${q.p75}; ` +
    `reopened latest-Fixed entry ${entries}; no actual source acquisition, mature comparison, recovery or causality.\n\n` +
    JSON.stringify({ producerRef: analytic.producerRef, analyticSeries: analytic.result.projection })
  const document = input => {
    const markdown = input.markdown.replace(analyticFactBlock(analytic), inline)
    return { ...input, markdown, sha256: sha(markdown) }
  }
  return { ...original.original, weekly: document(original.original.weekly), detail: document(original.original.detail) }
}

export function compactPair(original) {
  const { prepared, analytic } = original, ref = analytic.producerRef
  const link = `q4:${ref.id}@${ref.revisionId}#${ref.digest}`
  const summary = [
    'Jira Fixed closure time (customer-resolution proxy) — customer-cohorts/v1',
    'Rules: personal-consumption@1; mapping: frozen-product-status@1',
    `Source: ${link}; result: ${analytic.result.resultRevisionId}#${analytic.result.digest}; review: accepted`,
    '| Quarter | Cutoff | Maturity | Eligible | Fixed | Fixed proportion | Sample | Median | p75 | Measured | Missing | Invalid | Unknown membership | Unknown state | Unknown disposition | Unresolved | Dispositions | Aging |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    '| Q3 | 2026-10-16T16:00:00+08:00 | provisional | 1 | 1 | 1 | 1 | 62 | 62 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | none | none |',
    '| Q4 | 2026-10-16T16:00:00+08:00 | provisional | 0 | 0 | no qualifying events | 0 | no qualifying events | no qualifying events | 0 | 0 | 0 | 0 | 0 | 0 | 0 | none | none |',
    'Comparison: withheld; unequal elapsed maturity; consistent scope and severity/product comparability not established; no usable Q4 sample.',
    'Legacy first-Done Fix lead time remains separate; the proxy establishes no actual customer recovery or causality.',
  ].join('\n\n')
  const block = analyticFactBlock(analytic)
  const document = (input, replacement) => {
    const markdown = input.markdown.replace(block, replacement)
    return { ...input, markdown, sha256: sha(markdown) }
  }
  return { ...original.original, binding: prepared.snapshot.authoringBinding,
    weekly: document(original.original.weekly, `Jira Fixed closure time (customer-resolution proxy): see [customer baseline and measurement](#baseline-and-measurement). Source: ${link}`),
    detail: document(original.original.detail, summary) }
}
