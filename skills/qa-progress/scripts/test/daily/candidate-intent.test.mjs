import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { saveAiLabelIssues, aiLabelIssueRecordId } from '../../lib/ai-labels/sources.mjs'
import { packageRequest } from '../../lib/sources/adapters.mjs'
import { confirmBatch } from '../../lib/confirm/batch.mjs'
import { confirm } from '../../lib/confirm/confirm.mjs'
import { space } from './fixtures/space.mjs'
import { NOW, SOURCES, sourcePackage } from './fixtures/preservation.mjs'
import { emptyStore, run } from './fixtures/binding.mjs'
const envelope = { now: NOW, actor: 'fixture' }
const options = { now: NOW, sources: SOURCES }
const directory = s => join(s.root, 'store/daily-output/output/qa-progress/daily/runs/daily-fixture')
const readers = () => ({ jira: packageRequest(sourcePackage('daily', '500')) })
const noReaders = () => { throw new Error('MUST_NOT_RECOLLECT') }
function failIndex(store) {
  return { ...store, append: async input => {
    if (input.id === 'qp-index-ai-label-issues') throw new Error('INDEX_CRASH')
    return store.append(input)
  } }
}
test('early D index crash cannot rewind later owner/Q4 facts or their confirmed answer', async () => {
  const s = space()
  try {
    const store = emptyStore(s)
    await expect(run(s, failIndex(store), options, { readers })).rejects.toThrow('INDEX_CRASH')
    expect(existsSync(join(directory(s), 'work/candidates.json'))).toBe(false)
    const facts = (await store.read(aiLabelIssueRecordId('SYN-1'))).snapshot
    await saveAiLabelIssues({ store, now: NOW, envelope: { actor: 'fixture', recordedAt: NOW }, sources: [{
      definition: { kind: 'ai-label', sourceId: 'ai-label-candidates' }, read: { status: 'partial', observed: [{
        ...facts, key: facts.issueKey, reporterIsOwner: false, q4Tracked: true,
      }] },
    }] })
    const batch = await confirmBatch(envelope, { store })
    const item = batch.items.find(item => item.subject === 'ai-label' && item.issueKey === 'SYN-1')
    const answer = await confirm({ ...envelope, reviewer: 'owner', sourceRef: 'fixture:answer',
      answers: [{ batchId: batch.batchId, itemNo: item.itemNo, values: { labels: [] } }] }, { store, approvedReviewer: 'owner' })
    expect(answer).toMatchObject({ refused: [], saved: [expect.anything()] })
    const before = readFileSync(join(s.root, 'store', `${aiLabelIssueRecordId('SYN-1')}.json`))
    const answerId = answer.saved[0].confirmationId.split(':')[0]
    const answerBytes = readFileSync(join(s.root, 'store', `${answerId}.json`))
    await expect(run(s, store, options, { readers: noReaders })).rejects.toThrow('DAILY_CANDIDATE_CONFLICT')
    expect(readFileSync(join(s.root, 'store', `${aiLabelIssueRecordId('SYN-1')}.json`))).toEqual(before)
    expect(readFileSync(join(s.root, 'store', `${answerId}.json`))).toEqual(answerBytes)
  } finally { s.cleanup() }
})

test('one compact intent precedes every canonical mutation and stays unchanged during recovery', async () => {
  const s = space()
  try {
    const store = emptyStore(s)
    const path = join(directory(s), 'work/candidate-intent.json')
    const observing = { ...store, append: async () => {
      const intent = JSON.parse(readFileSync(path))
      expect(intent).toMatchObject({ runId: 'daily-fixture', collectionHash: expect.stringMatching(/^[a-f0-9]{64}$/) })
      expect(intent.entries.length).toBeGreaterThan(0)
      for (const entry of intent.entries) expect(Object.keys(entry).sort()).toEqual(['before', 'id', 'transitions'])
      throw new Error('INTENT_BEFORE_MUTATION')
    } }
    await expect(run(s, observing, options, { readers })).rejects.toThrow('INTENT_BEFORE_MUTATION')
    const before = readFileSync(path)
    expect((await run(s, store, options, { readers: noReaders })).exitCode).toBe(0)
    expect(readFileSync(path)).toEqual(before)
  } finally { s.cleanup() }
})
