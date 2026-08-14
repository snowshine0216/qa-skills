import { describe, expect, it } from 'vitest'
import { readKnowledgeEvents } from '../../lib/knowledge/events.mjs'
import { listIssueClosures } from '../../lib/knowledge/inventory.mjs'
import { syncRun } from '../../lib/knowledge/syncRun.mjs'
import { firstRecord, fsDeps, tempRoot } from './inventoryFixtures.mjs'

describe('knowledge sync run', () => {
  it('sequences a record write and one operational_synced event', async () => {
    const outputRoot = await tempRoot()
    const deps = fsDeps()
    const record = firstRecord()
    const created = await syncRun({ record, outputRoot }, deps)
    const repeated = await syncRun({ record, outputRoot }, deps)
    const events = await readKnowledgeEvents({ outputRoot, issueKey: record.issueKey }, deps)
    expect(created.created).toBe(true)
    expect(repeated.created).toBe(false)
    expect(await listIssueClosures({ issueKey: record.issueKey, outputRoot }, deps)).toHaveLength(1)
    expect(events).toEqual([expect.objectContaining({
      type: 'knowledge.operational_synced',
      issueKey: record.issueKey,
      lifecycleGeneration: record.lifecycleGeneration,
      closureRevision: record.closureRevision,
    })])
  })
})
