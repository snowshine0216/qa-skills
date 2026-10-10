import { expect } from 'vitest'

const emailsOf = (card) => (card.msteams?.entities ?? []).map((entity) => entity.mentioned.id)

export const assertScopeNotice = (posted, row, verdict) => {
  const payload = posted.find((item) => JSON.stringify(item).includes(row.issueKey))
  expect(payload).toBeDefined()
  const card = payload.attachments[0].content
  const blob = JSON.stringify(card)
  expect(blob).toContain(`${verdict} · entered`)
  expect(blob).toContain(row.scopeAssessment.reason)
  expect(blob).toContain('Company / customers')
  expect(blob).toContain('Issue type')
  expect(blob).toContain('Scope verdict')
  expect(blob).not.toContain('AI proposal')
  expect(blob).not.toContain('Category')
  expect(blob).not.toMatch(/Action\.(Submit|OpenUrl)/)
  expect(card.actions).toBeUndefined()
  if (row.issueType === 'Story') {
    expect(blob).toContain('Story · Customer enhancement')
    expect(blob).not.toMatch(/<at|&lt;at|Mentions:/i)
    expect(emailsOf(card)).toEqual([])
    return
  }
  expect(blob).toContain(row.issueType)
  expect(emailsOf(card)).toEqual(['yaolli@microstrategy.com'])
  expect(blob).toContain('<at>yaolli@microstrategy.com</at>')
  expect(blob).not.toContain('lizhu@')
}
