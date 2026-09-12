import { afterEach, describe, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { runRefresh } from '../../lib/refresh/coordinator.mjs'
import { readCurrent } from '../../lib/refresh/pointer.mjs'
import { FIXTURE_PATH, baseRefresh, tempRoot, withoutKey } from '../refresh/harness.mjs'
import { loadFixtureAdapter } from '../../lib/source/fixture.mjs'

const opened = []
const dirs = []
const DROPPED = 'BCIN-S001'

const listen = async (outputRoot) => {
  const server = createTrendsServer(createTrendsHttpOptions({ outputRoot }))
  opened.push(server)
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}

const json = async (base, path) => {
  const response = await fetch(`${base}${path}`)
  const text = await response.text()
  return { response, text, body: text ? JSON.parse(text) : null }
}

const leadTimesOf = (releases) => [
  ...(releases?.calendar?.buckets ?? []),
  ...(releases?.standing?.buckets ?? []),
].map((bucket) => bucket.leadTime)

afterEach(async () => {
  await Promise.all(opened.splice(0).map((server) => new Promise((resolveClose) => server.close(resolveClose))))
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('snapshot-aware HTTP reads', () => {
  it('serves published reads without invoking injected remote acquisition adapters', async () => {
    const outputRoot = tempRoot(dirs)
    await runRefresh(baseRefresh(outputRoot))
    let calls = 0
    const remote = new Proxy({}, { get() { calls += 1; throw new Error('remote acquisition forbidden') } })
    const server = createTrendsServer(createTrendsHttpOptions({ outputRoot, runtime: { jiraAdapter: remote } }))
    opened.push(server)
    await new Promise((resolveListen, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolveListen) })
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/manager`)
    expect(response.status).toBe(200)
    expect(calls).toBe(0)
  })

  it('GET /api/manager pins CURRENT and leadTime measured counts after refresh', async () => {
    const outputRoot = tempRoot(dirs)
    const published = await runRefresh(baseRefresh(outputRoot))
    const current = await readCurrent(outputRoot)
    expect(current.snapshotId).toBe(published.snapshotId)
    const { base } = await listen(outputRoot)
    const { response, body } = await json(base, '/api/manager')
    expect(response.status).toBe(200)
    expect(body.snapshotId).toBe(current.snapshotId)
    expect(body.reviewRevision).toBe(current.reviewRevision)
    const leadTimes = leadTimesOf(body.releases)
    expect(leadTimes.length).toBeGreaterThan(0)
    expect(leadTimes.some((stats) => Number.isFinite(stats?.nLeadTimeMeasured))).toBe(true)
    expect(leadTimes.every((stats) => (
      Object.hasOwn(stats, 'nLeadTimeMeasured')
      && Object.hasOwn(stats, 'nMissingDuration')
      && Object.hasOwn(stats, 'nInvalidDuration')
    ))).toBe(true)
    const queue = await json(base, '/api/overlay/queue')
    expect(queue.response.status).toBe(200)
    expect(queue.body.snapshotId).toBe(current.snapshotId)
    expect(queue.body.reviewRevision).toBe(current.reviewRevision)
  })

  it('GET /api/manager keeps snapshot A when a later refresh crashes during export', async () => {
    const outputRoot = tempRoot(dirs)
    const first = await runRefresh(baseRefresh(outputRoot))
    await expect(runRefresh(baseRefresh(outputRoot, {
      adapter: withoutKey(loadFixtureAdapter(FIXTURE_PATH), DROPPED),
      writeExport: async () => {
        throw new Error('export boom')
      },
    }))).rejects.toThrow('export boom')
    const current = await readCurrent(outputRoot)
    expect(current.snapshotId).toBe(first.snapshotId)
    const { base } = await listen(outputRoot)
    const { response, body } = await json(base, '/api/manager')
    expect(response.status).toBe(200)
    expect(body.snapshotId).toBe(first.snapshotId)
    const issue = await json(base, `/api/issue/${DROPPED}`)
    expect(issue.response.status).toBe(200)
    expect(issue.body.key).toBe(DROPPED)
    expect(issue.body.snapshotId).toBe(first.snapshotId)
  })
})
