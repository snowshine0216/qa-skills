import { describe, expect, it, vi } from 'vitest'
import { resumeObservationExtraction } from '../lib/observation-resume.mjs'
import { canonicalJson } from '../lib/canonical-json.mjs'
import { sha256 } from '../lib/sha256.mjs'
import { RATE_CARD, createObservationFacts } from './observation-resume-fixtures.mjs'

const RESULT_PATH = '/tmp/validated-result.json'
const resumeDeps = (facts, state = { current: null }, writers = {}) => ({
  readJson: vi.fn(async (path) => ({ '/tmp/manifest.json': facts.manifest, [RESULT_PATH]: facts.result, '/tmp/receipt.json': facts.receipt }[path])),
  receiptPath: '/tmp/receipt.json', rateCard: RATE_CARD, findResume: async () => state.current,
  writers: { trace: vi.fn(async () => ({ id: 'trace-1' })), cost: vi.fn(async () => ({ id: 'cost-1' })), journal: vi.fn(async () => ({ id: 'journal-1' })), ...writers },
})

describe('resumeObservationExtraction', () => {
  it('validates a bound completed triple before independently writing trace, cost, and journal records', async () => {
    const { manifest, result, receipt } = await createObservationFacts()
    const deps = resumeDeps({ manifest, result, receipt })
    const resumed = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, deps)

    expect(resumed.status).toBe('completed')
    expect(deps.writers.trace).toHaveBeenCalledOnce()
    expect(deps.writers.cost).toHaveBeenCalledOnce()
    expect(deps.writers.journal).toHaveBeenCalledOnce()
  })

  it('returns the same completed triple without duplicate stream writes', async () => {
    const facts = await createObservationFacts()
    const state = { current: null }
    const firstDeps = resumeDeps(facts, state)
    state.current = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, firstDeps)
    const secondDeps = resumeDeps(facts, state)

    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, secondDeps)).resolves.toEqual(state.current)
    expect(secondDeps.writers.trace).not.toHaveBeenCalled()
    expect(secondDeps.writers.cost).not.toHaveBeenCalled()
    expect(secondDeps.writers.journal).not.toHaveBeenCalled()
  })

  it('fails closed before effects for a missing receipt, malformed result, or mismatched observed identity', async () => {
    const facts = await createObservationFacts()
    const missing = resumeDeps(facts)
    missing.readJson.mockRejectedValueOnce(new Error('ENOENT'))
    const malformed = resumeDeps({ ...facts, result: { ...facts.result, unsafe: true } })
    const mismatch = await createObservationFacts()
    mismatch.receipt.observedModel = 'other-model'
    const identity = resumeDeps(mismatch)

    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, missing)).resolves.toMatchObject({ status: 'retryable_incomplete' })
    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, malformed)).resolves.toMatchObject({ reason: expect.stringContaining('INVALID_OBSERVATION_RESULT') })
    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, identity)).resolves.toMatchObject({ reason: 'OBSERVED_IDENTITY_MISMATCH' })
    for (const deps of [missing, malformed, identity]) expect(deps.writers.trace).not.toHaveBeenCalled()
  })

  it('preserves successful stream receipts and writes only missing streams on a same-hash partial retry', async () => {
    const facts = await createObservationFacts()
    const state = { current: null }
    const first = resumeDeps(facts, state, { cost: vi.fn(async () => { throw new Error('disk full') }) })
    state.current = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, first)
    const retry = resumeDeps(facts, state)
    const completed = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, retry)

    expect(state.current).toMatchObject({ status: 'retryable_incomplete', receipts: { trace: { id: 'trace-1' } } })
    expect(completed.status).toBe('completed')
    expect(retry.writers.trace).not.toHaveBeenCalled()
    expect(retry.writers.cost).toHaveBeenCalledOnce()
    expect(retry.writers.journal).toHaveBeenCalledOnce()
  })

  it('rejects a conflicting second receipt and leaves all streams untouched', async () => {
    const facts = await createObservationFacts()
    const current = { status: 'completed', manifestHash: sha256(canonicalJson(facts.manifest)), resultHash: 'a'.repeat(64), receiptHash: 'b'.repeat(64), attemptId: 'attempt-1', retryOfAttemptId: null, receipts: {} }
    const deps = resumeDeps(facts, { current })

    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, deps)).resolves.toMatchObject({ reason: 'RESUME_CONFLICT' })
    expect(deps.writers.trace).not.toHaveBeenCalled()
  })

  it('keeps a timeout incomplete and permits only its one explicit retry identity', async () => {
    const timeoutFacts = await createObservationFacts()
    timeoutFacts.result.terminalDisposition = 'human_review_required'
    timeoutFacts.receipt = { ...timeoutFacts.receipt, resultHash: sha256(canonicalJson(timeoutFacts.result)), terminalDisposition: 'human_review_required', attemptStatus: 'timeout' }
    const initial = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, resumeDeps(timeoutFacts))
    const retryFacts = await createObservationFacts()
    retryFacts.receipt = { ...retryFacts.receipt, attemptId: 'attempt-2', retryOfAttemptId: 'attempt-1' }
    const retry = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, resumeDeps(retryFacts, { current: { ...initial, attemptId: 'attempt-1', retryOfAttemptId: null } }))
    const secondRetryFacts = await createObservationFacts()
    secondRetryFacts.receipt = { ...secondRetryFacts.receipt, attemptId: 'attempt-3', retryOfAttemptId: 'attempt-2' }
    const secondRetry = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, resumeDeps(secondRetryFacts, { current: retry }))

    expect(initial).toMatchObject({ status: 'retryable_incomplete', reason: 'TERMINAL_ATTEMPT_RETRYABLE' })
    expect(retry).toMatchObject({ status: 'completed', attemptId: 'attempt-2' })
    expect(secondRetry).toMatchObject({ status: 'retryable_incomplete', reason: 'RESUME_CONFLICT' })
  })

  it('rejects a result path that differs from the declared manifest binding before effects', async () => {
    const deps = resumeDeps(await createObservationFacts())
    await expect(resumeObservationExtraction('/tmp/manifest.json', '/tmp/other-result.json', deps)).resolves.toMatchObject({ reason: 'RESULT_PATH_MISMATCH' })
    expect(deps.writers.trace).not.toHaveBeenCalled()
  })
})
