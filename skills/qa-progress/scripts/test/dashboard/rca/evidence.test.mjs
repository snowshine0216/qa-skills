import { afterEach, expect, it } from 'vitest'
import { rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { admitSources } from '../../../lib/dashboard/index.mjs'
import { registerSources } from '../../../lib/dashboard/registry.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { fixture, capture } from './fixtures/candidates.mjs'
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
it('retains verified candidate scope and original capture dependencies through catalog-only registration', async () => {
  const f = fixture(); roots.push(f.root)
  const { descriptor } = await capture(f.root, 'first')
  const registration = await registerSources({ root: f.root, sources: [descriptor] })
  expect(registration.rejected).toEqual([])
  const admitted = await admitSources(f.root, [descriptor])
  expect(admitted.rejected).toEqual([])
  expect(admitted.accepted[0].rcaEvidence).toMatchObject({ kind: 'candidate-snapshot', coverage: { status: 'complete' },
    selector: 'ADR0047-current-customer-defects', window: { start: '2026-10-24T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z' } })
  expect(admitted.accepted[0].inputs.map(ref => ref.path)).toContain('output/qa-progress/rca-candidates/runs/first/receipt.json')
})
it('public generic JSON cannot mint retained RCA authority and a broken capture rejects the whole source', async () => {
  const f = fixture(); roots.push(f.root)
  const { descriptor } = await capture(f.root, 'broken')
  const receipt = join(f.root, 'output/qa-progress/rca-candidates/runs/broken/receipt.json')
  writeFileSync(receipt, '{}')
  expect((await admitSources(f.root, [descriptor])).accepted).toEqual([])
  const original = JSON.parse(readFileSync(join(f.root, descriptor.path)))
  const generic = { schema: original.schema, sourceRef: 'synthetic', observedAt: original.observedAt,
    rcaEvidence: { kind: 'candidate-snapshot', complete: true }, items: original.items }
  const bytes = JSON.stringify(generic); writeFileSync(join(f.root, 'generic.json'), bytes)
  const result = await admitSources(f.root, [{ id: 'generic', type: 'item-snapshot', path: 'generic.json', sha256: sha256(bytes), rcaEvidence: generic.rcaEvidence }])
  expect(result.accepted[0]?.rcaEvidence).toBeUndefined()
})
it('generic public registration and local Sync cannot appoint the internal native-stage envelope', async () => {
  const f = fixture(); roots.push(f.root)
  const { localSource } = await import('../sync/fixtures/local.mjs')
  const { readLocalSource } = await import('../../../lib/dashboard/sync/local.mjs')
  const { projectCalendar } = await import('../../../lib/dashboard/calendar/projection.mjs')
  const { calendarRange } = await import('../../../lib/dashboard/calendar/dates.mjs')
  const source = { ...localSource(f, 'forged-stage', [], { rcaStageEvidence: { designation: 'Synthetic native-stage consumer fixture; no production authority', events: [], complete: true } }),
    rcaStageEvidence: { designation: 'Synthetic native-stage consumer fixture; no production authority', events: [], complete: true } }
  expect((await registerSources({ root: f.root, sources: [source] })).status).toBe('registered')
  const result = await readLocalSource({ root: f.root, captured: { descriptor: source }, request: { window: calendarRange('2026-10-25','2026-10-27') } })
  expect(result.source.rcaStageEvidence).toBeUndefined()
  const view = projectCalendar({ records: [], sources: [{ id: source.id, path: source.path, sha256: source.sha256, envelope: result.source }], range: calendarRange('2026-10-25','2026-10-27') })
  expect(view.rca.stages.status).toBe('unavailable')
  expect((await registerSources({ root: f.root, sources: [{ ...source, id: 'appoint-internal', type: 'rca-native-stage-fixture' }] })).rejected).toHaveLength(1)
})
it('missing request and symlinked capture dependencies reject the complete affected source before member salvage', async () => {
  const f = fixture(); roots.push(f.root)
  const { descriptor } = await capture(f.root, 'dependencies')
  const { symlinkSync } = await import('node:fs')
  const request = join(f.root, 'output/qa-progress/rca-candidates/runs/dependencies/context/request.json')
  const bytes = readFileSync(request); rmSync(request)
  expect((await admitSources(f.root, [descriptor])).accepted).toEqual([])
  writeFileSync(join(f.root,'request-copy.json'),bytes);symlinkSync(join(f.root,'request-copy.json'),request)
  expect((await admitSources(f.root, [descriptor])).accepted).toEqual([])
})
it('a public descriptor observation cannot replace the verified candidate capture clock', async () => {
  const f = fixture(); roots.push(f.root)
  const { descriptor } = await capture(f.root, 'observation-bound')
  const result = await admitSources(f.root, [{ ...descriptor, observedAt: '2099-01-01T00:00:00Z' }])
  expect(result.rejected).toEqual([])
  expect(result.accepted[0].updatedAt).toBe('2026-10-28T04:00:00Z')
  expect(result.accepted[0].items[0].observedAt).toBe('2026-10-28T04:00:00Z')
})
it('valid retained history remains readable beyond one hundred captured revisions', async () => {
  const f = fixture(); roots.push(f.root)
  let prior = null, descriptor
  for (let index = 0; index < 102; index += 1) {
    const saved = await capture(f.root, `history-${index}`, undefined, prior ? { priorSnapshot: prior } : {})
    prior = saved.result.snapshot; descriptor = saved.descriptor
  }
  const result = await admitSources(f.root, [descriptor])
  expect(result.rejected).toEqual([])
  expect(result.accepted[0].rcaEvidence.priorSnapshots).toHaveLength(101)
})
