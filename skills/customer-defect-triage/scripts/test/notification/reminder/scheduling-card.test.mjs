import { expect, it } from 'vitest'
import { createReminderSnapshot } from '../../../lib/snapshot/reminder.mjs'
import { buildCombinedReminderCard } from '../../../lib/notification/reminder/combinedCard.mjs'
import { projection, row } from '../../snapshot/fixtures.mjs'

const operationalBaseUrl = 'http://10.197.34.87:4319/'
const nextAt = '2026-11-23T01:00:00.000Z'
const snapshotFor = (count = 2) => createReminderSnapshot({ projection: projection(
  Array.from({ length: count }, (_, index) => row(`BCDA-${index + 1}`, {
    unscheduled: true, summary: index ? 'Human review issue' : '<at>Person</at> @Person AI issue',
    disposition: index ? 'human_review_required' : 'accepted',
    proposedQePOC: index ? null : { accountId: 'qe-1', displayName: 'QE One' },
    proposalWhy: { sentence: 'Matches dashboard ownership' },
  }))) })
const build = (snapshot) => buildCombinedReminderCard({ operationalBaseUrl, nextAt,
  sections: ['no-progress', 'human-review'].map((queue) => ({ queue, snapshot })) })

it('puts scheduling keys, summaries and explanations first, with compact progress and pinned operational links', () => {
  const snapshot = snapshotFor()
  const card = build(snapshot)
  expect(card.body[0].text).toBe('Needs AI or human schedule')
  const text = JSON.stringify(card.payload)
  expect(text).toContain('BCDA-1')
  expect(text).toContain('Person ＠Person AI issue')
  expect(text).toContain('AI proposed')
  expect(text).toContain('QE One')
  expect(text).toContain('Human review')
  expect(text).toContain('2 unique issues')
  expect(text).toContain('No progress ≥14 days · 2 issues')
  expect(text).not.toMatch(/<at>|msteams|Mentions|QE group counts/)
  for (const action of card.actions) {
    const url = new URL(action.url)
    expect(url.origin).toBe('http://10.197.34.87:4319')
    expect(url.searchParams.get('snapshot')).toBe(snapshot.id)
  }
})

it('truncates a large scheduling population with an omitted count and complete pinned detail link', () => {
  const card = build(snapshotFor(500))
  const text = JSON.stringify(card.payload)
  expect(Buffer.byteLength(text)).toBeLessThan(28_000)
  expect(text).toMatch(/\d+ more scheduling issues/)
  expect(card.actions[0]).toMatchObject({ title: 'Open all 500 scheduling issues' })
  expect(text).toContain('500 unique issues')
})

it('shrinks the preview further for multibyte explanations while retaining all-details access', () => {
  const snapshot = snapshotFor(100)
  const large = { ...snapshot, humanReview: snapshot.humanReview.map((item) => ({ ...item,
    summary: '界'.repeat(300), schedulingExplanation: '😀'.repeat(700) })) }
  const card = build(large)
  const previews = card.body.filter((block) => block.text?.includes('BCDA-'))
  expect(previews.length).toBeGreaterThan(0)
  expect(previews.length).toBeLessThan(20)
  expect(Buffer.byteLength(JSON.stringify(card.payload))).toBeLessThan(28_000)
  expect(card.actions[0].title).toBe('Open all 100 scheduling issues')
})

it('requires operational URL configuration before creating combined reminder links', () => {
  const snapshot = snapshotFor()
  const sections = ['no-progress', 'human-review'].map((queue) => ({ queue, snapshot }))
  expect(() => buildCombinedReminderCard({ sections, nextAt }))
    .toThrow('reminder_link_configuration_required')
})
