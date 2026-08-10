import { canonicalJson } from './canonical-json.mjs'
import { isAbsolute } from 'node:path'
import { OBSERVATION_SPAWN_MANIFEST_SCHEMA_ID } from './observation-spawn.mjs'
import { OBSERVATION_TERMINAL_DISPOSITIONS, deepFreeze, hasExactKeys, validateObservationBatch } from './observation-schema.mjs'
import { evaluateRateCard } from './rate-card.mjs'
import { sha256 } from './sha256.mjs'

export const OBSERVATION_DISPATCH_RECEIPT_SCHEMA_ID = 'customer-defect-triage/observation-dispatch-receipt/v1'

const RECEIPT_KEYS = Object.freeze([
  'schemaVersion', 'manifestHash', 'resultHash', 'runId', 'modelCallId', 'issueFingerprint', 'issueKey', 'lifecycleGeneration',
  'attemptId', 'retryOfAttemptId', 'requestedProvider', 'requestedModel', 'requestedReasoning', 'observedProvider', 'observedModel',
  'observedReasoning', 'resultPath', 'terminalDisposition', 'attemptStatus', 'startedAt', 'endedAt', 'timing', 'tokens',
])
const MANIFEST_KEYS = Object.freeze([
  'schemaVersion', 'status', 'codeRevision', 'runId', 'modelCallId', 'issueFingerprint', 'issueKey', 'lifecycleGeneration',
  'sanitizedInputRef', 'sanitizedInputHash', 'promptId', 'promptHash', 'prompt', 'outputSchemaId', 'outputSchemaHash',
  'requestedProvider', 'requestedModel', 'requestedReasoning', 'versionBundleId', 'resultPath', 'maxPromptTokens', 'maxResponseTokens',
])
const TIMING_KEYS = Object.freeze(['queuedMs', 'executionElapsedMs', 'resumeElapsedMs', 'totalElapsedMs'])
const TOKEN_KEYS = Object.freeze(['inputTokens', 'cachedInputTokens', 'outputTokens', 'reasoningTokens'])
const TOKEN_VALUE_KEYS = Object.freeze(['value', 'reason', 'source'])
const REASONS = Object.freeze(['provider_did_not_report', 'adapter_unavailable', 'not_applicable', 'terminal_failure', 'timeout'])
const SOURCES = Object.freeze(['provider_usage', 'adapter_measurement', 'unavailable'])
const text = (value) => typeof value === 'string' && value.length > 0
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')
const milliseconds = (value) => Number.isSafeInteger(value) && value >= 0
const timestamp = (value) => text(value) && !Number.isNaN(Date.parse(value))
const fail = (code) => { throw new Error(code) }

const validManifest = (manifest) => hasExactKeys(manifest, MANIFEST_KEYS) && manifest.schemaVersion === OBSERVATION_SPAWN_MANIFEST_SCHEMA_ID &&
  manifest.status === 'awaiting_outer_orchestrator' && /^[a-f0-9]{40}$/.test(manifest.codeRevision) &&
  ['runId', 'modelCallId', 'issueKey', 'sanitizedInputRef', 'promptId', 'prompt', 'outputSchemaId', 'requestedProvider', 'requestedModel', 'requestedReasoning'].every((key) => text(manifest[key])) &&
  [manifest.issueFingerprint, manifest.sanitizedInputHash, manifest.promptHash, manifest.outputSchemaHash, manifest.versionBundleId].every(hash) &&
  Number.isSafeInteger(manifest.lifecycleGeneration) && manifest.lifecycleGeneration > 0 && isAbsolute(manifest.resultPath) &&
  manifest.maxPromptTokens === 12000 && manifest.maxResponseTokens === 2000
const validToken = (token) => hasExactKeys(token, TOKEN_VALUE_KEYS) && SOURCES.includes(token.source) &&
  (milliseconds(token.value) ? token.reason === null : token.value === null && REASONS.includes(token.reason))
const validReceipt = (receipt) => hasExactKeys(receipt, RECEIPT_KEYS) && receipt.schemaVersion === OBSERVATION_DISPATCH_RECEIPT_SCHEMA_ID &&
  [receipt.manifestHash, receipt.resultHash, receipt.issueFingerprint].every(hash) &&
  ['runId', 'modelCallId', 'issueKey', 'attemptId', 'requestedProvider', 'requestedModel', 'requestedReasoning', 'observedProvider', 'observedModel', 'observedReasoning', 'terminalDisposition'].every(text) &&
  (receipt.retryOfAttemptId === null || text(receipt.retryOfAttemptId)) && Number.isSafeInteger(receipt.lifecycleGeneration) && receipt.lifecycleGeneration > 0 &&
  isAbsolute(receipt.resultPath) && OBSERVATION_TERMINAL_DISPOSITIONS.includes(receipt.terminalDisposition) &&
  ['completed', 'timeout', 'failed'].includes(receipt.attemptStatus) &&
  timestamp(receipt.startedAt) && timestamp(receipt.endedAt) && hasExactKeys(receipt.timing, TIMING_KEYS) && Object.values(receipt.timing).every(milliseconds) &&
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
  Date.parse(receipt.endedAt) >= Date.parse(receipt.startedAt)

export const buildAttemptEvidence = ({ manifest, result, receipt, rateCard } = {}) => {
  if (!validManifest(manifest)) fail('INVALID_OBSERVATION_MANIFEST')
  if (!validReceipt(receipt) || !validTiming(receipt)) fail('INVALID_ATTEMPT_EVIDENCE')
  if (receipt.observedProvider !== receipt.requestedProvider || receipt.observedModel !== receipt.requestedModel ||
    receipt.observedReasoning !== receipt.requestedReasoning) fail('OBSERVED_IDENTITY_MISMATCH')
  const validation = validateObservationBatch(result, {
    runId: manifest?.runId, modelCallId: manifest?.modelCallId, issueFingerprint: manifest?.issueFingerprint, issueKey: manifest?.issueKey,
    lifecycleGeneration: manifest?.lifecycleGeneration, sanitizedInputHash: manifest?.sanitizedInputHash, promptHash: manifest?.promptHash,
    outputSchemaHash: manifest?.outputSchemaHash, versionBundleId: manifest?.versionBundleId, resultPath: manifest?.resultPath,
    requestedProvider: manifest?.requestedProvider, requestedModel: manifest?.requestedModel, requestedReasoning: manifest?.requestedReasoning,
    observedProvider: receipt.observedProvider, observedModel: receipt.observedModel, terminalDisposition: receipt.terminalDisposition,
  })
  if (!validation.ok) fail(`INVALID_OBSERVATION_RESULT:${validation.errors.join(',')}`)
  bound(manifest, result, receipt)
  const tokens = measuredTokens(receipt.tokens)
  const cost = evaluateRateCard({ provider: receipt.observedProvider, model: receipt.observedModel,
    tokenSource: sharedTokenSource(receipt.tokens), tokens, rateCard })
  return deepFreeze({ schemaVersion: 'customer-defect-triage/attempt-evidence/v1', status: receipt.attemptStatus === 'completed' ? 'completed' : 'retryable_incomplete',
    attemptId: receipt.attemptId, retryOfAttemptId: receipt.retryOfAttemptId, manifestHash: receipt.manifestHash, resultHash: receipt.resultHash,
    requestedProvider: receipt.requestedProvider, requestedModel: receipt.requestedModel, requestedReasoning: receipt.requestedReasoning,
    observedProvider: receipt.observedProvider, observedModel: receipt.observedModel, observedReasoning: receipt.observedReasoning,
    terminalDisposition: receipt.terminalDisposition, timing: receipt.timing, tokens, tokenEvidence: receipt.tokens,
    estimatedCostUsd: cost.estimatedCostUsd, billedCostUsd: null, costReason: cost.reason, rateCardVersion: cost.rateCardVersion })
}
