// AI-claimed defect metrics (METRICS-CATALOG §3 "Defects", truth from §6). Pure.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { genuineness } from './genuineness.mjs'
import { byLane, unit } from './joins.mjs'

const CLAIM_LABELS = ['ai-discovered', 'ai-filed']
const isAiClaim = (row) => (row.facts.labels ?? []).some((label) => CLAIM_LABELS.includes(label))
const claims = (rows) => byLane(rows, 'defect').filter(isAiClaim)

const verdictHit = (row) => {
  const verdict = genuineness(row)
  return verdict === 'real' ? true : verdict === 'not-real' ? false : null
}

export const DEFECT_METRICS = Object.freeze({
  'defect.precision': (rows, ctx) => buildResult(catalogEntry('defect.precision'), claims(rows).map((r) => unit(r, verdictHit(r))), ctx),
  'defect.count': (rows, ctx) => buildResult(catalogEntry('defect.count'), claims(rows).map((r) => unit(r, true)), ctx),
  'defect.recall': (rows, ctx) => buildResult(catalogEntry('defect.recall'), [], ctx),
  // Defects on features you QA-own (owner 2026-11-14); undiscovered ones are missing coverage.
  // Duplicates are not separate defects; no AI label = filed by a human (owner 2026-11-15).
  'defect.discovery-coverage': (rows, ctx) => buildResult(catalogEntry('defect.discovery-coverage'),
    byLane(rows, 'defect').filter((r) => r.facts.onOwnedFeature === true && r.facts.resolution !== 'Duplicate')
      .map((r) => unit(r, r.facts.aiClaimed === true || isAiClaim(r))), ctx),
})
