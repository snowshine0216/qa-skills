import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { saveAiLabelIssues } from '../../lib/ai-labels/sources.mjs'
import { saveAiCloseCandidates } from '../../lib/rtt/ai-closes.mjs'
import { suggestPullRequests } from '../../lib/pr/suggest.mjs'
import { request, space, NOW } from './fixtures/space.mjs'
const times = JSON.parse(readFileSync(new URL('./fixtures/observed-times.json', import.meta.url))).rows
async function seed(s) {
  const store = createEvidenceStore({ fixtureRoot: join(s.root, 'store') })
  const envelope = { actor: 'fixture', recordedAt: NOW }
  for (const [index, row] of times.entries()) {
    const key = `SYN-${100 + index}`
    if (row.subject === 'pr') await suggestPullRequests({ store, envelope, now: NOW,
      items: [{ number: index + 1, title: 'Synthetic PR', updated_at: NOW, pull_request: { merged_at: row.eventTime } }],
      readPull: async () => ({ merged_at: row.eventTime, head: { ref: 'fix/synthetic' }, additions: 2, deletions: 1, body: '' }) })
    if (row.subject === 'ai-close') await saveAiCloseCandidates({ store, envelope, now: NOW,
      members: [{ key, signal: 'miss-scan', hasLabel: false, status: 'Done', resolution: 'Fixed', resolvedAt: row.eventTime }] })
    if (row.subject === 'ai-label') await saveAiLabelIssues({ store, envelope, now: NOW,
      sources: [{ definition: { kind: 'ai-label', sourceId: 'ai-label-candidates' }, read: { status: 'complete', observed: [{ key,
        signal: 'miss-scan', project: 'SYN', issuetype: 'Defect', createdAt: row.eventTime, aiLabels: [], reporterIsOwner: true, q4Tracked: true }] } }] })
  }
  const batch = await runQaProgressCli(['confirm-batch', '--input', s.file({ now: NOW, actor: 'fixture' }), '--fixture-root', join(s.root, 'store')])
  return { store, batch }
}
test('observed 69-item replay gives 5 daily D items and a separate preserved 64-item backlog', async () => {
  const s = space()
  try {
    const { store, batch } = await seed(s)
    expect(batch.items).toHaveLength(69)
    const original = JSON.stringify(await store.read(`qp-batch-${batch.batchId}`))
    const daily = await s.cli(request())
    const report = JSON.parse(readFileSync(daily.paths.reportPath))
    expect(report.confirmation.items).toHaveLength(5)
    expect(report.confirmation.items.every(item => item.subject === 'ai-label')).toBe(true)
    expect(report.confirmation.backlog.items).toHaveLength(64)
    expect(report.confirmation.backlog.count).toBe(64)
    expect(report.confirmation.backlog.items.every(item => item.batchId === batch.batchId &&
      batch.items.some(original => original.itemNo === item.itemNo && original.ref === item.ref))).toBe(true)
    expect(JSON.stringify(await store.read(`qp-batch-${batch.batchId}`))).toBe(original)
    const confirmed = await runQaProgressCli(['confirm', '--input', s.file({ now: NOW, actor: 'fixture', reviewer: 'fixture-owner',
      sourceRef: 'chat:fixture', answers: [{ batchId: report.confirmation.batchId, itemNo: 'D1', values: { labels: [] } }] }),
    '--fixture-root', join(s.root, 'store')], { env: { QA_PROGRESS_APPROVED_REVIEWER: 'fixture-owner' }, localConfig: () => ({}) })
    expect(confirmed).toMatchObject({ exitCode: 0, refused: [], saved: [{ issueKey: expect.any(String) }] })
  } finally { s.cleanup() }
})

test('saved pending candidates without usable event times are excluded with explicit timestamp gaps', async () => {
  const s = space()
  try {
    const store = createEvidenceStore({ fixtureRoot: join(s.root, 'store') })
    await saveAiLabelIssues({ store, envelope: { actor: 'fixture', recordedAt: NOW }, now: NOW,
      sources: [{ definition: { kind: 'ai-label', sourceId: 'ai-label-candidates' }, read: { status: 'complete', observed: [{
        key: 'SYN-999', signal: 'miss-scan', project: 'SYN', issuetype: 'Defect', createdAt: null, aiLabels: [], reporterIsOwner: true, q4Tracked: true,
      }] } }] })
    const result = await s.cli(request())
    expect(result.exitCode).toBe(0)
    const report = JSON.parse(readFileSync(result.paths.reportPath))
    expect(report.confirmation.items).toEqual([])
    expect(report.confirmation.backlog.count).toBe(0)
    expect(report.gaps).toContainEqual(expect.objectContaining({ code: 'missing-event-time', sourceId: 'ai-label-candidates', key: 'SYN-999' }))
  } finally { s.cleanup() }
})
