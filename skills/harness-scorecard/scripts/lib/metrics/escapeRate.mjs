// escape.rate, "Customer escapes" (METRICS-CATALOG §3; owner 2026-11-19): customer escapes among the
// defects on features qa-test-plan or qa-test-run worked on. A defect is on such a feature when it is
// parented by or linked to it (its featureKeys, links, parent or escapeFeature, or the escape row's own
// feature), the same population as the Jira filter the units panel shows (ui/escapeJql.mjs). Pure.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { byLane, unit } from './joins.mjs'
import { reasonFrom } from './unitReasons.mjs'

const KEY = /^[A-Z][A-Z0-9_]*-\d+$/
const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })

const testedKeyOf = (r) => {
  if (r.lane === 'plan-scenario' && r.facts?.kind === 'plan') return r.facts.key
  if (r.lane === 'run-finding' && r.facts?.kind === 'run') return r.facts.planKey
  return null
}
// The feature keys qa-test-plan or qa-test-run worked on, once each, in key order.
export const testedFeatures = (rows) => [...new Set(rows.map(testedKeyOf).filter((k) => typeof k === 'string' && KEY.test(k)))].sort(byKey)

const list = (value) => (Array.isArray(value) ? value : [])
const keysOnDefect = (escape, defect) => {
  const d = defect?.facts ?? {}
  return [escape.facts.feature, d.escapeFeature, d.parent, ...list(d.featureKeys), ...list(d.links)].filter((k) => typeof k === 'string')
}

const REASONS = Object.freeze({
  label: (feature) => `customer escape: ai-escaped label · on ${feature}`,
  'affected-customers': (feature) => `customer escape: Affected Customers is set · on ${feature}`,
  none: (feature) => `no ai-escaped label and no Affected Customers: not a customer escape · on ${feature}`,
})
const codeOf = (r) => {
  if (!r.facts.escape) return 'none'
  return Object.hasOwn(REASONS, r.facts.escapeBasis) && r.facts.escapeBasis !== 'none' ? r.facts.escapeBasis : 'affected-customers'
}

const escapeUnits = (rows) => {
  const tested = new Set(testedFeatures(rows))
  const defects = new Map(byLane(rows, 'defect').map((d) => [d.id, d]))
  return byLane(rows, 'escape').flatMap((r) => {
    const feature = keysOnDefect(r, defects.get(`defect:${r.id.slice('escape:'.length)}`)).find((k) => tested.has(k))
    return feature ? [unit(r, Boolean(r.facts.escape), undefined, reasonFrom(REASONS, codeOf(r), feature))] : []
  })
}

export const ESCAPE_RATE_METRICS = Object.freeze({
  'escape.rate': (rows, ctx) => buildResult(catalogEntry('escape.rate'), escapeUnits(rows), ctx),
})
