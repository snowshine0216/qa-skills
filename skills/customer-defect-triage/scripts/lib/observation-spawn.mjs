import { chmod, lstat, open, unlink } from 'node:fs/promises'
import { dirname, isAbsolute } from 'node:path'
import { canonicalJson } from './canonical-json.mjs'
import { buildObservationPrompt, validateObservationPrompt } from './observation-prompt.mjs'
import { OBSERVATION_RESULT_SCHEMA_HASH, OBSERVATION_RESULT_SCHEMA_ID, deepFreeze, hasExactKeys } from './observation-schema.mjs'
import { sha256 } from './sha256.mjs'
import { deriveIssueFingerprint, validateSourceRevision } from './source-revision.mjs'
import { MAX_PROMPT_TOKENS, MAX_RESPONSE_TOKENS, validateVersionBundle } from './version-bundle.mjs'

export const OBSERVATION_SPAWN_MANIFEST_SCHEMA_ID = 'customer-defect-triage/observation-spawn-manifest/v1'
export const OBSERVATION_SPAWN_MANIFEST_KEYS = Object.freeze([
  'schemaVersion', 'status', 'codeRevision', 'runId', 'modelCallId', 'issueFingerprint', 'issueKey', 'sourceRevision', 'lifecycleGeneration',
  'sanitizedInputRef', 'sanitizedInputHash', 'evidenceIds', 'promptId', 'promptHash', 'prompt', 'outputSchemaId', 'outputSchemaHash',
  'requestedProvider', 'requestedModel', 'requestedReasoning', 'versionBundleId', 'resultPath', 'maxPromptTokens', 'maxResponseTokens',
])

const text = (value) => typeof value === 'string' && value.length > 0
const commit = (value) => /^[a-f0-9]{40}$/.test(value ?? '')
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')

export const validateObservationSpawnManifest = (manifest) => {
  let prompt
  let sourceRevision
  try { prompt = validateObservationPrompt({ id: manifest?.promptId, prompt: manifest?.prompt, promptHash: manifest?.promptHash }) } catch { throw new Error('INVALID_OBSERVATION_SPAWN_MANIFEST') }
  try { sourceRevision = validateSourceRevision(manifest?.sourceRevision) } catch { throw new Error('INVALID_OBSERVATION_SPAWN_MANIFEST') }
  const evidenceIds = prompt.sanitizedInput.evidence.map(({ evidenceId }) => evidenceId)
  const valid = hasExactKeys(manifest, OBSERVATION_SPAWN_MANIFEST_KEYS) && manifest.schemaVersion === OBSERVATION_SPAWN_MANIFEST_SCHEMA_ID &&
    manifest.status === 'awaiting_outer_orchestrator' && commit(manifest.codeRevision) &&
    ['runId', 'modelCallId', 'issueKey', 'sanitizedInputRef', 'promptId', 'prompt', 'outputSchemaId', 'requestedProvider', 'requestedModel', 'requestedReasoning'].every((key) => text(manifest[key])) &&
    [manifest.issueFingerprint, manifest.sanitizedInputHash, manifest.promptHash, manifest.outputSchemaHash, manifest.versionBundleId].every(hash) &&
    prompt.sanitizedInput.issueKey === manifest.issueKey &&
    manifest.sourceRevision === sourceRevision && manifest.issueFingerprint === deriveIssueFingerprint({ issueKey: manifest.issueKey, sourceRevision, sanitizedInputHash: manifest.sanitizedInputHash }) &&
    manifest.sanitizedInputHash === sha256(canonicalJson(prompt.sanitizedInput)) && Array.isArray(manifest.evidenceIds) && canonicalJson(manifest.evidenceIds) === canonicalJson(evidenceIds) &&
    manifest.outputSchemaId === OBSERVATION_RESULT_SCHEMA_ID && manifest.outputSchemaHash === OBSERVATION_RESULT_SCHEMA_HASH &&
    Number.isSafeInteger(manifest.lifecycleGeneration) && manifest.lifecycleGeneration > 0 && isAbsolute(manifest.resultPath) &&
    manifest.maxPromptTokens === MAX_PROMPT_TOKENS && manifest.maxResponseTokens === MAX_RESPONSE_TOKENS
  if (!valid) throw new Error('INVALID_OBSERVATION_SPAWN_MANIFEST')
  return deepFreeze(manifest)
}

const sameFile = (left, right) => left?.dev === right?.dev && left?.ino === right?.ino

const closeQuietly = async (handle, closeHandle) => {
  if (handle) await closeHandle(handle).catch(() => undefined)
}

const removeOwnedFile = async (path, identity, effects) => {
  const current = await effects.lstat(path).catch(() => null)
  if (sameFile(current, identity)) await effects.unlink(path)
}

export const writeExclusiveJson = async (path, value, overrides = {}) => {
  const effects = {
    openFile: open, openDirectory: (directory) => open(directory, 'r'), write: (handle, text) => handle.writeFile(text, 'utf8'),
    syncFile: (handle) => handle.sync(), syncDirectory: (handle) => handle.sync(), chmodFile: chmod,
    lstat, unlink, statHandle: (handle) => handle.stat(), closeHandle: (handle) => handle.close(), ...overrides,
  }
  let handle
  let directory
  let identity
  try {
    handle = await effects.openFile(path, 'wx', 0o400)
    identity = await effects.statHandle(handle)
    await effects.write(handle, `${JSON.stringify(value, null, 2)}\n`)
    await effects.syncFile(handle)
    await effects.closeHandle(handle)
    handle = null
    await effects.chmodFile(path, 0o400)
    directory = await effects.openDirectory(dirname(path))
    await effects.syncDirectory(directory)
    await effects.closeHandle(directory)
  } catch (error) {
    await closeQuietly(handle, effects.closeHandle)
    await closeQuietly(directory, effects.closeHandle)
    if (identity) await removeOwnedFile(path, identity, effects).catch(() => undefined)
    throw error
  }
}

const validateInput = (input, bundle, outputPath) => {
  const required = ['runId', 'modelCallId', 'issueFingerprint', 'issueKey', 'sanitizedInputRef', 'requestedProvider', 'requestedModel', 'requestedReasoning']
  if (!required.every((key) => text(input?.[key])) || !commit(input.codeRevision) ||
    !Number.isSafeInteger(input.lifecycleGeneration) || input.lifecycleGeneration < 1 ||
    !isAbsolute(input.resultPath) || !isAbsolute(outputPath)) {
    throw new Error('INVALID_OBSERVATION_SPAWN_INPUT')
  }
  validateVersionBundle(bundle)
  if (input.codeRevision !== bundle.codeRevision ||
    ['requestedProvider', 'requestedModel', 'requestedReasoning'].some((key) => input[key] !== bundle[key])) {
    throw new Error('VERSION_BUNDLE_MISMATCH')
  }
}

export const writeObservationSpawnManifest = async (input, versionBundle, outputPath, overrides = {}) => {
  validateInput(input, versionBundle, outputPath)
  const prompt = buildObservationPrompt(input.sanitizedInput)
  if (prompt.sanitizedInput.issueKey !== input.issueKey) throw new Error('ISSUE_KEY_MISMATCH')
  const sourceRevision = validateSourceRevision(input.sourceRevision)
  const sanitizedInputHash = sha256(canonicalJson(prompt.sanitizedInput))
  const issueFingerprint = deriveIssueFingerprint({ issueKey: input.issueKey, sourceRevision, sanitizedInputHash })
  if (input.issueFingerprint !== issueFingerprint) throw new Error('ISSUE_FINGERPRINT_MISMATCH')
  const manifest = deepFreeze({
    schemaVersion: OBSERVATION_SPAWN_MANIFEST_SCHEMA_ID,
    status: 'awaiting_outer_orchestrator',
    codeRevision: input.codeRevision,
    runId: input.runId,
    modelCallId: input.modelCallId,
    issueFingerprint,
    issueKey: input.issueKey,
    sourceRevision,
    lifecycleGeneration: input.lifecycleGeneration,
    sanitizedInputRef: input.sanitizedInputRef,
    sanitizedInputHash,
    evidenceIds: prompt.sanitizedInput.evidence.map(({ evidenceId }) => evidenceId),
    promptId: prompt.id,
    promptHash: prompt.promptHash,
    prompt: prompt.prompt,
    outputSchemaId: OBSERVATION_RESULT_SCHEMA_ID,
    outputSchemaHash: versionBundle.outputSchema.sha256,
    requestedProvider: input.requestedProvider,
    requestedModel: input.requestedModel,
    requestedReasoning: input.requestedReasoning,
    versionBundleId: versionBundle.versionBundleId,
    resultPath: input.resultPath,
    maxPromptTokens: MAX_PROMPT_TOKENS,
    maxResponseTokens: MAX_RESPONSE_TOKENS,
  })
  const deps = { writeExclusiveJson, ...overrides }
  await deps.writeExclusiveJson(outputPath, manifest)
  return validateObservationSpawnManifest(manifest)
}
