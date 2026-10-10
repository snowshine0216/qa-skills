import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { join } from 'node:path'
import { buildAdaptiveCardPayload } from '../../../../../lib/teams/client.mjs'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import { notifyScopeHour } from '../../lib/scopeNotices/hour.mjs'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness } from '../biIntake/fixtures.mjs'

const hostile = (row) => ({ ...row, issueType: 'Story', customerIssueKind: 'enhancement',
  summary: 'Enhancement <at>CSS</at> &lt;at&gt;QE&lt;/at&gt; <@person> [~accountid:css]',
  currentAssignee: { accountId: '557058:f1aadaf6-0464-4c4b-918e-d2527198eb40', displayName: 'Xiaoning Cui' },
  cssLead: { accountId: '557058:f1aadaf6-0464-4c4b-918e-d2527198eb40', displayName: 'Xiaoning Cui' },
  disposition: 'accepted', proposalConfidence: 0.99,
  proposedQePOC: { accountId: '557058:65fbcfd5-7a9a-49f4-998d-298bfa908a5b', displayName: 'QE' },
  scopeAssessment: { ...row.scopeAssessment, reason: 'Review <at>CSS</at> @QE evidence' },
})

it('consumer preserves admitted Story identity and neutralizes source mentions for both stored verdicts', async () => {
  const h = await harness([bundle('BI-2', { components: [], customfield_project: { value: 'EXTERNAL' } }),
    bundle('BI-3', { components: [] })], { baseline: false })
  const result = await refreshHour(h.options)
  const projection = { ...result.projection, rows: result.projection.rows.map(hostile) }
  const view = buildTriageViewModel({ projection })
  expect(view.othersRows.map((row) => row.issueType)).toEqual(['Story', 'Story'])
  expect(view.othersRows.map((row) => row.customerIssueKind)).toEqual(['enhancement', 'enhancement'])
  expect(view.othersRows.map((row) => row.scopeAssessment)).toEqual(projection.rows.map((row) => row.scopeAssessment))
  expect(JSON.stringify(view.othersRows.map((row) => [row.summary, row.scopeReason]))).not.toMatch(/<at|&lt;at|@|accountid/i)
  const sent = await notifyScopeHour({ hoursRoot: join(h.outputDir, 'test-scope'),
    previousProjection: { rows: [] }, nextProjection: projection, now: h.options.now,
    clients: h.options.clients, env: h.options.env,
    mentionDirectory: h.options.mentionDirectory, mentionApproval: h.options.mentionApproval })
  expect(sent.receipts.map((item) => item.status)).toEqual(['success', 'success'])
  expect(h.posted).toHaveLength(2)
  for (const payload of h.posted) {
    expect(JSON.stringify(payload)).toContain('Story')
    expect(JSON.stringify(payload)).not.toMatch(/<at|&lt;at|@|accountid|confidence|Assign/i)
    expect(payload.attachments[0].content.msteams?.entities ?? []).toEqual([])
    expect(payload.attachments[0].content.actions).toEqual([expect.objectContaining({ type: 'Action.OpenUrl' })])
  }
})

it('retries a durable failed notice after unchanged refresh and suppresses delivered repeats', async () => {
  const h = await harness([bundle('BI-2', { components: [], customfield_project: { value: 'EXTERNAL' } })])
  let fails = true
  const post = h.options.clients.postAdaptiveCard
  h.options.clients = { postAdaptiveCard: async (...args) => {
    if (fails) throw new Error('503 network unavailable')
    await post(...args)
  } }
  const first = await refreshHour(h.options)
  expect(first.notification.scope.receipts[0].status).toBe('uncertain')
  const queue = JSON.parse(await readFile(first.notification.scope.path, 'utf8'))
  expect(queue.items[0].retry.eligible).toBe(true)
  fails = false
  const next = await refreshHour({ ...h.options, now: '2026-10-10T04:00:00.000Z', runId: 'run-2026-10-10T04' })
  expect(next.notification.scope.receipts[0].status).toBe('success')
  expect(h.posted).toHaveLength(1)
  const third = await refreshHour({ ...h.options, now: '2026-10-10T05:00:00.000Z', runId: 'run-2026-10-10T05' })
  expect(third.notification.scope.receipts).toEqual([])
  expect(h.posted).toHaveLength(1)
})

it('ignores presentation-only summary whitespace but announces meaningful summary and type changes', async () => {
  const source = bundle('BI-2', { components: [], summary: 'Customer enhancement request', issuetype: { name: 'Story' } })
  const h = await harness([source])
  const first = await refreshHour(h.options)
  expect(first.notification.scope.receipts.map((receipt) => receipt.status)).toEqual(['success'])
  expect(h.posted).toHaveLength(1)
  expect(JSON.stringify(h.posted[0])).toContain('Story')

  source.issue.fields.summary += ' '
  source.issue.fields.updated = '2026-10-10T04:00:00.000Z'
  const whitespaceOnly = await refreshHour({ ...h.options, now: source.issue.fields.updated, runId: 'run-2026-10-10T04' })
  expect(whitespaceOnly.notification.scope.receipts).toEqual([])
  expect(h.posted).toHaveLength(1)
  const retained = JSON.parse(await readFile(whitespaceOnly.notification.scope.path, 'utf8'))
  expect(retained.items).toHaveLength(1)
  expect(retained.items[0]).toMatchObject({ status: 'delivered' })

  source.issue.fields.summary = 'Customer enhancement request revised'
  source.issue.fields.updated = '2026-10-10T05:00:00.000Z'
  const meaningfulSummary = await refreshHour({ ...h.options, now: source.issue.fields.updated, runId: 'run-2026-10-10T05' })
  expect(meaningfulSummary.notification.scope.receipts.map((receipt) => receipt.status)).toEqual(['success'])
  expect(h.posted).toHaveLength(2)
  expect(JSON.stringify(h.posted[1])).toContain('Customer enhancement request revised')

  source.issue.fields.issuetype.name = 'Defect'
  source.issue.fields.updated = '2026-10-10T06:00:00.000Z'
  const materialType = await refreshHour({ ...h.options, now: source.issue.fields.updated, runId: 'run-2026-10-10T06' })
  expect(materialType.notification.scope.receipts.map((receipt) => receipt.status)).toEqual(['success'])
  expect(h.posted).toHaveLength(3)
  expect(JSON.stringify(h.posted[2])).toContain('Defect')
})

it('replaces an undelivered obsolete verdict with the current material ownership change', async () => {
  const source = bundle('BI-2', { components: [] })
  const h = await harness([source])
  const post = h.options.clients.postAdaptiveCard
  h.options.clients = { postAdaptiveCard: async () => { throw new Error('503 unavailable') } }
  await refreshHour(h.options)
  source.issue.fields.customfield_project = { value: 'EXTERNAL' }
  source.issue.fields.updated = '2026-10-10T04:00:00.000Z'
  h.options.clients = { postAdaptiveCard: post }
  const next = await refreshHour({ ...h.options, now: '2026-10-10T04:00:00.000Z', runId: 'run-2026-10-10T04' })
  expect(next.notification.scope.receipts).toHaveLength(1)
  expect(h.posted).toHaveLength(1)
  expect(JSON.stringify(h.posted[0])).toContain('Out of scope')
  expect(JSON.stringify(h.posted[0])).not.toContain('Needs scope review')
})

it('keeps an initial null baseline silent and recovers a missing configured webhook', async () => {
  const h = await harness([bundle('BI-2', { components: [] })], { baseline: false })
  const first = await refreshHour(h.options)
  expect(first.notification.scope.skipped).toBe('no_previous_projection')
  await refreshHour({ ...h.options, runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })
  expect(h.posted).toEqual([])
  const empty = await harness([bundle('BI-2', { components: [] })])
  const skipped = await refreshHour({ ...empty.options, clients: {}, env: {} })
  expect(skipped.notification.scope.receipts[0]).toMatchObject({ status: 'skipped', reason: 'missing_webhook' })
  await refreshHour({ ...empty.options, runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })
  expect(empty.posted).toHaveLength(1)
})

it('announces each recurring material transition once but ignores source revision-only changes', async () => {
  const source = bundle('BI-2', { components: [] })
  const h = await harness([source])
  await refreshHour(h.options)
  for (const [hour, team] of [['04', 'EXTERNAL'], ['05', undefined], ['06', 'EXTERNAL']]) {
    source.issue.fields.customfield_project = team ? { value: team } : undefined
    source.issue.fields.updated = `2026-10-10T${hour}:00:00.000Z`
    await refreshHour({ ...h.options, runId: `run-2026-10-10T${hour}`, now: source.issue.fields.updated })
  }
  expect(h.posted).toHaveLength(4)
  source.issue.fields.updated = '2026-10-10T07:00:00.000Z'
  await refreshHour({ ...h.options, runId: 'run-2026-10-10T07', now: source.issue.fields.updated })
  expect(h.posted).toHaveLength(4)
})
