const ELIGIBLE = new Set(['feature-qa-plan', 'feature-qa-summary', 'feature-supporting-material'])

export function knowledgeDisposition(classification, proposalDisposition) {
  if (!ELIGIBLE.has(classification.class)) {
    return classification.class === 'unclassified' ? 'needs-review' : 'not-eligible'
  }
  if (proposalDisposition.kind === 'needs-review' || proposalDisposition.kind === 'conflict') return 'needs-review'
  if (proposalDisposition.kind === 'duplicate') return 'approved'
  return 'staged'
}

export function assertPublishable(proposal, event) {
  if (event?.decision !== 'approve') throw new Error('an approval event is required')
  if (event.proposal_id !== proposal.proposal_id || event.proposal_digest !== proposal.proposal_digest) {
    throw new Error('feedback proposal digest does not match the reviewed proposal')
  }
  if (['conflict', 'needs-review'].includes(proposal.disposition?.kind)) {
    throw new Error(`${proposal.disposition.kind} proposal cannot publish`)
  }
  if (proposal.article?.type === 'cross_functional') {
    throw new Error('qa-plan-gap-miner owns cross-functional publication')
  }
  if (!['domain', 'operational'].includes(proposal.article?.type)) {
    throw new Error(`unsupported publication type: ${proposal.article?.type}`)
  }
}
