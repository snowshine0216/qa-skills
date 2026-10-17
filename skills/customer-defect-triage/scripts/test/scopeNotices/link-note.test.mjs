import { readFile, writeFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { join } from 'node:path'
import { scopeDeltas } from '../../lib/scopeNotices/delta.mjs'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness } from '../biIntake/fixtures.mjs'

const LINK = 'Linked to Strategy Service case CS10001416. Case details are on this ticket\'s fields'
const NOW = '2026-10-12T07:00:00.000Z'
const JIRA = 'https://strategyagile.atlassian.net'
const SUPPORTSNOW = {
  accountId: '712020:c545fd1f-ab0a-436a-a3d7-166a8f45d54f',
  displayName: 'supportsnow',
  accountType: 'atlassian',
}
const HUMAN = { accountId: 'human-1', displayName: 'Xiaoning Cui', accountType: 'atlassian' }

const adf = (text) => ({
  type: 'doc', version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
})

const comment = (author, text, id) => ({
  id, author, created: '2026-10-09T23:21:30.688-0400', body: adf(text),
})

const othersRow = (issueKey, extras = {}) => ({
  issueKey,
  project: { key: 'BI' },
  affectedCustomers: 'Acme',
  issueType: 'Defect',
  summary: 'Library folder navigation',
  scopeAssessment: { verdict: 'needs-scope-review' },
  comments: [{ author: SUPPORTSNOW }],
  latestComment: { authorDisplayName: 'supportsnow', excerpt: LINK },
  ...extras,
})

const dispositionOf = (row) => ({
  issueKey: row.issueKey,
  issueType: row.issueType,
  summary: row.summary,
  scopeAssessment: { verdict: row.scopeAssessment.verdict },
})

it('keeps an Others row whose second comment lands within ten minutes', () => {
  const row = othersRow('BI-1499', {
    comments: [
      { author: SUPPORTSNOW, created: '2026-10-16T17:46:06.432Z' },
      { author: HUMAN, created: '2026-10-16T17:52:37.537Z' },
    ],
    latestComment: {
      authorDisplayName: 'Prerna Mishra',
      excerpt: 'Customer cannot delete the login',
      at: '2026-10-16T17:52:37.537Z',
    },
  })
  const deltas = scopeDeltas({ rows: [] }, { rows: [row], jiraBaseUrl: JIRA }, NOW, { items: [] })
  expect(deltas.map((delta) => delta.issueKey)).toEqual(['BI-1499'])
})

it('drops an Others row when the second comment is later than ten minutes', () => {
  const row = othersRow('BI-1502', {
    comments: [
      { author: SUPPORTSNOW, created: '2026-10-16T17:46:06.432Z' },
      { author: HUMAN, created: '2026-10-16T17:56:06.433Z' },
    ],
    latestComment: {
      authorDisplayName: 'Xiaoning Cui',
      excerpt: 'Already looked',
      at: '2026-10-16T17:56:06.433Z',
    },
  })
  const deltas = scopeDeltas({ rows: [] }, { rows: [row], jiraBaseUrl: JIRA }, NOW, { items: [] })
  expect(deltas).toEqual([])
})

it('does not drop an Others row whose only comment is the supportsnow link note', () => {
  const row = othersRow('BI-1427')
  const deltas = scopeDeltas({ rows: [] }, { rows: [row], jiraBaseUrl: JIRA }, NOW, { items: [] })
  expect(deltas.map((delta) => delta.issueKey)).toEqual(['BI-1427'])
})

it('emits one catch-up delta when an unchanged Others row has no scope notice', () => {
  const missed = othersRow('BI-1427')
  const delivered = othersRow('BI-2', { comments: [], latestComment: null })
  const human = othersRow('BI-1346', {
    comments: [{ author: HUMAN }],
    latestComment: { authorDisplayName: 'Xiaoning Cui', excerpt: 'Already looked' },
  })
  const rows = [missed, delivered, human]
  const deltas = scopeDeltas(
    { rows: rows.map(dispositionOf) },
    { rows, jiraBaseUrl: JIRA },
    NOW,
    { items: [{ issueKey: 'BI-2', kind: 'scope-notice', status: 'delivered' }] },
  )
  expect(deltas.map((delta) => delta.issueKey)).toEqual(['BI-1427'])
})

const seedCaughtUpHour = async (outputDir) => {
  const baseline = join(outputDir, 'runtime/hours/run-2026-10-10T01/projection.json')
  const seeded = JSON.parse(await readFile(baseline, 'utf8'))
  const keys = ['BI-1427', 'BI-2', 'BI-1346']
  await writeFile(baseline, JSON.stringify({
    ...seeded,
    rows: keys.map((issueKey) => dispositionOf(othersRow(issueKey))),
  }))
  await writeFile(join(outputDir, 'runtime/hours/scope-notices.json'), JSON.stringify({
    items: [{ issueKey: 'BI-2', kind: 'scope-notice', status: 'delivered', actionIds: ['already-sent'] }],
  }))
}

it('posts one scope card for an already projected supportsnow link note, then stays silent', async () => {
  const h = await harness([
    bundle('BI-1427', { components: [] }, [comment(SUPPORTSNOW, LINK, 'c-supportsnow')]),
    bundle('BI-2', { components: [] }),
    bundle('BI-1346', { components: [] }, [comment(HUMAN, 'Already looked', 'c-human')]),
  ])
  await seedCaughtUpHour(h.outputDir)
  const first = await refreshHour(h.options)
  const row = first.projection.rows.find((item) => item.issueKey === 'BI-1427')
  expect(row).toMatchObject({
    issueType: 'Defect',
    summary: 'Library folder navigation',
    scopeAssessment: { verdict: 'needs-scope-review' },
    comments: [{ author: SUPPORTSNOW }],
    latestComment: { authorDisplayName: 'supportsnow', excerpt: LINK },
  })
  expect(h.posted).toHaveLength(1)
  expect(JSON.stringify(h.posted[0])).toContain('BI-1427')
  expect(JSON.stringify(h.posted[0])).not.toContain('BI-1346')
  expect(JSON.stringify(h.posted[0])).not.toContain('BI-2')
  const second = await refreshHour({
    ...h.options, now: '2026-10-10T04:00:00.000Z', runId: 'run-2026-10-10T04',
  })
  expect(second.notification.scope.receipts).toEqual([])
  expect(h.posted).toHaveLength(1)
})
