import { assertProfileSnapshot } from './profile.mjs'
import { MONTHLY_SECTIONS, validateMonthlyDocument, validateMonthlySelections } from '../monthly/semantics.mjs'
import { digestBytes, digestValue } from '../../evidence/codec.mjs'
import { assertSafeContent } from '../../evidence/safety.mjs'
import { requireReport } from './contract.mjs'
import { censusRows, sourceLinks, sourceRows } from './detail.mjs'
import { validateSelections, validateTextClaims } from './claims.mjs'
import { validateCustomerDocuments } from '../customer-facts/visible.mjs'

const sections = {
  weekly: ['Risks', 'Reviewed evidence', 'Six goals', 'Census and sources', 'AI resources',
    'Knowledge and reliability', 'Decisions', 'Proposed priorities', 'Feedback'],
  detail: ['Initiative and scope', 'People and alignment', 'Baseline and measurement', 'Acceptance',
    'Results and resources', 'Adoption retrieval and release', 'Limitations', 'Decision and next step', 'Evidence links'],
}
export function adoptedDocuments(authored, snapshot, selector = 'weekly', customerFacts = []) {
  const profile = assertProfileSnapshot(snapshot, selector)
  requireReport(digestValue(authored.binding) === digestValue(snapshot.authoringBinding), 'STALE_EVIDENCE')
  if (profile.selector === 'monthly') validateMonthlySelections(authored, snapshot.projection)
  else validateSelections(authored, snapshot.projection)
  const documents = Object.fromEntries([profile.main, 'detail'].map(kind => {
    const document = authored[kind]
    requireReport(document && typeof document.markdown === 'string' && document.markdown.trim().length > 100, 'INVALID_DOCUMENT')
    assertSafeContent(document.markdown)
    requireReport(document.sha256 === digestBytes(document.markdown), 'INVALID_DOCUMENT_DIGEST')
    const visible = document.markdown.replace(/<!--[\s\S]*?-->/g, '').replace(/```[\s\S]*?```/g, '')
    requireReport((kind === 'monthly' ? MONTHLY_SECTIONS : sections[kind]).every(section => {
      const content = visible.split(`## ${section}\n`)[1]?.split('\n## ')[0]
      return Boolean(content?.trim())
    }), 'INVALID_DOCUMENT_SECTIONS')
    requireReport(snapshot.projection.goals.every(goal => visible.includes(goal.name)) &&
      censusRows(snapshot.projection).every(row => visible.includes(row)), 'INVALID_DOCUMENT_CENSUS')
    requireReport([...sourceLinks(snapshot.projection), ...sourceRows(snapshot.projection)].every(link => visible.includes(link)), 'INVALID_DOCUMENT_BINDINGS')
    if (profile.selector === 'monthly') validateMonthlyDocument(visible, snapshot)
    validateTextClaims(visible)
    return [kind, { markdown: document.markdown, sha256: document.sha256, sourcePointer: document.path ?? null }]
  }))
  validateCustomerDocuments(documents, customerFacts, profile.main)
  return { documents, documentSetDigest: digestValue(documents), evidence: Object.entries(documents).map(([kind, document]) =>
    ({ evidenceId: `${snapshot.reportId}-${kind}`, content: document.markdown, sha256: document.sha256, sanitized: true })) }
}
