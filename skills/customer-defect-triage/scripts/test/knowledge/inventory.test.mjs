import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listIssueClosures, syncClosedRecord } from '../../lib/knowledge/inventory.mjs'
import { INPUT } from './fixtures.mjs'
import {
  firstRecord, fsDeps, storedRecordPath, tempRoot,
} from './inventoryFixtures.mjs'

describe('knowledge inventory', () => {
  it('writes a content-addressed closed record and optional summary', async () => {
    const outputRoot = await tempRoot()
    const record = firstRecord()
    const result = await syncClosedRecord({ record, outputRoot }, fsDeps())
    const relative = `issues/${record.issueKey}/closures/${record.closureRevision}/closed_defect_record.json`
    expect(result).toEqual({ created: true, recordPath: relative })
    const stored = JSON.parse(await readFile(storedRecordPath(outputRoot, record), 'utf8'))
    expect(stored.closureRevision).toBe(record.closureRevision)
    expect(stored.supersededByReopen).toBe(null)
    const summary = await readFile(join(outputRoot, 'issues', record.issueKey, 'closures', record.closureRevision, 'closed-defect.md'), 'utf8')
    expect(summary).toContain(record.issueKey)
    expect(summary).toContain(record.closureRevision)
  })

  it('treats the same identity as idempotent and leaves stored bytes unchanged', async () => {
    const outputRoot = await tempRoot()
    const deps = fsDeps()
    const record = firstRecord()
    const first = await syncClosedRecord({ record, outputRoot }, deps)
    const before = await readFile(storedRecordPath(outputRoot, record), 'utf8')
    const second = await syncClosedRecord({ record: { ...record, closedAt: '2099-01-01T00:00:00.000Z' }, outputRoot }, deps)
    expect(first.created).toBe(true)
    expect(second).toEqual({ created: false, recordPath: first.recordPath })
    expect(await readFile(storedRecordPath(outputRoot, record), 'utf8')).toBe(before)
    expect(await listIssueClosures({ issueKey: record.issueKey, outputRoot }, deps)).toHaveLength(1)
  })

  it('rejects an invalid closed record before writing', async () => {
    const outputRoot = await tempRoot()
    await expect(syncClosedRecord({
      record: { ...firstRecord(), closureRevision: '' },
      outputRoot,
    }, fsDeps())).rejects.toThrow('MISSING_CLOSURE_REVISION')
    expect(await listIssueClosures({ issueKey: INPUT.snapshot.issueKey, outputRoot }, fsDeps())).toEqual([])
  })
})
