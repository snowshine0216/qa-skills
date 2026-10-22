import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { aiLabelSpace, aiLabelPackage, jiraIssue } from '../../ai-labels/fixtures/ai-label-package.mjs'
import { collectRequest } from '../../collection/fixtures/workspace.mjs'
import { aiClosePackage } from '../../rtt/fixtures/ai-close-package.mjs'

export { aiLabelPackage, jiraIssue }
export const B1 = '2026-10-21-1'
export const candidate = (key = 'SYN-101', fields = {}) => jiraIssue(Number(key.split('-')[1]) + 98000, key,
  { created: '2026-10-17T11:00:00.000+0800', ...fields })
export const packageOf = candidates => aiLabelPackage({ labelled: [], candidates })

async function confirmationOf(store, key) {
  const ids = (await store.read('qp-index-ai-label-confirmations'))?.snapshot.entries ?? []
  for (const id of ids) {
    const record = await store.read(id)
    if (record.snapshot.issueKey === key) return record
  }
  return null
}

export function aiLabelConfirmSpace() {
  const space = aiLabelSpace()
  const store = createEvidenceStore({ fixtureRoot: space.store, collection: 'progress' })
  return { ...space,
    confirmation: key => confirmationOf(store, key),
    confirmationView: async asOf => (await space.aiLabelStatus(asOf, ['ai-label-confirmations']))['ai-label-confirmations'],
    collectCloses: (now, candidates) => space.collect(collectRequest(now,
      { sources: [{ sourceId: 'ai-closes' }, { sourceId: 'ai-close-candidates' }] }), aiClosePackage({ candidates })) }
}
