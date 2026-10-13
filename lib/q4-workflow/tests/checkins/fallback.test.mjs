import { expect, test } from 'vitest'
import { runCheckin, readCheckin } from '../../checkins/workflow.mjs'
import { createEvidenceStore } from '../../evidence/store.mjs'
import { setup, request } from './fixtures.mjs'

test.each(['denied', 'unavailable', 'failed'])('%s source transport supports bounded manual fallback with retained receipt and no discovery/delivery invention', async status => {
  const fixture = await setup()
  const result = await runCheckin(request(fixture.concern), { ...fixture, source: { read: async () => ({ receipt: {
    sourceId: 'selected-source', status, presence: 'unknown', reason: 'Synthetic source gap' } }) } })
  expect(result.exitCode).toBe(0)
  expect(result.snapshot.sourceRead.receipt).toMatchObject({ sourceId: 'selected-source', status, presence: 'unknown' })
  expect(result.snapshot.driver.manualFallback).toBe(true)
  expect(result.snapshot.sourceRead.scope).toBe('Explicit selected stored/supplied concern only')
  expect(result.snapshot.communication.delivery).toBe('unknown')
  expect(result.snapshot.discoveryTime.state).toBe('unknown')
})

test('a failed actual store write returns an unsaved same-contract export and never claims a durable checkin', async () => {
  const fixture = await setup()
  const failing = createEvidenceStore({ fixtureRoot: fixture.root, fault: stage => { if (stage === 'beforeCommit') throw new Error('Injected store write failure') } })
  const result = await runCheckin(request(fixture.concern), { ...fixture, store: failing })
  expect(result.exitCode).toBe(3)
  expect(result.save).toMatchObject({ status: 'unsaved', verified: false })
  expect(result.export).toMatchObject({ schema: 'q4-workflow-evidence/v1', kind: 'risk-checkin', disposition: 'pending-import' })
  expect(result.export.snapshot.concernRef.id).toBe('concern-9')
  expect(await fixture.store.read(result.export.id)).toBeNull()
})
