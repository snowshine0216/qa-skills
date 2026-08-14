import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { listIssueClosures, syncClosedRecord } from '../../lib/knowledge/inventory.mjs'
import { markClosureSuperseded, readKnowledgeEvents } from '../../lib/knowledge/events.mjs'
import {
  REOPEN_REVISION, firstRecord, fsDeps, storedRecordPath, tempRoot,
} from './inventoryFixtures.mjs'

const mark = (record, outputRoot, deps) => markClosureSuperseded({
  issueKey: record.issueKey,
  closureRevision: record.closureRevision,
  reopenRevision: REOPEN_REVISION,
  outputRoot,
}, deps)

const syncAndMark = async (record, outputRoot, deps) => {
  await syncClosedRecord({ record, outputRoot }, deps)
  const before = await readFile(storedRecordPath(outputRoot, record), 'utf8')
  await mark(record, outputRoot, deps)
  return before
}

describe('knowledge events', () => {
  it('appends closure_superseded and exposes reopen only on the projection', async () => {
    const outputRoot = await tempRoot()
    const deps = fsDeps()
    const record = firstRecord()
    await syncAndMark(record, outputRoot, deps)
    const stored = JSON.parse(await readFile(storedRecordPath(outputRoot, record), 'utf8'))
    const [projected] = await listIssueClosures({ issueKey: record.issueKey, outputRoot }, deps)
    const events = await readKnowledgeEvents({ outputRoot, issueKey: record.issueKey }, deps)
    expect(stored.supersededByReopen).toBe(null)
    expect(projected.supersededByReopen).toBe(REOPEN_REVISION)
    expect(events).toEqual([expect.objectContaining({
      type: 'knowledge.closure_superseded',
      issueKey: record.issueKey,
      closureRevision: record.closureRevision,
      reopenRevision: REOPEN_REVISION,
    })])
  })

  it('does not rewrite the stored record or duplicate the supersession event', async () => {
    const outputRoot = await tempRoot()
    const deps = fsDeps()
    const record = firstRecord()
    const before = await syncAndMark(record, outputRoot, deps)
    await mark(record, outputRoot, deps)
    const events = await readKnowledgeEvents({ outputRoot, issueKey: record.issueKey }, deps)
    expect(await readFile(storedRecordPath(outputRoot, record), 'utf8')).toBe(before)
    expect(events).toHaveLength(1)
  })
})
