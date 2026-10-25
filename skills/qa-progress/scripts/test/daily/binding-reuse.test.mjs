import { expect, test } from 'vitest'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { confirmBatch } from '../../lib/confirm/batch.mjs'
import { aiLabelIssueRecordId } from '../../lib/ai-labels/sources.mjs'
import { space, request } from './fixtures/space.mjs'
import { dailyProcess, operationProcess } from './fixtures/cli.mjs'
import { EARLY, LATE, FIRST, INDEX, seed, run, failBoundRead, changeFacts, emptyStore } from './fixtures/binding.mjs'
test('a reused general batch is bound before the post-selection read and survives changed answers and facts', async () => {
  const s = space()
  try {
    const store = await seed(s)
    const general = await confirmBatch({ now: EARLY, actor: 'fixture' }, { store })
    const original = await store.read(`qp-batch-${FIRST}`)
    await expect(run(s, failBoundRead(s, store))).rejects.toThrow('INJECTED_BOUND_READ')
    expect(operationProcess(s, 'confirm', { now: LATE, actor: 'fixture', reviewer: 'fixture-owner', sourceRef: 'chat:fixture',
      answers: [{ batchId: FIRST, itemNo: 'D1', values: { labels: [] } }],
    }).refused).toEqual([])
    const answerId = (await store.read('qp-index-ai-label-confirmations')).snapshot.entries[0]
    const answer = await store.read(answerId)
    await changeFacts(store)
    const candidate = await store.read(aiLabelIssueRecordId('SYN-1'))
    const second = await confirmBatch({ now: LATE, actor: 'fixture' }, { store })
    expect(second.batchId).toBe('2026-10-25-2')
    const recovered = dailyProcess(s, request({ now: EARLY }), { schema: 'must-not-recollect' }).report.confirmation
    expect(recovered).toMatchObject({ batchId: FIRST, items: general.items, lines: general.lines })
    expect(await store.read(`qp-batch-${FIRST}`)).toEqual(original)
    expect(await store.read(aiLabelIssueRecordId('SYN-1'))).toEqual(candidate)
    expect(await store.read(answerId)).toEqual(answer)
    expect((await store.read(INDEX)).snapshot.entries).toHaveLength(2)
  } finally { s.cleanup() }
})
test('an empty selection stays empty when another run later publishes candidates', async () => {
  const s = space()
  try {
    await expect(run(s, emptyStore(s), {}, { render: () => { throw new Error('INJECTED_RENDER_FAILURE') } }))
      .rejects.toThrow('INJECTED_RENDER_FAILURE')
    rmSync(join(s.root, 'store/daily-output/output/qa-progress/daily/runs/daily-fixture/work/model.json'))
    const store = await seed(s)
    expect((await confirmBatch({ now: EARLY, actor: 'fixture' }, { store })).batchId).toBe(FIRST)
    const recovered = dailyProcess(s, request({ now: EARLY }), { schema: 'must-not-recollect' }).report.confirmation
    expect(recovered).toMatchObject({ batchId: null, items: [], lines: ['Nothing to confirm'] })
    expect((await store.read(INDEX)).snapshot.entries).toHaveLength(1)
  } finally { s.cleanup() }
})
