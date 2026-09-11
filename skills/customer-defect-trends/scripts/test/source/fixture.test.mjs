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

  it('searchJqlPages filters Feature and parent Defect queries without changing population issuetype searches', async () => {
    const adapter = createFixtureAdapter({
      issues: [
        { key: 'BCFR-S001', fields: { summary: 'customer' } },
        { key: 'FEAT-1', fields: { issuetype: { name: 'Feature' }, summary: 'feat' } },
        { key: 'T-1', fields: { issuetype: { name: 'Defect' }, parent: { key: 'FEAT-1' } } },
        { key: 'STORY-1', fields: { issuetype: { name: 'Story' }, parent: { key: 'FEAT-1' } } },
        { key: 'TASK-1', fields: { issuetype: { name: 'Task' }, parent: { key: 'FEAT-2' } } },
      ],
    })
    const population = await adapter.searchJqlPages({}, {
      jql: 'issuetype = Defect AND cf[10355] IS NOT EMPTY AND project IN (BCFR)',
    })
    expect(population.issues.map((row) => row.key)).toEqual([
      'BCFR-S001',
      'FEAT-1',
      'T-1',
      'STORY-1',
      'TASK-1',
    ])
    const features = await adapter.searchJqlPages({}, {
      jql: '"Release[Version Picker (single version)]" = 25.12 AND type = Feature',
    })
    expect(features.issues.map((row) => row.key)).toEqual(['FEAT-1'])
    const defects = await adapter.searchJqlPages({}, {
      jql: 'parent in (FEAT-1) AND type = Defect',
    })
    expect(defects.issues.map((row) => row.key)).toEqual(['T-1'])
    const stories = await adapter.searchJqlPages({}, {
      jql: 'parent in (FEAT-1, FEAT-2) AND type IN (Story, Task)',
    })
    expect(stories.issues.map((row) => row.key)).toEqual(['STORY-1', 'TASK-1'])
  })
})
