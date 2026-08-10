import { buildAttemptEvidence } from '../lib/attempt-evidence.mjs'
import { createObservationFacts, RATE_CARD } from './observation-resume-fixtures.mjs'

export const completedExtraction = async () => {
  const facts = await createObservationFacts()
  return Object.freeze({
    status: 'completed', sourceRevision: '2026-08-10T00:00:00.000Z', manifest: facts.manifest,
    result: facts.result, receipt: facts.receipt, versionBundle: facts.versionBundle,
    rateCard: RATE_CARD, attempt: buildAttemptEvidence({ ...facts, rateCard: RATE_CARD }),
  })
}

export const sourceFor = ({ manifest, sourceRevision }) => Object.freeze({
  issueKey: manifest.issueKey, sourceRevision, promptHash: manifest.promptHash, versionBundleId: manifest.versionBundleId,
})
