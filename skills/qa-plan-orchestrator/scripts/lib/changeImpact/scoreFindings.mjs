import { scoreProjectedFindings } from './projectedChangeCoverage.mjs'
// PURE: score minted Change-impact atoms against `* <P#>` covering leaves.
import { parsePlanScenarios } from './parsePlanScenarios.mjs'
import {
  scoreCollapsed,
  scoreFallback,
  scoreNamedCoordinate,
  scoreOracle,
} from './scoreKinds.mjs'

const SCORERS = Object.freeze({
  'named-coordinate-drop': scoreNamedCoordinate,
  'collapsed-transition': scoreCollapsed,
  'unexercised-fallback': scoreFallback,
  'unbound-oracle': scoreOracle,
})

function promotionStatus(atom, verdict) {
  if (verdict.status === 'oos') return 'oos'
  if (verdict.status === 'covered') return 'covered'
  return atom.state === 'open' ? 'warn' : 'block'
}

function scoreAtom(atom, scenarios) {
  const scorer = SCORERS[atom.kind]
  const verdict = scorer ? scorer(atom, scenarios) : { status: 'unmet', covers: '—', reason: 'missing-cover' }
  const status = promotionStatus(atom, verdict)
  return {
    ...atom,
    status,
    covers: verdict.covers || '—',
    reason: status === 'covered' ? '—' : verdict.reason,
  }
}

export function scoreFindings(atoms, planText, options = {}) {
  if (Object.hasOwn(options, 'changeCoverage')) return scoreProjectedFindings(atoms, planText, options.changeCoverage)
  const scenarios = parsePlanScenarios(planText)
  return (Array.isArray(atoms) ? atoms : []).map((atom) => scoreAtom(atom, scenarios))
}
