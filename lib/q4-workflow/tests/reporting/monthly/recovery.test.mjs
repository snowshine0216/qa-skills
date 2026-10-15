import { test, expect } from 'vitest'
import { runMonthlyScorecard, importMonthlyScorecard, continueMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { importWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { setup } from '../weekly/fixtures/accepted-preview.mjs'
import { request, supplied } from './fixtures/workflow.mjs'

test('unsaved monthly checkpoint imports once and resumes exact authoring; cross-kind and changed source keys fail without writes', async () => {
  const f = await setup()
  try {
    const unavailable = { read: f.store.read, append: async () => { throw new Error('Fixture disk unavailable') } }
    const failed = await runMonthlyScorecard(request(f.inventoryRef), { store: unavailable })
    expect(failed).toMatchObject({ exitCode: 3, save: { status: 'unsaved', verified: false }, export: { kind: 'monthly-report', disposition: 'pending-import' } })
    expect(await f.store.read('monthly-fixture')).toBeNull()
    const input = { apiVersion: 'q4-workflow/v1', permitted: true, bundle: JSON.parse(JSON.stringify(failed.export)) }
    expect((await importWeeklyAlignment(input, { store: f.store })).exitCode).not.toBe(0)
    expect(await f.store.read('monthly-fixture')).toBeNull()
    const imported = await importMonthlyScorecard(input, { store: f.store })
    expect(imported).toMatchObject({ exitCode: 0, status: 'awaiting-authoring', save: { verified: true } })
    const before = await f.store.read(imported.id)
    expect((await importMonthlyScorecard(input, { store: f.store })).save.replay).toBe(true)
    expect(await f.store.read(before.id)).toEqual(before)
    const authored = supplied(imported)
    const adopted = await continueMonthlyScorecard({ apiVersion: 'q4-workflow/v1', permitted: true, id: before.id,
      expectedRevision: before.revisionId, actor: 'fixture-steward', sourceKey: 'fixture:imported-adopt',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored }, { store: f.store })
    expect(adopted.exitCode).toBe(0)
    const current = await f.store.read(before.id)
    expect((await runMonthlyScorecard({ ...request(f.inventoryRef), preparedAt: '2026-10-16T16:06:00+08:00' }, { store: f.store })).error).toBe('SOURCE_CONFLICT')
    expect(await f.store.read(before.id)).toEqual(current)
  } finally { f.cleanup() }
})

test('changed material source prevents monthly recovery from writing a stale imported report', async () => {
  const f = await setup()
  try {
    const failed = await runMonthlyScorecard(request(f.inventoryRef), { store: { read: f.store.read,
      append: async () => { throw new Error('Fixture disk unavailable') } } })
    const head = await f.store.read(f.inventoryRef.id)
    await f.store.append({ id: head.id, kind: head.kind, expectedRevision: head.revisionId, actor: 'fixture-source-owner',
      sourceKey: 'fixture:recovery-source-correction', recordedAt: '2026-10-16T16:06:00+08:00',
      payload: { ...head.snapshot, asOf: '2026-10-16T16:01:00+08:00' } })
    expect((await importMonthlyScorecard({ apiVersion: 'q4-workflow/v1', permitted: true, bundle: failed.export }, { store: f.store })).exitCode).not.toBe(0)
    expect(await f.store.read('monthly-fixture')).toBeNull()
  } finally { f.cleanup() }
})
