import { describe, expect, it } from 'vitest'
import { buildClosedDefectRecord } from '../../lib/knowledge/record.mjs'
import { syncKnowledge } from '../../lib/knowledge/sync.mjs'
import { emptyBuiltInput, INPUT } from './readinessFixtures.mjs'
import { fsDeps, tempRoot } from './inventoryFixtures.mjs'
import { syncClosedRecord } from '../../lib/knowledge/inventory.mjs'

describe('knowledge sync adapter', () => {
  it('calls collect for every stored record and compile only when ready', async () => {
    const outputRoot = await tempRoot()
    const ready = buildClosedDefectRecord(INPUT)
    const incomplete = buildClosedDefectRecord({
      ...emptyBuiltInput(),
      snapshot: { ...emptyBuiltInput().snapshot, closureRevision: 'd'.repeat(64) },
    })
    await syncClosedRecord({ record: ready, outputRoot }, fsDeps())
    await syncClosedRecord({ record: incomplete, outputRoot }, fsDeps())
    const collected = []
    const compiled = []
    const collect = async (...args) => {
      collected.push(args[2])
      return { collected: ['raw'], warnings: [] }
    }
    const compile = async ({ record }) => {
      compiled.push(record.closureRevision)
      return { compiled: true, articlePath: 'operational/draft.md' }
    }
    const deps = { ...fsDeps(), outputRoot, knowledgeDir: outputRoot, collect, compile }
    const readyResult = await syncKnowledge({
      issueKey: ready.issueKey,
      closureRevision: ready.closureRevision,
    }, deps)
    const incompleteResult = await syncKnowledge({
      issueKey: incomplete.issueKey,
      closureRevision: incomplete.closureRevision,
    }, deps)
    expect(collected).toEqual([ready.issueKey, incomplete.issueKey])
    expect(compiled).toEqual([ready.closureRevision])
    expect(readyResult).toEqual({ rawCollected: true, draftCompiled: true, readiness: 'ready' })
    expect(incompleteResult).toEqual({
      rawCollected: true,
      draftCompiled: false,
      readiness: 'incomplete',
    })
  })
})
