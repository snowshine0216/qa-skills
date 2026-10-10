import { readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { readBiSnapshot } from '../../lib/biIntake/store.mjs'
import { bundle, harness } from '../biIntake/fixtures.mjs'

it('cannot publish a new projection without durable normal and scope delivery intents', async () => {
  const normal = bundle('BI-1', { components: [] })
  const outside = bundle('BI-2', { components: [] })
  const h = await harness([normal, outside])
  const first = await refreshHour(h.options)
  const before = await readBiSnapshot(join(h.outputDir, 'bi-intake'))
  const queue = await readFile(first.notification.scope.path, 'utf8')
  normal.issue.fields.components = [{ name: 'BCFR' }]
  outside.issue.fields.customfield_project = { value: 'EXTERNAL' }
  const options = { ...h.options, runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' }
  let writes = 0
  const failed = await refreshHour({ ...options, noticeIO: { rename: async (from, to) => {
    if (to.endsWith('scope-notices.json')) { writes += 1; throw new Error('fixture outbox disk full') }
    return rename(from, to)
  } } })
  expect(writes).toBe(1)
  expect(failed.projection.rows).toEqual(first.projection.rows)
  expect((await readBiSnapshot(join(h.outputDir, 'bi-intake'))).cursor).toEqual(before.cursor)
  expect(await readFile(first.notification.scope.path, 'utf8')).toBe(queue)
  expect(h.posted).toHaveLength(2)
  const retry = await refreshHour(options)
  expect(retry.reused).toBe(false)
  expect(h.posted).toHaveLength(4)
  await refreshHour(options)
  expect(h.posted).toHaveLength(4)
})
