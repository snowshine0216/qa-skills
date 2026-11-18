// readFeatures: GET each feature by key with an injected invoke (no network, no script).
import { describe, expect, it } from 'vitest'
import { featureRow } from '../../../lib/readers/jira/features.mjs'
import { readFeatures } from '../../../lib/readers/jira/featureRead.mjs'

const READ_AT = '2026-11-14T10:00:00.000Z'
const body = (key, fields = {}) => ({ key, fields: { summary: `Feature ${key}`, status: { name: 'Done' }, labels: [], fixVersions: [], ...fields } })

// responses: { KEY: { ok, body } | { ok: false, code } }; records every call.
const fakeInvoke = (responses) => {
  const calls = []
  const invoke = async (args) => {
    calls.push(args)
    return responses[args[1]] ?? { ok: false, code: 'NOT_FOUND' }
  }
  return { invoke, calls }
}

describe('readFeatures', () => {
  it('fetches each key once by GET issue with the display fields and builds a row per feature', async () => {
    const { invoke, calls } = fakeInvoke({ 'BCIN-1': { ok: true, body: body('BCIN-1') }, 'BCIN-2': { ok: true, body: body('BCIN-2') } })
    const out = await readFeatures(invoke, { keys: ['BCIN-2', 'BCIN-1', 'BCIN-2'], readAt: READ_AT })
    expect(calls).toEqual([['issue', 'BCIN-1', 'summary,assignee,fixVersions,status,labels,created'], ['issue', 'BCIN-2', 'summary,assignee,fixVersions,status,labels,created']])
    expect(out.rows.map((r) => r.id)).toEqual(['feature:BCIN-1', 'feature:BCIN-2'])
    expect(out.rows[0].facts.summary).toBe('Feature BCIN-1')
    expect(out.notes).toEqual({ requested: 2, fetched: 2, carried: 0, failed: [] })
  })

  it('never fetches a value that is not an issue key', async () => {
    const { invoke, calls } = fakeInvoke({})
    const out = await readFeatures(invoke, { keys: ['bad key', 'BCIN-1) OR 1=1', ''], readAt: READ_AT })
    expect(calls).toEqual([])
    expect(out.rows).toEqual([])
  })

  it('a failed fetch is a note, never a crash; the stored row of that feature is kept unchanged', async () => {
    const stored = { ...featureRow('BCIN-2', body('BCIN-2'), '2026-11-13T10:00:00.000Z').row, revision: 3 }
    const { invoke } = fakeInvoke({ 'BCIN-1': { ok: true, body: body('BCIN-1') }, 'BCIN-2': { ok: false, code: 'NETWORK' }, 'BCIN-3': { ok: true, body: { key: 'BCIN-3' } } })
    const out = await readFeatures(invoke, { keys: ['BCIN-1', 'BCIN-2', 'BCIN-3', 'BCIN-4'], stored: [stored], readAt: READ_AT })
    const { revision: _revision, ...carried } = stored
    expect(out.rows).toEqual([expect.objectContaining({ id: 'feature:BCIN-1' }), carried])
    expect(out.notes.failed).toEqual([{ key: 'BCIN-2', error: 'NETWORK' }, { key: 'BCIN-3', error: 'MISSING_FIELDS' }, { key: 'BCIN-4', error: 'NOT_FOUND' }])
    expect(out.notes).toMatchObject({ requested: 4, fetched: 1, carried: 1 })
  })

  it('a thrown invoke is caught as a failed fetch', async () => {
    const invoke = async () => { throw new Error('boom') }
    const out = await readFeatures(invoke, { keys: ['BCIN-1'], readAt: READ_AT })
    expect(out.rows).toEqual([])
    expect(out.notes.failed).toEqual([{ key: 'BCIN-1', error: 'RUNTIME' }])
  })

  it('keeps at most 4 calls in flight', async () => {
    let inFlight = 0
    let peak = 0
    const invoke = async (args) => {
      inFlight += 1
      peak = Math.max(peak, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 2))
      inFlight -= 1
      return { ok: true, body: body(args[1]) }
    }
    const keys = Array.from({ length: 10 }, (_, i) => `BCIN-${i + 1}`)
    const out = await readFeatures(invoke, { keys, readAt: READ_AT })
    expect(out.rows).toHaveLength(10)
    expect(peak).toBeLessThanOrEqual(4)
  })
})
