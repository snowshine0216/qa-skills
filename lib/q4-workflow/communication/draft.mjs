import { validateChoice } from './contract.mjs'
import { meaningful } from '../review/contract.mjs'

export function draftSnapshot(request, concern) {
  ;[request.recipients, request.owner, request.deadline].forEach(validateChoice)
  if (!meaningful(request.action)) throw new Error('INVALID_CONTRACT')
  const text = ['DRAFT', concern.snapshot.facts.impact?.description ?? 'Concern impact unknown',
    'Next action: '+request.action, 'Source review: '+concern.review.state,
    'Recipients ('+request.recipients.state+'): '+(request.recipients.value ?? request.recipients.reason),
    'Owner ('+request.owner.state+'): '+(request.owner.value ?? request.owner.reason),
    'Deadline ('+request.deadline.state+'): '+(request.deadline.value ?? request.deadline.reason),
    'Evidence: '+request.concern.id+' / '+request.concern.revisionId+' / '+request.concern.digest].join('\n')
  return { draft: { concern: request.concern, text, recipients: request.recipients, owner: request.owner,
    deadline: request.deadline, action: request.action, createdAt: request.recordedAt, sourceReview: concern.review.state },
    evidence: concern.snapshot.source.evidence, concernSnapshot: concern.snapshot,
    events: [], gaps: [...(concern.snapshot.facts.gaps ?? []),
      'Supplied sources establish only their retained scope; operational entitlement unverified'] }
}
