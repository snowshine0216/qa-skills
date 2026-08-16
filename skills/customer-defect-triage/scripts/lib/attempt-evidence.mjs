import { canonicalJson } from './canonical-json.mjs'
import { isAbsolute } from 'node:path'
import { validateObservationSpawnManifest } from './observation-spawn.mjs'
import { OBSERVATION_TERMINAL_DISPOSITIONS, deepFreeze, hasExactKeys, validateObservationBatch } from './observation/schema.mjs'
import { evaluateRateCard } from './rate-card.mjs'
import { sha256 } from './sha256.mjs'
import { validateVersionBundle } from './version-bundle.mjs'

export const OBSERVATION_DISPATCH_RECEIPT_SCHEMA_ID = 'customer-defect-triage/observation-dispatch-receipt/v1'

const RECEIPT_KEYS = Object.freeze([
  'schemaVersion', 'manifestHash', 'resultHash', 'runId', 'modelCallId', 'issueFingerprint', 'issueKey', 'lifecycleGeneration',
  'attemptId', 'retryOfAttemptId', 'requestedProvider', 'requestedModel', 'requestedReasoning', 'observedProvider', 'observedModel',
  'observedReasoning', 'resultPath', 'terminalDisposition', 'attemptStatus', 'startedAt', 'endedAt', 'timing', 'tokens',
  'timingEvidence', 'rateCardVersion', 'rateUnit', 'tokenSemantics',
])
const TIMING_KEYS = Object.freeze(['queuedMs', 'executionElapsedMs', 'resumeElapsedMs', 'totalElapsedMs'])
const TIMING_EVIDENCE_KEYS = Object.freeze(['executionSource', 'queuedSource', 'resumeSource'])
const TOKEN_SEMANTICS_KEYS = Object.freeze(['inputExcludesCached', 'outputExcludesReasoning'])
const TOKEN_KEYS = Object.freeze(['inputTokens', 'cachedInputTokens', 'outputTokens', 'reasoningTokens'])
const TOKEN_VALUE_KEYS = Object.freeze(['value', 'reason', 'source'])
const REASONS = Object.freeze(['provider_did_not_report', 'adapter_unavailable', 'not_applicable', 'terminal_failure', 'timeout'])
const SOURCES = Object.freeze(['provider_usage', 'adapter_measurement', 'unavailable'])
const text = (value) => typeof value === 'string' && value.length > 0
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')
const nonNegativeSafeInteger = (value) => Number.isSafeInteger(value) && value >= 0
const timestamp = (value) => text(value) && !Number.isNaN(Date.parse(value))
const fail = (code) => { throw new Error(code) }

const validToken = (token) => hasExactKeys(token, TOKEN_VALUE_KEYS) && SOURCES.includes(token.source) &&
  (nonNegativeSafeInteger(token.value) ? token.reason === null && ['provider_usage', 'adapter_measurement'].includes(token.source) :
    token.value === null && REASONS.includes(token.reason) && token.source === 'unavailable')
const validReceipt = (receipt) => hasExactKeys(receipt, RECEIPT_KEYS) && receipt.schemaVersion === OBSERVATION_DISPATCH_RECEIPT_SCHEMA_ID &&
  [receipt.manifestHash, receipt.resultHash, receipt.issueFingerprint].every(hash) &&
  ['runId', 'modelCallId', 'issueKey', 'attemptId', 'requestedProvider', 'requestedModel', 'requestedReasoning', 'observedProvider', 'observedModel', 'observedReasoning', 'terminalDisposition'].every(text) &&
  (receipt.retryOfAttemptId === null || text(receipt.retryOfAttemptId)) && Number.isSafeInteger(receipt.lifecycleGeneration) && receipt.lifecycleGeneration > 0 &&
  isAbsolute(receipt.resultPath) && OBSERVATION_TERMINAL_DISPOSITIONS.includes(receipt.terminalDisposition) &&
  ['completed', 'timeout', 'failed'].includes(receipt.attemptStatus) &&
  timestamp(receipt.startedAt) && timestamp(receipt.endedAt) && hasExactKeys(receipt.timing, TIMING_KEYS) && Object.values(receipt.timing).every(nonNegativeSafeInteger) &&
  hasExactKeys(receipt.timingEvidence, TIMING_EVIDENCE_KEYS) && receipt.timingEvidence.executionSource === 'bound_timestamps' &&
  receipt.timingEvidence.queuedSource === 'adapter_measurement' && receipt.timingEvidence.resumeSource === 'adapter_measurement' &&
  text(receipt.rateCardVersion) && receipt.rateUnit === 'per_1000000_tokens' && hasExactKeys(receipt.tokenSemantics, TOKEN_SEMANTICS_KEYS) &&
  receipt.tokenSemantics.inputExcludesCached === true && receipt.tokenSemantics.outputExcludesReasoning === true &&
  hasExactKeys(receipt.tokens, TOKEN_KEYS) && Object.values(receipt.tokens).every(validToken)

const bound = (manifest, result, receipt) => {
  const manifestHash = sha256(canonicalJson(manifest))
  if (result.manifestHash !== manifestHash || receipt.manifestHash !== manifestHash) fail('MANIFEST_HASH_MISMATCH')
  if (receipt.resultHash !== sha256(canonicalJson(result))) fail('RESULT_HASH_MISMATCH')
  const manifestKeys = ['runId', 'modelCallId', 'issueFingerprint', 'issueKey', 'lifecycleGeneration', 'resultPath', 'requestedProvider', 'requestedModel', 'requestedReasoning']
  if (manifestKeys.some((key) => result[key] !== manifest[key] || receipt[key] !== manifest[key])) fail('ATTEMPT_BINDING_MISMATCH')
  const resultKeys = ['observedProvider', 'observedModel', 'terminalDisposition']
  if (resultKeys.some((key) => result[key] !== receipt[key])) fail('ATTEMPT_BINDING_MISMATCH')
  if (['requestedProvider', 'requestedModel', 'requestedReasoning'].some((key) => manifest[key] !== receipt[key]) ||
    receipt.observedProvider !== receipt.requestedProvider || receipt.observedModel !== receipt.requestedModel || receipt.observedReasoning !== receipt.requestedReasoning) fail('OBSERVED_IDENTITY_MISMATCH')
}

const measuredTokens = (tokens) => Object.fromEntries(TOKEN_KEYS.map((key) => [key, tokens[key].value]))
const sharedTokenSource = (tokens) => TOKEN_KEYS.some((key) => tokens[key].value === null) ||
  TOKEN_KEYS.every((key) => tokens[key].source === tokens.inputTokens.source) ? tokens.inputTokens.source : null
const validTiming = (receipt) => receipt.timing.totalElapsedMs === receipt.timing.queuedMs + receipt.timing.executionElapsedMs + receipt.timing.resumeElapsedMs &&
  Date.parse(receipt.endedAt) - Date.parse(receipt.startedAt) === receipt.timing.executionElapsedMs
const validBundleBinding = (bundle, manifest) => bundle.codeRevision === manifest.codeRevision && bundle.versionBundleId === manifest.versionBundleId &&
  ['requestedProvider', 'requestedModel', 'requestedReasoning'].every((key) => bundle[key] === manifest[key]) &&
  bundle.promptTemplate.id === manifest.promptId && bundle.outputSchema.id === manifest.outputSchemaId &&
  bundle.outputSchema.sha256 === manifest.outputSchemaHash && bundle.maxPromptTokens === manifest.maxPromptTokens && bundle.maxResponseTokens === manifest.maxResponseTokens

export const buildAttemptEvidence = ({ manifest, result, receipt, rateCard, versionBundle } = {}) => {
  try { validateObservationSpawnManifest(manifest) } catch { fail('INVALID_OBSERVATION_MANIFEST') }
  let bundle
  try { bundle = validateVersionBundle(versionBundle) } catch { fail('INVALID_VERSION_BUNDLE') }
  if (!validBundleBinding(bundle, manifest)) fail('VERSION_BUNDLE_MISMATCH')
  if (!validReceipt(receipt) || !validTiming(receipt)) fail('INVALID_ATTEMPT_EVIDENCE')
  if (receipt.observedProvider !== receipt.requestedProvider || receipt.observedModel !== receipt.requestedModel ||
    receipt.observedReasoning !== receipt.requestedReasoning) fail('OBSERVED_IDENTITY_MISMATCH')
  const validation = validateObservationBatch(result, {
    runId: manifest?.runId, modelCallId: manifest?.modelCallId, issueFingerprint: manifest?.issueFingerprint, issueKey: manifest?.issueKey,
    lifecycleGeneration: manifest?.lifecycleGeneration, sanitizedInputHash: manifest?.sanitizedInputHash, promptHash: manifest?.promptHash,
    outputSchemaHash: manifest?.outputSchemaHash, versionBundleId: manifest?.versionBundleId, resultPath: manifest?.resultPath,
    evidenceIds: manifest?.evidenceIds,
    requestedProvider: manifest?.requestedProvider, requestedModel: manifest?.requestedModel, requestedReasoning: manifest?.requestedReasoning,
    observedProvider: receipt.observedProvider, observedModel: receipt.observedModel, terminalDisposition: receipt.terminalDisposition,
  })
  if (!validation.ok) fail(`INVALID_OBSERVATION_RESULT:${validation.errors.join(',')}`)
  bound(manifest, result, receipt)
  const tokens = measuredTokens(receipt.tokens)
  const cost = evaluateRateCard({ provider: receipt.observedProvider, model: receipt.observedModel,
    tokenSource: sharedTokenSource(receipt.tokens), expectedRateCardVersion: receipt.rateCardVersion, rateUnit: receipt.rateUnit,
    tokenSemantics: receipt.tokenSemantics, tokens, rateCard })
  return deepFreeze({ schemaVersion: 'customer-defect-triage/attempt-evidence/v1', status: receipt.attemptStatus === 'completed' ? 'completed' : 'retryable_incomplete',
    attemptId: receipt.attemptId, retryOfAttemptId: receipt.retryOfAttemptId, manifestHash: receipt.manifestHash, resultHash: receipt.resultHash,
    requestedProvider: receipt.requestedProvider, requestedModel: receipt.requestedModel, requestedReasoning: receipt.requestedReasoning,
    observedProvider: receipt.observedProvider, observedModel: receipt.observedModel, observedReasoning: receipt.observedReasoning,
    terminalDisposition: receipt.terminalDisposition, timing: receipt.timing, tokens, tokenEvidence: receipt.tokens,
    estimatedCostUsd: cost.estimatedCostUsd, billedCostUsd: null, costReason: cost.reason, rateCardVersion: cost.rateCardVersion })
}
