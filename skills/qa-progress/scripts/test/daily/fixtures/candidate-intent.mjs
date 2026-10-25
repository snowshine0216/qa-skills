import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { suggestionFacts, saveSuggestionFacts, suggestionRecordId } from '../../../lib/pr/suggest.mjs'
import { saveAiCloseCandidates, candidateRecordId } from '../../../lib/rtt/ai-closes.mjs'
import { saveAiLabelIssues, aiLabelIssueRecordId } from '../../../lib/ai-labels/sources.mjs'
import { confirmBatch } from '../../../lib/confirm/batch.mjs'
import { confirm } from '../../../lib/confirm/confirm.mjs'
import { saveJson } from '../../../lib/daily/package.mjs'
import { dailyWindow } from '../../../lib/daily/window.mjs'
import { request } from './space.mjs'
export const input = request({ now: '2026-10-25T10:00:00.500Z' })
const time = '2026-10-25T09:00:00Z'
const envelope = { actor: 'fixture', recordedAt: input.now }
const pull = title => suggestionFacts({ number: 1, title, updated_at: time, pull_request: { merged_at: time } }, {
  state: 'ok', pull: { merged_at: time, head: { ref: 'fix/synthetic' }, additions: 1, deletions: 1, body: '' },
})
const close = { key: 'SYN-1', signal: 'miss-scan', hasLabel: false, resolution: 'Fixed', resolvedAt: time, status: 'Done' }
const label = { key: 'SYN-1', sourceId: 'ai-label-candidates', signal: 'miss-scan', project: 'SYN',
  issuetype: 'Defect', createdAt: time, aiLabels: [], reporterIsOwner: true, q4Tracked: false }
export const families = [
  { name: 'P', id: suggestionRecordId(1), index: 'qp-index-pr-suggestions' },
  { name: 'R', id: candidateRecordId('SYN-1'), index: 'qp-index-ai-close-candidates' },
  { name: 'D', id: aiLabelIssueRecordId('SYN-1'), index: 'qp-index-ai-label-issues' },
]
export const runDir = s => join(s.root, 'store/daily-output/output/qa-progress/daily/runs/daily-fixture')
export function freezeCollection(s) {
  saveJson(join(runDir(s), 'source/collection.json'), { schema: 'qa-progress-daily-collection/v1', window: dailyWindow(input),
    sources: [], observations: [{ kind: 'pull-request', number: 1, suggestion: pull('Original') },
      { ...close, kind: 'ai-close' }, { ...label, kind: 'ai-label' }],
    candidateEvents: [], receipts: [], gaps: [], provenance: [] })
}
export async function advance(store, name) {
  if (name === 'P') await saveSuggestionFacts({ store, envelope, now: input.now, facts: pull('New confirmed title') })
  if (name === 'R') await saveAiCloseCandidates({ store, envelope, now: input.now, members: [{ ...close, resolution: 'Not Reproducible' }] })
  if (name === 'D') await saveAiLabelIssues({ store, envelope, now: input.now, sources: [{
    definition: { kind: 'ai-label', sourceId: 'ai-label-candidates' },
    read: { status: 'partial', observed: [{ ...label, reporterIsOwner: false, q4Tracked: true }] },
  }] })
}
export async function answerCurrent(store, name) {
  const batch = await confirmBatch({ now: input.now, actor: 'fixture' }, { store })
  const item = batch.items.find(item => item.itemNo.startsWith(name))
  const values = { P: { kind: 'ai-fix', tcsFixedCount: 1, tcsNotFixedCount: 0 }, R: { aiClose: true }, D: { labels: [] } }[name]
  return confirm({ now: input.now, actor: 'fixture', reviewer: 'owner', sourceRef: 'fixture:confirmed',
    answers: [{ batchId: batch.batchId, itemNo: item.itemNo, values }] }, { store, approvedReviewer: 'owner' })
}
export const storeBytes = s => Object.fromEntries(readdirSync(join(s.root, 'store')).filter(name => name.endsWith('.json'))
  .map(name => [name, readFileSync(join(s.root, 'store', name), 'utf8')]))
export const noReaders = () => { throw new Error('MUST_NOT_RECOLLECT') }
export const phases = ['before-first-mutation', 'after-candidate', 'after-index', 'after-batch', 'after-model', 'after-publication']
export function interrupt(store, family, phase) {
  return { ...store, append: async request => {
    if (phase === 'before-first-mutation') throw new Error('CRASH')
    const result = await store.append(request)
    if (phase === 'after-candidate' && request.id === family.id || phase === 'after-index' && request.id === family.index ||
      phase === 'after-batch' && request.id.startsWith('qp-batch-')) throw new Error('CRASH')
    return result
  } }
}
export const faultFor = phase => phase === 'after-publication' ? stage => { if (stage === 'before-latest') throw new Error('CRASH') } : undefined
export const renderFor = phase => phase === 'after-model' ? () => { throw new Error('CRASH') } : undefined
