import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { FIRST_CAPTURE, collectRequest, workspace } from './fixtures/workspace.mjs'
import { changedCustomerPagePackage, firstCapturePackage, rotatedTokenPackage } from './fixtures/jira-package.mjs'

// T11-04a QA: an unchanged live rerun must be a no-op, and one conflicting
// receipt must fail only its own source.
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = workspace(); spaces.push(space); return space }

const storeBytes = space => Object.fromEntries(readdirSync(space.store).sort()
  .map(name => [name, readFileSync(join(space.store, name), 'utf8')]))
const inventory = (result, sourceId, release) => result.inventories.find(item =>
  item.sourceId === sourceId && (release === undefined || item.selection.release === release))

test('T11-04a an unchanged rerun whose Jira page tokens rotated is a no-op with exit 0', async () => {
  const space = open()
  const first = await space.collect(collectRequest(FIRST_CAPTURE), rotatedTokenPackage('opaque-token-a'))
  expect(first).toMatchObject({ exitCode: 0, disposition: 'complete' })
  const before = storeBytes(space)
  const rerun = await space.collect(collectRequest(FIRST_CAPTURE), rotatedTokenPackage('opaque-token-b'))
  expect(rerun).toMatchObject({ exitCode: 0, disposition: 'complete', runId: first.runId,
    events: { accepted: 0, replayed: first.events.accepted, conflicts: [] } })
  expect(rerun.saved.every(save => save.replay)).toBe(true)
  expect(storeBytes(space)).toEqual(before)
})

test('T11-04a a receipt conflict fails only that source behind a gap; the other sources still save', async () => {
  const space = open()
  const first = await space.collect(collectRequest(FIRST_CAPTURE), firstCapturePackage())
  const before = storeBytes(space)
  const rerun = await space.collect(collectRequest(FIRST_CAPTURE), changedCustomerPagePackage())
  expect(rerun).toMatchObject({ exitCode: 0, disposition: 'partial', runId: first.runId, events: { conflicts: [] } })
  const customer = inventory(rerun, 'customer-rca')
  expect(customer.status).toBe('failed')
  expect(customer.gaps).toContainEqual(expect.objectContaining({ code: 'source-receipt-conflict',
    sourceKey: `receipt:customer-rca:${first.runId}` }))
  for (const release of ['26.10', '26.11', '26.12']) expect(inventory(rerun, 'feature-obligations', release).status).toBe('complete')
  expect(rerun.saved).toHaveLength(6)
  expect(rerun.saved.every(save => save.replay && save.readback)).toBe(true)
  expect(storeBytes(space)).toEqual(before)
})

test('T11-04a a receipt conflict on every source fails the run with exit 3', async () => {
  const space = open()
  const request = collectRequest(FIRST_CAPTURE, { sources: [{ sourceId: 'customer-rca' }] })
  await space.collect(request, firstCapturePackage())
  const rerun = await space.collect(request, changedCustomerPagePackage())
  expect(rerun).toMatchObject({ exitCode: 3, disposition: 'failed', saved: [] })
  expect(inventory(rerun, 'customer-rca').gaps).toContainEqual(expect.objectContaining({ code: 'source-receipt-conflict' }))
})
