import { describe, expect, it } from 'vitest'
import { resumeObservationExtraction } from '../lib/observation-resume.mjs'
import { canonicalJson } from '../lib/canonical-json.mjs'
import { sha256 } from '../lib/sha256.mjs'
import { RATE_CARD, createObservationFacts } from './observation-resume-fixtures.mjs'

const depsFor = (facts, state = null) => ({
  readJson: async (path) => ({ '/tmp/manifest.json': facts.manifest, '/tmp/validated-result.json': facts.result, '/tmp/receipt.json': facts.receipt }[path]),
  receiptPath: '/tmp/receipt.json', rateCard: RATE_CARD, versionBundle: facts.versionBundle, findResume: async () => state,
  writers: Object.fromEntries(['trace', 'cost', 'journal'].map((stream) => [stream, async (record) => ({ schemaVersion: 'customer-defect-triage/observation-stream-write-receipt/v1', stream, writeId: stream, recordHash: sha256(canonicalJson(record)) })])),
})

describe('resumeObservationExtraction paths and lineage', () => {
  it('rejects a result path that differs from the declared manifest binding before effects', async () => {
    const deps = depsFor(await createObservationFacts())
    await expect(resumeObservationExtraction('/tmp/manifest.json', '/tmp/other-result.json', deps)).resolves.toMatchObject({ reason: 'RESULT_PATH_MISMATCH' })
  })

  it('rejects a retry reference without an exact prior terminal attempt', async () => {
    const facts = await createObservationFacts()
    facts.receipt = { ...facts.receipt, attemptId: 'attempt-2', retryOfAttemptId: 'ghost' }
    await expect(resumeObservationExtraction('/tmp/manifest.json', '/tmp/validated-result.json', depsFor(facts))).resolves.toMatchObject({ reason: 'RESUME_CONFLICT' })
  })

  it('rejects a terminal retry lineage from another manifest', async () => {
    const timeout = await createObservationFacts()
    timeout.result = { ...timeout.result, terminalDisposition: 'human_review_required' }
    timeout.receipt = { ...timeout.receipt, resultHash: sha256(canonicalJson(timeout.result)), terminalDisposition: 'human_review_required', attemptStatus: 'timeout' }
    const terminal = await resumeObservationExtraction('/tmp/manifest.json', '/tmp/validated-result.json', depsFor(timeout))
    const retry = await createObservationFacts()
    retry.receipt = { ...retry.receipt, attemptId: 'attempt-2', retryOfAttemptId: 'attempt-1' }
    await expect(resumeObservationExtraction('/tmp/manifest.json', '/tmp/validated-result.json', depsFor(retry, { ...terminal, manifestHash: 'a'.repeat(64) }))).resolves.toMatchObject({ reason: 'RESUME_CONFLICT' })
  })
})
