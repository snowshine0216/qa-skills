import { expect, it } from 'vitest'
import { fixture, DUE, occurrences } from './fixtures.mjs'

it('delivers both default-ON sections once with a unique overlap total and one pinned snapshot', async () => {
  const h = await fixture({ noProgressOnly: false })
  const result = (await h.refresh()).notification.reminder
  expect(result.status).toBe('delivered')
  const due = (await occurrences(h)).filter((item) => item.cycleAt === DUE)
  expect(due.map((item) => item.queue).sort()).toEqual(['human-review', 'no-progress'])
  expect(due.every((item) => item.status === 'delivered')).toBe(true)
  expect(new Set(due.map((item) => item.snapshotId)).size).toBe(1)
  const text = JSON.stringify(h.posted.at(-1))
  expect(text).toContain('Needs AI or human schedule')
  expect(text).toContain('2 unique issues')
  expect(text).toContain('view=human-review')
  expect(text).not.toMatch(/<at>|msteams|Mentions/)
})

it('migrates a saved no-progress OFF without a human-review key and serves pinned review parity after restart', async () => {
  const { mkdir, writeFile } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { createSnapshotStore } = await import('../../../lib/snapshot/store.mjs')
  const { createTriageServer } = await import('../../../lib/http/server.mjs')
  const h = await fixture({ noProgressOnly: false })
  const root = join(h.outputDir, 'runtime/notification-settings')
  await mkdir(root, { recursive: true })
  await writeFile(join(root, 'v1.json'), JSON.stringify({ schemaVersion: 'customer-defect-triage/notification-settings/v1',
    revision: 7, noProgressEnabled: false }))
  const result = (await h.refresh()).notification.reminder
  expect(result.status).toBe('delivered')
  const server = createTriageServer({ outputDir: h.outputDir, snapshotStore: createSnapshotStore({ outputDir: h.outputDir }),
    now: () => DUE, readProjection: async () => ({ rows: [] }) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const settings = await fetch(`${base}/api/notification-settings`).then((r) => r.json())
    expect(settings).toMatchObject({ revision: 7, noProgressEnabled: false, humanReviewEnabled: true })
    const saved = await fetch(`${base}/api/notification-settings`, { method: 'PUT',
      headers: { origin: base, 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 7, humanReviewEnabled: false }) })
    expect(saved.status).toBe(200)
    expect(await saved.json()).toMatchObject({ noProgressEnabled: false, humanReviewEnabled: false })
    const view = await fetch(`${base}/api/triage?view=human-review&snapshot=${result.occurrence.snapshotId}`).then((r) => r.json())
    expect(view.totalCount).toBe(2)
    expect(view.rows[0].facts.map((fact) => fact.title)).toEqual([
      'Company / customers', 'Priority / status', 'Current assignee', 'Latest comment', 'Last update', 'Category', 'AI proposal',
    ])
    expect(JSON.stringify(view)).not.toMatch(/<at>|msteams|Mentions|entered|Required project lead/)
  } finally { await new Promise((resolve) => server.close(resolve)) }
})

it('revalidates current complete/fresh source before combined retries despite a retained immutable snapshot', async () => {
  let partial = false
  const h = await fixture({ noProgressOnly: false, fail: (key) => partial && key === 'BI-1' })
  await h.refresh(DUE, { clients: { postAdaptiveCard: async () => { throw new Error('network timeout') } } })
  partial = true
  const unhealthy = await h.refresh('2026-11-09T02:00:00.000Z')
  expect(unhealthy.notification.reminder.status).toBe('deferred')
  expect((await occurrences(h)).filter((item) => item.cycleAt === DUE).every((item) => item.attempts === 1 && item.status === 'uncertain')).toBe(true)
  partial = false
  const reused = await h.refresh('2026-11-09T02:30:00.000Z', { runId: 'run-2026-11-09T01' })
  expect(reused.notification.reminder.status).toBe('deferred')
  const healthy = await h.refresh('2026-11-09T03:00:00.000Z')
  expect(healthy.notification.reminder.occurrences.every((item) => item.status === 'delivered' && item.attempts === 2)).toBe(true)
})
