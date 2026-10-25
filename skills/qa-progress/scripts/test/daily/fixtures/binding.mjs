import { join } from 'node:path'
import { readFileSync, existsSync } from 'node:fs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { saveAiLabelIssues } from '../../../lib/ai-labels/sources.mjs'
import { daily } from '../../../lib/daily/run.mjs'
import { request, render } from './space.mjs'
export const EARLY = '2026-10-25T18:00:00+08:00', LATE = '2026-10-25T19:00:00+08:00'
export const FIRST = '2026-10-25-1', INDEX = 'qp-index-confirm-batches'
export const windowOf = now => ({ start: new Date(Date.parse(now) - 86400000).toISOString(), end: now })
export async function seed(s) {
  const store = createEvidenceStore({ fixtureRoot: join(s.root, 'store') })
  await saveAiLabelIssues({ store, envelope: { actor: 'fixture', recordedAt: EARLY }, now: EARLY,
    sources: [{ definition: { kind: 'ai-label', sourceId: 'ai-label-candidates' }, read: { status: 'partial', observed:
      ['2026-10-24T18:30:00+08:00', '2026-10-25T17:00:00+08:00'].map((createdAt, i) => ({
        key: `SYN-${i + 1}`, signal: 'miss-scan', project: 'SYN', issuetype: 'Defect', createdAt,
        aiLabels: [], reporterIsOwner: true, q4Tracked: true,
      })) } }] })
  return store
}
export const run = (s, store, overrides = {}, deps = {}) => daily(request({ now: EARLY, ...overrides }), {
  store, fixtureRoot: join(s.root, 'store'), readers: () => ({}), render, ...deps,
})
export const emptyStore = s => createEvidenceStore({ fixtureRoot: join(s.root, 'store') })
export const confirmationOf = result => JSON.parse(readFileSync(result.paths.reportPath)).confirmation
export function failAfterIndex(store) {
  let indexed = false
  return { ...store, append: async input => {
    const result = await store.append(input)
    if (input.id === INDEX) indexed = true
    return result
  }, read: async (id, options) => {
    if (indexed && id === `qp-batch-${FIRST}` && !options?.revision) throw new Error('INJECTED_POST_PUBLICATION_READ')
    return store.read(id, options)
  } }
}
export function failBoundRead(s, store) {
  const checkpoint = join(s.root, 'store/daily-output/output/qa-progress/daily/runs/daily-fixture/work/confirmation.json')
  return { ...store, read: async (id, options) => {
    if (existsSync(checkpoint) && id === `qp-batch-${FIRST}` && !options?.revision) throw new Error('INJECTED_BOUND_READ')
    return store.read(id, options)
  } }
}
export async function changeFacts(store) {
  await saveAiLabelIssues({ store, now: LATE, envelope: { actor: 'fixture', recordedAt: LATE },
    sources: [{ definition: { kind: 'ai-label', sourceId: 'ai-label-candidates' }, read: { status: 'partial', observed: [{
      key: 'SYN-1', signal: 'miss-scan', project: 'SYN', issuetype: 'Defect', createdAt: '2026-10-24T18:30:00+08:00',
      aiLabels: [], reporterIsOwner: false, q4Tracked: false,
    }] } }] })
}
