import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { readJsonIfPresent } from './manifestIO.mjs'

export const frozenRuntimePath = (runDir) => join(runDir, 'context', 'frozen_evidence_runtime.json')

function isRuntime(value) {
  return value && typeof value === 'object'
    && typeof value.manifestPath === 'string'
    && typeof value.manifestDigest === 'string'
    && typeof value.featureId === 'string'
    && typeof value.lane === 'string'
    && Number.isSafeInteger(value.trial)
    && typeof value.asOf === 'string'
    && value.families && typeof value.families === 'object'
}

const sameJson = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const integrityError = (message) => new Error(`FROZEN_EVIDENCE_BINDING_INTEGRITY: ${message}`)
const DIGEST_PATTERN = /^[0-9a-f]{64}$/

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value)
}

export function buildFrozenRuntimeProjection(manifest, snapshot) {
  return {
    manifestPath: snapshot.manifestPath,
    manifestDigest: snapshot.manifestDigest,
    featureId: manifest.feature_id,
    lane: manifest.lane,
    trial: manifest.trial,
    asOf: manifest.as_of,
    families: manifest.families,
  }
}

export const frozenRuntimeDigest = (runtime) => createHash('sha256').update(canonicalJson(runtime)).digest('hex')

function isBinding(value) {
  return value && typeof value === 'object'
    && typeof value.manifest_path === 'string'
    && typeof value.manifest_digest === 'string'
    && DIGEST_PATTERN.test(value.runtime_digest ?? '')
    && typeof value.lane === 'string'
    && Number.isSafeInteger(value.trial)
}

async function readPersistedBinding(runDir) {
  let task
  let run
  try {
    [task, run] = await Promise.all([
      readJsonIfPresent(join(runDir, 'task.json')),
      readJsonIfPresent(join(runDir, 'run.json')),
    ])
  } catch {
    throw integrityError('persisted task/run provenance is malformed')
  }
  const taskBinding = task?.frozen_evidence
  const runBinding = run?.frozen_evidence
  if (!taskBinding && !runBinding) return null
  if (!isBinding(taskBinding) || !isBinding(runBinding) || !sameJson(taskBinding, runBinding)) {
    throw integrityError('persisted task/run frozen provenance disagrees')
  }
  return { binding: taskBinding, featureId: task?.feature_id }
}

function assertRuntimeMatchesBinding(runtime, persisted) {
  const { binding, featureId } = persisted
  const matches = runtime.manifestPath === binding.manifest_path
    && runtime.manifestDigest === binding.manifest_digest
    && runtime.lane === binding.lane
    && runtime.trial === binding.trial
    && (!featureId || runtime.featureId === featureId)
  if (!matches) throw integrityError('runtime provenance disagrees with persisted task/run provenance')
  if (frozenRuntimeDigest(runtime) !== binding.runtime_digest) {
    throw integrityError('runtime projection digest disagrees with persisted task/run provenance')
  }
}

export async function readFrozenRuntime({ runDir, verifyBinding = true } = {}) {
  const persisted = verifyBinding ? await readPersistedBinding(runDir) : null
  let runtime
  try {
    runtime = await readJsonIfPresent(frozenRuntimePath(runDir))
  } catch {
    throw integrityError(`runtime marker is malformed: ${frozenRuntimePath(runDir)}`)
  }
  if (runtime === null) {
    if (persisted) throw integrityError(`runtime marker is missing: ${frozenRuntimePath(runDir)}`)
    return null
  }
  if (!isRuntime(runtime)) throw integrityError(`runtime marker is malformed: ${frozenRuntimePath(runDir)}`)
  if (verifyBinding && !persisted) throw integrityError('runtime marker exists without persisted task/run provenance')
  if (persisted) assertRuntimeMatchesBinding(runtime, persisted)
  return runtime
}
