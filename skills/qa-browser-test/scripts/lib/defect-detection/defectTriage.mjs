// skills/qa-browser-test/scripts/lib/defect-detection/defectTriage.mjs
// Pure triage functions for product defects: dedup, filter, redact, adapt, gate.
// No I/O. Called by githubIssuesStage.mjs (the I/O edge).

import { redactEvidenceObject } from './defectFingerprint.mjs'
import { serializeDedupedSignal } from './errorChannel.mjs'

export const SEVERITY_RANK = Object.freeze({ critical: 3, high: 2, medium: 1, low: 0 })

// Collapse defects that share the same fingerprint.
// Keep the representative with the earliest detected_at; tally occurrences.
// Returns a NEW array; never mutates input.
export function dedupeDefectsByFingerprint(defects) {
  const byFp = new Map()
  for (const d of defects) {
    const existing = byFp.get(d.fingerprint)
    if (!existing) {
      byFp.set(d.fingerprint, { ...d, occurrences: 1 })
      continue
    }
    const earliest = d.detected_at < existing.detected_at ? { ...d } : {}
    byFp.set(d.fingerprint, { ...existing, ...earliest, occurrences: existing.occurrences + 1 })
  }
  return [...byFp.values()]
}

// Keep defects whose severity rank is >= the rank of `gate` (default 'high').
// Returns a NEW array.
export function filterDefectsBySeverity(defects, gate = 'high') {
  const minRank = SEVERITY_RANK[gate] ?? 0
  return defects.filter(d => (SEVERITY_RANK[d.severity] ?? -1) >= minRank)
}

// Apply redactEvidenceObject (nit #3) + serializeDedupedSignal (nit #5) and set
// redaction_applied:true. Returns a NEW object; never mutates input.
export function redactDefectForOutput(defect) {
  const redactedEvidence = redactEvidenceObject(defect.evidence)
  const signalPart = defect.signal
    ? { signal: serializeDedupedSignal(defect.signal) }
    : {}
  return { ...defect, evidence: redactedEvidence, ...signalPart, redaction_applied: true }
}

// Map a product defect to the github-issue-creator suggestion shape.
// seq is the 1-based sequence number (the `number` field).
export function defectToSuggestion(defect, seq) {
  const invLine = defect.inv_id ? `\n\n**Invariant:** ${defect.inv_id}` : ''
  const body = [
    `**Observed:** ${defect.observed}`,
    '',
    `**Expected:** ${defect.expected}`,
    '',
    `**Source:** ${defect.source}${invLine}`,
    '',
    `**Evidence:** ${JSON.stringify(defect.evidence)}`,
  ].join('\n')
  return {
    number: seq,
    title: defect.title,
    meta: {
      category: 'product-defect',
      severity: defect.severity,
      suggested_issue_title: defect.title,
    },
    body,
  }
}

// Decide whether to file defect issues based on the two env gates.
// Returns { file: boolean, reason: string|null }.
export function decideDefectFiling({ fileDefects, precisionMeasured }) {
  if (!fileDefects) return { file: false, reason: 'file-defects-not-enabled' }
  if (!precisionMeasured) return { file: false, reason: 'precision-gate-not-met' }
  return { file: true, reason: null }
}
