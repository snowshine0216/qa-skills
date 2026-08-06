import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import {
  definitionDigest,
  normalizeEvaluationCaseDefinition,
  RETRIEVAL_SUITES,
} from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { EvaluationError } from './evaluationErrors.mjs'

const RUN_ID = /^eval-(?:phase0|phase45)-[A-Za-z0-9._-]+$/
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const DIGEST = /^sha256:[a-f0-9]{64}$/
const inputError = (message, details = {}) => new EvaluationError(
  'EVALUATION_PERSISTENCE_FAILED', message, { details },
)
const confinedRun = (root, runId) => {
  if (!RUN_ID.test(runId)) throw inputError('Evaluation replay run ID is invalid', { run_id: runId })
  const path = resolve(root, runId)
  const offset = relative(resolve(root), path)
  if (!offset || offset.startsWith('..') || isAbsolute(offset)) throw inputError('Evaluation replay path escapes its root')
  return path
}
const syncDirectory = async path => {
  const handle = await open(path, 'r')
  try { await handle.sync() } finally { await handle.close() }
}
const writeDurable = async (path, text) => {
  const handle = await open(path, 'wx', 0o600)
  try { await handle.writeFile(text, 'utf8'); await handle.sync() } finally { await handle.close() }
}
const serialized = value => `${JSON.stringify(value, null, 2)}\n`
const exactKeys = (value, expected) => value && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).toSorted()) === JSON.stringify([...expected].toSorted())
export const suiteDefinitionBinding = (suite, digest) => `sha256:${createHash('sha256')
  .update(`${suite}\u0000${digest}`, 'utf8').digest('hex')}`

const manifestKeys = manifest => [
  'schema_version', 'suite', 'definition_origin', 'case_id', 'definition_digest',
  'suite_definition_binding', 'source_snapshot_id', 'knowledge_snapshot_id', 'runner_version',
  'request_id',
  ...(manifest?.definition_origin === 'draft' ? ['draft_id'] : []),
  ...(manifest?.base_case_id === undefined && manifest?.base_case_digest === undefined
    ? [] : ['base_case_id', 'base_case_digest']),
  ...(manifest?.retry_of === undefined ? [] : ['retry_of']),
]
const validManifest = manifest => exactKeys(manifest, manifestKeys(manifest))
  && manifest.schema_version === 1 && RETRIEVAL_SUITES.includes(manifest.suite)
  && ['governed', 'draft'].includes(manifest.definition_origin)
  && typeof manifest.case_id === 'string' && manifest.case_id.length > 0
  && (manifest.definition_origin === 'draft'
    ? typeof manifest.draft_id === 'string' && manifest.draft_id.length > 0
    : manifest.draft_id === undefined)
  && DIGEST.test(manifest.definition_digest ?? '')
  && DIGEST.test(manifest.suite_definition_binding ?? '')
  && typeof manifest.source_snapshot_id === 'string' && manifest.source_snapshot_id.length > 0
  && typeof manifest.knowledge_snapshot_id === 'string' && manifest.knowledge_snapshot_id.length > 0
  && typeof manifest.runner_version === 'string' && manifest.runner_version.length > 0
  && REQUEST_ID.test(manifest.request_id ?? '')
  && (manifest.base_case_id === undefined
    || (typeof manifest.base_case_id === 'string' && manifest.base_case_id.length > 0
      && DIGEST.test(manifest.base_case_digest ?? '')))
  && (manifest.retry_of === undefined || RUN_ID.test(manifest.retry_of))

export const validateReplayInputArtifacts = ({ runRoot, manifest, rawDefinition, definitionText }) => {
  if (!validManifest(manifest)) throw inputError('Evaluation replay manifest schema is invalid')
  if (manifest.suite_definition_binding !== suiteDefinitionBinding(manifest.suite, manifest.definition_digest)) {
    throw inputError('Evaluation replay manifest suite/definition digest binding does not match immutable input')
  }
  let definition
  try { definition = normalizeEvaluationCaseDefinition(manifest.suite, rawDefinition) } catch (error) {
    throw inputError('Evaluation replay definition is invalid', { reason: error.message })
  }
  const actualDigest = definitionDigest(definition)
  if (manifest.definition_digest !== actualDigest) {
    throw inputError('Evaluation replay manifest definition digest does not match immutable input', {
      expected_digest: manifest.definition_digest, actual_digest: actualDigest,
    })
  }
  return Object.freeze({ runRoot, definition, definitionText, manifest: Object.freeze(manifest) })
}

export const persistReplayInput = async ({ evaluationRoot, runId, definitionText, manifest }) => {
  await mkdir(evaluationRoot, { recursive: true })
  const runRoot = confinedRun(evaluationRoot, runId)
  const stagingRoot = join(evaluationRoot, `.${runId}.${randomUUID()}.tmp`)
  const inputRoot = join(stagingRoot, 'input')
  try {
    await mkdir(inputRoot, { recursive: true })
    await Promise.all([
      writeDurable(join(inputRoot, 'definition.json'), definitionText),
      writeDurable(join(inputRoot, 'manifest.json'), serialized(manifest)),
    ])
    await syncDirectory(inputRoot)
    await syncDirectory(stagingRoot)
    await rename(stagingRoot, runRoot)
    await syncDirectory(evaluationRoot)
  } catch (error) {
    await rm(stagingRoot, { recursive: true, force: true })
    throw error instanceof EvaluationError ? error : inputError('Unable to persist immutable evaluation replay input', {
      reason: error instanceof Error ? error.message : String(error),
    })
  }
  return runRoot
}

const parseJson = async (path, label) => {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch (error) {
    throw inputError(`Evaluation replay ${label} is unreadable`, { reason: error.message })
  }
}

export const readReplayInput = async ({ evaluationRoot, runId }) => {
  const runRoot = confinedRun(evaluationRoot, runId)
  const definitionPath = join(runRoot, 'input', 'definition.json')
  const manifest = await parseJson(join(runRoot, 'input', 'manifest.json'), 'manifest')
  const rawDefinition = await parseJson(definitionPath, 'definition')
  return validateReplayInputArtifacts({
    runRoot, manifest, rawDefinition, definitionText: await readFile(definitionPath, 'utf8'),
  })
}
