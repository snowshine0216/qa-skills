import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { closeSync, constants, fstatSync, openSync, readFileSync, readSync, realpathSync,
  statSync } from 'node:fs'
import { isAbsolute, join, normalize, relative, resolve, sep } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { assessRawCapabilityAuthority, validateRawCoverage } from './rawCapabilityAuthority.mjs'

const sourcePath = (runDir) => join(runDir, 'context', 'qa_plan_input.md')
const preparationPath = (runDir) => join(runDir, 'context', 'execution_policy_preparation.json')
const MODES = new Set(['off', 'observe', 'enforce'])
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const MAX_EVIDENCE_BYTES = 8 * 1024 * 1024
const evidenceError = (detail) => Object.assign(
  new Error(`POLICY_BINDING_EVIDENCE_INVALID: ${detail}`),
  { code: 'POLICY_BINDING_EVIDENCE_INVALID' },
)
const inside = (root, path) => {
  const offset = relative(root, path)
  return offset === '' || (offset !== '..' && !offset.startsWith(`..${sep}`) && !isAbsolute(offset))
}
const sameFile = (left, right) => left.dev === right.dev && left.ino === right.ino
  && left.size === right.size && left.mtimeMs === right.mtimeMs && left.ctimeMs === right.ctimeMs

function evidenceCandidate(runDir, refPath) {
  if (typeof refPath !== 'string' || !refPath || isAbsolute(refPath)
      || normalize(refPath) !== refPath || refPath === '..' || refPath.startsWith(`..${sep}`)) {
    throw evidenceError(`noncanonical path ${String(refPath)}`)
  }
  const runRoot = realpathSync(runDir)
  const lexicalRoot = resolve(runDir, 'context', 'policy-evidence')
  const physicalRoot = realpathSync(lexicalRoot)
  if (!inside(runRoot, physicalRoot) || relative(runRoot, physicalRoot) !== join('context', 'policy-evidence')) {
    throw evidenceError('policy-evidence root is not a confined regular directory')
  }
  const candidate = resolve(lexicalRoot, refPath)
  if (!inside(lexicalRoot, candidate)) throw evidenceError(`outside evidence path ${refPath}`)
  const physical = realpathSync(candidate)
  if (!inside(physicalRoot, physical) || relative(physicalRoot, physical) !== refPath) {
    throw evidenceError(`evidence identity changed for ${refPath}`)
  }
  return { candidate, physical }
}

export function readPolicyEvidenceDigest(runDir, reference, { onBytesRead } = {}) {
  let fd
  try {
    const { candidate, physical } = evidenceCandidate(runDir, reference.path)
    fd = openSync(candidate, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const before = fstatSync(fd)
    const namedBefore = statSync(physical)
    if (!before.isFile() || !namedBefore.isFile()) throw evidenceError(`${reference.path} is not regular`)
    if (!sameFile(before, namedBefore)) throw evidenceError(`evidence identity changed for ${reference.path}`)
    if (before.size > MAX_EVIDENCE_BYTES) throw evidenceError(`${reference.path} exceeds 8 MiB`)
    const buffer = Buffer.allocUnsafe(MAX_EVIDENCE_BYTES + 1)
    let total = 0
    while (total < buffer.length) {
      const count = readSync(fd, buffer, { offset: total, length: buffer.length - total, position: total })
      if (count === 0) break
      total += count
    }
    onBytesRead?.(candidate)
    const after = fstatSync(fd)
    const namedAfter = statSync(physical)
    if (total > MAX_EVIDENCE_BYTES || after.size > MAX_EVIDENCE_BYTES) {
      throw evidenceError(`${reference.path} exceeds 8 MiB`)
    }
    if (!sameFile(before, after) || !sameFile(after, namedAfter)) {
      throw evidenceError(`evidence changed while reading ${reference.path}`)
    }
    return sha256(buffer.subarray(0, total))
  } catch (error) {
    if (error.code === 'POLICY_BINDING_EVIDENCE_INVALID') throw error
    throw evidenceError(`${reference.path}: ${error.message}`)
  } finally {
    if (typeof fd === 'number') try { closeSync(fd) } catch { /* descriptor already closed */ }
  }
}

export function validateRawPolicyAuthoritySync(runDir,
  { manifest, policy, bindings, task, currentRunId } = {}) {
  const preparation = readPreparationSync(runDir)
  if (preparation.error) throw evidenceError(preparation.error.detail)
  const result = validateRawCoverage({ preparation: preparation.value,
    source: readRawCapabilitySourceSync(runDir), manifest, policy, bindings, task, currentRunId })
  for (const reference of result.evidence_refs) {
    if (readPolicyEvidenceDigest(runDir, reference) !== reference.sha256) {
      throw evidenceError(`digest mismatch for ${reference.path}`)
    }
  }
  return result.required
}
const sourceFailure = (error) => ({ state: error?.code === 'ENOENT' ? 'missing' : 'unreadable',
  digest: null, scenarios: [], raw_capabilities: [], error: error?.message ?? String(error) })

function rawCapabilityRows(parsed) {
  return (parsed.scenarios ?? []).flatMap((scenario) => (scenario.requires_capabilities ?? [])
    .map((requirement) => ({ source_scenario_id: scenario.id, token: requirement.token,
      op: requirement.op, ...(requirement.value === undefined ? {} : { value: requirement.value }) })))
}

export function parseRawCapabilitySource(bytes) {
  const parsed = parseQaPlan(Buffer.from(bytes).toString('utf8'))
  return { state: 'available', digest: sha256(bytes), scenarios: parsed.scenarios ?? [],
    raw_capabilities: rawCapabilityRows(parsed), error: null }
}

export async function readRawCapabilitySource(runDir) {
  try {
    const path = sourcePath(runDir)
    const info = await stat(path)
    if (!info.isFile()) return sourceFailure(new Error('source plan is not a regular file'))
    return parseRawCapabilitySource(await readFile(path))
  } catch (error) {
    return sourceFailure(error)
  }
}

export function readRawCapabilitySourceSync(runDir) {
  try {
    const path = sourcePath(runDir)
    if (!statSync(path).isFile()) return sourceFailure(new Error('source plan is not a regular file'))
    return parseRawCapabilitySource(readFileSync(path))
  } catch (error) {
    return sourceFailure(error)
  }
}

const policyError = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })

export async function assertExecutionPolicyPreparationIdentity(runDir, mode, runId) {
  const existing = await readJson(preparationPath(runDir), null)
  if (!existing) return null
  if (existing.mode !== mode || (existing.run_id && existing.run_id !== runId)) {
    throw policyError('POLICY_PREPARATION_IMMUTABLE', 'run_id and mode cannot change after preparation')
  }
  return existing
}

export async function prepareExecutionPolicy(runDir, mode, authority = {}) {
  if (!MODES.has(mode)) throw policyError('POLICY_INPUT_INVALID', `unsupported mode ${mode}`)
  const existing = await assertExecutionPolicyPreparationIdentity(runDir, mode, authority.runId)
  if (existing) {
    if (authority.sourcePlanSha256 && existing.source_plan_sha256
        && existing.source_plan_sha256 !== authority.sourcePlanSha256) {
      throw policyError('POLICY_PREPARATION_IMMUTABLE', 'source plan digest cannot change after preparation')
    }
    return existing
  }
  const preparation = authority.runId && authority.sourcePlanSha256
    ? { schema_version: 'qbt-execution-policy-preparation/v2', run_id: authority.runId,
      mode, status: 'preparing', source_plan_sha256: authority.sourcePlanSha256 }
    : { schema_version: 'qbt-execution-policy-preparation/v1', mode, status: 'preparing' }
  await writeJsonAtomic(preparationPath(runDir), preparation)
  return preparation
}

function readPreparationSync(runDir) {
  try {
    return { value: JSON.parse(readFileSync(preparationPath(runDir), 'utf8')), error: null }
  } catch (error) {
    if (error.code === 'ENOENT') return { value: null, error: null }
    return { value: null, error: { source: 'context/execution_policy_preparation.json',
      kind: error instanceof SyntaxError ? 'corrupt' : 'unreadable', detail: error.message } }
  }
}

export function readRawCapabilityAdmissionSync(runDir, { manifest, committed } = {}) {
  const preparation = readPreparationSync(runDir)
  if (preparation.error) return { admission: null, mode: 'unavailable', state: 'unavailable', error: preparation.error }
  let adoptedCoverageValid = false
  try {
    adoptedCoverageValid = committed?.pointer?.publication_source === 'operator'
      && validateRawPolicyAuthoritySync(runDir, { manifest, policy: committed.policy,
        bindings: committed.bindings, task: JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')) })
  } catch { adoptedCoverageValid = false }
  const admission = assessRawCapabilityAuthority({ preparation: preparation.value,
    source: readRawCapabilitySourceSync(runDir), manifest, committed, adoptedCoverageValid })
  return { admission, mode: preparation.value?.mode ?? null, state: preparation.value?.status ?? null, error: null }
}
