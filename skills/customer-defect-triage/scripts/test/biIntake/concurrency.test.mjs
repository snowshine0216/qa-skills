import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness } from './fixtures.mjs'

it('rejects a concurrent refresh without publishing fallback or disturbing the active source transaction', async () => {
  const h = await harness([bundle('BI-1')])
  let entered
  let release
  const waiting = new Promise((resolve) => { entered = resolve })
  const held = new Promise((resolve) => { release = resolve })
  const reads = { ...h.options.jiraReads, getJiraFields: async (...args) => {
    entered()
    await held
    return h.options.jiraReads.getJiraFields(...args)
  } }
  const active = refreshHour({ ...h.options, jiraReads: reads })
  await waiting
  try {
    await expect(refreshHour({ ...h.options, runId: 'run-2026-10-10T04',
      now: '2026-10-10T04:00:00.000Z' })).rejects.toMatchObject({ code: 'HOUR_PUBLICATION_BUSY' })
  } finally { release() }
  const completed = await active
  expect(completed.reused).toBe(false)
  expect(completed.bi.trackedKeys).toEqual(['BI-1'])
  expect(h.posted).toHaveLength(1)
})
