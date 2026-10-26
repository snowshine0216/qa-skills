import { expect, it } from 'vitest'
import { DUE, NEXT, fixture, reminders, occurrences, retainedSnapshot, settingsHttp } from './fixtures.mjs'

it('retains lifecycle-stale legacy and in-scope BI issues from fake Jira in the delivered snapshot', async () => {
  const h = await fixture()
  const result = await h.refresh()
  expect(result.reused).toBe(false)
  expect(result.notification.reminder.status).toBe('delivered')
  const item = (await occurrences(h)).find((item) => item.cycleAt === DUE && item.queue === 'no-progress')
  const snapshot = await retainedSnapshot(h, item.snapshotId)
  expect(snapshot.rows.map((row) => row.issueKey).sort()).toEqual(['BCFR-10', 'BI-1'])
  expect(reminders(h)).toHaveLength(1)
  expect(JSON.stringify(reminders(h)[0])).toContain('2 issues')
  expect(JSON.stringify(reminders(h)[0])).toContain(`snapshot=${snapshot.id}`)
  expect(JSON.stringify(reminders(h)[0])).not.toContain('msteams')
})

it('suppresses the due cycle when HTTP OFF→ON happens between refreshes, including restart', async () => {
  const h = await fixture()
  const http = await settingsHttp(h, () => '2026-11-09T02:00:00.000Z')
  await http.update(0, false)
  await http.update(1, true)
  const restartedHttp = await settingsHttp(h, () => '2026-11-09T03:00:00.000Z')
  expect((await restartedHttp.read()).notBefore.noProgressEnabled).toBe(NEXT)
  expect((await h.refresh('2026-11-09T03:00:00.000Z')).notification.reminder.status).toBe('disabled')
  expect(reminders(h)).toHaveLength(0)
  expect((await h.refresh(NEXT)).notification.reminder.status).toBe('delivered')
  expect(reminders(h)).toHaveLength(1)
})

it('publishes every issue in retained owner groups with a compact 78-issue card and bounded payload', async () => {
  const { bundle } = await import('../../biIntake/fixtures.mjs')
  const { LIVE_ACCOUNT_IDS } = await import('../../../lib/owner/liveRoster.mjs')
  const bundles = Array.from({ length: 78 }, (_, index) => bundle(`BCFR-${index + 1}`, {
    assignee: { accountId: index < 76 ? LIVE_ACCOUNT_IDS.yaolli : LIVE_ACCOUNT_IDS.xuyin,
      displayName: index < 76 ? '<at>yaoli</at>@example.test' : 'xuyin' },
  }))
  const h = await fixture({ bundles })
  const result = (await h.refresh()).notification.reminder
  expect(result.status).toBe('delivered')
  const snapshot = await retainedSnapshot(h, result.occurrence.snapshotId)
  expect(snapshot.rows).toHaveLength(78)
  const payload = JSON.stringify(reminders(h)[0])
  expect(payload).toContain('78 issues')
  const { buildNoProgressView } = await import('../../../lib/view/noProgress.mjs')
  expect(buildNoProgressView(snapshot).groups.map((group) => group.count).sort((a, b) => a - b)).toEqual([2, 76])
  expect(payload).toContain('Open all 78 no-progress issues')
  expect(payload).not.toContain('responsibleQe=')
  expect(payload).not.toMatch(/<at>|msteams|Mentions/)
  expect(Buffer.byteLength(payload)).toBeLessThan(28_000)
})
