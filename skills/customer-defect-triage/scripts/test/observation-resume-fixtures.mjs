import { writeObservationSpawnManifest } from '../lib/observation-spawn.mjs'
import { sha256 } from '../lib/sha256.mjs'
import { canonicalJson } from '../lib/canonical-json.mjs'
import { createObservationBundle, OBSERVATION_INPUT } from './observation-spawn-fixtures.mjs'

export const RATE_CARD = Object.freeze({
  schemaVersion: 'customer-defect-triage/observation-rate-card/v1', version: 'rates-2026-08',
  provider: 'codex', model: 'gpt-5.6-terra', tokenSource: 'provider_usage', unit: 'per_1000000_tokens',
  semantics: { inputExcludesCached: true, outputExcludesReasoning: true },
  rates: { inputTokens: 1, cachedInputTokens: 0.1, outputTokens: 2, reasoningTokens: 3 },
})

const receiptTokens = () => ({
  inputTokens: { value: 100, reason: null, source: 'provider_usage' },
  cachedInputTokens: { value: 20, reason: null, source: 'provider_usage' },
  outputTokens: { value: 30, reason: null, source: 'provider_usage' },
  reasoningTokens: { value: 10, reason: null, source: 'provider_usage' },
})

export const createObservationFacts = async () => {
  const input = structuredClone(OBSERVATION_INPUT)
  const bundle = createObservationBundle(input)
  const manifest = await writeObservationSpawnManifest(input, bundle, '/tmp/observation-manifest.json', { writeExclusiveJson: async () => undefined })
  const manifestHash = sha256(canonicalJson(manifest))
  const result = {
    schemaVersion: 'customer-defect-triage/observation-result/v1', runId: manifest.runId, modelCallId: manifest.modelCallId,
    issueFingerprint: manifest.issueFingerprint, issueKey: manifest.issueKey, lifecycleGeneration: manifest.lifecycleGeneration,
    sanitizedInputHash: manifest.sanitizedInputHash, promptHash: manifest.promptHash, outputSchemaHash: manifest.outputSchemaHash,
    versionBundleId: manifest.versionBundleId, manifestHash, resultPath: manifest.resultPath,
    requestedProvider: manifest.requestedProvider, requestedModel: manifest.requestedModel, requestedReasoning: manifest.requestedReasoning,
    observedProvider: 'codex', observedModel: 'gpt-5.6-terra', terminalDisposition: 'completed',
    observations: [{ evidenceId: 'comment-1', authorKind: 'human', sourceKind: 'jira_comment', createdAt: '2026-08-10T00:00:00.000Z', environment: 'customer', outcome: 'confirmed', confidence: 0.9, excerpt: 'Reproduced in the customer environment.' }],
    unresolvedQuestions: [],
  }
  const receipt = {
    schemaVersion: 'customer-defect-triage/observation-dispatch-receipt/v1', manifestHash, resultHash: sha256(canonicalJson(result)),
    runId: manifest.runId, modelCallId: manifest.modelCallId, issueFingerprint: manifest.issueFingerprint, issueKey: manifest.issueKey,
    lifecycleGeneration: manifest.lifecycleGeneration, attemptId: 'attempt-1', retryOfAttemptId: null,
    requestedProvider: manifest.requestedProvider, requestedModel: manifest.requestedModel, requestedReasoning: manifest.requestedReasoning,
    observedProvider: 'codex', observedModel: 'gpt-5.6-terra', observedReasoning: 'medium', resultPath: manifest.resultPath,
    rateCardVersion: RATE_CARD.version, rateUnit: RATE_CARD.unit, tokenSemantics: RATE_CARD.semantics,
    terminalDisposition: 'completed', attemptStatus: 'completed', startedAt: '2026-08-10T00:00:00.000Z', endedAt: '2026-08-10T00:00:01.000Z',
    timing: { queuedMs: 5, executionElapsedMs: 1000, resumeElapsedMs: 4, totalElapsedMs: 1009 },
    timingEvidence: { executionSource: 'bound_timestamps', queuedSource: 'adapter_measurement', resumeSource: 'adapter_measurement' }, tokens: receiptTokens(),
  }
  return { manifest, result, receipt, versionBundle: bundle }
}
