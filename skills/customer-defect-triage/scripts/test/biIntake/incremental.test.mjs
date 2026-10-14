import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { searchJqlPages } from '../../../../../lib/jira/client.mjs'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { bundle, harness, fields } from './fixtures.mjs'

it('uses one initial census then paged incremental discovery plus tracked closure and membership reconciliation', async () => {
  const sources = ['BI-1', 'BI-2', 'BI-3', 'BI-4'].map((key) => bundle(key))
  const h = await harness(sources)
  try {
    const first = await refreshHour(h.options)
    expect(first.bi.queryEvidence.openPages).toBe(2)
    expect(JSON.parse(await readFile(first.bi.snapshotPath, 'utf8')).cursor.bound)
      .toBe('jira-account-zone')
    const initialQueries = h.requests.filter((body) => body.jql.includes('project = BI'))
    expect(initialQueries.every((body) => body.jql.includes('statusCategory != Done'))).toBe(true)
    sources[1].issue.fields.status = { name: 'Closed', statusCategory: { key: 'done' } }
    sources[2].issue.fields[fields.affectedCustomers.fieldId] = ''
    sources.push(bundle('BI-5', { issuetype: { name: 'Story' }, components: [] }),
      bundle('BI-99', { issuetype: { name: 'Story' }, [fields.affectedCustomers.fieldId]: '' }))
    const queries = []
    const beforeHydrated = h.hydrated.length
    const reads = { ...h.options.jiraReads, searchJqlPages: (config, body) => {
      queries.push(body)
      if (!body.jql.includes('project = BI') || !body.jql.includes('updated >=')) {
        return h.options.jiraReads.searchJqlPages(config, body)
      }
      return searchJqlPages(config, body, { request: async (_config, _method, _path, request) =>
        request.nextPageToken ? { issues: [{ key: 'BI-3' }, { key: 'BI-5' }, { key: 'BI-99' }, { key: 'BI-5' }] }
          : { issues: [{ key: 'BI-2' }], nextPageToken: 'next' } })
    } }
    const next = await refreshHour({ ...h.options, jiraReads: reads,
      runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })
    const biQueries = queries.filter((body) => body.jql.includes('project = BI'))
    expect(biQueries).toHaveLength(1)
    expect(biQueries[0].jql).toContain('updated >= "2026-10-10 03:00"')
    expect(biQueries[0].jql).not.toMatch(/statusCategory|issuetype|Affected Customers/)
    expect(next.bi.queryEvidence).toMatchObject({ openPages: 0, changedPages: 2 })
    expect(next.bi.trackedKeys.slice().sort()).toEqual(['BI-1', 'BI-4', 'BI-5'])
    expect(next.projection.rows.map((row) => row.issueKey).sort()).toEqual(['BI-1', 'BI-4', 'BI-5'])
    expect(h.hydrated.slice(beforeHydrated).sort()).toEqual(['BI-1', 'BI-2', 'BI-3', 'BI-4', 'BI-5', 'BI-99'])
    const snapshot = JSON.parse(await readFile(next.bi.snapshotPath, 'utf8'))
    expect(snapshot.cursor.watermark).toBe('2026-10-10T04:00:00.000Z')
    expect(snapshot.records.find((record) => record.issueKey === 'BI-5')).toMatchObject({
      project: 'BI', issueType: 'Story', customerIssueKind: 'enhancement',
      scopeAssessment: { verdict: 'needs-scope-review' },
    })
    expect(JSON.parse(await readFile(join(h.outputDir, 'bi-intake/current.json'), 'utf8')).runId).toBe(next.bi.runId)
    expect(h.posted).toHaveLength(5)
  } finally { await rm(h.outputDir, { recursive: true, force: true }) }
})

const pagedBiSearch = (fallback, keys) => (config, body) => {
  if (!body.jql.includes('project = BI') || !body.jql.includes('updated >=')) return fallback(config, body)
  return searchJqlPages(config, body, { request: async (_config, _method, _path, request) =>
    request.nextPageToken ? { issues: keys.map((key) => ({ key })) }
      : { issues: [{ key: keys[0] }], nextPageToken: 'next' } })
}

it('admits an account-zone update that a UTC minute watermark would miss', async () => {
  const sources = [bundle('BI-1')]
  const h = await harness(sources)
  const jiraConfig = { ...h.options.jiraConfig, timeZone: 'America/New_York' }
  try {
    await refreshHour({ ...h.options, jiraConfig, now: '2026-10-12T04:00:05.987Z', runId: 'run-2026-10-12T04' })
    sources.push(bundle('BI-1425', { updated: '2026-10-12T00:03:07.050-0400' }))
    const queries = []
    const searchJqlPages = (config, body) => {
      queries.push(body)
      return pagedBiSearch(h.options.jiraReads.searchJqlPages, ['BI-1425'])(config, body)
    }
    const next = await refreshHour({ ...h.options, jiraConfig, jiraReads: { ...h.options.jiraReads, searchJqlPages },
      runId: 'run-2026-10-12T05', now: '2026-10-12T05:00:00.000Z' })
    const biQueries = queries.filter((body) => body.jql.includes('project = BI'))
    expect(biQueries).toHaveLength(1)
    expect(biQueries[0].jql).toContain('updated >= "2026-10-12 00:00"')
    expect(next.bi.queryEvidence.openPages).toBe(0)
    expect(next.bi.trackedKeys).toContain('BI-1425')
  } finally { await rm(h.outputDir, { recursive: true, force: true }) }
})

it('reopens the BI census when a stored watermark has no account-zone bound', async () => {
  const h = await harness([bundle('BI-1')])
  try {
    const first = await refreshHour(h.options)
    const snapshot = JSON.parse(await readFile(first.bi.snapshotPath, 'utf8'))
    const unbound = { ...snapshot, cursor: { watermark: snapshot.cursor.watermark } }
    await writeFile(first.bi.snapshotPath, `${JSON.stringify(unbound)}\n`)
    await writeFile(join(h.outputDir, 'bi-intake/current.json'), `${JSON.stringify({
      runId: unbound.runId, sha256: sha256(canonicalJson(unbound)),
    })}\n`)
    const next = await refreshHour({ ...h.options, runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })
    expect(next.bi.queryEvidence.openPages).toBeGreaterThanOrEqual(1)
    const marked = await refreshHour({ ...h.options, runId: 'run-2026-10-10T05', now: '2026-10-10T05:00:00.000Z' })
    expect(marked.bi.queryEvidence.openPages).toBe(0)
    expect(marked.bi.queryEvidence.changedPages).toBeGreaterThanOrEqual(1)
  } finally { await rm(h.outputDir, { recursive: true, force: true }) }
})

const absentIssue = () => Object.assign(
  new Error('{"errorMessages":["Issue does not exist or you do not have permission to see it."],"errors":{}}'),
  { status: 404, type: 'JIRA_API_ERROR' },
)

it('drops a tracked BI issue Jira no longer exposes and still announces the new customer issue', async () => {
  const sources = [
    bundle('BI-1436', { components: [], summary: 'Testing Purpose Only' }),
    bundle('BI-1', { components: [] }),
  ]
  const h = await harness(sources)
  try {
    await refreshHour(h.options)
    sources.push(bundle('BI-1456', { components: [], summary: 'Mosaic attribute recognition' }))
    const getIssue = h.options.jiraReads.getIssue
    const next = await refreshHour({
      ...h.options,
      jiraReads: { ...h.options.jiraReads, getIssue: async (config, key) => {
        if (key === 'BI-1436') throw absentIssue()
        return getIssue(config, key)
      } },
      runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z',
    })
    expect(next.reused).toBe(false)
    expect(next.result.status).not.toBe('degraded')
    expect(next.notification.skipped).toBeUndefined()
    expect(next.bi.trackedKeys).toEqual(expect.arrayContaining(['BI-1', 'BI-1456']))
    expect(next.bi.trackedKeys).not.toContain('BI-1436')
    expect(JSON.stringify(h.posted)).toContain('BI-1456')
  } finally { await rm(h.outputDir, { recursive: true, force: true }) }
})

it('skips a changed non-customer BI issue missing a customer field and still announces a new customer issue', async () => {
  const sources = [bundle('BI-1', { components: [] })]
  const h = await harness(sources)
  try {
    await refreshHour(h.options)
    const closedResult = bundle('BI-1403', {
      issuetype: { name: 'Result' },
      status: { name: 'Done', statusCategory: { key: 'done' } },
      components: [],
    })
    delete closedResult.issue.fields[fields.latestStatus.fieldId]
    sources.push(closedResult, bundle('BI-1456', { components: [], summary: 'Mosaic attribute recognition' }))
    const next = await refreshHour({
      ...h.options, runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z',
    })
    expect(next.reused).toBe(false)
    expect(next.notification.skipped).toBeUndefined()
    expect(next.bi.trackedKeys).toContain('BI-1456')
    expect(next.bi.trackedKeys).not.toContain('BI-1403')
    expect(JSON.stringify(h.posted)).toContain('BI-1456')
  } finally { await rm(h.outputDir, { recursive: true, force: true }) }
})
