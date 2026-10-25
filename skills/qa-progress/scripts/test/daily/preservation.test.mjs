import { join } from 'node:path'
import { readFileSync, rmSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { aiLabelIssueRecordId } from '../../lib/ai-labels/sources.mjs'
import { candidateRecordId } from '../../lib/rtt/ai-closes.mjs'
import { space } from './fixtures/space.mjs'
import { dailyProcess } from './fixtures/cli.mjs'
import { answer, batchGeneral, collectGeneral, dailyRequest, sourcePackage } from './fixtures/preservation.mjs'
const candidateIds = [aiLabelIssueRecordId('SYN-1'), candidateRecordId('SYN-1'),
  aiLabelIssueRecordId('SYN-2'), candidateRecordId('SYN-2'), aiLabelIssueRecordId('SYN-3'), candidateRecordId('SYN-3')]
const readCandidates = store => Promise.all(candidateIds.map(id => store.read(id)))
const expectedDaily = ['ai-close:SYN-1', 'ai-close:SYN-3', 'ai-label:SYN-3']
const dailyKeys = report => report.confirmation.items.map(item => `${item.subject}:${item.issueKey}`).sort()
test.each(['000', '500'])('general → daily → general → daily preserves D answers and outstanding R identities for .%s', async fraction => {
  const s = space()
  try {
    collectGeneral(s, fraction)
    const originalBatch = batchGeneral(s)
    const originalD = originalBatch.items.find(item => item.subject === 'ai-label' && item.issueKey === 'SYN-1')
    const originalR = originalBatch.items.find(item => item.subject === 'ai-close' && item.issueKey === 'SYN-1')
    expect(answer(s, originalBatch.batchId, originalD.itemNo, { labels: [] }).refused).toEqual([])
    const store = createEvidenceStore({ fixtureRoot: join(s.root, 'store') })
    const before = await readCandidates(store)
    const first = dailyProcess(s, dailyRequest('preserve-first'), sourcePackage('daily', fraction))
    expect(dailyKeys(first.report)).toEqual(expectedDaily)
    expect(await readCandidates(store)).toEqual(before)
    collectGeneral(s, fraction)
    expect(await readCandidates(store)).toEqual(before)
    const second = dailyProcess(s, dailyRequest('preserve-second'), sourcePackage('daily', fraction))
    expect(dailyKeys(second.report)).toEqual(expectedDaily)
    expect(second.report.confirmation.batchId).toBe(first.report.confirmation.batchId)
    expect(await readCandidates(store)).toEqual(before)
    const saved = answer(s, originalBatch.batchId, originalR.itemNo, { aiClose: true })
    expect(saved.refused).toEqual([])
    expect(saved.saved).toContainEqual(expect.objectContaining({ issueKey: 'SYN-1', aiClose: true }))
    expect((await store.read(`qp-batch-${originalBatch.batchId}`)).snapshot.items).toEqual(originalBatch.items)
  } finally { s.cleanup() }
})

test('cached collection retains excluded precise boundary evidence when a partial run rebuilds its model', async () => {
  const s = space()
  try {
    collectGeneral(s, '500')
    const failed = await s.cli(dailyRequest('preserve-retry'), sourcePackage('daily', '500'), {
      dailyFault: stage => { if (stage === 'before-reports') throw new Error('INJECTED_PUBLISH_FAILURE') },
    })
    expect(failed.exitCode).toBe(3)
    const runDir = join(s.root, 'store/daily-output/output/qa-progress/daily/runs/preserve-retry')
    rmSync(join(runDir, 'work/model.json'))
    const recovered = dailyProcess(s, dailyRequest('preserve-retry'), { schema: 'must-not-recollect' })
    expect(dailyKeys(recovered.report)).toEqual(['ai-close:SYN-1', 'ai-close:SYN-3', 'ai-label:SYN-1', 'ai-label:SYN-3'])
    expect(readFileSync(recovered.result.paths.htmlPath, 'utf8')).toContain('assets/daily-report.js')
  } finally { s.cleanup() }
})
