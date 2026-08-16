import { describe, expect, it } from 'vitest'
import { resumeObservationExtraction } from '../lib/observation-resume.mjs'
import { canonicalJson } from '../lib/canonical-json.mjs'
import { sha256 } from '../lib/sha256.mjs'
import { RATE_CARD, createObservationFacts } from './observation-resume-fixtures.mjs'

const depsFor = (facts, state, failCost = false) => {
  state.store ??= new Map()
  const writer = (stream) => async (record) => {
    if (stream === 'cost' && failCost) throw new Error('disk full')
    const receipt = { schemaVersion: 'customer-defect-triage/observation-stream-write-receipt/v1', stream, writeId: stream, recordHash: sha256(canonicalJson(record)) }
    state.store.set(`${stream}:${stream}`, structuredClone(receipt))
    return receipt
  }
  return { readJson: async (path) => ({ '/tmp/manifest.json': facts.manifest, '/tmp/validated-result.json': facts.result, '/tmp/receipt.json': facts.receipt }[path]), receiptPath: '/tmp/receipt.json', rateCard: RATE_CARD, versionBundle: facts.versionBundle, findResume: async () => state.current,
    receiptReaders: Object.fromEntries(['trace', 'cost', 'journal'].map((stream) => [stream, async (id) => state.store.get(`${stream}:${id}`) ?? null])), writers: Object.fromEntries(['trace', 'cost', 'journal'].map((stream) => [stream, writer(stream)])) }
}

describe('authorized retry recovery', () => {
  it('preserves a persisted retry trace and writes its missing streams', async () => {
    const timeout = await createObservationFacts()
    timeout.result = { ...timeout.result, terminalDisposition: 'human_review_required' }
    timeout.receipt = { ...timeout.receipt, resultHash: sha256(canonicalJson(timeout.result)), terminalDisposition: 'human_review_required', attemptStatus: 'timeout' }
    const state = { current: null }
    state.current = await resumeObservationExtraction('/tmp/manifest.json', '/tmp/validated-result.json', depsFor(timeout, state))
    const retry = await createObservationFacts()
    retry.receipt = { ...retry.receipt, attemptId: 'attempt-2', retryOfAttemptId: 'attempt-1' }
    state.current = await resumeObservationExtraction('/tmp/manifest.json', '/tmp/validated-result.json', depsFor(retry, state, true))
    await expect(resumeObservationExtraction('/tmp/manifest.json', '/tmp/validated-result.json', depsFor(retry, state))).resolves.toMatchObject({ status: 'completed', attemptId: 'attempt-2' })
  })
})
