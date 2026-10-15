import { describe, expect, it, vi } from 'vitest'
import {
  buildChangedScopeJql,
  buildOpenScopeJql,
  buildStaleScopeJql,
  fetchCompleteIssues,
  fetchStaleIssues,
  formatJiraMinute,
  JIRA_HYDRATE_CONCURRENCY,
  resolveRequiredFields,
} from '../lib/jira-source.mjs'
import { getAllIssueChangelog, getAllIssueComments, searchJqlPages } from '../../../../lib/jira/client.mjs'
import { JIRA_HYDRATE_DEFAULT_RETRY_AFTER_MS, JIRA_HYDRATE_MAX_RETRY_AFTER_MS } from '../lib/jiraSource/retry.mjs'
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

describe('formatJiraMinute', () => {
  it('floors a UTC instant to the Jira account minute', () => {
    expect(formatJiraMinute('2026-10-12T04:00:05.987Z', 'America/New_York')).toBe('2026-10-12 00:00')
    expect(formatJiraMinute('2026-10-12T04:00:05.987Z', 'UTC')).toBe('2026-10-12 04:00')
    expect(formatJiraMinute('2026-01-15T05:00:05.000Z', 'America/New_York')).toBe('2026-01-15 00:00')
  })

  it('rejects a missing, blank, invalid timezone or an invalid timestamp', () => {
    expect(() => formatJiraMinute('2026-10-12T04:00:05.987Z')).toThrow()
    expect(() => formatJiraMinute('2026-10-12T04:00:05.987Z', '')).toThrow()
    expect(() => formatJiraMinute('2026-10-12T04:00:05.987Z', 'Not/AZone')).toThrow()
    expect(() => formatJiraMinute('not-a-timestamp', 'UTC')).toThrow()
  })
})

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

  it('formats the changed-scope watermark in the Jira account zone', () => {
    const result = buildChangedScopeJql(SOURCE, '2026-10-12T04:00:05.987Z', 'America/New_York')

    expect(result).toContain('updated >= "2026-10-12 00:00"')
  })

  it('includes Done and all release values in the deterministic changed scope', () => {
    const result = buildChangedScopeJql(SOURCE, '2026-08-03T00:00:59.000Z', 'UTC')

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
    ['changed', (config) => buildChangedScopeJql(config, '2026-08-03T00:00:59.000Z', 'UTC')],
    ['stale', (config) => buildStaleScopeJql(config, { days: 14 })],
  ])('includes BCSA and QAC once in the live-seven %s scope', (_label, buildJql) => {
    const live = { ...SOURCE, projects: [...LIVE_SOURCE_PROJECTS] }
    const jql = buildJql(live)
    expect(jql).toContain('project IN (BCFR, BCED, BCDA, BCVE, BCIN, BCSA, QAC)')
    expect(jql.split('BCSA')).toHaveLength(2)
    expect(jql.split('QAC')).toHaveLength(2)
  })

  it('includes Urgent Research in live-seven open JQL and leaves sealed five JQL unchanged', () => {
    const live = buildOpenScopeJql({ ...SOURCE, projects: [...LIVE_SOURCE_PROJECTS] })
    const five = buildOpenScopeJql(SOURCE)
    expect(live).toContain(
      '"Release[Version Picker (single version)]" IN ("Unscheduled", "Urgent Research")',
    )
    expect(live).toContain('QAC')
    expect(five).toBe(
      'issuetype = "Defect" AND statusCategory != Done ' +
      'AND "affected customers[paragraph]" IS NOT EMPTY ' +
      'AND project IN (BCFR, BCED, BCDA, BCVE, BCIN) ' +
      'AND ("Executive Escalation[Select List (single choice)]" = "Yes" ' +
      'OR "Release[Version Picker (single version)]" = "Unscheduled" ' +
      'OR "Release[Version Picker (single version)]" IS EMPTY) ' +
      'ORDER BY updated ASC, key ASC',
    )
    expect(five).not.toContain('QAC')
    expect(five).not.toContain('Urgent Research')
    expect(buildChangedScopeJql({ ...SOURCE, projects: [...LIVE_SOURCE_PROJECTS] }, '2026-08-03T00:00:59.000Z', 'UTC'))
      .not.toContain('Urgent Research')
  })

  it('keeps child-project search Defect-only until includeEscalatedAndStories is on', () => {
    const live = { ...SOURCE, projects: [...LIVE_SOURCE_PROJECTS] }
    const enabled = { ...live, includeEscalatedAndStories: true }
    const types = 'issuetype IN ("Defect", "Story")'
    expect(buildOpenScopeJql(live)).toContain('issuetype = "Defect"')
    expect(buildOpenScopeJql(live)).not.toContain('issuetype = "Story"')
    expect(buildOpenScopeJql(enabled)).toContain(types)
    expect(buildOpenScopeJql(enabled)).not.toContain('issuetype = "Story" AND')
    expect(buildChangedScopeJql(enabled, '2026-08-03T00:00:59.000Z', 'UTC')).toContain(types)
    expect(buildChangedScopeJql(live, '2026-08-03T00:00:59.000Z', 'UTC')).not.toContain('issuetype = "Story"')
  })
})

describe('fetchCompleteIssues', () => {
  it('resolves a missing account zone from myself before the changed-scope query', async () => {
    const request = vi.fn(async () => ({ timeZone: 'America/New_York' }))
    const search = vi.fn()
      .mockResolvedValueOnce({ issues: [], pageCount: 1 })
      .mockResolvedValueOnce({ issues: [], pageCount: 1 })
    await fetchCompleteIssues({ baseUrl: 'https://jira.example' }, SOURCE, {
      since: '2026-10-12T04:00:05.987Z',
    }, {
      request,
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: 'Affected Customers' }, { id: 'latest', name: 'Latest Status' },
        { id: 'release', name: 'Release' }, { id: 'escalation', name: 'Executive Escalation' },
      ]),
      searchJqlPages: search,
      getIssue: vi.fn(),
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
    })
    expect(request).toHaveBeenCalledWith(
      { baseUrl: 'https://jira.example' }, 'GET', '/rest/api/3/myself',
    )
    expect(search.mock.calls[1][1].jql).toContain('updated >= "2026-10-12 00:00"')
  })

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
    const result = await fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, { since: '2026-08-03T00:00:00.000Z' }, {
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

    const result = await fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, {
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
    expect(result.queryEvidence).toEqual({
      openPages: 1, changedPages: 2, distinctKeys: 4, asOf: expect.any(String),
    })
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

    const extra = await fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, {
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
    const baseline = await fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, {
      since: '2026-08-03T00:00:00.000Z',
    }, deps)
    expect(search).toHaveBeenCalledTimes(2)
    expect(baseline.issues.map(({ issue }) => issue.key).toSorted()).toEqual(['BCDA-1', 'BCDA-2'])
  })

  it('hydrates distinct keys without exceeding the sliding-window concurrency cap', async () => {
    const keys = ['BCDA-1', 'BCDA-2', 'BCDA-3', 'BCDA-4', 'BCDA-5', 'BCDA-6']
    let inFlight = 0
    let peakInFlight = 0
    const hold = []
    const getIssue = vi.fn((_config, key) => new Promise((resolve) => {
      inFlight += 1
      peakInFlight = Math.max(peakInFlight, inFlight)
      hold.push(() => {
        inFlight -= 1
        resolve({ key, fields: { updated: '2026-08-03T01:00:00.000Z' } })
      })
    }))
    const pending = fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, { since: '2026-08-03T00:00:00.000Z' }, {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: vi.fn()
        .mockResolvedValueOnce({ issues: keys.map((key) => ({ key })), pageCount: 1 })
        .mockResolvedValueOnce({ issues: [], pageCount: 1 }),
      getIssue,
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
    })

    for (let i = 0; i < 20; i += 1) await Promise.resolve()
    expect(JIRA_HYDRATE_CONCURRENCY).toBe(4)
    expect(hold).toHaveLength(JIRA_HYDRATE_CONCURRENCY)
    expect(peakInFlight).toBe(JIRA_HYDRATE_CONCURRENCY)

    hold.slice(0, JIRA_HYDRATE_CONCURRENCY).forEach((release) => release())
    for (let i = 0; i < 20; i += 1) await Promise.resolve()
    expect(hold).toHaveLength(keys.length)
    expect(peakInFlight).toBe(JIRA_HYDRATE_CONCURRENCY)

    hold.slice(JIRA_HYDRATE_CONCURRENCY).forEach((release) => release())
    const result = await pending
    expect(peakInFlight).toBe(JIRA_HYDRATE_CONCURRENCY)
    expect(result.issues).toHaveLength(keys.length)
    expect(getIssue).toHaveBeenCalledTimes(keys.length)
  })

  it('retries a hydrate-issue HTTP 429 honoring Retry-After seconds', async () => {
    const sleep = vi.fn(async () => {})
    const rateLimited = Object.assign(new Error('Too Many Requests'), {
      type: 'JIRA_API_ERROR',
      status: 429,
      retryAfter: '2',
    })
    const getIssue = vi.fn()
      .mockRejectedValueOnce(rateLimited)
      .mockResolvedValueOnce({ key: 'BCDA-1', fields: { updated: '2026-08-03T01:00:00.000Z' } })

    const result = await fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, { since: '2026-08-03T00:00:00.000Z' }, {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: vi.fn()
        .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], pageCount: 1 })
        .mockResolvedValueOnce({ issues: [], pageCount: 1 }),
      getIssue,
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
      sleep,
    })

    expect(getIssue).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(2000)
    expect(result.issues[0].issue.key).toBe('BCDA-1')
  })

  it('retries a hydrate-issue HTTP 429 with the default delay when Retry-After is missing', async () => {
    const sleep = vi.fn(async () => {})
    const rateLimited = Object.assign(new Error('Too Many Requests'), {
      type: 'JIRA_API_ERROR',
      status: 429,
    })
    const getIssue = vi.fn()
      .mockRejectedValueOnce(rateLimited)
      .mockResolvedValueOnce({ key: 'BCDA-1', fields: { updated: '2026-08-03T01:00:00.000Z' } })

    await fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, { since: '2026-08-03T00:00:00.000Z' }, {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: vi.fn()
        .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], pageCount: 1 })
        .mockResolvedValueOnce({ issues: [], pageCount: 1 }),
      getIssue,
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
      sleep,
    })

    expect(getIssue).toHaveBeenCalledTimes(2)
    expect(JIRA_HYDRATE_DEFAULT_RETRY_AFTER_MS).toBe(1000)
    expect(sleep).toHaveBeenCalledWith(JIRA_HYDRATE_DEFAULT_RETRY_AFTER_MS)
  })

  it('caps a hydrate-issue HTTP 429 Retry-After delay at the named maximum', async () => {
    const sleep = vi.fn(async () => {})
    const rateLimited = Object.assign(new Error('Too Many Requests'), {
      type: 'JIRA_API_ERROR',
      status: 429,
      retryAfter: '999999',
    })
    const getIssue = vi.fn()
      .mockRejectedValueOnce(rateLimited)
      .mockResolvedValueOnce({ key: 'BCDA-1', fields: { updated: '2026-08-03T01:00:00.000Z' } })

    await fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, { since: '2026-08-03T00:00:00.000Z' }, {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: vi.fn()
        .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], pageCount: 1 })
        .mockResolvedValueOnce({ issues: [], pageCount: 1 }),
      getIssue,
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
      sleep,
    })

    expect(getIssue).toHaveBeenCalledTimes(2)
    expect(JIRA_HYDRATE_MAX_RETRY_AFTER_MS).toBe(60_000)
    expect(sleep).toHaveBeenCalledWith(JIRA_HYDRATE_MAX_RETRY_AFTER_MS)
  })

  it('stops retrying a hydrate-issue HTTP 429 after three attempts', async () => {
    const sleep = vi.fn(async () => {})
    const rateLimited = Object.assign(new Error('Too Many Requests'), {
      type: 'JIRA_API_ERROR',
      status: 429,
      retryAfter: '1',
    })
    const getIssue = vi.fn(async () => {
      throw rateLimited
    })

    await expect(fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, { since: '2026-08-03T00:00:00.000Z' }, {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: vi.fn()
        .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], pageCount: 1 })
        .mockResolvedValueOnce({ issues: [], pageCount: 1 }),
      getIssue,
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
      sleep,
    })).rejects.toMatchObject({ type: 'JIRA_API_ERROR', status: 429 })

    expect(getIssue).toHaveBeenCalledTimes(3)
    expect(sleep).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenNthCalledWith(1, 1000)
    expect(sleep).toHaveBeenNthCalledWith(2, 1000)
  })

  it('does not retry a permanent hydrate-issue 4xx other than 429', async () => {
    const sleep = vi.fn(async () => {})
    const notFound = Object.assign(new Error('Not Found'), {
      type: 'JIRA_API_ERROR',
      status: 404,
    })
    const getIssue = vi.fn(async () => {
      throw notFound
    })

    await expect(fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, { since: '2026-08-03T00:00:00.000Z' }, {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: vi.fn()
        .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], pageCount: 1 })
        .mockResolvedValueOnce({ issues: [], pageCount: 1 }),
      getIssue,
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
      sleep,
    })).rejects.toMatchObject({ type: 'JIRA_API_ERROR', status: 404 })

    expect(getIssue).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('records the declared asOf on queryEvidence and hydrates a revision at that cutoff', async () => {
    const asOf = '2026-08-03T12:00:00.000Z'
    const result = await fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, {
      since: '2026-08-03T00:00:00.000Z',
      asOf,
    }, {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: vi.fn()
        .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], pageCount: 1 })
        .mockResolvedValueOnce({ issues: [], pageCount: 1 }),
      getIssue: vi.fn(async () => ({ key: 'BCDA-1', fields: { updated: asOf } })),
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
    })

    expect(result.queryEvidence.asOf).toBe(asOf)
    expect(result.issues[0].issue.key).toBe('BCDA-1')
    expect(result.issues[0].issue.fields.updated).toBe(asOf)
  })

  it('rejects a hydrated revision strictly after asOf', async () => {
    const asOf = '2026-08-03T12:00:00.000Z'
    await expect(fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, {
      since: '2026-08-03T00:00:00.000Z',
      asOf,
    }, {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: vi.fn()
        .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], pageCount: 1 })
        .mockResolvedValueOnce({ issues: [], pageCount: 1 }),
      getIssue: vi.fn(async () => ({
        key: 'BCDA-1',
        fields: { updated: '2026-08-03T12:00:00.001Z' },
      })),
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
    })).rejects.toThrow(/BCDA-1.*as-of snapshot/)
  })

  it('rejects a missing or invalid updated timestamp', async () => {
    const asOf = '2026-08-03T12:00:00.000Z'
    const deps = {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: vi.fn()
        .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], pageCount: 1 })
        .mockResolvedValueOnce({ issues: [], pageCount: 1 }),
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
    }
    await expect(fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, {
      since: '2026-08-03T00:00:00.000Z',
      asOf,
    }, {
      ...deps,
      getIssue: vi.fn(async () => ({ key: 'BCDA-1', fields: {} })),
    })).rejects.toThrow(/BCDA-1/)
    await expect(fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, {
      since: '2026-08-03T00:00:00.000Z',
      asOf,
    }, {
      ...deps,
      searchJqlPages: vi.fn()
        .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], pageCount: 1 })
        .mockResolvedValueOnce({ issues: [], pageCount: 1 }),
      getIssue: vi.fn(async () => ({ key: 'BCDA-1', fields: { updated: 'not-a-timestamp' } })),
    })).rejects.toThrow(/BCDA-1/)
  })

  it('rejects an invalid options.asOf before searching', async () => {
    const searchJqlPages = vi.fn()
    await expect(fetchCompleteIssues({ timeZone: 'UTC' }, SOURCE, {
      since: '2026-08-03T00:00:00.000Z',
      asOf: 'not-a-timestamp',
    }, {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages,
      getIssue: vi.fn(),
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
    })).rejects.toThrow(/as-of snapshot/)
    expect(searchJqlPages).not.toHaveBeenCalled()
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

  it('hydrates stale keys without exceeding the sliding-window concurrency cap', async () => {
    const keys = ['BCDA-1', 'BCDA-2', 'BCDA-3', 'BCDA-4', 'BCDA-5', 'BCDA-6']
    let inFlight = 0
    let peakInFlight = 0
    const hold = []
    const getIssue = vi.fn((_config, key) => new Promise((resolve) => {
      inFlight += 1
      peakInFlight = Math.max(peakInFlight, inFlight)
      hold.push(() => {
        inFlight -= 1
        resolve({ key, fields: { updated: '2026-07-20T00:00:00.000Z' } })
      })
    }))
    const pending = fetchStaleIssues({}, SOURCE, { days: 14 }, {
      getJiraFields: vi.fn(async () => [
        { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
        { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
        { id: 'release', name: SOURCE.requiredFields.release.catalogName },
        { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
      ]),
      searchJqlPages: vi.fn().mockResolvedValue({ issues: keys.map((key) => ({ key })), pageCount: 1 }),
      getIssue,
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
    })

    for (let i = 0; i < 20; i += 1) await Promise.resolve()
    expect(hold).toHaveLength(JIRA_HYDRATE_CONCURRENCY)
    expect(peakInFlight).toBe(JIRA_HYDRATE_CONCURRENCY)

    hold.slice(0, JIRA_HYDRATE_CONCURRENCY).forEach((release) => release())
    for (let i = 0; i < 20; i += 1) await Promise.resolve()
    expect(hold).toHaveLength(keys.length)
    expect(peakInFlight).toBe(JIRA_HYDRATE_CONCURRENCY)

    hold.slice(JIRA_HYDRATE_CONCURRENCY).forEach((release) => release())
    const result = await pending
    expect(peakInFlight).toBe(JIRA_HYDRATE_CONCURRENCY)
    expect(result.issues).toHaveLength(keys.length)
    expect(getIssue).toHaveBeenCalledTimes(keys.length)
  })

  it('records options.asOf on queryEvidence and rejects a revision after it', async () => {
    const asOf = '2026-08-03T12:00:00.000Z'
    const catalog = [
      { id: 'customers', name: SOURCE.requiredFields.affectedCustomers.catalogName },
      { id: 'latest', name: SOURCE.requiredFields.latestStatus.catalogName },
      { id: 'release', name: SOURCE.requiredFields.release.catalogName },
      { id: 'escalation', name: SOURCE.requiredFields.executiveEscalation.catalogName },
    ]
    const recorded = await fetchStaleIssues({}, SOURCE, { days: 14, asOf }, {
      getJiraFields: vi.fn(async () => catalog),
      searchJqlPages: vi.fn().mockResolvedValue({ issues: [{ key: 'BCIN-9182' }], pageCount: 1 }),
      getIssue: vi.fn(async () => ({ key: 'BCIN-9182', fields: { updated: asOf } })),
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
    })
    expect(recorded.queryEvidence.asOf).toBe(asOf)
    expect(recorded.issues[0].issue.key).toBe('BCIN-9182')

    await expect(fetchStaleIssues({}, SOURCE, { days: 14, asOf }, {
      getJiraFields: vi.fn(async () => catalog),
      searchJqlPages: vi.fn().mockResolvedValue({ issues: [{ key: 'BCIN-9182' }], pageCount: 1 }),
      getIssue: vi.fn(async () => ({
        key: 'BCIN-9182',
        fields: { updated: '2026-08-03T12:00:00.001Z' },
      })),
      getAllIssueComments: vi.fn(async () => []),
      getAllIssueChangelog: vi.fn(async () => []),
    })).rejects.toThrow(/BCIN-9182.*as-of snapshot/)
  })
})
