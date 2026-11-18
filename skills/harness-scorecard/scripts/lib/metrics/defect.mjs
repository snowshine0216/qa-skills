// AI-claimed defect metrics (METRICS-CATALOG §3 "Defects", truth from §6). Pure.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { genuineness } from './genuineness.mjs'
import { byLane, unit } from './joins.mjs'
import { reasonFrom } from './unitReasons.mjs'

const CLAIM_LABELS = ['ai-discovered', 'ai-filed']
const isAiClaim = (row) => (row.facts.labels ?? []).some((label) => CLAIM_LABELS.includes(label))
const claims = (rows) => byLane(rows, 'defect').filter(isAiClaim)

const verdictHit = (row) => {
  const verdict = genuineness(row)
  return verdict === 'real' ? true : verdict === 'not-real' ? false : null
}

// discovery coverage: why each defect on your features counts (SPEC-unit-details §1 N2).
const onFeatures = (f) => ((f.featureKeys ?? []).length ? `on ${f.featureKeys.join(', ')}, which you QA-own` : 'on a feature you QA-own')
const claimLabelOf = (row) => (row.facts.labels ?? []).find((label) => CLAIM_LABELS.includes(label)) ?? 'AI claim'
const COVERAGE_REASONS = Object.freeze({
  discovered: (row) => `${claimLabelOf(row)} label: discovered by AI · ${onFeatures(row.facts)}`,
  'filed-by-person': (row) => `no ai-discovered or ai-filed label: filed by a person (missing coverage) · ${onFeatures(row.facts)}`,
})
const coverageUnit = (row) => {
  const hit = row.facts.aiClaimed === true || isAiClaim(row)
  return unit(row, hit, undefined, reasonFrom(COVERAGE_REASONS, hit ? 'discovered' : 'filed-by-person', row))
}

export const DEFECT_METRICS = Object.freeze({
  'defect.precision': (rows, ctx) => buildResult(catalogEntry('defect.precision'), claims(rows).map((r) => unit(r, verdictHit(r))), ctx),
  'defect.count': (rows, ctx) => buildResult(catalogEntry('defect.count'), claims(rows).map((r) => unit(r, true)), ctx),
  // Defects on features you QA-own (owner 2026-11-14); undiscovered ones are missing coverage.
  // Duplicates are not separate defects; no AI label = filed by a human (owner 2026-11-15).
  'defect.discovery-coverage': (rows, ctx) => buildResult(catalogEntry('defect.discovery-coverage'),
    byLane(rows, 'defect').filter((r) => r.facts.onOwnedFeature === true && r.facts.resolution !== 'Duplicate')
      .map(coverageUnit), ctx),
})
