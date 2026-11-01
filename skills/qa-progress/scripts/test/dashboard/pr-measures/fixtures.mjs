import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { suggestionFacts, suggestionRecordId } from '../../../lib/pr/suggest.mjs'
import { confirmationRecordId } from '../../../lib/confirm/records.mjs'
import { liveSearchPage } from '../../../lib/sources/github-adapters.mjs'
export const observedAt = '2026-10-30T04:00:00Z'
export function providerRows() {
  return [1,2,3,4,5].map(number => ({ number, title: `Synthetic PR ${number}`, state: 'closed', draft: false,
    updated_at: observedAt, pull_request: { merged_at: '2026-10-29T16:00:00Z' } }))
}
export const pull = number => ({ number, title: `Synthetic PR ${number}`, state: 'closed', draft: false,
  head: { ref: 'fix/synthetic' }, merged_at: '2026-10-29T16:00:00Z', additions: 10, deletions: 2, body: '' })
export async function ledger(root) {
  mkdirSync(root, { recursive: true })
  const store = createEvidenceStore({ fixtureRoot: root })
  for (const item of providerRows()) {
    const facts = { ...suggestionFacts(item, { state: 'ok', pull: pull(item.number) }), fetchedAt: observedAt }
    await store.append({ id: suggestionRecordId(item.number), kind: 'qa-progress-pr-suggestion', expectedRevision: null,
      sourceKey: `suggestion-${item.number}`, payload: facts, actor: 'synthetic-reporter', recordedAt: observedAt })
    if (item.number === 5) continue
    const confirmed = { kind: item.number <= 2 ? 'ai-fix' : item.number === 3 ? 'new-automation' : 'other', humanAssisted: item.number !== 2,
      tcsFixedCount: item.number === 1 ? 3 : item.number === 2 ? 1 : 100, tcsNotFixedCount: item.number <= 2 ? 1 : 0, loc: 12 }
    await store.append({ id: confirmationRecordId(item.number), kind: 'qa-progress-pr-confirmation', expectedRevision: null,
      sourceKey: `confirmation-${item.number}`, payload: { schema:'qa-progress/v1', type:'pr-confirmation', repository:'mstr-kiai/web-dossier', number:item.number,
        factsDigest:facts.factsDigest, confirmed, reviewer:'synthetic-owner', sourceRef:'chat:synthetic/answer', basis:'owner-corrected' },
      actor:'synthetic-reporter',recordedAt:observedAt })
  }
}
export const ledgerBytes = root => Object.fromEntries(readdirSync(root).sort().map(name => [name, readFileSync(join(root,name),'utf8')]))
export function github(root, requests, overrides = {}) {
  return { mode:'live', readerId:'synthetic-read-only-ledger', sourceRoot:root, approvedReviewer:'synthetic-owner',
    searchPage:liveSearchPage(args => {
      requests.push(args)
      if (args.includes('search/issues')) return JSON.stringify({ total_count:5, items:providerRows() })
      return JSON.stringify(pull(Number(args.at(-1).split('/').at(-1))))
    }), ...overrides }
}
export async function settled(executor) {
  for (let index=0;index<500;index++) {
    const attempt=executor.list()[0]
    if (attempt && ['succeeded','partial','failed'].includes(attempt.state)) return attempt
    await new Promise(resolve => setImmediate(resolve))
  }
  throw new Error('TEST_ATTEMPT_TIMEOUT')
}
