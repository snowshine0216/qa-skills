import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness } from './fixtures.mjs'

it('recovers an ownerless acquisition before discovery and permits unchanged retry', async () => {
  const h = await harness([bundle('BI-1')])
  try {
    await mkdir(join(h.outputDir, 'runtime/hour-publication/lock'), { recursive: true })
    const first = await refreshHour(h.options)
    const retry = await refreshHour(h.options)
    expect(first.bi.trackedKeys).toEqual(['BI-1'])
    expect(retry.projection.rows.map((row) => row.issueKey)).toEqual(['BI-1'])
    expect(h.requests.length).toBeGreaterThan(0)
    expect(h.posted).toHaveLength(1)
  } finally { await rm(h.outputDir, { recursive: true, force: true }) }
})

it.each(['before-owner', 'owner-write'])('recovers a hard acquisition interruption at %s', async (stage) => {
  const h = await harness([bundle('BI-1')])
  try {
    const script = fileURLToPath(new URL('./acquisition-crash-fixture.mjs', import.meta.url))
    const child = spawnSync(process.execPath, [script, h.outputDir, stage], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(child.status, child.stderr).toBe(24)
    const recovered = await refreshHour(h.options)
    expect(recovered.bi.trackedKeys).toEqual(['BI-1'])
    expect(recovered.reused).toBe(false)
    expect(h.posted).toHaveLength(1)
  } finally { await rm(h.outputDir, { recursive: true, force: true }) }
})

it('cleans a failed owner write so the same live process can retry', async () => {
  const h = await harness([bundle('BI-1')])
  try {
    await expect(refreshHour({ ...h.options, publicationIO: {
      writeFile: async () => { throw Object.assign(new Error('owner write failed'), { code: 'ENOSPC' }) },
    } })).rejects.toMatchObject({ code: 'ENOSPC' })
    expect(h.requests).toEqual([])
    expect(await readdir(join(h.outputDir, 'runtime/hour-publication'))).toEqual([])
    expect((await refreshHour(h.options)).bi.trackedKeys).toEqual(['BI-1'])
    expect(h.posted).toHaveLength(1)
  } finally { await rm(h.outputDir, { recursive: true, force: true }) }
})

it.each(['ownerless', 'dead-legacy'])('excludes simultaneous %s recovery without deleting a live successor', async (stage) => {
  const h = await harness([bundle('BI-1')])
  const lock = join(h.outputDir, 'runtime/hour-publication/lock')
  await mkdir(lock, { recursive: true })
  if (stage === 'dead-legacy') {
    const child = spawnSync(process.execPath, ['-e', 'process.exit(0)'], { timeout: NODE_TIMEOUT_MS })
    await writeFile(join(lock, 'owner.json'), JSON.stringify({ pid: child.pid }))
  }
  let enter, release
  const entered = new Promise((resolve) => { enter = resolve })
  const held = new Promise((resolve) => { release = resolve })
  const reads = { ...h.options.jiraReads, getJiraFields: async (...args) => {
    enter()
    await held
    return h.options.jiraReads.getJiraFields(...args)
  } }
  const attempts = [0, 1].map(() => refreshHour({ ...h.options, jiraReads: reads })
    .then((value) => ({ value }), (error) => ({ error })))
  try {
    await entered
    const rejected = await Promise.race(attempts)
    expect(rejected.error?.code).toBe('HOUR_PUBLICATION_BUSY')
    await expect(refreshHour(h.options)).rejects.toMatchObject({ code: 'HOUR_PUBLICATION_BUSY' })
  } finally { release() }
  const results = await Promise.all(attempts)
  expect(results.filter((result) => result.value)).toHaveLength(1)
  expect(h.posted).toHaveLength(1)
  expect((await refreshHour({ ...h.options, runId: 'run-2026-10-10T04',
    now: '2026-10-10T04:00:00.000Z' })).bi.trackedKeys).toEqual(['BI-1'])
  await rm(h.outputDir, { recursive: true, force: true })
})
