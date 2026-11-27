// The usage source after T41 (SPEC-records-only): the session stamps under output/ only. It reads no session
// log and writes no row; its receipt counts the stamps read and quarantines the invalid ones.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readUsage } from '../../../lib/readers/usage/index.mjs'

const READ_AT = '2026-11-16T02:00:00.000Z'
const stamp = (skill, runtime, sessionId, startedAt = '2026-11-15T01:00:00.000Z') =>
  ({ schema: 1, skill, runtime, sessionId, startedAt, endedAt: null })

describe('readUsage: stamps only (real temp output root)', () => {
  let tmp, outputRoot
  const put = (rel, value) => {
    mkdirSync(join(outputRoot, rel, '..'), { recursive: true })
    writeFileSync(join(outputRoot, rel), typeof value === 'string' ? value : JSON.stringify(value))
  }
  const read = () => readUsage({ outputRoot, readAt: READ_AT })

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-usage-'))
    outputRoot = join(tmp, 'output')
    mkdirSync(outputRoot)
  })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  it('writes no row: no session-usage and no run-cost row, whatever the stamps', async () => {
    put('qa-wdio-fix-jobs/A/receipts/session-claude-s1.json', stamp('qa-wdio-fix-jobs', 'claude', 's1'))
    put('qa-wdio-author/BCIN-1/runs/r1/receipts/session-claude-s1.json', stamp('qa-wdio-author', 'claude', 's1'))
    put('qa-test-plan/BCIN-2/receipts/session-codex-c1.json', stamp('qa-test-plan', 'codex', 'c1'))
    put('automation-review/web/20261115/receipts/session-claude-a1.json', stamp('automation-review', 'claude', 'a1'))
    const out = await read()
    expect(out.rows).toEqual([])
    expect(out.quarantine).toEqual([])
    expect(out.notes).toEqual({ stamps: 4 })
    expect(out.receipts).toEqual([expect.objectContaining({ sourceId: 'usage', status: 'ok', itemsRead: 4, itemsExpected: null, quarantined: [], warnings: [], error: null })])
  })

  it('an invalid stamp is quarantined and the receipt is partial', async () => {
    put('qa-test-run/BCIN-3/runs/r2/receipts/session-claude-s2.json', stamp('qa-test-run', 'claude', 's2'))
    put('qa-test-run/BCIN-3/runs/r3/receipts/session-claude-bad.json', stamp('qa-test-run', 'claude', '../bad'))
    const out = await read()
    const entry = { ref: 'qa-test-run/BCIN-3/runs/r3/receipts/session-claude-bad.json', reason: 'STAMP_INVALID', detail: 'SESSION_ID' }
    expect(out.rows).toEqual([])
    expect(out.quarantine).toEqual([entry])
    expect(out.receipts).toEqual([expect.objectContaining({ sourceId: 'usage', status: 'partial', itemsRead: 1, quarantined: [entry] })])
  })

  it('an output root with no stamp folder reads 0 stamps, ok', async () => {
    const out = await read()
    expect(out).toMatchObject({ rows: [], quarantine: [], notes: { stamps: 0 } })
    expect(out.receipts[0]).toMatchObject({ sourceId: 'usage', status: 'ok', itemsRead: 0 })
  })
})
