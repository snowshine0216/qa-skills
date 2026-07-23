// Fix round 1, Finding 1: pure selection of which recorded evidence sources
// (context/evidence_state_<KEY>.json) must be re-dispatched this --refine round. Wires
// risk/evidenceStateContract.mjs's shouldRetryEvidenceOnRefine (dead code before this
// fix) into the refine flow — a nonterminal source (unavailable/pre_implementation) is
// ALWAYS retried; a terminal source is retried only when a fresh update marker is
// supplied and shows the artifact fingerprint predates it. No live jira/github "last
// updated" marker source is wired into this repo yet, so freshUpdateMarkers defaults to
// {} — today only the nonterminal branch fires in practice; the parameter exists so a
// future live-marker source can plug straight into shouldRetryEvidenceOnRefine's
// existing freshness branch without another wiring pass (see task-2-report.md, Fix
// round 1, Finding 1 note).
import { shouldRetryEvidenceOnRefine } from '../risk/evidenceStateContract.mjs'

export function selectEvidenceSourcesToRedispatch(evidenceState, freshUpdateMarkers = {}) {
  const sources = (evidenceState && evidenceState.sources) || {}
  return Object.keys(sources).filter((sourceFamily) => {
    const entry = sources[sourceFamily] || {}
    return shouldRetryEvidenceOnRefine({
      status: entry.status,
      artifactGeneratedAt: entry.update_marker ?? null,
      updateMarker: freshUpdateMarkers[sourceFamily] ?? null,
    })
  })
}
