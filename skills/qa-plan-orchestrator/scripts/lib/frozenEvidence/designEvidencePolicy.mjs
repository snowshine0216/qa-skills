const POLICIES = new Set(['excluded', 'required', 'retrospective'])
const LEGACY_POLICY = Object.freeze({ cutoff_clean: 'excluded', design_shadow: 'retrospective' })

export const resolveDesignEvidence = ({ lane, laneContract, designEvidence } = {}) => {
  const policy = designEvidence ?? laneContract?.design_evidence ?? LEGACY_POLICY[lane]
  if (!POLICIES.has(policy)) throw new Error(`DESIGN_EVIDENCE_POLICY: ${lane ?? 'lane'} requires an explicit valid design_evidence policy`)
  return policy
}

export const designEvidenceExcluded = input => resolveDesignEvidence(input) === 'excluded'
export const designEvidenceRequired = input => resolveDesignEvidence(input) === 'required'
