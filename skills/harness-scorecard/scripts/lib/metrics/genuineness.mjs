// Is an AI-claimed defect real? (SPEC-nft-authentic §4.5, decision 4; first match wins). Pure.
// A defect is real unless it is archived or resolved Won't Fix.
// Returns 'real' | 'not-real' | 'unconfirmed' (owner review queue). Never 'pending'.
const VERIFIED_LABELS = ['ai-verify-pass', 'ai-fix-confirmation']
const WONT_FIX_RESOLUTIONS = ['Will Not Fix', "Won't Fix"]

const hasPositiveEvidence = (facts) =>
  (facts.mergedPrs ?? 0) > 0 || (facts.labels ?? []).some((label) => VERIFIED_LABELS.includes(label))

export const genuineness = (row) => {
  const { facts } = row
  if (row.verdictOverride) return row.verdictOverride                                 // 1. owner correction
  if (facts.archived) return hasPositiveEvidence(facts) ? 'real' : 'not-real'          // 2. archived
  if (!WONT_FIX_RESOLUTIONS.includes(facts.resolution)) return 'real'                  // 5. open, Done, Duplicate, ...
  return hasPositiveEvidence(facts) ? 'unconfirmed' : 'not-real'                       // 3. conflict → queue; 4. Won't Fix
}
