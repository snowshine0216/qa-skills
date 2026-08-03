import { describe, expect, it, vi } from 'vitest'
import {
  buildChangedScopeJql,
  buildOpenScopeJql,
  fetchCompleteIssues,
  resolveRequiredFields,
} from '../lib/jira-source.mjs'

const SOURCE = {
  issueType: 'Defect',
  projects: ['BI-Framework CTC', 'BI-Engine CTC'],
  requiredFields: {
    affectedCustomers: {
      catalogName: 'Affected Customers',
      jqlName: 'affected customers[paragraph]',
    },
    latestStatus: {
      catalogName: 'Latest Status',
      jqlName: 'Latest Status[Paragraph]',
    },
    release: {
      catalogName: 'Release',
      jqlName: 'Release[Version Picker (single version)]',
    },
  },
  unscheduledRelease: 'Unscheduled',
}

describe('resolveRequiredFields', () => {
  const jiraFields = [
    { id: 'customfield_1', name: 'Affected Customers' },
    { id: 'customfield_2', name: 'Latest Status' },
    { id: 'customfield_3', name: 'Release' },
  ]

  it('maps every exact field name to its environment-specific ID', () => {
    expect(resolveRequiredFields(jiraFields, SOURCE.requiredFields)).toEqual({
      affectedCustomers: 'customfield_1',
      latestStatus: 'customfield_2',
      release: 'customfield_3',
    })
  })

  it('fails closed when a required field is missing or ambiguous', () => {
    expect(() => resolveRequiredFields(jiraFields.slice(1), SOURCE.requiredFields))
      .toThrow('Required Jira field "Affected Customers" was not found')
    expect(() => resolveRequiredFields([...jiraFields, jiraFields[0]], SOURCE.requiredFields))
      .toThrow('Required Jira field "Affected Customers" is ambiguous')
  })
})

describe('source JQL', () => {
  it('builds the open, unscheduled-or-empty customer defect scope', () => {
    expect(buildOpenScopeJql(SOURCE)).toBe(
      'issuetype = "Defect" AND statusCategory != Done ' +
      'AND "affected customers[paragraph]" IS NOT EMPTY ' +
      'AND project IN ("BI-Framework CTC", "BI-Engine CTC") ' +
      'AND ("Release[Version Picker (single version)]" = "Unscheduled" ' +
      'OR "Release[Version Picker (single version)]" IS EMPTY) ' +
      'ORDER BY updated ASC, key ASC'
    )
  })

  it('includes Done and all release values in the deterministic changed scope', () => {
    const result = buildChangedScopeJql(SOURCE, '2026-08-03T00:00:59.000Z')

    expect(result).toBe(
      'issuetype = "Defect" ' +
      'AND "affected customers[paragraph]" IS NOT EMPTY ' +
      'AND project IN ("BI-Framework CTC", "BI-Engine CTC") ' +
      'AND updated >= "2026-08-03 00:00" ORDER BY updated ASC, key ASC'
    )
    expect(result).not.toContain('statusCategory')
    expect(result).not.toContain('Release[')
  })

  it('escapes quotes and backslashes in configured JQL values', () => {
    const special = { ...SOURCE, projects: ['BI "Core" \\ CTC'] }
    expect(buildOpenScopeJql(special)).toContain('"BI \\"Core\\" \\\\ CTC"')
  })
})

describe('fetchCompleteIssues', () => {
  it('deduplicates all source keys before complete hydration and sorts revisions', async () => {
    const search = vi.fn()
      .mockResolvedValueOnce({ issues: [{ key: 'BCDA-2' }, { key: 'BCDA-1' }], pageCount: 1 })
      .mockResolvedValueOnce({ issues: [{ key: 'BCDA-3' }, { key: 'BCDA-2' }], pageCount: 2 })
    const revisions = {
      'BCDA-1': '2026-08-03T02:00:00.000Z',
      'BCDA-2': '2026-08-03T01:00:00.000Z',
      'BCDA-3': '2026-08-03T02:00:00.000Z',
      'BCDA-4': '2026-08-03T03:00:00.000Z',
    }
    const getIssue = vi.fn(async (_config, key) => ({ key, fields: { updated: revisions[key] } }))
    const getComments = vi.fn(async (_config, key) => [{ id: `comment-${key}` }])
    const getChangelog = vi.fn(async (_config, key) => [{ id: `history-${key}` }])
    const deps = {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
      ]),
      searchJqlPages: search,
      getIssue,
      getAllIssueComments: getComments,
      getAllIssueChangelog: getChangelog,
    }

    const result = await fetchCompleteIssues({}, SOURCE, {
      since: '2026-08-03T00:00:00.000Z',
      trackedOpenKeys: ['BCDA-3', 'BCDA-4', 'BCDA-4'],
    }, deps)

    expect(result.fieldIds).toEqual({
      affectedCustomers: 'customers', latestStatus: 'latest', release: 'release',
    })
    expect(result.issues.map(({ issue }) => issue.key))
      .toEqual(['BCDA-2', 'BCDA-1', 'BCDA-3', 'BCDA-4'])
    expect(getIssue.mock.calls.map((call) => call[1]).sort())
      .toEqual(['BCDA-1', 'BCDA-2', 'BCDA-3', 'BCDA-4'])
    expect(getComments).toHaveBeenCalledTimes(4)
    expect(getChangelog).toHaveBeenCalledTimes(4)
    expect(search).toHaveBeenCalledTimes(2)
    expect(search.mock.calls[1][1].jql).not.toContain('statusCategory')
    expect(result.queryEvidence).toEqual({ openPages: 1, changedPages: 2, distinctKeys: 4 })
  })
})
