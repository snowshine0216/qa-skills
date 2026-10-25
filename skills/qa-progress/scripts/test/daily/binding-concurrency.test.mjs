import { expect, test } from 'vitest'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { confirmBatch } from '../../lib/confirm/batch.mjs'
import { interleavedBatchStores } from '../confirm/fixtures/batch-interleaving.mjs'
import { space } from './fixtures/space.mjs'
import { EARLY, LATE, FIRST, INDEX, seed, run, confirmationOf } from './fixtures/binding.mjs'
const choiceOf = (s, runId) => JSON.parse(readFileSync(join(s.root,
  `store/daily-output/output/qa-progress/daily/runs/${runId}/work/confirmation.json`))).result
const failRender = () => { throw new Error('INJECTED_RENDER') }
test.each([['identical', EARLY, FIRST, 1], ['distinct', LATE, '2026-10-25-2', 2]])(
  'concurrent daily runs with %s scopes preserve binding through later general activity', async (_, now, secondId, count) => {
    const s = space()
    try {
      const store = await seed(s)
      const [firstStore, secondStore] = interleavedBatchStores(store, `qp-batch-${FIRST}`)
      const failures = await Promise.allSettled([
        run(s, firstStore, { runId: 'first' }, { render: failRender }),
        run(s, secondStore, { runId: 'second', now }, { render: failRender }),
      ])
      expect(failures.map(failure => failure.reason.message)).toEqual(['INJECTED_RENDER', 'INJECTED_RENDER'])
      const first = choiceOf(s, 'first'), second = choiceOf(s, 'second')
      expect(first.batchId).toBe(FIRST)
      expect(second.batchId).toBe(secondId)
      expect((await store.read(INDEX)).snapshot.entries).toHaveLength(count)
      const original = await store.read(`qp-batch-${FIRST}`)
      await confirmBatch({ now: LATE, actor: 'fixture' }, { store })
      expect(confirmationOf(await run(s, store, { runId: 'first' }))).toMatchObject({ batchId: first.batchId, items: first.items })
      expect(confirmationOf(await run(s, store, { runId: 'second', now }))).toMatchObject({ batchId: second.batchId, items: second.items })
      expect(await store.read(`qp-batch-${FIRST}`)).toEqual(original)
    } finally { s.cleanup() }
  },
)
