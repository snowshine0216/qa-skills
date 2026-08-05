import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, readdir, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { EvaluationError } from './evaluationErrors.mjs'

const RUN_ID = /^eval-(?:phase0|phase45)-[A-Za-z0-9._-]+$/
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

export const createReplayPersistence = async stateRoot => {
  const root = join(stateRoot, 'evaluation-replays')
  const jobsRoot = join(root, 'jobs')
  const requestsRoot = join(root, 'requests')
  await Promise.all([mkdir(jobsRoot, { recursive: true }), mkdir(requestsRoot, { recursive: true })])
  const saveJob = job => atomicJson(jobsRoot, `${job.run_id}.json`, job)
  const getJob = async runId => {
    if (!RUN_ID.test(runId)) throw unknown(runId)
    try { return await readJson(join(jobsRoot, `${runId}.json`)) } catch (error) {
      if (error.code === 'ENOENT') throw unknown(runId)
      throw error
    }
  }
  const listJobs = async () => {
    const names = (await readdir(jobsRoot)).filter(name => name.endsWith('.json')).toSorted()
    const rows = await Promise.all(names.map(name => readJson(join(jobsRoot, name))))
    return rows.toSorted((left, right) => `${right.created_at}\u0000${right.run_id}`.localeCompare(`${left.created_at}\u0000${left.run_id}`))
  }
  const getRequest = async id => {
    try { return await readJson(join(requestsRoot, `${id}.json`)) } catch (error) {
      if (error.code === 'ENOENT') return null
      throw error
    }
  }
  const saveRequest = record => atomicJson(requestsRoot, `${record.request_id}.json`, record)
  return Object.freeze({ root, jobsRoot, requestsRoot, saveJob, getJob, listJobs, getRequest, saveRequest })
}
