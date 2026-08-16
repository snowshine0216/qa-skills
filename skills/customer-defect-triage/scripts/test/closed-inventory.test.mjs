import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import {
  listIssueClosures, markClosureSuperseded, syncClosedRecord,
} from '../lib/closed-inventory.mjs'
import {
  REOPEN_REVISION, eventsPath, firstRecord, fsDeps, secondRecord, storedRecordPath, tempRoot,
} from './knowledge/inventoryFixtures.mjs'

const countOf = async (outputRoot, issueKey, deps) => (
  await listIssueClosures({ issueKey, outputRoot }, deps)
).length

const parseEvents = async (outputRoot, issueKey) => {
  const text = await readFile(eventsPath(outputRoot, issueKey), 'utf8')
  return text.trim().split('\n').map((line) => JSON.parse(line))
}

describe('closed inventory', () => {
  it('keeps record counts 1,1,1,2 and appends supersession without mutating the record', async () => {
    const outputRoot = await tempRoot()
    const deps = fsDeps()
    const first = firstRecord()
    const second = secondRecord()
    const issueKey = first.issueKey
    await syncClosedRecord({ record: first, outputRoot }, deps)
    const afterFirst = await countOf(outputRoot, issueKey, deps)
    await syncClosedRecord({ record: first, outputRoot }, deps)
    const afterRepeat = await countOf(outputRoot, issueKey, deps)
    const beforeMark = await readFile(storedRecordPath(outputRoot, first), 'utf8')
    await markClosureSuperseded({
      issueKey, closureRevision: first.closureRevision, reopenRevision: REOPEN_REVISION, outputRoot,
    }, deps)
    const afterReopen = await countOf(outputRoot, issueKey, deps)
    await syncClosedRecord({ record: second, outputRoot }, deps)
    const afterReclose = await countOf(outputRoot, issueKey, deps)
    const afterMark = await readFile(storedRecordPath(outputRoot, first), 'utf8')
    const closures = await listIssueClosures({ issueKey, outputRoot }, deps)
    const events = await parseEvents(outputRoot, issueKey)
    expect([afterFirst, afterRepeat, afterReopen, afterReclose]).toEqual([1, 1, 1, 2])
    expect(afterMark).toBe(beforeMark)
    expect(JSON.parse(afterMark).supersededByReopen).toBe(null)
    expect(closures.map((item) => item.supersededByReopen)).toEqual([REOPEN_REVISION, null])
    expect(events).toEqual([expect.objectContaining({
      type: 'knowledge.closure_superseded',
      closureRevision: first.closureRevision,
      reopenRevision: REOPEN_REVISION,
    })])
  })
})
