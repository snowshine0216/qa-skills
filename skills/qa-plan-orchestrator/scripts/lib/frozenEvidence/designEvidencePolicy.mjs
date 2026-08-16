const POLICIES = new Set(['excluded', 'required', 'retrospective'])
export const isDesignEvidencePolicy = value => POLICIES.has(value)

export const resolveDesignEvidence = ({ lane, laneContract, designEvidence } = {}) => {
  const policy = designEvidence ?? laneContract?.design_evidence
  if (!isDesignEvidencePolicy(policy)) throw new Error(`DESIGN_EVIDENCE_POLICY: ${lane ?? 'lane'} requires an explicit valid design_evidence policy`)
  return policy
}

export const designEvidenceExcluded = input => resolveDesignEvidence(input) === 'excluded'
export const designEvidenceRequired = input => resolveDesignEvidence(input) === 'required'
