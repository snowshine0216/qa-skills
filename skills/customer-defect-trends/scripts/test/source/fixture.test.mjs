import { describe, expect, it } from 'vitest'
import { createFixtureAdapter } from '../../lib/source/fixture.mjs'

describe('createFixtureAdapter', () => {
  it('returns a flat comment array from getAllIssueComments', async () => {
    const comments = [
      { body: 'first' },
      { body: 'second' },
    ]
    const adapter = createFixtureAdapter({
      issues: [{ key: 'BCFR-S001', fields: {} }],
      comments: { 'BCFR-S001': comments },
    })
    const all = await adapter.getAllIssueComments({}, 'BCFR-S001')
    expect(Array.isArray(all)).toBe(true)
    expect(all).toEqual(comments)
    expect(all).not.toHaveProperty('comments')
    expect(await adapter.getIssueComments({}, 'BCFR-S001')).toEqual({ comments })
  })
})
