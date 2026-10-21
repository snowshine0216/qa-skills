import { access, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { bundle, harness, fields } from '../biIntake/fixtures.mjs'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { createTriageServer } from '../../lib/http/server.mjs'
import { createSnapshotStore } from '../../lib/snapshot/store.mjs'
import { createNotificationSettingsStore } from '../../lib/notification/reminder/settingsStore.mjs'
import { LIVE_ACCOUNT_IDS } from '../../lib/owner/liveRoster.mjs'

const now = '2026-11-09T01:00:00.000Z'
const bundles = Array.from({ length: 78 }, (_, index) => bundle(`BCVE-${String(index + 1).padStart(3, '0')}`, {
  summary: index === 0 ? '<at>yaoli</at> @yaoli Full context issue' : `Review fixture ${index + 1}`,
  assignee: index === 77 ? null : { accountId: index === 76 ? LIVE_ACCOUNT_IDS.xuyin : LIVE_ACCOUNT_IDS.yaolli,
    displayName: index === 76 ? 'xuyin' : 'yaoli' },
  priority: index === 77 ? null : { name: 'High' },
  [fields.latestStatus.fieldId]: index === 0 ? 'Awaiting customer logs' : null,
}, index === 0 ? [{ id: 'fixture-comment', body: { type: 'doc', version: 1, content: [{ type: 'paragraph',
    content: [{ type: 'text', text: 'Linked to Strategy Service case FULL-1' }] }] },
  author: { accountId: 'supportsnow', displayName: 'supportsnow' }, created: '2026-10-01T00:00:00.000Z' }] : []))
const h = await harness(bundles)
await refreshHour(h.options)
const result = await refreshHour({ ...h.options, now, runId: 'run-2026-11-09T01',
  env: { ...h.options.env, CUSTOMER_DEFECT_TRIAGE_BASE_URL: 'https://fixture.invalid' } })
const snapshotId = result.notification.reminder.occurrence.snapshotId
const settings = createNotificationSettingsStore({ outputDir: h.outputDir, now: () => now })
const failPath = join(h.outputDir, 'fail-settings')
const server = createTriageServer({ outputDir: h.outputDir, now: () => now,
  readProjection: async () => result.projection, snapshotStore: createSnapshotStore({ outputDir: h.outputDir }),
  notificationSettingsStore: { ...settings, update: async (update) => {
    const failed = await access(failPath).then(() => true, () => false)
    if (failed) throw new Error('fixture storage failure')
    return settings.update(update)
  } },
})
server.listen(0, '127.0.0.1', () => process.stdout.write(`${JSON.stringify({
  base: `http://127.0.0.1:${server.address().port}`, outputDir: h.outputDir, snapshotId, failPath,
})}\n`))
const close = () => server.close(async () => { await rm(h.outputDir, { recursive: true, force: true }); process.exit(0) })
process.on('SIGTERM', close)
process.on('SIGINT', close)
