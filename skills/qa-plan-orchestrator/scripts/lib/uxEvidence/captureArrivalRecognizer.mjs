// Pure capture-arrival recognizer for the --refine UX-evidence gate (ADR-0016).
// Browser-free: decides Figma-evidence arrival from a manifest diff over context/ file
// hashes plus, for the metadata file only, a marker-presence flag the I/O edge supplies.
// No fs, no env, no browser here.
import { DEFERRED_EVIDENCE_SENTINEL } from './uxEvidenceSentinel.mjs'

const FIGMA_BASENAME_RE = /figma/i

// Pure: true when task carries a figma-pending provisional marker (the gate's skip key).
export function hasFigmaPendingMarker(task) {
  return Array.isArray(task?.provisional) && task.provisional.some((m) => m && m.kind === 'figma-pending')
}

// Pure: added-or-changed keys between two evidence manifests (adds + edits; deletes are
// irrelevant to arrival). Mirrors buildEvidenceManifest's { hashes } shape (refine.mjs).
function changedKeys(prevManifest, currManifest) {
  const prev = (prevManifest && prevManifest.hashes) || {}
  const curr = (currManifest && currManifest.hashes) || {}
  return Object.keys(curr).filter((k) => prev[k] === undefined || prev[k] !== curr[k])
}

// Pure (AC-3/AC-4): arrival is TRUE iff some new-or-changed context/ file's basename
// matches /figma/i, EXCLUDING context/figma_metadata_<featureId>.md while it is still
// provisional (metadataStillProvisional — its content still carries the deferred-evidence
// sentinel, or it is absent). The I/O edge supplies file list, hashes, and the metadata flag.
export function recognizeCaptureArrival({ prevManifest, currManifest, featureId, metadataStillProvisional }) {
  const metadataName = `figma_metadata_${featureId}.md`
  return changedKeys(prevManifest, currManifest)
    .filter((k) => k.startsWith('context/'))
    .map((k) => k.slice(k.lastIndexOf('/') + 1))
    .some((base) => {
      if (!FIGMA_BASENAME_RE.test(base)) return false
      if (base === metadataName) return !metadataStillProvisional
      return true
    })
}

// Pure (AC-8): the Clear-on-arrival contract (design G4). figma-pending is cleared only
// when it is present AND capture arrival was observed. Every clear routes through here.
export function shouldClearFigmaPending({ markerPresent, captureArrived }) {
  return Boolean(markerPresent) && Boolean(captureArrived)
}

// Pure: true when content still carries the deferred-evidence sentinel (case-insensitive) —
// the token the provisional writer emits verbatim. Keys on the ONE shared constant (AC-11).
export function contentHasDeferredSentinel(content) {
  return String(content || '').toUpperCase().includes(DEFERRED_EVIDENCE_SENTINEL.toUpperCase())
}
