import { expect, it } from 'vitest'
import { bundle } from '../../biIntake/fixtures.mjs'
import { DUE, fixture, reminders, occurrences, retainedSnapshot } from './fixtures.mjs'

it.each([
  ['2026-11-09T00:59:59.999Z', 'idle', 0],
  [DUE, 'delivered', 1],
  ['2026-10-26T01:00:00.000Z', 'delivered', 1],
  ['2026-11-09T15:59:59.999Z', 'delivered', 1],
  ['2026-11-09T16:00:00.000Z', 'idle', 0],
  ['2026-11-16T01:00:00.000Z', 'idle', 0],
  ['2027-01-04T01:00:00.000Z', 'delivered', 1],
])('honors the anchored window through the real refresh at %s', async (now, status, sends) => {
  const h = await fixture()
  const result = await h.refresh(now)
  expect(result.notification.reminder.status).toBe(status)
  expect(reminders(h)).toHaveLength(sends)
  if (!sends && now === '2026-11-09T16:00:00.000Z') {
    expect((await occurrences(h)).find((item) => item.cycleAt === DUE && item.queue === 'no-progress').status).toBe('missed')
  }
})

it('represents an enabled empty current queue explicitly while ordinary alerts still deliver', async () => {
  const h = await fixture({ prime: false, bundles: [bundle('BI-1', { created: '2026-11-08T00:00:00.000Z', updated: '2026-11-08T00:00:00.000Z' })] })
  const result = await h.refresh()
  expect(result.notification.reminder.status).toBe('delivered')
  expect(JSON.stringify(reminders(h)[0])).toContain('0 issues')
  expect(h.posted.some((card) => JSON.stringify(card).includes('BI-1'))).toBe(true)
})

it('keeps reminder snapshot counts fixed after later live progress and repeats unresolved issues next cycle', async () => {
  const h = await fixture()
  const first = (await h.refresh()).notification.reminder.occurrence
  const old = await retainedSnapshot(h, first.snapshotId)
  const jiraReads = { ...h.options.jiraReads, getIssue: async (...args) => {
    const issue = await h.options.jiraReads.getIssue(...args)
    return issue.key === 'BCFR-10' ? { ...issue, fields: { ...issue.fields,
      status: { name: 'Done', statusCategory: { key: 'done' } } } } : issue
  } }
  await h.refresh('2026-11-09T02:00:00.000Z', { jiraReads })
  const second = await h.refresh('2026-11-23T01:00:00.000Z', { jiraReads })
  expect(second.notification.reminder.status).toBe('delivered')
  expect(reminders(h)).toHaveLength(2)
  expect(await retainedSnapshot(h, first.snapshotId)).toEqual(old)
  expect(old.rows).toHaveLength(2)
  expect(second.notification.reminder.occurrence.id).not.toBe(first.id)
  const current = await retainedSnapshot(h, second.notification.reminder.occurrence.snapshotId)
  expect(current.rows.map((row) => row.issueKey)).toEqual(['BI-1'])
})
