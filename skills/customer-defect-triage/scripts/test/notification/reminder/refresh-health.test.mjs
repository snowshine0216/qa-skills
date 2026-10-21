import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { bundle } from '../../biIntake/fixtures.mjs'
import { DUE, fixture, reminders, settingsHttp } from './fixtures.mjs'

it('defers a reused hour and catches up only after a new complete healthy publication', async () => {
  const h = await fixture()
  const before = await h.refresh('2026-11-09T00:59:59.999Z')
  expect(before.notification.reminder.status).toBe('idle')
  const reused = await h.refresh(DUE, { runId: 'run-2026-11-09T00' })
  expect(reused.reused).toBe(true)
  expect(reused.notification.reminder).toMatchObject({ status: 'deferred', reason: 'fresh_projection_required' })
  expect(reminders(h)).toHaveLength(0)
  expect((await h.refresh('2026-11-09T02:00:00.000Z')).notification.reminder.status).toBe('delivered')
})

it('defers partial BI hydration and later catches up with the complete queue', async () => {
  let unhealthy = false
  const h = await fixture({ fail: (key) => unhealthy && key === 'BI-1' })
  unhealthy = true
  const partial = await h.refresh()
  expect(partial.projection.health.status).not.toBe('ok')
  expect(reminders(h)).toHaveLength(0)
  unhealthy = false
  expect((await h.refresh('2026-11-09T03:00:00.000Z')).notification.reminder.status).toBe('delivered')
  expect(JSON.stringify(reminders(h)[0])).toContain('2 issues')
})

it('retains a degraded last-known-good publication without presenting it as a current reminder', async () => {
  const h = await fixture()
  const jiraReads = { ...h.options.jiraReads, getJiraFields: async () => { throw new Error('source offline') } }
  const failed = await h.refresh(DUE, { jiraReads })
  expect(failed.result.status).toBe('degraded')
  expect(failed.reused).toBe(true)
  expect(reminders(h)).toHaveLength(0)
})

it.each(['false', '{broken'])('suppresses saved OFF/corrupt settings (%s) while ordinary alerts stay available', async (document) => {
  const h = await fixture({ prime: false, bundles: [bundle('BCFR-10')] })
  const path = join(h.outputDir, 'runtime/notification-settings')
  await mkdir(path, { recursive: true })
  await writeFile(join(path, 'v1.json'), document === 'false' ? JSON.stringify({
    schemaVersion: 'customer-defect-triage/notification-settings/v1', revision: 4,
    noProgressEnabled: false, humanReviewEnabled: false,
  }) : document)
  const result = await h.refresh()
  expect(result.notification.reminder.status).toBe(document === 'false' ? 'disabled' : 'operational_error')
  expect(reminders(h)).toHaveLength(0)
  expect(h.posted.some((payload) => JSON.stringify(payload).includes('BCFR-10'))).toBe(true)
  if (document === 'false') {
    const http = await settingsHttp(h, () => DUE)
    expect(await http.read()).toMatchObject({ noProgressEnabled: false, humanReviewEnabled: false, revision: 4 })
  }
})
