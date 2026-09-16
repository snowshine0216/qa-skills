import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CUSTOMER_INDEX_SCHEMA_VERSION } from '../../lib/customer/index.mjs'
import { createReadHandlers } from '../../lib/http/reads.mjs'
import { DEFAULT_BIND, createTrendsServer } from '../../lib/http/server.mjs'
import { createTrendsHttpOptions, runTrendsServe } from '../../lib/http/serve.mjs'
import { projectRecords } from '../../lib/projection/project.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const opened = []

const records = [
  trendsRecord({
    key: 'BCFR-T001',
    defectRelease: 'Never',
    statusCategory: 'done',
  }),
  trendsRecord({
    key: 'BCFR-T002',
    defectRelease: 'Never',
    statusCategory: 'new',
    firstToDoneAt: null,
  }),
  trendsRecord({
    key: 'BCFR-T003',
    defectRelease: 'Unscheduled',
  }),
]

const projection = projectRecords(records)
const byKey = new Map(records.map((record) => [record.key, record]))

const customerIndex = {
  schemaVersion: CUSTOMER_INDEX_SCHEMA_VERSION,
  entries: [
    { key: 'BCFR-T001', customers: ['Acme Fixture Co', 'Beta Fixture'], hasServiceNowCase: true },
    { key: 'BCFR-T002', customers: ['Beta Fixture'], hasServiceNowCase: false },
    { key: 'BCFR-T003', customers: ['Acme Fixture Co'], hasServiceNowCase: false },
  ],
}

const fakeJira = () => {
  let calls = 0
  return {
    adapter: { request: async () => { calls += 1 } },
    get calls() { return calls },
  }
}

const injected = (jiraAdapter) => ({
  readProjection: async () => projection,
  listRecords: async () => records,
  readRecord: async (key) => byKey.get(key) ?? null,
  jiraAdapter,
})

const withIndex = (jiraAdapter) => ({
  ...injected(jiraAdapter),
  readCustomerIndex: async () => customerIndex,
})

const listen = async (options = {}) => {
  const server = createTrendsServer({ ...injected(), ...options })
  opened.push(server)
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}

afterEach(async () => {
  await Promise.all(opened.splice(0).map((server) => new Promise((resolveClose) => server.close(resolveClose))))
})

const json = async (base, path) => {
  const response = await fetch(`${base}${path}`)
  const text = await response.text()
  return { response, text, body: text ? JSON.parse(text) : null }
}

const assertDefense = (response) => {
  expect(response.headers.get('content-security-policy')).toContain("style-src 'self'")
  expect(response.headers.get('content-security-policy')).not.toContain('unsafe-inline')
  expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  expect(response.headers.get('access-control-allow-origin')).toBeNull()
}

describe('trends HTTP server', () => {
  it('defaults to an unauthenticated 0.0.0.0:4320 bind', () => {
    expect(DEFAULT_BIND).toEqual({ host: '0.0.0.0', port: 4320 })
  })

  it('creates read handlers from a projection reader function only', () => {
    expect(() => createReadHandlers({})).toThrow(/projection reader/i)
  })

  it('serves GET /api/manager from the projection without calling Jira', async () => {
    const jira = fakeJira()
    const { base } = await listen({ jiraAdapter: jira.adapter })
    const { response, body } = await json(base, '/api/manager')
    expect(response.status).toBe(200)
    expect(body.strip).toMatchObject({ population: 3 })
    expect(body.releases).toBeDefined()
    expect(body.releases.calendar ?? body.releases.standing).toBeDefined()
    expect(jira.calls).toBe(0)
    assertDefense(response)
  })

  it('sanitizes legacy computed outcome metrics in the default manager projection reader', async () => {
    const legacyProjection = {
      ...projection,
      analytics: {
        metrics: [{
          metricId: 'time-to-first-observed-customer-escape', status: 'computed', value: 4,
          numeratorCount: 1, denominatorCount: 1,
        }],
      },
    }
    const { base } = await listen({ readProjection: async () => legacyProjection })
    const { body } = await json(base, '/api/manager')
    expect(body.analytics.metrics).toContainEqual(expect.objectContaining({
      metricId: 'time-to-first-observed-customer-escape', status: 'withheld', value: null,
      reason: 'legacy-certification-metadata-missing', eligibility: 'not-evaluable',
    }))
    expect(legacyProjection.analytics.metrics[0]).toMatchObject({ status: 'computed', value: 4 })
  })

  it('passes the selected release and one pin into the manager projection reader', async () => {
    const calls = []
    const { base } = await listen({
      readCurrent: async () => ({ snapshotId: 'snap-25.11' }),
      readProjection: async (release, current) => {
        calls.push({ release, current })
        return { ...projection, featureRelease: release, analytics: { metrics: [{ value: 11 }] } }
      },
    })
    const { body } = await json(base, '/api/manager?release=25.11')
    expect(calls).toEqual([{ release: '25.11', current: { snapshotId: 'snap-25.11' } }])
    expect(body).toMatchObject({ snapshotId: 'snap-25.11', featureRelease: '25.11' })
    expect(body.analytics.metrics[0]).toMatchObject({ value: 11 })
  })

  it('serves GET /overlay as clerk HTML, not JSON 404', async () => {
    const { base } = await listen()
    const response = await fetch(`${base}/overlay`)
    const html = await response.text()
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/text\/html/)
    expect(() => JSON.parse(html)).toThrow()
    expect(html).toMatch(/data-page="overlay"/)
    expect(html).not.toMatch(/data-release-series|data-rank/)
    assertDefense(response)
  })

  it('sets CSP and nosniff on GET / and never emits wildcard CORS', async () => {
    const { base } = await listen()
    const response = await fetch(`${base}/`)
    const html = await response.text()
    expect(response.status).toBe(200)
    expect(html).toMatch(/Customer Defect Trends/)
    expect(html).not.toMatch(/overlay-accept|Accept overlay|fonts\.google|prototypes/i)
    assertDefense(response)
  })

  it('lists volume membership for an exact Release name', async () => {
    const jira = fakeJira()
    const { base } = await listen({ jiraAdapter: jira.adapter })
    const { response, body } = await json(base, '/api/manager/bucket?kind=volume&defectRelease=Never')
    expect(response.status).toBe(200)
    expect(body.rows.map((row) => row.key)).toEqual(['BCFR-T001', 'BCFR-T002'])
    expect(jira.calls).toBe(0)
  })

  it('lists only Done keys for a leadTime click', async () => {
    const { base } = await listen()
    const { body } = await json(base, '/api/manager/bucket?kind=leadTime&defectRelease=Never')
    expect(body.rows.map((row) => row.key)).toEqual(['BCFR-T001'])
  })

  it('forbids strip as a roster', async () => {
    const { base } = await listen()
    const { body } = await json(base, '/api/manager/bucket?kind=strip')
    expect(body).toEqual({
      forbidden: 'strip',
      rows: [],
      customers: [],
      snapshotId: null,
      reviewRevision: 0,
      refreshStatus: null,
      fullRefreshComplete: false,
    })
  })

  it('returns gist-or-null issue fields with empty customer text when the index is missing', async () => {
    const jira = fakeJira()
    const { base } = await listen({ jiraAdapter: jira.adapter })
    const { response, body } = await json(base, '/api/issue/BCFR-T001')
    expect(response.status).toBe(200)
    expect(body).toEqual({
      key: 'BCFR-T001',
      project: 'BCFR',
      defectRelease: 'Never',
      reportBuild: '',
      escalated: false,
      regression: false,
      issueCategory: null,
      deliverySurface: [],
      capability: [],
      rcaClass: null,
      rcaGist: null,
      created: '2026-01-01T00:00:00.000Z',
      firstToDoneAt: '2026-01-11T00:00:00.000Z',
      statusCategory: 'done',
      affectedCustomersText: '',
      hasServiceNowCase: false,
      jiraUrl: '/browse/BCFR-T001',
      decision: null,
      snapshotId: null,
      reviewRevision: 0,
      refreshStatus: null,
      fullRefreshComplete: false,
    })
    expect(body).not.toHaveProperty('customers')
    expect(JSON.stringify(body)).not.toMatch(/summary|customfield_10355/)
    expect(jira.calls).toBe(0)
  })

  it('returns stripped customer text and hasServiceNowCase from the injected index', async () => {
    const jira = fakeJira()
    const { base } = await listen({
      jiraAdapter: jira.adapter,
      readCustomerIndex: async () => ({
        schemaVersion: CUSTOMER_INDEX_SCHEMA_VERSION,
        entries: [{
          key: 'BCFR-T001',
          customers: ['Acme Fixture Co', 'INC999'],
          hasServiceNowCase: true,
        }],
      }),
    })
    const { response, body } = await json(base, '/api/issue/BCFR-T001')
    expect(response.status).toBe(200)
    expect(body.affectedCustomersText).toBe('Acme Fixture Co')
    expect(body.hasServiceNowCase).toBe(true)
    expect(body.jiraUrl).toBe('/browse/BCFR-T001')
    expect(JSON.stringify(body)).not.toMatch(/INC999/)
    expect(jira.calls).toBe(0)
  })

  it('falls jiraBrowseBase back to jiraConfig.baseUrl', () => {
    const options = createTrendsHttpOptions({
      runtime: { jiraConfig: { baseUrl: 'https://strategyagile.atlassian.net' } },
    })
    expect(options.jiraBrowseBase).toBe('https://strategyagile.atlassian.net')
  })

  it('keeps an explicit jiraBrowseBase over jiraConfig.baseUrl', () => {
    const options = createTrendsHttpOptions({
      runtime: {
        jiraBrowseBase: 'https://jira.example',
        jiraConfig: { baseUrl: 'https://strategyagile.atlassian.net' },
      },
    })
    expect(options.jiraBrowseBase).toBe('https://jira.example')
  })

  it('returns an absolute jiraUrl when jiraBrowseBase is set', async () => {
    const { base } = await listen({ jiraBrowseBase: 'https://strategyagile.atlassian.net' })
    const { body } = await json(base, '/api/issue/BCFR-T001')
    expect(body.jiraUrl).toBe('https://strategyagile.atlassian.net/browse/BCFR-T001')
  })

  it('returns an absolute jiraUrl from createTrendsHttpOptions jiraConfig.baseUrl', async () => {
    const options = createTrendsHttpOptions({
      runtime: {
        ...injected(),
        readCustomerIndex: async () => null,
        jiraConfig: { baseUrl: 'https://strategyagile.atlassian.net' },
      },
    })
    expect(options.jiraBrowseBase).toBe('https://strategyagile.atlassian.net')
    const server = createTrendsServer(options)
    opened.push(server)
    await new Promise((resolveListen, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolveListen)
    })
    const { body } = await json(`http://127.0.0.1:${server.address().port}`, '/api/issue/BCFR-T001')
    expect(body.jiraUrl).toBe('https://strategyagile.atlassian.net/browse/BCFR-T001')
  })

  it('rolls up customers on a volume bucket from the injected index', async () => {
    const jira = fakeJira()
    const { base } = await listen({ ...withIndex(jira.adapter) })
    const { response, body } = await json(base, '/api/manager/bucket?kind=volume&defectRelease=Never')
    expect(response.status).toBe(200)
    expect(body.rows.map((row) => row.key)).toEqual(['BCFR-T001', 'BCFR-T002'])
    expect(body.customers).toEqual([
      { slug: 'beta fixture', label: 'Beta Fixture', count: 2 },
      { slug: 'acme fixture co', label: 'Acme Fixture Co', count: 1 },
    ])
    expect(jira.calls).toBe(0)
  })

  it('returns an empty customer rollup when the index is missing', async () => {
    const jira = fakeJira()
    const { base } = await listen({ jiraAdapter: jira.adapter })
    const { body } = await json(base, '/api/manager/bucket?kind=volume&defectRelease=Never')
    expect(body.customers).toEqual([])
    expect(body.reason).toBe('index-missing')
    expect(jira.calls).toBe(0)
  })

  it('lists keys that carry a customer-bar identity', async () => {
    const jira = fakeJira()
    const { base } = await listen({ ...withIndex(jira.adapter) })
    const { body } = await json(base, '/api/manager/bucket?kind=rank&overlay=customer&slug=acme%20fixture%20co')
    expect(body.rows.map((row) => row.key)).toEqual(['BCFR-T001', 'BCFR-T003'])
    expect(jira.calls).toBe(0)
  })

  const unlabeledDraft = {
    schemaVersion: 'customer-defect-trends-draft/v1',
    key: 'BCFR-T001',
    deliverySurface: ['Library-Prompt'],
    capability: ['export'],
    rcaClass: 'missed-test',
    rcaGist: 'Coverage missed the export filter.',
  }

  it('lists draft-filled RCA and rank buckets without writing the draft onto records', async () => {
    const { base } = await listen({ listDrafts: async () => [unlabeledDraft] })
    const rca = await json(base, '/api/manager/bucket?kind=rca&rcaClass=missed-test')
    expect(rca.body.rows.map((row) => row.key)).toEqual(['BCFR-T001'])
    const surface = await json(
      base,
      '/api/manager/bucket?kind=rank&overlay=deliverySurface&slug=Library-Prompt',
    )
    expect(surface.body.rows.map((row) => row.key)).toEqual(['BCFR-T001'])
    const capability = await json(
      base,
      '/api/manager/bucket?kind=rank&overlay=capability&slug=export',
    )
    expect(capability.body.rows.map((row) => row.key)).toEqual(['BCFR-T001'])
    expect(records[0].rcaClass).toBeNull()
    expect(records[0].deliverySurface).toEqual([])
    expect(records[0].capability).toEqual([])
  })

  it('keeps overlay buckets empty for unlabeled records when drafts are missing', async () => {
    const { base } = await listen()
    const rca = await json(base, '/api/manager/bucket?kind=rca&rcaClass=missed-test')
    expect(rca.body.rows).toEqual([])
    const surface = await json(
      base,
      '/api/manager/bucket?kind=rank&overlay=deliverySurface&slug=Library-Prompt',
    )
    expect(surface.body.rows).toEqual([])
  })

  it('returns draft RCA class and gist on issue detail without persisting the draft', async () => {
    const { base } = await listen({ listDrafts: async () => [unlabeledDraft] })
    const { body } = await json(base, '/api/issue/BCFR-T001')
    expect(body.rcaClass).toBe('missed-test')
    expect(body.rcaGist).toBe('Coverage missed the export filter.')
    expect(records[0].rcaClass).toBeNull()
    expect(records[0].rcaGist).toBeNull()
  })

  it('wires listDrafts from runtime into HTTP options', () => {
    const listDrafts = async () => []
    const options = createTrendsHttpOptions({ runtime: { listDrafts } })
    expect(options.listDrafts).toBe(listDrafts)
  })

  it('GET /api/manager stays 200 with a missing index and does not call Jira', async () => {
    const jira = fakeJira()
    const { base } = await listen({ jiraAdapter: jira.adapter })
    const { response, body } = await json(base, '/api/manager')
    expect(response.status).toBe(200)
    expect(body.strip.population).toBe(3)
    expect(jira.calls).toBe(0)
  })

  it('includes a public decision on issue detail when an assessment sidecar is injected', async () => {
    const { base } = await listen({
      readAssessment: async (key) => (key === 'BCFR-T001'
        ? {
          outcome: 'classified',
          proposed: { rca: { value: 'missed-test', gist: 'Acme Fixture Co INC0012345' } },
        }
        : null),
    })
    const { body } = await json(base, '/api/issue/BCFR-T001')
    expect(body.decision.rca.state).toBe('proposed')
    expect(body.decision.rca.effectiveValue).toBe('missed-test')
    expect(body).not.toHaveProperty('assessment')
    expect(JSON.stringify(body)).not.toMatch(/Acme Fixture Co|INC0012345/)
  })

  it('returns 404 for a missing issue key', async () => {
    const { base } = await listen()
    const { response, body } = await json(base, '/api/issue/BCFR-T999')
    expect(response.status).toBe(404)
    expect(body).toEqual({ error: 'not_found' })
  })

  it('announces bind from runTrendsServe without calling Jira', async () => {
    const jira = fakeJira()
    const announced = []
    const result = await runTrendsServe({
      args: ['--host', '0.0.0.0', '--port', '0'],
      runtime: {
        readProjection: async () => projection,
        listRecords: async () => records,
        readRecord: async (key) => byKey.get(key) ?? null,
        jiraAdapter: jira.adapter,
        serveOnce: true,
        announce: (line) => announced.push(line),
      },
    })
    expect(result.exitCode).toBe(0)
    expect(result.bind.host).toBe('0.0.0.0')
    expect(result.stdout).toMatch(/0\.0\.0\.0:\d+/)
    expect(result.stdout).toMatch(/reachable at http:\/\//)
    expect(announced.join('\n')).toMatch(/Listening on 0\.0\.0\.0:\d+/)
    expect(jira.calls).toBe(0)
  })

  it('binds when manager.json is missing and GET /api/manager is projection_missing', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'cdt-trends-serve-'))
    const result = await runTrendsServe({
      args: ['--host', '127.0.0.1', '--port', '0', '--output-dir', outputDir],
      runtime: { serveOnce: false },
    })
    opened.push(result.server)
    expect(result.exitCode).toBe(0)
    const { response, body } = await json(`http://127.0.0.1:${result.bind.port}`, '/api/manager')
    expect(response.status).toBe(404)
    expect(body).toEqual({ error: 'projection_missing' })
  })
})
