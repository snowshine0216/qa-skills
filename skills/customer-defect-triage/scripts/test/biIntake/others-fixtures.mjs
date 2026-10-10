import { expect } from 'vitest'

export const assertScopeNotice = (posted, row, verdict) => {
  const payload = posted.find((item) => JSON.stringify(item).includes(row.issueKey))
  expect(payload).toBeDefined()
  const card = payload.attachments[0].content
  expect(JSON.stringify(card)).toContain(verdict)
  expect(JSON.stringify(card)).toContain(row.scopeAssessment.reason)
  expect(JSON.stringify(card)).toContain(row.issueType)
  expect(JSON.stringify(card)).not.toMatch(/<at|&lt;at|@|Mentions:|Assign/i)
  expect(card.msteams?.entities ?? []).toEqual([])
  expect(card.actions).toEqual([expect.objectContaining({ type: 'Action.OpenUrl' })])
}
