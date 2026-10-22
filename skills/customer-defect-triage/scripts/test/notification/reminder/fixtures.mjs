import { createSnapshotStore } from '../../../lib/snapshot/store.mjs'
import { noProgressSection } from '../../../lib/snapshot/reminder.mjs'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { refreshHour } from '../../../../deploy/refresh-hour.mjs'
import { bundle, harness } from '../../biIntake/fixtures.mjs'
import { createReminderOccurrenceStore } from '../../../lib/notification/reminder/occurrenceStore.mjs'
import { createTriageServer } from '../../../lib/http/server.mjs'

export const DUE = '2026-11-09T01:00:00.000Z'
export const NEXT = '2026-11-23T01:00:00.000Z'
const roots = []
const servers = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))))
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})
export const reminders = (h) => h.posted.filter((card) => JSON.stringify(card).includes('No progress ≥14 days'))
export const occurrences = async (h) => (await createReminderOccurrenceStore({ outputDir: h.outputDir }).read()).occurrences
export const retainedSnapshot = async (h, id) => noProgressSection(
  await createSnapshotStore({ outputDir: h.outputDir }).read(id))

export async function fixture({ prime = true, bundles, fail, noProgressOnly = true } = {}) {
  const h = await harness(bundles ?? [bundle('BCFR-10'), bundle('BI-1')], { fail })
  roots.push(h.outputDir)
  // Legacy prerequisite scenarios deliberately exercise only the no-progress section.
  if (noProgressOnly) {
    const path = join(h.outputDir, 'runtime/notification-settings')
    await mkdir(path, { recursive: true })
    await writeFile(join(path, 'v1.json'), JSON.stringify({
      schemaVersion: 'customer-defect-triage/notification-settings/v1', revision: 0,
      noProgressEnabled: true, humanReviewEnabled: false,
    }))
  }
  const options = { ...h.options,
    env: { ...h.options.env, CUSTOMER_DEFECT_TRIAGE_BASE_URL: 'https://triage.example.test/' } }
  if (prime) await refreshHour(options)
  return { ...h, options, refresh: (now = DUE, overrides = {}) => refreshHour({ ...options, now,
    runId: `run-${now.slice(0, 13)}`, ...overrides }) }
}

export async function settingsHttp(h, clock) {
  const server = createTriageServer({ outputDir: h.outputDir, now: clock,
    readProjection: async () => ({ rows: [], health: { status: 'ok' } }) })
  servers.push(server)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  return {
    read: () => fetch(`${base}/api/notification-settings`).then((response) => response.json()),
    update: (expectedRevision, noProgressEnabled) => fetch(`${base}/api/notification-settings`, {
      method: 'PUT', headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ expectedRevision, noProgressEnabled }),
    }).then((response) => response.json()),
  }
}
