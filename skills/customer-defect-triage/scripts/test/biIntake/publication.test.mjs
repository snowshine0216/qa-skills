import { readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { readBiSnapshot } from '../../lib/biIntake/store.mjs'
import { readPreviousHourProjection } from '../../lib/deploy/hourProjection.mjs'
import { bundle, harness, fields } from './fixtures.mjs'

it('rolls both source lanes back when joined publication fails and retries the same hour once', async () => {
  const bi = bundle('BI-1', { components: [] })
  const legacy = bundle('BCFR-1')
  const h = await harness([bi, legacy])
  const first = await refreshHour(h.options)
  const root = join(h.outputDir, 'bi-intake')
  const before = await readBiSnapshot(root)
  const sent = h.posted.length
  bi.issue.fields[fields.affectedCustomers.fieldId] = ''
  bi.issue.fields.updated = '2026-10-10T04:00:00.000Z'
  legacy.issue.fields.updated = bi.issue.fields.updated
  const options = { ...h.options, runId: 'run-2026-10-10T04', now: bi.issue.fields.updated }
  let prepared = false
  const failed = await refreshHour({ ...options, hourIO: { rename: async (from, to) => {
    if (to.endsWith('projection.json')) {
      prepared = true
      expect((await readBiSnapshot(root)).trackedKeys).toEqual([])
      throw new Error('fixture joined publication disk failure')
    }
    return rename(from, to)
  } } })
  expect(prepared).toBe(true)
  expect(failed.reused).toBe(true)
  expect(failed.projection.rows).toEqual(first.projection.rows)
  expect((await readBiSnapshot(root)).cursor).toEqual(before.cursor)
  expect((await readBiSnapshot(root)).trackedKeys).toEqual(['BI-1'])
  const persisted = await readPreviousHourProjection(join(h.outputDir, 'runtime/hours'))
  expect(persisted.rows).toEqual(first.projection.rows)
  expect(persisted.health.status).toBe('degraded')
  const failedState = JSON.parse(await readFile(join(h.outputDir, 'runs', options.runId, 'state.json'), 'utf8'))
  expect(failedState.sourceCursor.watermark).toBeNull()
  expect(failedState.hourPublicationFailed).toBe(true)
  expect(h.posted).toHaveLength(sent)
  const retry = await refreshHour(options)
  expect(retry.reused).toBe(false)
  expect(retry.projection.rows.map((row) => row.issueKey)).toEqual(['BCFR-1'])
  expect((await readBiSnapshot(root)).trackedKeys).toEqual([])
  const state = JSON.parse(await readFile(join(h.outputDir, 'runs', options.runId, 'state.json'), 'utf8'))
  expect(state.sourceCursor.watermark).toBe(options.now)
  await refreshHour(options)
  expect(h.posted).toHaveLength(sent)
})
