import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  fieldsChanged,
  listRecentFeedback,
  writeFeedback,
} from '../../lib/overlay/feedback.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-feedback-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const row = (overrides = {}) => ({
  key: 'BCFR-T001',
  at: '2026-09-05T12:00:00.000Z',
  fieldsChanged: ['capability'],
  note: '',
  draft: { capability: ['export'] },
  accepted: { capability: ['search'] },
  ...overrides,
})

describe('fieldsChanged', () => {
  it('treats deliverySurface and capability as order-insensitive', () => {
    expect(fieldsChanged(
      { deliverySurface: ['Library-Prompt', 'Library-Report'], capability: ['export', 'search'] },
      { deliverySurface: ['Library-Report', 'Library-Prompt'], capability: ['search', 'export'] },
    )).toEqual([])
  })
})

describe('listRecentFeedback', () => {
  it('returns the newest 12 examples by at', async () => {
    const outputRoot = tempRoot()
    await Promise.all(Array.from({ length: 13 }, (_, index) => writeFeedback(outputRoot, row({
      key: `BCFR-T${String(index + 1).padStart(3, '0')}`,
      at: `2026-09-05T12:${String(index).padStart(2, '0')}:00.000Z`,
      note: `n${index}`,
    }))))
    const recent = await listRecentFeedback(outputRoot, 12)
    expect(recent).toHaveLength(12)
    expect(recent[0].key).toBe('BCFR-T013')
    expect(recent[11].key).toBe('BCFR-T002')
  })
})
