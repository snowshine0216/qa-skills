import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import { fields } from './fixtures.mjs'
import { customerJourney, managed, outside, unclear, closed, open, CSS, humanComment } from './journey-fixtures.mjs'

const rowOf = (result) => result.projection.rows.find((row) => row.issueKey === 'BI-1')
const viewOf = (result) => buildTriageViewModel({ projection: result.projection })
const biCards = (h) => h.posted.filter((card) => JSON.stringify(card).includes('BI-1'))

async function retryAndTransitions(journey) {
  const { h, refresh } = journey
  const initial = await refresh({}, { deliveryFailure: true })
  expect(initial.notification.scope.receipts[0].status).toBe('uncertain')
  await refresh()
  expect(biCards(h)).toHaveLength(1)
  const entered = await refresh(managed, { deliveryFailure: true })
  expect(rowOf(entered)).toMatchObject({ inTriage: true, proposedQePOC: null,
    assignmentPolicy: { allowed: false }, scopeAssessment: { verdict: 'in-scope' } })
  await refresh()
  expect(biCards(h)).toHaveLength(2)
  const outsideResult = await refresh(outside)
  expect(viewOf(outsideResult).othersRows).toHaveLength(1)
  await refresh(unclear)
  const recurring = await refresh(managed)
  expect(viewOf(recurring).rows.map((row) => row.issueKey).sort()).toEqual(['BCFR-1', 'BI-1'])
  expect(biCards(h)).toHaveLength(5)
  await refresh()
  expect(biCards(h)).toHaveLength(5)
  return recurring
}

async function lifecycleAndClosure(journey, previous) {
  const { h, refresh } = journey
  const cosmetic = await refresh({ updated: '2026-10-10T10:00:00.000Z', summary: 'Library request <at>CSS</at> @QE' })
  expect(rowOf(cosmetic).lastMeaningfulProgressAt).toBe(rowOf(previous).lastMeaningfulProgressAt)
  const inactive = await refresh({ [fields.release.fieldId]: { name: 'Scheduled' } })
  expect(rowOf(inactive)).toMatchObject({ inTriage: false, scopeAssessment: { verdict: 'in-scope' } })
  expect(viewOf(inactive).othersRows).toEqual([])
  const processed = await refresh({ [fields.release.fieldId]: { name: 'Unscheduled' } }, { comments: [humanComment] })
  expect(rowOf(processed).processedBy).toEqual([])
  expect(rowOf(processed).latestComment.excerpt).toContain('Investigated the customer request')
  expect(rowOf(processed).lastMeaningfulProgressAt).toBe(humanComment.created)
  expect(rowOf(processed).needsAttention).toBe(false)
  expect(viewOf(processed).othersRows).toEqual([])
  const afterWork = await refresh(outside)
  expect(rowOf(afterWork).processedBy).toEqual(rowOf(processed).processedBy)
  expect(viewOf(afterWork).othersRows).toHaveLength(1)
  const count = biCards(h).length
  const removed = await refresh(closed)
  expect(viewOf(removed).othersRows).toEqual([])
  expect(rowOf(removed)).toBeUndefined()
  expect(biCards(h)).toHaveLength(count)
  await refresh({ ...unclear, ...open })
  expect(biCards(h)).toHaveLength(count)
  const membership = await refresh({ [fields.affectedCustomers.fieldId]: '' })
  expect(rowOf(membership)).toBeUndefined()
  expect(membership.bi.trackedKeys).toEqual([])
  expect(biCards(h)).toHaveLength(count)
  return afterWork
}

it.each(['Defect', 'Story'])('replays %s ownership, retries, lifecycle and tracked reconciliation without stale tags', async (type) => {
  const journey = await customerJourney(type)
  const active = await retryAndTransitions(journey)
  const processedOutside = await lifecycleAndClosure(journey, active)
  const row = rowOf(processedOutside)
  expect(row).toMatchObject({ issueKey: 'BI-1', project: { key: 'BI' }, issueType: type,
    customerIssueKind: type === 'Story' ? 'enhancement' : 'defect', currentAssignee: { accountId: CSS } })
  const snapshot = JSON.parse(await readFile(processedOutside.bi.snapshotPath, 'utf8'))
  expect(snapshot.records[0].sourceRevision).toBe(row.sourceRevision)
  expect(snapshot.records[0].source.fields.affectedCustomersPresent).toBe(true)
  expect(row.affectedCustomers).toBe('Acme')
  expect(snapshot.records[0].scopeAssessment).toEqual(row.scopeAssessment)
  const queue = JSON.parse(await readFile(join(journey.h.outputDir, 'runtime/hours/attention-notices.json'), 'utf8'))
  expect(queue.items.filter((item) => item.issueKey === 'BI-1')).toHaveLength(2)
  expect(queue.items.every((item) => item.status === 'delivered')).toBe(true)
  expect(journey.h.posted.filter((card) => JSON.stringify(card).includes('BCFR-1'))).toHaveLength(1)
  for (const card of biCards(journey.h)) {
    const text = JSON.stringify(card)
    if (/Out of scope|Needs scope review/.test(text)) {
      expect(text).not.toContain('lizhu@')
      if (type === 'Story') {
        expect(text).not.toMatch(/<at|&lt;at|Mentions:/i)
        expect(card.attachments[0].content.msteams?.entities ?? []).toEqual([])
      } else {
        expect(text).toContain('yaolli@microstrategy.com')
      }
    } else {
      expect(text).not.toContain('lizhu@')
      if (type === 'Story') {
        expect(text).not.toContain('yaolli@microstrategy.com')
        expect(card.attachments[0].content.msteams?.entities ?? []).toEqual([])
      } else {
        expect(text).toContain('yaolli@microstrategy.com')
      }
    }
    expect(text).toContain(type)
    expect(text).not.toMatch(/proven regression|root cause identified/i)
  }
  expect(journey.h.requests.filter((r) => r.jql.includes('project = BI'))
    .every((r) => !r.jql.includes('statusCategory = Done'))).toBe(true)
})
