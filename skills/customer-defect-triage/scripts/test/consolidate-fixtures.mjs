import { buildAttemptEvidence } from '../lib/attempt-evidence.mjs'
import { canonicalJson } from '../lib/canonical-json.mjs'
import { resumeObservationExtraction } from '../lib/observation-resume.mjs'
import { sha256 } from '../lib/sha256.mjs'
import { createObservationFacts, RATE_CARD } from './observation-resume-fixtures.mjs'

const streams = Object.freeze(['trace', 'cost', 'journal'])
const completeResume = async (facts) => {
  const store = new Map()
  const receiptReaders = Object.fromEntries(streams.map((stream) => [stream, async (writeId) => store.get(`${stream}:${writeId}`) ?? null]))
  const writers = Object.fromEntries(streams.map((stream) => [stream, async (record) => {
    const receipt = { schemaVersion: 'customer-defect-triage/observation-stream-write-receipt/v1', stream, writeId: `${stream}-1`, recordHash: sha256(canonicalJson(record)) }
    store.set(`${stream}:${receipt.writeId}`, structuredClone(receipt))
    return receipt
  }]))
  const deps = { readJson: async (path) => ({ '/tmp/manifest.json': facts.manifest, '/tmp/validated-result.json': facts.result, '/tmp/receipt.json': facts.receipt }[path]),
    receiptPath: '/tmp/receipt.json', rateCard: RATE_CARD, versionBundle: facts.versionBundle, findResume: async () => null, receiptReaders, writers }
  return { resumeState: await resumeObservationExtraction('/tmp/manifest.json', '/tmp/validated-result.json', deps), receiptReaders }
}

export const completedExtraction = async () => {
  const facts = await createObservationFacts()
  const resume = await completeResume(facts)
  const extraction = { manifest: facts.manifest, result: facts.result, receipt: facts.receipt,
    versionBundle: facts.versionBundle, rateCard: RATE_CARD, attempt: buildAttemptEvidence({ ...facts, rateCard: RATE_CARD }), resumeState: resume.resumeState }
  return Object.freeze(Object.defineProperty(extraction, 'receiptReaders', { value: resume.receiptReaders }))
}

export const sourceFor = ({ manifest }) => Object.freeze({
  issueKey: manifest.issueKey, sourceRevision: manifest.sourceRevision, promptHash: manifest.promptHash, versionBundleId: manifest.versionBundleId,
})
