// Pure selection of which recorded evidence sources (context/evidence_state_<KEY>.json)
// must be re-dispatched this --refine round.
//
// Live simplified: always jira then github (including available / legitimately_empty).
// Frozen-bound: recapture neither jira nor github; other families keep nonterminal retry.
// Leftover comprehensive: shouldRetryEvidenceOnRefine for every family.
import { shouldRetryEvidenceOnRefine } from '../risk/evidenceStateContract.mjs'

export const LIVE_ALWAYS_RECAPTURE_FAMILIES = Object.freeze(['jira', 'github'])

function isEmptyEvidenceState(evidenceState) {
  if (!evidenceState || typeof evidenceState !== 'object') return true
  const sources = evidenceState.sources
  if (!sources || typeof sources !== 'object') return true
  return Object.keys(sources).length === 0
}

function familyNeedsNonterminalRetry(sourceFamily, entry, freshUpdateMarkers) {
  return shouldRetryEvidenceOnRefine({
    status: entry?.status,
    artifactGeneratedAt: entry?.update_marker ?? null,
    updateMarker: freshUpdateMarkers[sourceFamily] ?? null,
  })
}

function otherFamiliesToRetry(sources, freshUpdateMarkers) {
  return Object.keys(sources).filter((sourceFamily) => {
    if (LIVE_ALWAYS_RECAPTURE_FAMILIES.includes(sourceFamily)) return false
    return familyNeedsNonterminalRetry(sourceFamily, sources[sourceFamily] || {}, freshUpdateMarkers)
  })
}

export function selectEvidenceSourcesToRedispatch(evidenceState, freshUpdateMarkers = {}, options = {}) {
  if (isEmptyEvidenceState(evidenceState)) return []
  const sources = evidenceState.sources
  if (options.frozenBound === true) {
    return otherFamiliesToRetry(sources, freshUpdateMarkers)
  }
  if (options.generator === 'comprehensive') {
    return Object.keys(sources).filter((sourceFamily) => (
      familyNeedsNonterminalRetry(sourceFamily, sources[sourceFamily] || {}, freshUpdateMarkers)
    ))
  }
  return [...LIVE_ALWAYS_RECAPTURE_FAMILIES, ...otherFamiliesToRetry(sources, freshUpdateMarkers)]
}
