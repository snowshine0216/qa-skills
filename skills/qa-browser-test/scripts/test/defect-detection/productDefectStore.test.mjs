// skills/qa-browser-test/scripts/test/productDefectStore.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendDefect, readDefects } from '../../lib/defect-detection/productDefectStore.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pd-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const base = {
  detected_at: '2026-06-10T00:00:00.000Z', scenario_id: 'scenario-001', severity: 'high',
  title: 'JS error', fingerprint: 'fp1', source: 'console', observed: 'boom', expected: 'no error',
  evidence: { screenshots: [], console: ['boom'], network: [] },
}

describe('productDefectStore', () => {
  it('appends validated records and reads them back', async () => {
    const file = join(dir, 'nested', 'product_defects.jsonl')
    await appendDefect(file, base)
    await appendDefect(file, { ...base, fingerprint: 'fp2', title: 'second' })
    const records = await readDefects(file)
    expect(records).toHaveLength(2)
    expect(records[0].triage_state).toBe('new')
    expect(records[1].title).toBe('second')
  })

  it('throws (and writes nothing) on an invalid record', async () => {
    const file = join(dir, 'product_defects.jsonl')
    await expect(appendDefect(file, { ...base, severity: 'nope' })).rejects.toThrow(/severity/)
    expect(await readDefects(file)).toEqual([])
  })

  it('readDefects returns [] for a missing file', async () => {
    expect(await readDefects(join(dir, 'absent.jsonl'))).toEqual([])
  })

  it('does not abort the whole read on one malformed line; skips it with context', async () => {
    const { writeFileSync } = await import('node:fs')
    const file = join(dir, 'product_defects.jsonl')
    const good = JSON.stringify({ ...base, fingerprint: 'fpA', triage_state: 'new' })
    writeFileSync(file, `${good}\n{ this is not json\n${good.replace('fpA', 'fpB')}\n`, 'utf8')
    const records = await readDefects(file)
    expect(records).toHaveLength(2)
    expect(records.map((r) => r.fingerprint).sort()).toEqual(['fpA', 'fpB'])
  })
})
