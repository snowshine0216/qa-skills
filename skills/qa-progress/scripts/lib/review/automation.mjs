import { withLabelEvidence } from './labels.mjs'
import { guessKind } from '../pr/kind.mjs'
import { prIdentity } from './pr-identity.mjs'
const legacyKinds = ['ai-fix', 'new-automation']
export function normalizeReviewItem(item) {
  const isPull = item.kind === 'pull-request' || item.stream === 'script-fix' &&
    (legacyKinds.includes(item.kind) || item.kind === 'unknown' && item.sourceId === 'automation-prs')
  if (!isPull) return withLabelEvidence(item)
  const classification = guessKind({ title: item.title })
  return withLabelEvidence({ ...item, kind: 'pull-request', automationKind: classification.kind,
    classificationBasis: classification.basis === 'title' ? 'title-guess' : 'title-no-match',
    automationIdentity: prIdentity(item), metadata: { ...item.metadata, originalKind: item.metadata?.originalKind ?? item.kind } })
}
export function automationSummary(items) {
  const pulls = items.filter(item => item.kind === 'pull-request' && item.stream === 'script-fix')
  return { repairs: pulls.filter(item => item.automationKind === 'ai-fix').length,
    newAutomation: pulls.filter(item => item.automationKind === 'new-automation').length,
    unknown: pulls.filter(item => !['ai-fix', 'new-automation'].includes(item.automationKind)).length, total: pulls.length }
}
