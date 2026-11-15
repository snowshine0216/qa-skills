import { appendFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendCorrection, importCorrections, readCorrections } from '../../lib/ledger/correctionsFile.mjs'

const correction = (overrides = {}) => ({
  id: 'c1', rowId: 'defect:BCIN-1', field: 'verdict', from: 'unconfirmed', to: 'real',
  reason: 'fix PR found manually', actor: 'owner', at: '2026-11-14T10:00:00Z', ...overrides,
})

describe('corrections.jsonl (real temp dir)', () => {
  let dir, file

  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'harness-scorecard-corr-')); file = join(dir, 'sub', 'corrections.jsonl') })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('a missing file reads as no corrections', () => {
    expect(readCorrections(file)).toEqual({ corrections: [], invalidLines: [] })
  })

  it('appends valid corrections and reads them back in order', () => {
    appendCorrection(file, correction())
    appendCorrection(file, correction({ id: 'c2' }))
    expect(readCorrections(file).corrections.map((c) => c.id)).toEqual(['c1', 'c2'])
  })

  it('refuses an invalid correction or a duplicate id', () => {
    expect(() => appendCorrection(file, correction({ reason: '' }))).toThrow('INVALID_CORRECTION')
    appendCorrection(file, correction())
    expect(() => appendCorrection(file, correction())).toThrow('DUPLICATE_CORRECTION_ID')
  })

  it('reports unreadable lines instead of dropping them silently', () => {
    appendCorrection(file, correction())
    appendFileSync(file, 'not json\n')
    expect(readCorrections(file)).toMatchObject({ corrections: [expect.objectContaining({ id: 'c1' })], invalidLines: [2] })
  })

  it('import is idempotent: existing ids are skipped, new ones appended', () => {
    appendCorrection(file, correction())
    expect(importCorrections(file, [correction(), correction({ id: 'c2' })])).toEqual({ imported: 1, skipped: 1 })
    expect(importCorrections(file, [correction({ id: 'c2' })])).toEqual({ imported: 0, skipped: 1 })
    expect(readCorrections(file).corrections).toHaveLength(2)
  })
})
