// Structural/substantive Phase 5a hydration checks only. Does not grant
// semantic preservation or risk-coverage credit — existing validators remain
// authoritative for those judgments.
import { createHash } from 'node:crypto'
import { extractRowsForSection } from '../qaPlanGrammar/qaPlanTableGrammar.mjs'
import {
  PHASE5A_REVIEW_SEED_SCHEMA_VERSION,
  PHASE5A_SEED_DIGEST_PREFIX,
  PHASE5A_UNRESOLVED_SENTINEL,
} from './phase5aReviewSeedConstants.mjs'
import {
  collectAcFailures,
  collectChecklistFailures,
  collectContextFailures,
  collectLensFailures,
  collectPreservationFailures,
  collectRiskFailures,
} from './phase5aHydrationRowRules.mjs'

const sha256Text = (value) => createHash('sha256').update(String(value), 'utf8').digest('hex')

const recomputeSeedDigest = (manifest) => sha256Text(JSON.stringify({
  schema_version: PHASE5A_REVIEW_SEED_SCHEMA_VERSION,
  ordered_identities: manifest.ordered_identities,
  input_hashes: manifest.input_hashes,
  generator_digest: manifest.generator_digest,
}))

const extractSeedDigest = (notes) => {
  const match = String(notes || '').match(
    new RegExp(`<!--\\s*${PHASE5A_SEED_DIGEST_PREFIX}:([a-f0-9]{64})\\s*-->`),
  )
  return match?.[1] || null
}

const countByKey = (keys) => {
  const counts = new Map()
  for (const key of keys) counts.set(key, (counts.get(key) || 0) + 1)
  return counts
}

const identityPresenceFailures = (manifest, observedKeys) => {
  const failures = []
  const expected = (manifest.ordered_identities || []).map((row) => row.key)
  const counts = countByKey(observedKeys)
  for (const key of expected) {
    const count = counts.get(key) || 0
    if (count === 0) failures.push(`Missing hydrated identity: ${key}`)
    if (count > 1) failures.push(`Duplicate hydrated identity: ${key}`)
  }
  for (const [key, count] of counts.entries()) {
    if (!expected.includes(key) && count > 0) {
      failures.push(`Unknown hydrated identity: ${key}`)
    }
  }
  return failures
}

const hasSentinel = (value) => String(value || '').includes(PHASE5A_UNRESOLVED_SENTINEL)

const mapContextRow = (cells) => ({
  key: `${cells[0]}::${cells[1]}`,
  artifactPath: cells[0],
  artifactSection: cells[1],
  disposition: cells[2],
  mappedPlanSection: cells[3],
  checkpoint: cells[4],
  notes: cells[5],
})

const mapScenarioRow = (cells) => ({
  key: `scenario:${cells[0]}`,
  renderedPlanPath: cells[0],
  priorRoundStatus: cells[1],
  currentRoundStatus: cells[2],
  evidenceSource: cells[3],
  disposition: cells[4],
  reason: cells[5],
})

const mapChecklistRow = (cells) => ({
  key: `checklist:${cells[0]}`,
  section: cells[0],
  checkpoint: cells[1],
  status: cells[2],
  evidence: cells[3],
  requiredAction: cells[4],
})

const mapAcRow = (cells) => ({
  key: `ac:${cells[0]}`,
  acId: cells[0],
  acText: cells[1],
  disposition: cells[2],
  mappedScenarioTitles: cells[3],
})

const mapLensRow = (cells) => ({
  key: `lens:${String(cells[0] || '').trim().toUpperCase()}`,
  lensId: String(cells[0] || '').trim().toUpperCase(),
  lensName: cells[1],
  applicable: String(cells[2] || '').trim().toLowerCase(),
  evidence: cells[3],
  gapSummary: cells[4],
  status: String(cells[5] || '').trim().toLowerCase(),
})

const mapRiskRow = (cells) => ({
  key: `risk:${cells[0]}`,
  riskId: cells[0],
  priority: cells[1],
  scenarioTitles: cells[2],
  coverage: String(cells[3] || '').trim().toLowerCase(),
  route: cells[4],
  disposition: String(cells[5] || '').trim().toLowerCase(),
})

const collectRows = (notes) => ({
  context: extractRowsForSection(notes, '## Context Artifact Coverage Audit', 6).map(mapContextRow),
  scenarios: extractRowsForSection(notes, '## Coverage Preservation Audit', 6).map(mapScenarioRow),
  checklist: extractRowsForSection(notes, '## Section Review Checklist', 5).map(mapChecklistRow),
  ac: extractRowsForSection(notes, '## Acceptance Criteria Coverage Audit', 4).map(mapAcRow),
  lenses: extractRowsForSection(notes, '## Coverage Completeness Lens Audit', 6).map(mapLensRow),
  risks: extractRowsForSection(notes, '## Risk Traceability Audit', 6).map(mapRiskRow),
})

export function validatePhase5aHydration({ notes, manifest }) {
  const failures = []
  if (!manifest || typeof manifest !== 'object') {
    return { ok: false, failures: ['Hydration manifest is missing'] }
  }

  const recomputed = recomputeSeedDigest(manifest)
  if (manifest.seed_digest !== recomputed) {
    failures.push('Seed digest does not recompute from declared normalized inputs')
  }

  const citedDigest = extractSeedDigest(notes)
  if (!citedDigest) {
    failures.push('Hydrated notes are missing the consumed seed digest marker')
  } else if (citedDigest !== manifest.seed_digest) {
    failures.push('Hydrated notes cite a seed digest that does not match the manifest')
  }

  if (hasSentinel(notes)) {
    failures.push(`Unresolved sentinel ${PHASE5A_UNRESOLVED_SENTINEL} remains in hydrated notes`)
  }

  const rows = collectRows(notes)
  const observedKeys = [
    ...rows.context.map((row) => row.key),
    ...rows.scenarios.map((row) => row.key),
    ...rows.checklist.map((row) => row.key),
    ...rows.ac.map((row) => row.key),
    ...rows.lenses.map((row) => row.key),
    ...rows.risks.map((row) => row.key),
  ]
  failures.push(...identityPresenceFailures(manifest, observedKeys))
  failures.push(...rows.context.flatMap(collectContextFailures))
  failures.push(...rows.scenarios.flatMap(collectPreservationFailures))
  failures.push(...rows.checklist.flatMap(collectChecklistFailures))
  failures.push(...rows.ac.flatMap(collectAcFailures))
  failures.push(...rows.lenses.flatMap(collectLensFailures))
  failures.push(...rows.risks.flatMap(collectRiskFailures))

  return { ok: failures.length === 0, failures }
}
