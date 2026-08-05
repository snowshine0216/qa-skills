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
export const suiteDefinitionBinding = (suite, digest) => `sha256:${createHash('sha256')
  .update(`${suite}\u0000${digest}`, 'utf8').digest('hex')}`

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
  if (!RETRIEVAL_SUITES.includes(manifest.suite)) throw inputError('Evaluation replay manifest suite is unsupported')
  if (manifest.suite_definition_binding !== suiteDefinitionBinding(manifest.suite, manifest.definition_digest)) {
    throw inputError('Evaluation replay manifest suite/definition digest binding does not match immutable input')
  }
  const rawDefinition = await parseJson(definitionPath, 'definition')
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
  return Object.freeze({
    runRoot, definition, definitionText: await readFile(definitionPath, 'utf8'),
    manifest: Object.freeze(manifest),
  })
}
