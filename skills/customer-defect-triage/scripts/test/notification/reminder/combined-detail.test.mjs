import { expect, it } from 'vitest'
import { fixture, DUE, occurrences } from './fixtures.mjs'
import { bundle, fields } from '../../biIntake/fixtures.mjs'
import { createSnapshotStore } from '../../../lib/snapshot/store.mjs'
import { createTriageServer } from '../../../lib/http/server.mjs'

it('retains all 78 fake-Jira review alerts, plain copied text, complete/missing field parity and searchable pages', async () => {
  const bundles = Array.from({ length: 78 }, (_, index) => bundle(`BCVE-${index + 1}`, index ? {} : {
    summary: '<at>yaoli</at> @yaoli complete issue',
    [fields.latestStatus.fieldId]: '<at>Shuai</at> @Shuai waiting for logs',
  }, index ? [] : [{ id: '1', author: { accountId: 'supportsnow', displayName: 'supportsnow' },
    created: '2026-10-01T00:00:00.000Z', body: { type: 'doc', version: 1, content: [{ type: 'paragraph',
      content: [{ type: 'text', text: '<at>yaoli</at> @yaoli automated note' }] }] } }]))
  const h = await fixture({ bundles, noProgressOnly: false })
  const ordinary = h.posted.find((payload) => JSON.stringify(payload).includes('complete issue'))
  await h.refresh()
  const snapshotId = (await occurrences(h)).find((item) => item.cycleAt === DUE).snapshotId
  const server = createTriageServer({ outputDir: h.outputDir, snapshotStore: createSnapshotStore({ outputDir: h.outputDir }),
    readProjection: async () => ({ rows: [] }) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const read = (suffix) => fetch(`${base}/api/triage?view=human-review&snapshot=${snapshotId}${suffix}`).then((r) => r.json())
  try {
    const rows = []
    for (const page of [1, 2, 3, 4]) {
      const view = await read(`&page=${page}`)
      expect(view).toMatchObject({ totalCount: 78, matchingCount: 78, pages: 4, page, snapshot: { id: snapshotId } })
      rows.push(...view.rows)
    }
    expect(new Set(rows.map((row) => row.issueKey)).size).toBe(78)
    expect(rows.at(-1).issueKey).toBe('BCVE-78')
    const found = await read('&q=complete')
    expect(found.matchingCount).toBe(1)
    expect(found.rows[0].summary).toBe('yaoli ＠yaoli complete issue')
    expect(found.rows[0].facts.find((fact) => fact.title === 'Latest comment').value).toContain('yaoli ＠yaoli automated note')
    const ordinaryFacts = ordinary.attachments[0].content.body.find((item) => item.type === 'FactSet').facts
    const plain = (value) => value.replace(/<[^>]*>/g, '').replaceAll('@', '＠')
    expect(found.rows[0].facts).toEqual(ordinaryFacts.map((fact) => ({ title: fact.title, value: plain(fact.value) })))
    expect(rows[1].facts).toContainEqual({ title: 'Latest comment', value: 'No comments yet' })
    expect(JSON.stringify(rows)).not.toMatch(/<at>|msteams|Mentions|Required project lead|entered/)
    expect(JSON.stringify(h.posted.at(-1))).not.toMatch(/<at>|msteams|Mentions/)
    expect(Buffer.byteLength(JSON.stringify(h.posted.at(-1)))).toBeLessThan(28_000)
    const noProgress = await fetch(`${base}/api/triage?view=no-progress&snapshot=${snapshotId}`).then((r) => r.json())
    expect(noProgress).toMatchObject({ totalCount: 78, snapshot: { id: snapshotId } })
    expect((await read('&page=999')).page).toBe(4)
    const missing = await fetch(`${base}/api/triage?view=human-review&snapshot=${'f'.repeat(64)}`)
    expect(missing.status).toBe(404)
  } finally { await new Promise((resolve) => server.close(resolve)) }
})

it.each([
  { name: 'both empty', bundles: [], progress: 0, review: 0, unique: 0 },
  { name: 'no-progress empty', bundles: [bundle('BCVE-1', { created: '2026-11-08T00:00:00.000Z', updated: '2026-11-08T00:00:00.000Z' })], progress: 0, review: 1, unique: 1 },
  { name: 'human-review empty', bundles: [bundle('BCVE-1', { [fields.release.fieldId]: { name: 'Scheduled' }, [fields.executiveEscalation.fieldId]: { value: 'Yes' } })], progress: 1, review: 0, unique: 1 },
])('represents enabled zero sections explicitly: $name', async ({ bundles, progress, review, unique }) => {
  const h = await fixture({ bundles, noProgressOnly: false })
  expect((await h.refresh()).notification.reminder.status).toBe('delivered')
  const payload = JSON.stringify(h.posted.at(-1))
  expect(payload).toContain(`${unique} unique issues`)
  expect(payload).toContain(`Needs AI or human schedule · ${review} issues`)
  const snapshot = await createSnapshotStore({ outputDir: h.outputDir }).read((await occurrences(h)).find((item) => item.cycleAt === DUE).snapshotId)
  expect(snapshot.noProgress.rows).toHaveLength(progress)
  expect(snapshot.humanReview).toHaveLength(review)
})

it('reuses current scheduling attention membership across accepted proposals, human look-in, closure, escalation, BI and Others', async () => {
  const input = [bundle('BCVE-1'), bundle('BI-1'),
    bundle('BI-2', { components: [], customfield_project: { value: 'EXTERNAL' } }),
    bundle('BI-3', { components: [], summary: 'Google Sheets add-in question' }),
    bundle('BCVE-2', { summary: 'SelectorBackend RWD dashboard fails to render' }),
    bundle('BCVE-3', { [fields.executiveEscalation.fieldId]: { value: 'Yes' } }),
    bundle('BCVE-4', {}, [{ id: 'human-comment', author: { accountId: 'human-1', displayName: 'Human Reviewer', accountType: 'atlassian' },
      created: '2026-10-01T00:00:00.000Z', body: 'Investigated' }]),
    bundle('BCVE-5', { status: { name: 'Done', statusCategory: { key: 'done' } } })]
  const h = await fixture({ bundles: input, noProgressOnly: false })
  const result = await h.refresh()
  expect(result.projection.rows.find((row) => row.issueKey === 'BCVE-2').disposition).toBe('accepted')
  const saved = await createSnapshotStore({ outputDir: h.outputDir }).read(result.notification.reminder.occurrence.snapshotId)
  expect(saved.humanReview.map((row) => row.issueKey)).toEqual(['BCVE-1', 'BCVE-2', 'BI-1'])
  const jiraReads = { ...h.options.jiraReads, getIssue: async (...args) => {
    const issue = await h.options.jiraReads.getIssue(...args)
    return issue.key === 'BCVE-1' ? { ...issue, fields: { ...issue.fields,
      summary: 'SelectorBackend RWD dashboard fails to render' } } : issue
  } }
  const next = await h.refresh('2026-11-23T01:00:00.000Z', { jiraReads })
  const current = await createSnapshotStore({ outputDir: h.outputDir }).read(next.notification.reminder.occurrence.snapshotId)
  expect(current.humanReview.map((row) => row.issueKey)).toEqual(['BCVE-1', 'BCVE-2', 'BI-1'])
  expect((await createSnapshotStore({ outputDir: h.outputDir }).read(saved.id)).humanReview).toEqual(saved.humanReview)
})

it('counts a partial overlap once in the combined total while retaining both section counts', async () => {
  const h = await fixture({ noProgressOnly: false, bundles: [bundle('BCVE-1'),
    bundle('BCVE-2', { [fields.executiveEscalation.fieldId]: { value: 'Yes' } }),
    bundle('BI-1', { created: '2026-11-08T00:00:00.000Z', updated: '2026-11-08T00:00:00.000Z' })] })
  const result = (await h.refresh()).notification.reminder
  const snapshot = await createSnapshotStore({ outputDir: h.outputDir }).read(result.occurrence.snapshotId)
  expect(snapshot.noProgress.rows).toHaveLength(2)
  expect(snapshot.humanReview).toHaveLength(2)
  expect(JSON.stringify(h.posted.at(-1))).toContain('3 unique issues')
  expect(JSON.stringify(h.posted.at(-1))).toContain('Needs AI or human schedule · 2 issues')
})
