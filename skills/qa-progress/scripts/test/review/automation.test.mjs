import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { normalizeReviewItem, automationSummary } from '../../lib/review/automation.mjs'
import { dailyModel } from '../../lib/daily/model.mjs'
import { reviewItems } from '../../lib/review/items.mjs'
import { projectSource } from '../../lib/dashboard/adapters.mjs'
import { currentItems } from '../../lib/dashboard/revisions.mjs'
const seed = JSON.parse(readFileSync(new URL('./fixtures/automation-seed.json', import.meta.url)))
it('actual twelve retained PRs expose eleven repairs and one new automation independently of assistance', async () => {
  const before = JSON.stringify(seed)
  const projected = await projectSource({ schema: 'qa-progress-review-items/v1', sourceRef: 'retained', observedAt: seed[0].observedAt, items: seed }, { type: 'item-snapshot' })
  expect(automationSummary(projected.items)).toEqual({ repairs: 11, newAutomation: 1, unknown: 0, total: 12 })
  expect(projected.items.every(item => item.kind === 'pull-request')).toBe(true)
  expect(projected.items.find(item => item.key === '#25162')).toMatchObject({ automationKind: 'new-automation', classificationBasis: 'title-guess', metadata: { aiAttribution: 'unknown-code-authorship' } })
  const model = dailyModel({ input: { runId: 'seed-review' }, window: { start: '2026-10-01T00:00:00Z', end: '2026-10-26T00:00:00Z' },
    collection: { sources: [], gaps: [], observations: seed.map(item => ({ ...item, sourceId: 'automation-prs', number: item.metadata.number })) } })
  expect(model.automationSummary).toEqual({ repairs: 11, newAutomation: 1, unknown: 0, total: 12 })
  expect(model.items.every(item => item.kind === 'pull-request')).toBe(true)
  expect(JSON.stringify(seed)).toBe(before)
})
it('snapshot, legacy report and shared collection normalize one PR across classification/key aliases', async () => {
  const raw = seed.find(item => item.key === '#25162')
  const [collected] = reviewItems({ observations: [{ kind: 'pull-request', sourceId: 'automation-prs', number: 25162,
    key: 'web-dossier#25162', title: 'QAC-569; Changed title repair', time: raw.eventTime, observedAt: '2026-10-27T00:00:00Z', assistance: { state: 'unrecorded' } }] })
  const legacy = (await projectSource({ schema: 'qa-progress-daily/v1', items: [{ ...raw, kind: 'new-automation' }] }, { type: 'daily-report' })).items[0]
  const rows = currentItems([raw, collected, legacy])
  expect(rows).toHaveLength(1)
  expect(rows[0].id).toBe(currentItems([raw])[0].id)
  expect(rows[0].automationIdentity).toMatchObject({ provider: 'github.com', repository: 'mstr-kiai/web-dossier', number: '25162' })
  expect(rows[0]).toMatchObject({ kind: 'pull-request', automationKind: 'ai-fix', classificationBasis: 'title-guess' })
  expect(rows[0].revisions).toHaveLength(3)
  expect(rows[0].revisions.some(item => item.metadata.originalKind === 'new-automation')).toBe(true)
})
it('different repositories/providers and missing titles do not acquire a false identity or classification', () => {
  const raw = seed[0]
  const other = { ...raw, id: 'other', sourceRef: raw.sourceRef.replace('mstr-kiai/web-dossier', 'elsewhere/web-dossier') }
  const foreign = { ...raw, id: 'foreign', metadata: { ...raw.metadata, provider: 'gitlab.com' } }
  expect(currentItems([raw, other, foreign])).toHaveLength(3)
  expect(normalizeReviewItem({ ...raw, title: null, kind: 'ai-fix' })).toMatchObject({ automationKind: 'unknown', metadata: { originalKind: 'ai-fix' } })
  expect(normalizeReviewItem(raw).metadata).toMatchObject(raw.metadata)
})

it('conflicting titles with unknown observation order remain explicitly unknown with both revisions', () => {
  const raw = seed[0]
  const [item] = currentItems([raw, { ...raw, observedAt: null, title: 'BCED-7586: WDIO coverage for extra coverage' }])
  expect(item.revisionStatus).toBe('ambiguous')
  expect(item.automationKind).toBe('unknown')
  expect(item.revisions).toHaveLength(2)
  expect(item.automationIdentity).toMatchObject({ number: String(raw.metadata.number) })
})
it('repository-qualified key aliases match literal repository names and refuse conflicting numbers', () => {
  const item = { id: 'reference', kind: 'pull-request', stream: 'script-fix', key: 'myXrepo#5', title: null,
    metadata: { provider: 'github.com', repository: 'owner/my.repo' } }
  expect(normalizeReviewItem(item).automationIdentity).toBeNull()
  expect(normalizeReviewItem({ ...seed[0], metadata: { ...seed[0].metadata, prNumber: 999 } }).automationIdentity).toBeNull()
})
