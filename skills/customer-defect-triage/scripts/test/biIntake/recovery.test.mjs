import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { readBiSnapshot } from '../../lib/biIntake/store.mjs'
import { readPreviousHourProjection } from '../../lib/deploy/hourProjection.mjs'
import { bundle, harness, fields } from './fixtures.mjs'

it('recovers durable source and queue state before discovery after a process exits mid-publication', async () => {
  const bi = bundle('BI-1', { components: [] })
  const h = await harness([bundle('BCFR-1'), bi])
  const first = await refreshHour(h.options)
  const scopePath = first.notification.scope.path
  const queue = await readFile(scopePath, 'utf8')
  const script = fileURLToPath(new URL('./crash-fixture.mjs', import.meta.url))
  const child = spawnSync(process.execPath, [script, h.outputDir], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
  expect(child.status, child.stderr).toBe(23)
  expect((await readPreviousHourProjection(join(h.outputDir, 'runtime/hours'))).rows).toEqual(first.projection.rows)
  expect(h.posted).toHaveLength(2)
  bi.issue.fields[fields.affectedCustomers.fieldId] = ''
  let recovered = false
  const reads = { ...h.options.jiraReads, getJiraFields: async (...args) => {
    expect((await readBiSnapshot(join(h.outputDir, 'bi-intake'))).trackedKeys).toEqual(['BI-1'])
    expect(await readFile(scopePath, 'utf8')).toBe(queue)
    recovered = true
    return h.options.jiraReads.getJiraFields(...args)
  } }
  const retry = await refreshHour({ ...h.options, jiraReads: reads,
    runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })
  expect(recovered).toBe(true)
  expect(retry.reused).toBe(false)
  expect(retry.projection.rows.map((row) => row.issueKey)).toEqual(['BCFR-1'])
  expect(retry.bi.trackedKeys).toEqual([])
  expect(h.posted).toHaveLength(2)
})
