// The ai-missed label writes of one answer (SPEC-stage-3 §4). The writer and the preview guard are
// injected fakes, so nothing reaches Jira.
import { describe, expect, it } from 'vitest'
import { MAX_LABEL_WRITES, writeLabels } from '../../lib/ui/labelWrites.mjs'

const keys = (count) => Array.from({ length: count }, (_, i) => `BCIN-${i + 1}`)
const run = async (list, { allowed = () => true } = {}) => {
  const written = []
  const records = await writeLabels({ keys: list, allowed, write: async (key) => { written.push(key); return { ok: true } }, now: () => 't' })
  return { written, records }
}

describe('writeLabels: at most 20 Jira writes per answer', () => {
  it('the cap is 20', () => {
    expect(MAX_LABEL_WRITES).toBe(20)
  })

  it('writes the first 20 keys and logs the rest as WRITE_CAP, so they show a Retry card', async () => {
    const { written, records } = await run(keys(23))
    expect(written).toEqual(keys(20))
    expect(records).toHaveLength(23)
    expect(records.slice(0, 20).every((r) => r.ok)).toBe(true)
    expect(records.slice(20)).toEqual(['BCIN-21', 'BCIN-22', 'BCIN-23'].map((key) => ({ at: 't', key, label: 'ai-missed', ok: false, code: 'WRITE_CAP' })))
  })

  it('20 or fewer keys are all written', async () => {
    const { written, records } = await run(keys(20))
    expect(written).toEqual(keys(20))
    expect(records.every((r) => r.ok)).toBe(true)
  })

  it('a preview root still writes nothing and logs PREVIEW_ROOT within the cap', async () => {
    const { written, records } = await run(keys(21), { allowed: () => false })
    expect(written).toEqual([])
    expect(records.map((r) => r.code)).toEqual([...Array(20).fill('PREVIEW_ROOT'), 'WRITE_CAP'])
  })
})
