import { JSDOM } from 'jsdom'
import { expect, it } from 'vitest'
import { renderHumanReview } from '../../../static/render-human-review.mjs'

const row = { issueKey: 'BCDA-1', summary: 'Fixture', jiraUrl: 'https://jira.test/BCDA-1',
  label: 'Customer defect', facts: [{ title: 'AI proposal', value: 'QE One' }] }
const render = (rows) => new JSDOM(renderHumanReview({ totalCount: rows.length, matchingCount: rows.length,
  page: 1, pages: 1, snapshot: { id: 'a'.repeat(64), asOf: '2026-10-26T01:00:00.000Z' }, rows }, { q: '' })).window.document

it('labels both scheduling kinds and shows their retained explanation without interpreting source markup', () => {
  const document = render([{ ...row, schedulingKind: 'ai-proposed', schedulingExplanation: 'AI proposed · <b>QE One</b>' },
    { ...row, issueKey: 'BCDA-2', schedulingKind: 'human-review', schedulingExplanation: 'Human review · missing evidence' }])
  expect(document.querySelector('h2').textContent).toBe('Needs AI or human schedule')
  const cards = [...document.querySelectorAll('.review-card')]
  expect(cards[0].textContent).toContain('AI proposed · <b>QE One</b>')
  expect(cards[0].querySelector('b')).toBeNull()
  expect(cards[1].textContent).toContain('Human review · missing evidence')
})

it('renders old immutable rows without new scheduling fields', () => {
  const document = render([row])
  expect(document.querySelector('.review-card').textContent).toContain('Human review · human scheduling review required')
})
