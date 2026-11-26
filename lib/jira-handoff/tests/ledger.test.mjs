import { mkdtempSync } from 'node:fs'
import { appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { appendLedger, findUpload, readLedger } from '../ledger.mjs'

describe('findUpload', () => {
  const entries = [
    { event: 'frozen', digest: 'd1', file: 'a.zip' },
    { event: 'frozen', digest: 'd2', file: 'b.zip', commentId: '9' },
  ]
  it('is the newest entry for the same event and digest', () => {
    expect(findUpload(entries, { event: 'frozen', digest: 'd2' })).toEqual(entries[1])
  })
  it('is null for a new digest or another event', () => {
    expect(findUpload(entries, { event: 'frozen', digest: 'd3' })).toBeNull()
    expect(findUpload(entries, { event: 'approved', digest: 'd1' })).toBeNull()
  })
})

describe('readLedger / appendLedger', () => {
  it('round-trips JSON lines and is empty when absent', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'ledger-')), 'jira')
    expect(await readLedger(dir)).toEqual([])
    await appendLedger(dir, { event: 'frozen', digest: 'd1' })
    await appendLedger(dir, { event: 'approved', digest: 'd2' })
    expect(await readLedger(dir)).toEqual([{ event: 'frozen', digest: 'd1' }, { event: 'approved', digest: 'd2' }])
  })
  it('skips a corrupt line instead of failing', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'ledger-')), 'jira')
    await appendLedger(dir, { event: 'a' })
    appendFileSync(join(dir, 'uploads.jsonl'), '{"torn\n')
    await appendLedger(dir, { event: 'b' })
    expect(await readLedger(dir)).toEqual([{ event: 'a' }, { event: 'b' }])
  })
})
