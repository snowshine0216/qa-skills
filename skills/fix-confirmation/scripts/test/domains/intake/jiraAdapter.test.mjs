import { it, expect, vi } from 'vitest'
import { rmSync } from 'node:fs'
import { getJiraConfig } from '../../../../../../lib/jira/client.mjs'
import { createJiraReadAdapter } from '../../../lib/domains/intake/jiraAdapter.mjs'
import { runJiraFixConfirmation } from '../../../lib/domains/intake/workflow.mjs'
import { request, temporaryStore, instant } from './fixtures.mjs'

const query = () => ({ issueKey: 'TEST-1', resources: ['issue'], permitted: true, principal: 'fixture-operator',
  permittedScope: 'TEST-1/read', version: 'fixture/v1', asOf: instant,
  fieldBindings: [{ field: 'symptom', path: ['fields', 'symptom'], authority: 'jira:fields.symptom' }] })
const config = () => getJiraConfig({ JIRA_BASE_URL: 'https://fixture.invalid', JIRA_EMAIL: 'fixture-login', JIRA_API_TOKEN: 'fixture-secret' })

it('uses the owning Jira transport/config boundary to persist bounded GET-prefilled intake without credentials', async () => {
  const { root, store } = temporaryStore()
  try {
    const transport = vi.fn(async () => ({ fields: { symptom: 'Prompt fails' } })), executor = vi.fn()
    const adapter = createJiraReadAdapter({ request: transport, config, clock: () => instant })
    const draft = { ...request(), snapshots: [], jira: query() }
    const result = await runJiraFixConfirmation(draft, { store, executor, jiraReadAdapter: adapter, clock: () => instant })
    const saved = await store.read(result.intakeId)
    expect(saved.snapshot.input.symptom).toBe('Prompt fails')
    expect(saved.snapshot.sources[0]).toMatchObject({ status: 'complete', resource: 'TEST-1/issue', version: 'fixture/v1', asOf: instant })
    expect(transport.mock.calls.map(call => call.slice(1, 3))).toEqual([['GET', '/rest/api/3/issue/TEST-1']])
    expect(JSON.stringify({ result, saved })).not.toMatch(/fixture-secret|fixture-login/)
    expect(executor).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('omits credential-valued mapped fields with partial coverage rather than falsely reporting an empty source', async () => {
  const adapter = createJiraReadAdapter({ config, clock: () => instant,
    request: async () => ({ fields: { symptom: 'fixture-secret' } }) })
  const snapshots = await adapter.read(query())
  expect(snapshots[0].receipt).toMatchObject({ status: 'partial', omissions: expect.arrayContaining(['Unsupported, unsafe or missing mapped fields']) })
  expect(snapshots[0].facts).toEqual([])
  expect(JSON.stringify(snapshots)).not.toContain('fixture-secret')
})

it('binds the read issue to intake before any configuration or transport call', async () => {
  const { root, store } = temporaryStore()
  try {
    const transport = vi.fn(), loadConfig = vi.fn(config)
    const draft = { ...request(), snapshots: [], jira: { ...query(), issueKey: 'OTHER-2' } }
    const result = await runJiraFixConfirmation(draft, { store, executor: vi.fn(), clock: () => instant,
      jiraReadAdapter: createJiraReadAdapter({ request: transport, config: loadConfig }) })
    expect(result.exitCode).toBe(1)
    expect(transport).not.toHaveBeenCalled()
    expect(loadConfig).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('retains earlier history pages as partial when later permission fails, without fabricating current/history qualification', async () => {
  const { root, store } = temporaryStore()
  try {
    const transport = vi.fn(async (_config, _method, path) => {
      if (path.includes('startAt=0')) return { total: 2, values: [{ created: '2026-07-01T10:00:00+08:00', items: [{ toString: 'fixture-old-owner' }] }] }
      throw Object.assign(new Error('password=fixture-secret'), { status: 403 })
    })
    const adapter = createJiraReadAdapter({ request: transport, config, clock: () => instant })
    const draft = { ...request(), snapshots: [], jira: { ...query(), resources: ['history'],
      fieldBindings: [{ field: 'assignment', path: ['items', '0', 'toString'], authority: 'jira:changelog' }] } }
    const result = await runJiraFixConfirmation(draft, { store, executor: vi.fn(), jiraReadAdapter: adapter, clock: () => instant })
    const saved = await store.read(result.intakeId)
    expect(saved.snapshot.sources[0]).toMatchObject({ status: 'partial', omissions: expect.arrayContaining(['Source coverage: denied']) })
    expect(saved.snapshot.history[0]).toMatchObject({ value: 'fixture-old-owner', temporal: 'historical', eventAt: '2026-07-01T10:00:00+08:00' })
    expect(saved.snapshot.input.assignment).toBeUndefined()
    expect(saved.snapshot.historicalQualification.state).toBe('unknown')
    expect(transport.mock.calls.map(call => call.slice(1, 3))).toEqual([
      ['GET', '/rest/api/3/issue/TEST-1/changelog?startAt=0&maxResults=100'],
      ['GET', '/rest/api/3/issue/TEST-1/changelog?startAt=1&maxResults=100']])
    expect(JSON.stringify({ result, saved })).not.toContain('fixture-secret')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it.each([[403, 'denied'], [503, 'unavailable'], [500, 'failed']])('classifies attempted transport %s as %s with sanitized absence', async (status, expected) => {
  const transport = vi.fn(async () => { throw Object.assign(new Error('password=fixture-secret'), { status }) })
  const adapter = createJiraReadAdapter({ request: transport, config, clock: () => instant })
  const snapshots = await adapter.read(query())
  expect(snapshots[0]).toMatchObject({ facts: [], receipt: { status: expected, presence: 'unknown' } })
  expect(JSON.stringify(snapshots)).not.toContain('fixture-secret')
})

it('leaves unpermitted reads not-read and successful empty context complete-empty', async () => {
  const transport = vi.fn(async () => ({ comments: [], total: 0 })), loadConfig = vi.fn(config)
  const adapter = createJiraReadAdapter({ request: transport, config: loadConfig, clock: () => instant })
  expect((await adapter.read({ ...query(), permitted: false }))[0].receipt.status).toBe('not-read')
  expect(loadConfig).not.toHaveBeenCalled()
  expect(transport).not.toHaveBeenCalled()
  const read = await adapter.read({ ...query(), resources: ['comments'] })
  expect(read[0].receipt).toMatchObject({ status: 'complete', presence: 'successfully-empty' })
  expect(transport.mock.calls.map(call => call.slice(1, 3))).toEqual([['GET', '/rest/api/3/issue/TEST-1/comment?startAt=0&maxResults=100']])
})

it.each([
  { method: 'POST' }, { method: 'PUT' }, { method: 'PATCH' }, { method: 'DELETE' },
  { path: '/rest/api/3/issue/TEST-1/assignee' }, { resources: ['assignee'] },
  { issueKey: 'TEST-1/../TEST-2' }, { issueKey: 'TEST-1%2Fcomment' },
  { fieldBindings: [{ field: 'sourceKey', path: ['fields', 'symptom'], authority: 'jira' }] }
])('rejects disallowed routes/identity/field bindings before transport: %j', async change => {
  const transport = vi.fn(), loadConfig = vi.fn(config)
  const adapter = createJiraReadAdapter({ request: transport, config: loadConfig, clock: () => instant })
  await expect(adapter.read({ ...query(), ...change })).rejects.toThrow('READ_ONLY_JIRA_RESOURCE')
  expect(transport).not.toHaveBeenCalled()
  expect(loadConfig).not.toHaveBeenCalled()
  expect(Object.keys(adapter)).toEqual(['read'])
})
