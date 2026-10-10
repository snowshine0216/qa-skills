import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness } from '../biIntake/fixtures.mjs'

it.each(['Defect', 'Story'])('retries persisted %s attention on unchanged refresh and same-hour resume', async (type) => {
  const h = await harness([bundle('BI-1', { issuetype: { name: type } })])
  let fail = true
  const post = h.options.clients.postAdaptiveCard
  const clients = { postAdaptiveCard: async (...args) => {
    if (fail) throw new Error('503 fixture network')
    await post(...args)
  } }
  const first = await refreshHour({ ...h.options, clients })
  expect(first.notification.receipts).toHaveLength(1)
  expect(first.notification.receipts[0].status).toBe('uncertain')
  const path = join(h.outputDir, 'runtime/hours/attention-notices.json')
  const pending = JSON.parse(await readFile(path, 'utf8'))
  expect(pending.items[0]).toMatchObject({ issueKey: 'BI-1', retry: { eligible: true } })
  fail = false
  const resumed = await refreshHour({ ...h.options, clients })
  expect(resumed.reused).toBe(true)
  expect(resumed.notification.receipts[0]).toMatchObject({ status: 'success', sent: true })
  const delivered = JSON.parse(await readFile(path, 'utf8'))
  expect(delivered.items[0].status).toBe('delivered')
  expect(delivered.items[0].dedupeKey).toBe(pending.items[0].dedupeKey)
  expect(delivered.items[0].attempts).toHaveLength(2)
  await refreshHour({ ...h.options, clients, now: '2026-10-10T04:00:00.000Z', runId: 'run-2026-10-10T04' })
  expect(h.posted).toHaveLength(1)
  expect(JSON.stringify(h.posted[0])).toContain(type)
})
