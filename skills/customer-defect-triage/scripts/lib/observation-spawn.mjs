import { chmod, open } from 'node:fs/promises'
import { dirname, isAbsolute } from 'node:path'
import { canonicalJson } from './canonical-json.mjs'
import { buildObservationPrompt } from './observation-prompt.mjs'
import { OBSERVATION_RESULT_SCHEMA_ID } from './observation-schema.mjs'
import { sha256 } from './sha256.mjs'
import { MAX_PROMPT_TOKENS, MAX_RESPONSE_TOKENS } from './version-bundle.mjs'

export const OBSERVATION_SPAWN_MANIFEST_SCHEMA_ID = 'customer-defect-triage/observation-spawn-manifest/v1'

const text = (value) => typeof value === 'string' && value.length > 0
const commit = (value) => /^[a-f0-9]{40}$/.test(value ?? '')
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')

const writeExclusiveJson = async (path, value) => {
  const handle = await open(path, 'wx', 0o400)
  try {
    await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  await chmod(path, 0o400)
  const directory = await open(dirname(path), 'r')
  try { await directory.sync() } finally { await directory.close() }
}

const validateInput = (input, bundle, outputPath) => {
  const required = ['runId', 'modelCallId', 'issueFingerprint', 'issueKey', 'sanitizedInputRef', 'requestedProvider', 'requestedModel', 'requestedReasoning']
  if (!required.every((key) => text(input?.[key])) || !commit(input.codeRevision) ||
    !Number.isSafeInteger(input.lifecycleGeneration) || input.lifecycleGeneration < 1 ||
    !isAbsolute(input.resultPath) || !isAbsolute(outputPath)) {
    throw new Error('INVALID_OBSERVATION_SPAWN_INPUT')
  }
  if (!hash(bundle?.versionBundleId) || input.codeRevision !== bundle.codeRevision ||
    ['requestedProvider', 'requestedModel', 'requestedReasoning'].some((key) => input[key] !== bundle[key])) {
    throw new Error('VERSION_BUNDLE_MISMATCH')
  }
}

const immutable = (value) => Array.isArray(value) ? Object.freeze(value.map(immutable)) :
  Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, item && typeof item === 'object' ? immutable(item) : item])))

export const writeObservationSpawnManifest = async (input, versionBundle, outputPath, overrides = {}) => {
  validateInput(input, versionBundle, outputPath)
  const prompt = buildObservationPrompt(input.sanitizedInput)
  if (prompt.sanitizedInput.issueKey !== input.issueKey) throw new Error('ISSUE_KEY_MISMATCH')
  const manifest = immutable({
    schemaVersion: OBSERVATION_SPAWN_MANIFEST_SCHEMA_ID,
    status: 'awaiting_outer_orchestrator',
    codeRevision: input.codeRevision,
    runId: input.runId,
    modelCallId: input.modelCallId,
    issueFingerprint: input.issueFingerprint,
    issueKey: input.issueKey,
    lifecycleGeneration: input.lifecycleGeneration,
    sanitizedInputRef: input.sanitizedInputRef,
    sanitizedInputHash: sha256(canonicalJson(prompt.sanitizedInput)),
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
  return manifest
}
