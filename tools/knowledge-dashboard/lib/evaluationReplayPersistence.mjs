import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, readFile, readdir, rename } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { EvaluationError } from './evaluationErrors.mjs'
import { requestEffect, sameRequestEffect } from './evaluationReplayModel.mjs'

const RUN_ID = /^eval-(?:phase0|phase45)-[A-Za-z0-9._-]+$/
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const DIGEST = /^sha256:[a-f0-9]{64}$/
const SUITES = new Set(['phase0', 'phase45'])
const STATUSES = new Set(['queued', 'running', 'completed', 'failed', 'interrupted'])
const JOB_KEYS = new Set([
  'schema_version', 'run_id', 'request_id', 'definition_origin', 'case_id', 'draft_id', 'suite',
  'definition_digest', 'base_case_id', 'base_case_digest', 'status', 'retryable', 'percent',
  'progress', 'output_path', 'retry_of', 'created_at', 'updated_at', 'ended_at', 'error',
  'phase', 'completed', 'total', 'result_digest', 'passed', 'case_count', 'mutation_count',
  'network_attempts', 'interruption',
  'activity_pending',
])
const persistenceFailed = reason => new EvaluationError(
  'EVALUATION_PERSISTENCE_FAILED', 'Persisted evaluation replay state is invalid', { details: { reason } },
)
const exactKeys = (value, expected) => value && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).toSorted()) === JSON.stringify([...expected].toSorted())
const nonEmpty = value => typeof value === 'string' && value.length > 0
const syncDirectory = async root => {
  const handle = await open(root, 'r')
  try { await handle.sync() } finally { await handle.close() }
}
const atomicJson = async (root, name, value) => {
  const path = join(root, name)
  const temporary = join(root, `.${name}.${randomUUID()}.tmp`)
  const handle = await open(temporary, 'wx', 0o600)
  try { await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`); await handle.sync() } finally { await handle.close() }
  await rename(temporary, path)
  await syncDirectory(root)
  return value
}
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const unknown = id => new EvaluationError('EVALUATION_CASE_NOT_FOUND', `Unknown evaluation replay "${id}"`, {
  statusCode: 404, details: { run_id: id },
})
const validEffect = effect => {
  if (effect?.kind === 'retry') return exactKeys(effect, ['kind', 'retry_of']) && RUN_ID.test(effect.retry_of)
  if (effect?.kind !== 'replay') return false
  if (effect.definition_origin === 'governed') {
    return exactKeys(effect, ['kind', 'definition_origin', 'case_id']) && nonEmpty(effect.case_id)
  }
  return effect.definition_origin === 'draft'
    && exactKeys(effect, ['kind', 'definition_origin', 'draft_id']) && nonEmpty(effect.draft_id)
}
const validOrigin = job => job.definition_origin === 'governed'
  ? nonEmpty(job.case_id) && job.draft_id === undefined
  : job.definition_origin === 'draft' && nonEmpty(job.case_id) && nonEmpty(job.draft_id)
const validBaseBinding = job => (job.base_case_id === undefined && job.base_case_digest === undefined)
  || (nonEmpty(job.base_case_id) && DIGEST.test(job.base_case_digest))
const validCommonJob = job => job.schema_version === 2
  && Object.keys(job).every(key => JOB_KEYS.has(key))
  && REQUEST_ID.test(job.request_id) && validOrigin(job)
  && validBaseBinding(job)
  && SUITES.has(job.suite) && job.run_id.startsWith(`eval-${job.suite}-`)
  && DIGEST.test(job.definition_digest) && STATUSES.has(job.status)
  && typeof job.retryable === 'boolean' && Number.isFinite(job.percent) && job.percent >= 0 && job.percent <= 100
  && Array.isArray(job.progress) && nonEmpty(job.output_path) && basename(job.output_path) === job.run_id
  && (job.retry_of === null || RUN_ID.test(job.retry_of))
  && nonEmpty(job.created_at) && nonEmpty(job.updated_at)
  && (job.ended_at === null || nonEmpty(job.ended_at))
  && (job.error === null || nonEmpty(job.error))
  && (job.activity_pending === undefined || typeof job.activity_pending === 'boolean')
const nonNegativeInteger = value => Number.isInteger(value) && value >= 0
const validTerminalJob = job => {
  if (job.status === 'completed') return job.retryable === false && job.percent === 100
    && typeof job.passed === 'boolean' && DIGEST.test(job.result_digest)
    && job.case_count === 1 && nonNegativeInteger(job.mutation_count) && nonNegativeInteger(job.network_attempts)
    && nonEmpty(job.ended_at) && job.error === null
  if (['failed', 'interrupted'].includes(job.status)) {
    return job.retryable === true && nonEmpty(job.ended_at) && nonEmpty(job.error)
  }
  return job.retryable === false && job.ended_at === null && job.error === null
}
export const validateReplayRequestRecord = (record, expectedId) => {
  if (!exactKeys(record, ['schema_version', 'request_id', 'effect', 'run_id'])
    || record.schema_version !== 1 || !REQUEST_ID.test(record.request_id)
    || !validEffect(record.effect) || !RUN_ID.test(record.run_id)) {
    throw persistenceFailed('Persisted replay request schema is invalid')
  }
  if (record.request_id !== expectedId) {
    throw persistenceFailed('Persisted replay request filename does not match its embedded request ID')
  }
  return record
}
export const validateReplayJobRecord = (record, expectedRunId) => {
  if (!record || typeof record !== 'object' || Array.isArray(record) || !RUN_ID.test(record.run_id)
    || !validCommonJob(record) || !validTerminalJob(record)) {
    throw persistenceFailed('Persisted replay job schema is invalid')
  }
  if (record.run_id !== expectedRunId) {
    throw persistenceFailed('Persisted replay job filename does not match its embedded run ID')
  }
  return record
}

const normalizedDigest = value => `sha256:${String(value).trim().replace(/^sha256:/, '')}`
export const replayJobMatchesInput = (job, input) => {
  const manifest = input.manifest
  return job.output_path === input.runRoot
    && job.request_id === manifest.request_id && job.suite === manifest.suite
    && job.definition_origin === manifest.definition_origin && job.case_id === manifest.case_id
    && job.draft_id === manifest.draft_id && job.definition_digest === manifest.definition_digest
    && job.base_case_id === manifest.base_case_id && job.base_case_digest === manifest.base_case_digest
    && job.retry_of === (manifest.retry_of ?? null)
}
const summaryMatchesCases = (summary, cases) => {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) return false
  const passed = cases.filter(value => value?.passed === true).length
  const failed = cases.filter(value => value?.passed === false).length
  if (passed + failed !== cases.length || summary.failed !== failed) return false
  return (summary.total === undefined || summary.total === cases.length)
    && (summary.passed === undefined || summary.passed === passed)
}
const resultCountsMatch = (job, result) => Array.isArray(result.suites)
  && result.suites.every(suite => Array.isArray(suite?.cases)
    && summaryMatchesCases(suite.summary, suite.cases))
  && result.suites.length === 1 && result.suites[0].suite === job.suite
  && result.suites[0].cases.length === 1 && result.suites[0].cases[0]?.case_id === job.case_id
  && result.suites[0].cases[0]?.passed === result.passed
  && Array.isArray(result.mutations) && Array.isArray(result.network_attempts)
  && job.case_count === result.suites.reduce((count, suite) => count + suite.cases.length, 0)
  && job.mutation_count === result.mutations.length
  && job.network_attempts === result.network_attempts.length
const resultKeys = (job, result) => [
  'schema_version', 'suite', 'offline', 'definition_digest', 'suites', 'mutations',
  'network_attempts', 'passed', 'definition_origin', 'request_id',
  ...(job.definition_origin === 'draft' ? ['draft_id'] : []),
  ...(result?.base_case_digest === undefined ? [] : ['base_case_digest']),
  ...(job.retry_of === null ? [] : ['retry_of']),
]
export const assertReplayRequestJobBinding = (request, job) => {
  if (request.request_id !== job.request_id || request.run_id !== job.run_id
    || !sameRequestEffect(request.effect, requestEffect(job))) {
    throw persistenceFailed('Persisted replay request does not bind to its durable job')
  }
}
export const validateCompletedReplayArtifacts = (job, resultBytes, resultDigestText) => {
  const result = JSON.parse(resultBytes.toString('utf8'))
  const recordedDigest = normalizedDigest(resultDigestText)
  const actualDigest = `sha256:${createHash('sha256').update(resultBytes).digest('hex')}`
  if (!exactKeys(result, resultKeys(job, result)) || result.schema_version !== 1 || result.offline !== true
    || recordedDigest !== actualDigest || job.result_digest !== actualDigest
    || result.request_id !== job.request_id || result.suite !== job.suite
    || result.definition_origin !== job.definition_origin || result.definition_digest !== job.definition_digest
    || result.draft_id !== job.draft_id || result.retry_of !== (job.retry_of ?? undefined)
    || (result.base_case_digest !== undefined && result.base_case_digest !== job.base_case_digest)
    || result.passed !== job.passed || !resultCountsMatch(job, result)) {
    throw persistenceFailed('Persisted completed replay result artifacts do not match the durable job')
  }
  return Object.freeze(result)
}
export const validateReplayJobEvidence = async (job, readInput) => {
  const input = await readInput(job.run_id)
  if (!replayJobMatchesInput(job, input)) {
    throw persistenceFailed('Persisted replay job does not match its immutable input manifest')
  }
  if (job.status === 'completed') {
    validateCompletedReplayArtifacts(
      job,
      await readFile(join(input.runRoot, 'result.json')),
      await readFile(join(input.runRoot, 'result-digest.txt'), 'utf8'),
    )
  }
  return job
}

export const createReplayPersistence = async (stateRoot, { readInput }) => {
  const root = join(stateRoot, 'evaluation-replays')
  const jobsRoot = join(root, 'jobs')
  const requestsRoot = join(root, 'requests')
  await Promise.all([mkdir(jobsRoot, { recursive: true }), mkdir(requestsRoot, { recursive: true })])
  const validateJob = async (job, expectedRunId) => {
    const valid = validateReplayJobRecord(job, expectedRunId)
    try { return await validateReplayJobEvidence(valid, readInput) } catch (error) {
      throw error instanceof EvaluationError ? error : persistenceFailed(error.message)
    }
  }
  const saveJob = async job => {
    const valid = await validateJob(job, job?.run_id)
    return atomicJson(jobsRoot, `${valid.run_id}.json`, valid)
  }
  const getJob = async runId => {
    if (!RUN_ID.test(runId)) throw unknown(runId)
    try { return await validateJob(await readJson(join(jobsRoot, `${runId}.json`)), runId) } catch (error) {
      if (error.code === 'ENOENT') throw unknown(runId)
      throw error instanceof EvaluationError ? error : persistenceFailed(error.message)
    }
  }
  const listJobs = async () => {
    const names = (await readdir(jobsRoot)).filter(name => name.endsWith('.json')).toSorted()
    const rows = await Promise.all(names.map(async name => {
      const runId = name.slice(0, -'.json'.length)
      try { return await validateJob(await readJson(join(jobsRoot, name)), runId) } catch (error) {
        throw error instanceof EvaluationError ? error : persistenceFailed(error.message)
      }
    }))
    return rows.toSorted((left, right) => `${right.created_at}\u0000${right.run_id}`.localeCompare(`${left.created_at}\u0000${left.run_id}`))
  }
  const getRequest = async id => {
    try { return validateReplayRequestRecord(await readJson(join(requestsRoot, `${id}.json`)), id) } catch (error) {
      if (error.code === 'ENOENT') return null
      throw error instanceof EvaluationError ? error : persistenceFailed(error.message)
    }
  }
  const saveRequest = record => {
    const valid = validateReplayRequestRecord(record, record?.request_id)
    return atomicJson(requestsRoot, `${valid.request_id}.json`, valid)
  }
  return Object.freeze({ root, jobsRoot, requestsRoot, saveJob, getJob, listJobs, getRequest, saveRequest })
}
