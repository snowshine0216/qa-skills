import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import * as operations from '../../risk/workflow.mjs'
import { setup, request, source, progress, concern, reviewedScenario, recordedAt } from './fixtures.mjs'
it.each([
  ['classification alone', { ...progress(), description: '' }],
  ['missing linkage', { ...progress(), concernId: '' }],
  ['invalid actual clock', { ...progress(), actualAt: 'tomorrow' }]
])('rejects %s without persisting a progress claim', async (_, facts) => {
  const { root, store } = setup()
  try {
    const result = await operations.recordProgress(request('progress-9', facts), { store })
    expect(result.exitCode).toBe(1)
    expect(result.save.status).toBe('not-saved')
    expect(await store.read('progress-9')).toBe(null)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
it('unknown eligibility cannot become not applicable or all clear', async () => {
  const facts = concern(recordedAt, { consumption: { state: 'unknown', reason: 'Qualification not supplied' } })
  const state = await reviewedScenario(operations, { facts })
  try {
    expect((await operations.projectRisk('concern-9', { store: state.store, now: recordedAt })).aging.state).toBe('unknown')
  } finally { rmSync(state.root, { recursive: true, force: true }) }
})
it('rejects unsupported API versions and progress identity aliases before writing', async () => {
  const { root, store } = setup()
  try {
    const version = await operations.recordProgress({ ...request('progress-9', progress()), apiVersion: 'q4-workflow/v2' }, { store })
    expect(version.error).toBe('UNSUPPORTED_SCHEMA')
    const alias = await operations.recordProgress(request('TEST-9', progress()), { store })
    expect(alias.error).toBe('IDENTITY_CONFLICT')
    expect(await store.read('TEST-9')).toBe(null)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
it('reports missing dependencies and malformed requests as typed failures', async () => {
  expect((await operations.recordProgress(request('progress-9', progress()))).exitCode).toBe(2)
  const { root, store } = setup()
  try {
    expect((await operations.recordProgress(null, { store })).exitCode).toBe(1)
    expect((await operations.projectRisk('concern-9', { store, now: 'tomorrow' })).error).toBe('INVALID_CONTRACT')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
