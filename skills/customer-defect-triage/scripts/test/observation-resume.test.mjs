import { describe, expect, it, vi } from 'vitest'
import { resumeObservationExtraction } from '../lib/observation-resume.mjs'
import { canonicalJson } from '../lib/canonical-json.mjs'
import { sha256 } from '../lib/sha256.mjs'
import { RATE_CARD, createObservationFacts } from './observation-resume-fixtures.mjs'

const RESULT_PATH = '/tmp/validated-result.json'
const streamWriter = (stream) => vi.fn(async (record) => ({
  schemaVersion: 'customer-defect-triage/observation-stream-write-receipt/v1', stream, writeId: `${stream}-1`, recordHash: sha256(canonicalJson(record)),
}))
const resumeDeps = (facts, state = { current: null }, writers = {}) => ({
  readJson: vi.fn(async (path) => ({ '/tmp/manifest.json': facts.manifest, [RESULT_PATH]: facts.result, '/tmp/receipt.json': facts.receipt }[path])),
  receiptPath: '/tmp/receipt.json', rateCard: RATE_CARD, versionBundle: facts.versionBundle, findResume: async () => state.current,
  receiptReaders: { trace: async () => state.current?.receipts?.trace ?? null, cost: async () => state.current?.receipts?.cost ?? null, journal: async () => state.current?.receipts?.journal ?? null },
  writers: { trace: streamWriter('trace'), cost: streamWriter('cost'), journal: streamWriter('journal'), ...writers },
})

describe('resumeObservationExtraction', () => {
  it('validates a bound completed triple before independently writing trace, cost, and journal records', async () => {
    const facts = await createObservationFacts()
    const deps = resumeDeps(facts)
    const resumed = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, deps)

    expect(resumed.status).toBe('completed')
    expect(Object.keys(resumed.receipts).sort()).toEqual(['cost', 'journal', 'trace'])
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

  it('rejects forged persisted receipts without independent reader evidence', async () => {
    const facts = await createObservationFacts()
    const state = { current: null }
    state.current = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, resumeDeps(facts, state))
    const deps = resumeDeps(facts, state)
    delete deps.receiptReaders

    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, deps)).resolves.toMatchObject({ reason: 'INVALID_PERSISTED_RECEIPT' })
    expect(deps.writers.trace).not.toHaveBeenCalled()
  })

  it('returns typed retryable evidence for missing writers or failing persisted readers', async () => {
    const facts = await createObservationFacts()
    const missingWriters = resumeDeps(facts)
    delete missingWriters.writers
    const state = { current: await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, resumeDeps(facts)) }
    const failingReader = resumeDeps(facts, state)
    failingReader.receiptReaders.trace = async () => { throw new Error('unavailable') }

    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, missingWriters)).resolves.toMatchObject({ reason: 'INVALID_RESUME_WRITERS' })
    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, failingReader)).resolves.toMatchObject({ reason: 'INVALID_PERSISTED_RECEIPT' })
  })

  it('fails closed for arbitrary persisted replay state before a same-hash fast return', async () => {
    const deps = resumeDeps(await createObservationFacts(), { current: 'forged-state' })

    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, deps)).resolves.toMatchObject({ reason: 'INVALID_RESUME_STATE' })
    expect(deps.writers.trace).not.toHaveBeenCalled()
    expect(deps.writers.cost).not.toHaveBeenCalled()
    expect(deps.writers.journal).not.toHaveBeenCalled()
  })

  it.each([
    ['undefined', () => undefined],
    ['extra key', (state) => ({ ...state, unsafe: true })],
    ['unknown retry reason', (state) => ({ ...state, status: 'retryable_incomplete', reason: 'forged', receipts: {} })],
    ['wrong receipt stream', (state) => ({ ...state, receipts: { ...state.receipts, trace: { ...state.receipts.trace, stream: 'cost' } } })],
    ['wrong receipt record hash', (state) => ({ ...state, receipts: { ...state.receipts, trace: { ...state.receipts.trace, recordHash: 'a'.repeat(64) } } })],
  ])('rejects persisted state with %s', async (_name, mutate) => {
    const facts = await createObservationFacts()
    const state = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, resumeDeps(facts))
    const deps = resumeDeps(facts, { current: mutate(state) })

    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, deps)).resolves.toMatchObject({ reason: 'INVALID_RESUME_STATE' })
    expect(deps.writers.trace).not.toHaveBeenCalled()
  })

  it('fails closed before effects for a missing receipt, malformed result, or mismatched observed identity', async () => {
    const facts = await createObservationFacts()
    const missing = resumeDeps(facts)
    const read = missing.readJson.getMockImplementation()
    missing.readJson.mockImplementation(async (path) => path === '/tmp/receipt.json' ? Promise.reject(new Error('ENOENT')) : read(path))
    const malformed = resumeDeps({ ...facts, result: { ...facts.result, unsafe: true } })
    const malformedReceipt = resumeDeps({ ...facts, receipt: { ...facts.receipt, unsafe: true } })
    const mismatch = await createObservationFacts()
    mismatch.receipt.observedModel = 'other-model'
    const identity = resumeDeps(mismatch)

    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, missing)).resolves.toMatchObject({ status: 'retryable_incomplete' })
    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, malformed)).resolves.toMatchObject({ reason: expect.stringContaining('INVALID_OBSERVATION_RESULT') })
    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, malformedReceipt)).resolves.toMatchObject({ reason: 'INVALID_ATTEMPT_EVIDENCE' })
    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, identity)).resolves.toMatchObject({ reason: 'OBSERVED_IDENTITY_MISMATCH' })
    for (const deps of [missing, malformed, malformedReceipt, identity]) expect(deps.writers.trace).not.toHaveBeenCalled()
  })

  it('preserves successful stream receipts and writes only missing streams on a same-hash partial retry', async () => {
    const facts = await createObservationFacts()
    const state = { current: null }
    const first = resumeDeps(facts, state, { cost: vi.fn(async () => { throw new Error('disk full') }) })
    state.current = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, first)
    const retry = resumeDeps(facts, state)
    const completed = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, retry)

    expect(state.current).toMatchObject({ status: 'retryable_incomplete', receipts: { trace: { stream: 'trace' } } })
    expect(completed.status).toBe('completed')
    expect(retry.writers.trace).not.toHaveBeenCalled()
    expect(retry.writers.cost).toHaveBeenCalledOnce()
    expect(retry.writers.journal).toHaveBeenCalledOnce()
  })

  it('rejects completion when a later writer mutates an earlier valid receipt', async () => {
    const facts = await createObservationFacts()
    let traceReceipt
    const deps = resumeDeps(facts, { current: null }, {
      trace: vi.fn(async (record) => {
        traceReceipt = { schemaVersion: 'customer-defect-triage/observation-stream-write-receipt/v1', stream: 'trace', writeId: 'trace-1', recordHash: sha256(canonicalJson(record)) }
        return traceReceipt
      }),
      cost: vi.fn(async (record) => {
        traceReceipt.writeId = 'mutated-after-validation'
        return { schemaVersion: 'customer-defect-triage/observation-stream-write-receipt/v1', stream: 'cost', writeId: 'cost-1', recordHash: sha256(canonicalJson(record)) }
      }),
    })

    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, deps)).resolves.toMatchObject({ status: 'retryable_incomplete' })
  })

  it.each([
    ['undefined', () => undefined],
    ['string', () => 'forged'],
    ['extra key', (record) => ({ schemaVersion: 'customer-defect-triage/observation-stream-write-receipt/v1', stream: 'trace', writeId: 'trace-1', recordHash: sha256(canonicalJson(record)), unsafe: true })],
    ['wrong stream', (record) => ({ schemaVersion: 'customer-defect-triage/observation-stream-write-receipt/v1', stream: 'cost', writeId: 'trace-1', recordHash: sha256(canonicalJson(record)) })],
    ['wrong record hash', () => ({ schemaVersion: 'customer-defect-triage/observation-stream-write-receipt/v1', stream: 'trace', writeId: 'trace-1', recordHash: 'a'.repeat(64) })],
  ])('keeps a malformed writer receipt as retryable partial evidence: %s', async (_name, receipt) => {
    const facts = await createObservationFacts()
    const deps = resumeDeps(facts, { current: null }, { trace: vi.fn(async (record) => receipt(record)) })

    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, deps)).resolves.toMatchObject({ status: 'retryable_incomplete', reason: 'INVALID_STREAM_RECEIPT', receipts: {} })
    expect(deps.writers.cost).not.toHaveBeenCalled()
    expect(deps.writers.journal).not.toHaveBeenCalled()
  })

  it('rejects a conflicting second receipt and leaves all streams untouched', async () => {
    const facts = await createObservationFacts()
    const original = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, resumeDeps(facts))
    const current = { ...original, resultHash: 'a'.repeat(64) }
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
    const retry = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, resumeDeps(retryFacts, { current: initial }))
    const secondRetryFacts = await createObservationFacts()
    secondRetryFacts.receipt = { ...secondRetryFacts.receipt, attemptId: 'attempt-3', retryOfAttemptId: 'attempt-2' }
    const secondRetry = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, resumeDeps(secondRetryFacts, { current: retry }))

    expect(initial).toMatchObject({ status: 'retryable_incomplete', reason: 'TERMINAL_ATTEMPT_RETRYABLE', attemptId: 'attempt-1', retryOfAttemptId: null, receipts: {} })
    for (const value of [initial.manifestHash, initial.resultHash, initial.receiptHash]) expect(value).toMatch(/^[a-f0-9]{64}$/)
    expect(retry).toMatchObject({ status: 'completed', attemptId: 'attempt-2' })
    expect(secondRetry).toMatchObject({ status: 'retryable_incomplete', reason: 'RESUME_CONFLICT' })
  })

  it('rejects retry lineage from a terminal state with another manifest hash', async () => {
    const timeoutFacts = await createObservationFacts()
    timeoutFacts.result.terminalDisposition = 'human_review_required'
    timeoutFacts.receipt = { ...timeoutFacts.receipt, resultHash: sha256(canonicalJson(timeoutFacts.result)), terminalDisposition: 'human_review_required', attemptStatus: 'timeout' }
    const previous = await resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, resumeDeps(timeoutFacts))
    const retryFacts = await createObservationFacts()
    retryFacts.receipt = { ...retryFacts.receipt, attemptId: 'attempt-2', retryOfAttemptId: 'attempt-1' }

    await expect(resumeObservationExtraction('/tmp/manifest.json', RESULT_PATH, resumeDeps(retryFacts, { current: { ...previous, manifestHash: 'a'.repeat(64) } })))
      .resolves.toMatchObject({ reason: 'RESUME_CONFLICT' })
  })

  it('rejects a result path that differs from the declared manifest binding before effects', async () => {
    const deps = resumeDeps(await createObservationFacts())
    await expect(resumeObservationExtraction('/tmp/manifest.json', '/tmp/other-result.json', deps)).resolves.toMatchObject({ reason: 'RESULT_PATH_MISMATCH' })
    expect(deps.writers.trace).not.toHaveBeenCalled()
  })
})
