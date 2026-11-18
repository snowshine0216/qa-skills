// run.detection per feature (SPEC-nft-authentic §4.4, METRICS-CATALOG `run.detection`). Pure.
// Computed here, on corrected rows, never in settle: owner answers (a finding's verdict, a
// defect's verdict, an escape's state or missed-at step) are applied on read, so settle can't see them.
// - A finding's verdict: the owner's answer, else the run's own, else the genuineness of the Jira
//   defect it names (real → real, not real → false alarm, unconfirmed → pending).
// - Expected defects: one unit per (feature, defect) in the escape population. A defect row has
//   one escapeFeature, so a defect reported by every run of its feature is still one unit.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { genuineness } from './genuineness.mjs'
import { byLane, unit } from './joins.mjs'
import { effectiveEscapeState, inEscapePopulation } from './escape.mjs'

const RUN_VERDICTS = ['real', 'duplicate', 'false-alarm']   // 'needs-info' is not a decision
const CONFIRMED = ['real', 'duplicate']
const AS_FINDING = Object.freeze({ real: 'real', 'not-real': 'false-alarm' })   // an owner answer or a defect's genuineness
const NONE = Object.freeze({ verdict: null, source: null })
// Own keys only: a corrected value like "constructor" must not reach Object.prototype.
const lookup = (map, key) => (typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : null)

const keyOf = (defectRow) => defectRow.id.slice('defect:'.length)
export const defectIndex = (rows) => new Map(byLane(rows, 'defect').map((d) => [keyOf(d), d]))

// → { verdict: 'real' | 'duplicate' | 'false-alarm' | null, source: 'owner' | 'run' | 'defect' | null }
export const findingVerdict = (finding, defectByKey) => {
  const owner = lookup(AS_FINDING, finding.verdictOverride)
  if (owner) return { verdict: owner, source: 'owner' }
  if (RUN_VERDICTS.includes(finding.facts.verdict)) return { verdict: finding.facts.verdict, source: 'run' }
  const named = finding.facts.jiraKey ? defectByKey.get(finding.facts.jiraKey) : null
  const verdict = named ? lookup(AS_FINDING, genuineness(named)) : null
  return verdict ? { verdict, source: 'defect' } : NONE
}

// → 'found' | 'missed' | 'misclassified' | 'pending', or null when the defect is not in the
// metric: not real, missed at plan / filing / out of reach, a candidate not yet answered,
// rejected, or not on a feature qa-test-run tested. A confirmed escape with no step yet is
// pending until the owner gives the step (the same test as the queue's escape-reason card).
const AI_FOUND = Object.freeze({ real: 'found', unconfirmed: 'pending' })
const CONFIRMED_AT = Object.freeze({ run: 'missed', misclassified: 'misclassified' })
export const expectedOutcome = (row) => {
  if (!inEscapePopulation(row)) return null
  const state = effectiveEscapeState(row)
  if (state === 'ai-found') return lookup(AI_FOUND, genuineness(row))
  if (state === 'confirmed') return row.facts.missedAt ? lookup(CONFIRMED_AT, row.facts.missedAt) : 'pending'
  return null
}

const findings = (rows) => byLane(rows, 'run-finding').filter((r) => r.facts.kind === 'finding')

const precisionUnits = (rows) => {
  const defects = defectIndex(rows)
  return findings(rows).map((r) => {
    const { verdict } = findingVerdict(r, defects)
    return unit(r, verdict ? CONFIRMED.includes(verdict) : null)
  })
}

const OUTCOME_HIT = Object.freeze({ found: true, missed: false, misclassified: false, pending: null })
const recallUnits = (rows) => byLane(rows, 'defect').flatMap((r) => {
  const outcome = expectedOutcome(r)
  return outcome ? [unit(r, OUTCOME_HIT[outcome])] : []
})

export const RUN_DETECTION_METRICS = Object.freeze({
  'run.detection.precision': (rows, ctx) => buildResult(catalogEntry('run.detection.precision'), precisionUnits(rows), ctx),
  'run.detection.recall-observed': (rows, ctx) => buildResult(catalogEntry('run.detection.recall-observed'), recallUnits(rows), ctx),
})
