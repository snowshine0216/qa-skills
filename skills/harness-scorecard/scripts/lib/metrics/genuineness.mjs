// Is an AI-claimed defect real? (METRICS-CATALOG §6, precise rule order). Pure.
// Returns 'real' | 'not-real' | 'unconfirmed' (owner review queue) | 'pending'.
const VERIFIED_LABELS = ['ai-verify-pass', 'ai-fix-confirmation']
const NEGATIVE_RESOLUTIONS = ['Duplicate', 'Not Reproducible', 'Will Not Fix']
const NOT_REAL_RESOLUTIONS = ['Duplicate', 'Not Reproducible']

const hasPositiveEvidence = (facts) =>
  (facts.mergedPrs ?? 0) > 0 || (facts.labels ?? []).some((label) => VERIFIED_LABELS.includes(label))

export const genuineness = (row) => {
  const { facts } = row
  if (row.verdictOverride) return row.verdictOverride                                 // 1. owner correction
  if (facts.archived) return hasPositiveEvidence(facts) ? 'real' : 'not-real'          // 2. archived
  if (!facts.resolution) return 'pending'                                              // 3. unresolved
  const negative = NEGATIVE_RESOLUTIONS.includes(facts.resolution)
  if (negative && hasPositiveEvidence(facts)) return 'unconfirmed'                     // 4. conflict → queue
  if (hasPositiveEvidence(facts)) return 'real'                                        // 5. merged PR or verified
  if (NOT_REAL_RESOLUTIONS.includes(facts.resolution)) return 'not-real'               // 6. Duplicate / Not Reproducible
  return 'unconfirmed'                                                                 // 7. Done or Will Not Fix, no evidence
}
