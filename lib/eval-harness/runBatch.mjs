import { stat } from 'node:fs/promises'
import { cpus } from 'node:os'
import { allocIsolatedRunDir, cleanupRunDir, sanitizeEnv } from './isolation.mjs'
import { runCase } from './runCase.mjs'
import { aggregateBatchMetrics } from './metrics.mjs'

function defaultConcurrency() {
  return Math.max(1, cpus().length - 1)
}

async function resolveFixtureDir(fixture) {
  if (!fixture) return undefined
  try { return (await stat(fixture)).isDirectory() ? fixture : undefined }
  catch { return undefined }
}

function makeSemaphore(n) {
  let count = 0
  const queue = []
  return {
    acquire() {
      if (count < n) { count++; return Promise.resolve() }
      return new Promise((resolve) => queue.push(resolve))
    },
    release() {
      if (queue.length > 0) { queue.shift()() }
      else count--
    },
  }
}

export async function runBatch(adapter, caseDefs, {
  concurrency = defaultConcurrency(),
  runRoot,
  runId = `run-${Date.now()}`,
  judgeMode = 'stub',
  env = {},
  cleanup = false,
} = {}) {
  if (!runRoot) throw new Error('runBatch: runRoot is required — pass a writable directory path')
  const startedAt = new Date().toISOString()
  const sem = makeSemaphore(concurrency)

  const tasks = caseDefs.map((caseDef) => async () => {
    await sem.acquire()
    let runDir
    try {
      const fixtureDir = await resolveFixtureDir(caseDef.fixture)
      runDir = await allocIsolatedRunDir({
        root: runRoot,
        adapter: adapter.name,
        runId,
        caseId: caseDef.id,
        fixtureDir,
      })
      try {
        const report = await runCase(adapter, caseDef, { runDir, fixtureDir, judgeMode, env: sanitizeEnv(env) })
        return { report, runDir }
      } catch (err) {
        await cleanupRunDir(runDir)
        throw err
      }
    } finally {
      sem.release()
    }
  })

  const rawSettled = await Promise.allSettled(tasks.map((t) => t()))
  const endedAt = new Date().toISOString()

  if (cleanup) {
    await Promise.all(
      rawSettled
        .filter((s) => s.status === 'fulfilled')
        .map((s) => cleanupRunDir(s.value.runDir)),
    )
  }

  const failures = rawSettled.filter((s) => s.status === 'rejected').map((s) => s.reason)
  if (failures.length === 1) throw failures[0]
  if (failures.length > 1) throw new AggregateError(failures, `${failures.length} case(s) failed with infrastructure errors`)

  const cases = rawSettled.map((s, i) => {
    const report = s.value.report
    const { suite } = caseDefs[i]
    return suite !== undefined ? { ...report, suite } : report
  })
  const aggregate = aggregateBatchMetrics(cases)

  return { adapter: adapter.name, runId, startedAt, endedAt, cases, aggregate }
}
