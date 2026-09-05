import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CUSTOMER_INDEX_SCHEMA_VERSION } from '../../lib/customer/index.mjs'
import { createReadHandlers } from '../../lib/http/reads.mjs'
import { DEFAULT_BIND, createTrendsServer } from '../../lib/http/server.mjs'
import { runTrendsServe } from '../../lib/http/serve.mjs'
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
    expect(body).toEqual({ forbidden: 'strip', rows: [], customers: [] })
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

  it('GET /api/manager stays 200 with a missing index and does not call Jira', async () => {
    const jira = fakeJira()
    const { base } = await listen({ jiraAdapter: jira.adapter })
    const { response, body } = await json(base, '/api/manager')
    expect(response.status).toBe(200)
    expect(body.strip.population).toBe(3)
    expect(jira.calls).toBe(0)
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
