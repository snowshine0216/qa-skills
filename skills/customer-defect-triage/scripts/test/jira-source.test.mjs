import { describe, expect, it, vi } from 'vitest'
import {
  buildChangedScopeJql,
  buildOpenScopeJql,
  buildStaleScopeJql,
  fetchCompleteIssues,
  fetchStaleIssues,
  resolveRequiredFields,
} from '../lib/jira-source.mjs'
import { getAllIssueChangelog, getAllIssueComments, searchJqlPages } from '../../../../lib/jira/client.mjs'
import { LIVE_SOURCE_PROJECTS } from '../lib/source-scope.mjs'

const SOURCE = {
  issueType: 'Defect',
  projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'],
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
    executiveEscalation: {
      catalogName: 'Executive Escalation',
      jqlName: 'Executive Escalation[Select List (single choice)]',
    },
  },
  unscheduledRelease: 'Unscheduled',
}

describe('resolveRequiredFields', () => {
  const jiraFields = [
    { id: 'customfield_1', name: 'Affected Customers' },
    { id: 'customfield_2', name: 'Latest Status' },
    { id: 'customfield_3', name: 'Release' },
    { id: 'customfield_4', name: 'Executive Escalation' },
  ]

  it('maps every exact field name to its environment-specific ID', () => {
    expect(resolveRequiredFields(jiraFields, SOURCE.requiredFields)).toEqual({
      affectedCustomers: 'customfield_1',
      latestStatus: 'customfield_2',
      release: 'customfield_3',
      executiveEscalation: 'customfield_4',
    })
  })

  it('fails closed when a required field is missing or ambiguous', () => {
    expect(() => resolveRequiredFields(jiraFields.slice(1), SOURCE.requiredFields))
      .toThrow('Required Jira field "Affected Customers" was not found')
    expect(() => resolveRequiredFields([...jiraFields, jiraFields[0]], SOURCE.requiredFields))
      .toThrow('Required Jira field "Affected Customers" is ambiguous')
  })

  it('fails closed when a stable catalog ID does not match its expected name', () => {
    const stable = {
      required: { catalogName: 'Affected Customers', fieldId: 'customfield_10355' },
    }
    expect(() => resolveRequiredFields([
      { id: 'customfield_10355', name: 'Wrong Field' },
      { id: 'customfield_99999', name: 'Affected Customers' },
    ], stable)).toThrow('Required Jira field "Affected Customers" must use stable ID "customfield_10355"')
  })
})

describe('source JQL', () => {
  it.each([
    ['missing', undefined],
    ['blank', ''],
    ['empty object', {}],
    ['catalog-only object', { catalogName: 'Executive Escalation' }],
    ['empty JQL name', { jqlName: '' }],
    ['whitespace-only JQL name', { jqlName: '  ' }],
  ])('rejects a %s executive escalation field instead of falling back to the unscheduled-only scope', (_label, executiveEscalation) => {
    const requiredFields = { ...SOURCE.requiredFields, executiveEscalation }

    expect(() => buildOpenScopeJql({ ...SOURCE, requiredFields }))
      .toThrow('Required Jira field "executiveEscalation" must be configured')
  })

  it('builds the open executive-escalation-or-unscheduled-or-empty customer defect scope', () => {
    expect(buildOpenScopeJql(SOURCE)).toBe(
      'issuetype = "Defect" AND statusCategory != Done ' +
      'AND "affected customers[paragraph]" IS NOT EMPTY ' +
      'AND project IN (BCFR, BCED, BCDA, BCVE, BCIN) ' +
      'AND ("Executive Escalation[Select List (single choice)]" = "Yes" ' +
      'OR "Release[Version Picker (single version)]" = "Unscheduled" ' +
      'OR "Release[Version Picker (single version)]" IS EMPTY) ' +
      'ORDER BY updated ASC, key ASC'
    )
  })

  it('includes Done and all release values in the deterministic changed scope', () => {
    const result = buildChangedScopeJql(SOURCE, '2026-08-03T00:00:59.000Z')

    expect(result).toBe(
      'issuetype = "Defect" ' +
      'AND "affected customers[paragraph]" IS NOT EMPTY ' +
      'AND project IN (BCFR, BCED, BCDA, BCVE, BCIN) ' +
      'AND updated >= "2026-08-03 00:00" ORDER BY updated ASC, key ASC'
    )
    expect(result).not.toContain('statusCategory')
    expect(result).not.toContain('Release[')
  })

  it('escapes quotes and backslashes in configured JQL values', () => {
    const special = { ...SOURCE, projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCXX'] }
    expect(() => buildOpenScopeJql(special)).toThrow('Source scope must be exactly')
  })

  it('builds the stale 14-day customer-defect scope without escalation or unscheduled filters', () => {
    expect(buildStaleScopeJql(SOURCE, { days: 14 })).toBe(
      'issuetype = "Defect" AND statusCategory != Done ' +
      'AND "affected customers[paragraph]" IS NOT EMPTY ' +
      'AND project IN (BCFR, BCED, BCDA, BCVE, BCIN) ' +
      'AND updated <= -14d ORDER BY updated ASC, key ASC'
    )
    expect(buildStaleScopeJql(SOURCE, { days: 14 })).not.toContain('Executive Escalation')
    expect(buildStaleScopeJql(SOURCE, { days: 14 })).not.toContain('Unscheduled')
    expect(buildStaleScopeJql(SOURCE)).toBe(buildStaleScopeJql(SOURCE, { days: 14 }))
  })

  it.each([
    ['open', (config) => buildOpenScopeJql(config)],
    ['changed', (config) => buildChangedScopeJql(config, '2026-08-03T00:00:59.000Z')],
    ['stale', (config) => buildStaleScopeJql(config, { days: 14 })],
  ])('includes BCSA once in the live-six %s scope', (_label, buildJql) => {
    const live = { ...SOURCE, projects: [...LIVE_SOURCE_PROJECTS] }
    const jql = buildJql(live)
    expect(jql).toContain('project IN (BCFR, BCED, BCDA, BCVE, BCIN, BCSA)')
    expect(jql.split('BCSA')).toHaveLength(2)
  })
})

describe('fetchCompleteIssues', () => {
  it('exhausts search, comment, and changelog pages before handing a hydrated issue to normalization', async () => {
    const events = []
    const request = vi.fn(async (_config, method, path, body) => {
      events.push(`${method} ${path}${body?.nextPageToken ? ` ${body.nextPageToken}` : ''}`)
      if (path === '/rest/api/3/search/jql') {
        return body.nextPageToken ? { issues: [{ key: 'BCDA-1' }] } : { issues: [], nextPageToken: 'next' }
      }
      if (path.includes('/comment?startAt=0')) return { total: 2, comments: [{ id: 'c1' }] }
      if (path.includes('/comment?startAt=1')) return { total: 2, comments: [{ id: 'c2' }] }
      if (path.includes('/changelog?startAt=0')) return { total: 2, values: [{ id: 'h1' }] }
      return { total: 2, values: [{ id: 'h2' }] }
    })
    const result = await fetchCompleteIssues({}, SOURCE, { since: '2026-08-03T00:00:00.000Z' }, {
      getJiraFields: async () => [
        { id: 'customers', name: 'Affected Customers' }, { id: 'latest', name: 'Latest Status' }, { id: 'release', name: 'Release' },
        { id: 'escalation', name: 'Executive Escalation' },
      ],
      searchJqlPages: (config, body) => searchJqlPages(config, body, { request }),
      getIssue: async () => ({ key: 'BCDA-1', fields: { updated: '2026-08-03T01:00:00.000Z' } }),
      getAllIssueComments: (config, key) => getAllIssueComments(config, key, { request, pageSize: 1 }),
      getAllIssueChangelog: (config, key) => getAllIssueChangelog(config, key, { request, pageSize: 1 }),
    })

    expect(result.issues[0].comments).toEqual([{ id: 'c1' }, { id: 'c2' }])
    expect(result.issues[0].changelog).toEqual([{ id: 'h1' }, { id: 'h2' }])
    expect(events).toEqual(expect.arrayContaining([
      'POST /rest/api/3/search/jql', 'POST /rest/api/3/search/jql next',
      'GET /rest/api/3/issue/BCDA-1/comment?startAt=0&maxResults=1',
      'GET /rest/api/3/issue/BCDA-1/comment?startAt=1&maxResults=1',
      'GET /rest/api/3/issue/BCDA-1/changelog?startAt=0&maxResults=1',
      'GET /rest/api/3/issue/BCDA-1/changelog?startAt=1&maxResults=1',
    ]))
  })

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
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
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
      executiveEscalation: 'escalation',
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

  it('hydrates extra JQL hits and additional keys without changing the default two-search path', async () => {
    const search = vi.fn()
      .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], pageCount: 1 })
      .mockResolvedValueOnce({ issues: [{ key: 'BCDA-2' }], pageCount: 1 })
      .mockResolvedValueOnce({ issues: [{ key: 'BCIN-9182' }], pageCount: 1 })
    const getIssue = vi.fn(async (_config, key) => ({ key, fields: { updated: '2026-07-20T00:00:00.000Z' } }))
    const deps = {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: search,
      getIssue,
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
    }

    const extra = await fetchCompleteIssues({}, SOURCE, {
      since: '2026-08-03T00:00:00.000Z',
      extraJql: buildStaleScopeJql(SOURCE, { days: 14 }),
      additionalKeys: ['BCVE-9312'],
    }, deps)
    expect(search).toHaveBeenCalledTimes(3)
    expect(search.mock.calls[2][1].jql).toContain('updated <= -14d')
    expect(search.mock.calls[2][1].jql).not.toContain('Executive Escalation')
    expect(extra.issues.map(({ issue }) => issue.key).toSorted())
      .toEqual(['BCDA-1', 'BCDA-2', 'BCIN-9182', 'BCVE-9312'])

    search.mockClear()
    search
      .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], pageCount: 1 })
      .mockResolvedValueOnce({ issues: [{ key: 'BCDA-2' }], pageCount: 1 })
    const baseline = await fetchCompleteIssues({}, SOURCE, {
      since: '2026-08-03T00:00:00.000Z',
    }, deps)
    expect(search).toHaveBeenCalledTimes(2)
    expect(baseline.issues.map(({ issue }) => issue.key).toSorted()).toEqual(['BCDA-1', 'BCDA-2'])
  })
})

describe('fetchStaleIssues', () => {
  it('searches only the stale JQL and hydrates those keys', async () => {
    const search = vi.fn().mockResolvedValue({ issues: [{ key: 'BCIN-9182' }, { key: 'BCVE-9312' }], pageCount: 1 })
    const getIssue = vi.fn(async (_config, key) => ({ key, fields: { updated: '2026-07-20T00:00:00.000Z' } }))
    const result = await fetchStaleIssues({}, SOURCE, { days: 14 }, {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: search,
      getIssue,
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
    })

    expect(search).toHaveBeenCalledTimes(1)
    expect(search.mock.calls[0][1].jql).toBe(buildStaleScopeJql(SOURCE, { days: 14 }))
    expect(result.issues.map(({ issue }) => issue.key)).toEqual(['BCIN-9182', 'BCVE-9312'])
    expect(getIssue.mock.calls.map((call) => call[1]).sort()).toEqual(['BCIN-9182', 'BCVE-9312'])
  })
})
