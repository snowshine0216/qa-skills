import { describe, expect, it } from 'vitest'
import { createPrepareFlow, PREPARATION_STEPS } from '../../lib/campaign/prepareFlow.mjs'

const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }
const record = step => ({ identity, step, status: 'captured', capture_digest: 'a'.repeat(64), files: [{ path: `${step}.json`, sha256: 'b'.repeat(64) }] })

describe('prepare flow', () => {
  it('runs fixture capture in canonical order without touching live boundaries', async () => {
    const calls = []
    const flow = createPrepareFlow({ readCaptureRecords: async () => [], verifyCaptureRecord: async value => ({ ok: true, record: value }), writeCaptureRecord: async () => {}, captureFixture: async step => { calls.push(step); return record(step) }, captureLive: async () => { throw new Error('live') }, lockInputs: async values => ({ status: 'locked', values }) })
    await flow.prepare({ mode: 'fixture', identity })
    expect(calls).toEqual(PREPARATION_STEPS)
  })

  it('rejects caller supplied completion and a persisted record with the wrong digest', async () => {
    const flow = createPrepareFlow({ readCaptureRecords: async () => [record('jira_catalog')], verifyCaptureRecord: async () => ({ ok: false }), writeCaptureRecord: async () => {}, captureFixture: async () => { throw new Error('capture') }, captureLive: async () => { throw new Error('capture') }, lockInputs: async () => ({}) })
    await expect(flow.prepare({ mode: 'live', identity, completed: PREPARATION_STEPS })).rejects.toThrow(/caller completion/i)
    await expect(flow.prepare({ mode: 'live', identity })).rejects.toThrow(/persisted capture/i)
  })

  it('refuses missing identity before reading QPO-owned records', async () => {
    const flow = createPrepareFlow({ readCaptureRecords: async () => { throw new Error('must not read') }, verifyCaptureRecord: async () => ({}), writeCaptureRecord: async () => {}, captureFixture: async () => ({}), captureLive: async () => ({}), lockInputs: async () => ({}) })
    await expect(flow.prepare({ mode: 'fixture' })).rejects.toThrow(/identity/i)
  })
})
