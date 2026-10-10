import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness } from '../biIntake/fixtures.mjs'
import { customerJourney, managed, outside, unclear } from '../biIntake/journey-fixtures.mjs'

it.each(['Defect', 'Story'])('cancels obsolete pending %s attention when ownership leaves managed scope', async (type) => {
  const source = bundle('BI-1', { issuetype: { name: type } })
  const h = await harness([source])
  await refreshHour({ ...h.options, clients: { postAdaptiveCard: async () => { throw new Error('503 fixture') } } })
  const attentionPath = join(h.outputDir, 'runtime/hours/attention-notices.json')
  expect(JSON.parse(await readFile(attentionPath, 'utf8')).items[0].retry.eligible).toBe(true)
  source.issue.fields = { ...source.issue.fields, ...outside }
  await refreshHour({ ...h.options, runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })
  expect(JSON.parse(await readFile(attentionPath, 'utf8')).items).toEqual([])
  await refreshHour({ ...h.options, runId: 'run-2026-10-10T05', now: '2026-10-10T05:00:00.000Z' })
  expect(h.posted).toHaveLength(1)
  expect(JSON.stringify(h.posted[0])).toContain('Out of scope')
  const content = h.posted[0].attachments[0].content
  const blob = JSON.stringify(h.posted[0])
  expect(blob).toContain('Out of scope · entered')
  expect(content.actions).toBeUndefined()
  const emails = (content.msteams?.entities ?? []).map((entity) => entity.mentioned.id)
  if (type === 'Story') {
    expect(blob).toContain('Story · Customer enhancement')
    expect(blob).not.toMatch(/<at|&lt;at/)
    expect(emails).toEqual([])
    return
  }
  expect(emails).toEqual(['yaolli@microstrategy.com'])
})

it('announces recurring scope dispositions with identical Jira revision once per material occurrence', async () => {
  const j = await customerJourney('Story')
  await j.refresh()
  for (const patch of [outside, unclear, outside, managed, unclear]) await j.refresh(patch)
  const cards = j.h.posted.filter((card) => JSON.stringify(card).includes('BI-1'))
  expect(cards).toHaveLength(6)
  expect(cards.filter((card) => JSON.stringify(card).includes('Out of scope'))).toHaveLength(2)
  await j.refresh()
  expect(j.h.posted.filter((card) => JSON.stringify(card).includes('BI-1'))).toHaveLength(6)
})
