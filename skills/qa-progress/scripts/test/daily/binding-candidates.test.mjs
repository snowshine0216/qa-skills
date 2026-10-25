import { expect, test } from 'vitest'
import { aiLabelIssueRecordId } from '../../lib/ai-labels/sources.mjs'
import { packageRequest } from '../../lib/sources/adapters.mjs'
import { space, request } from './fixtures/space.mjs'
import { dailyProcess } from './fixtures/cli.mjs'
import { NOW, SOURCES, sourcePackage } from './fixtures/preservation.mjs'
import { FIRST, emptyStore, run, failAfterIndex, changeFacts } from './fixtures/binding.mjs'
test('retry does not reapply old collected candidate facts over later canonical revisions', async () => {
  const s = space()
  try {
    const store = emptyStore(s)
    const input = { now: NOW, sources: SOURCES }
    await expect(run(s, failAfterIndex(store), input, {
      readers: () => ({ jira: packageRequest(sourcePackage('daily', '500')) }),
    })).rejects.toThrow('INJECTED_POST_PUBLICATION_READ')
    const original = await store.read(`qp-batch-${FIRST}`)
    await changeFacts(store)
    const changed = await store.read(aiLabelIssueRecordId('SYN-1'))
    const recovered = dailyProcess(s, request(input), { schema: 'must-not-recollect' })
    expect(recovered.report.confirmation).toMatchObject({ batchId: FIRST, items: original.snapshot.items })
    expect(await store.read(aiLabelIssueRecordId('SYN-1'))).toEqual(changed)
  } finally { s.cleanup() }
})
