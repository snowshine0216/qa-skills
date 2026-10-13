import { expect, test } from 'vitest'
import * as api from '../../goals/api.mjs'
import { request, setup, snapshot, unknown } from './fixtures/inventory.mjs'

test('read rejects inherited identity and unsupported API version rather than qualifying inherited keys', async () => {
  const { store, cleanup } = setup()
  try {
    await api.importGoalEvidence(request(), { store })
    expect(await api.readGoalEvidence(Object.create({ id: 'goals-fixture' }), { store })).toMatchObject({ exitCode: 1 })
    expect(await api.readGoalEvidence({ id: 'goals-fixture', apiVersion: 'q4-workflow/v2' }, { store })).toMatchObject({ exitCode: 1 })
  } finally { cleanup() }
})

test('unavailable source version and digest remain unknown and prevent source-supported claims', async () => {
  const { store, cleanup } = setup()
  try {
    const p = snapshot(); p.sources[0].version = unknown('Version inaccessible'); p.sources[0].sha256 = unknown('No retained source bytes')
    p.sources[0].status = 'unavailable'; p.sources[0].coverage.state = 'unknown'; p.sources[0].evidence = []
    expect(await api.importGoalEvidence(request(p), { store })).toMatchObject({ exitCode: 0 })
    const d = await api.readGoalEvidence({ id: p.inventoryId }, { store })
    expect(d.snapshot.sources[0].sha256).toEqual(p.sources[0].sha256)
    expect(d.goals[0].gaps).toContain('source-version-or-asof-unknown')
  } finally { cleanup() }
})

test('complete source receipt cannot silently bless a mismatched declared source digest', async () => {
  const { store, cleanup } = setup()
  try {
    const p = snapshot(); p.sources[0].sha256 = '0'.repeat(64)
    await api.importGoalEvidence(request(p), { store })
    const d = await api.readGoalEvidence({ id: p.inventoryId }, { store })
    expect(d.goals[0].gaps).toContain('source-digest-not-bound-to-evidence')
    expect(d.snapshot.sources[0].sha256).toBe('0'.repeat(64))
  } finally { cleanup() }
})

test('authority hash normalization is explicit; raw bytes cannot silently match trimmed canonical text', async () => {
  const { store, cleanup } = setup()
  try {
    const invalid = snapshot(); invalid.authorities[0].hashNormalization = 'implicit'
    expect(await api.importGoalEvidence(request(invalid), { store })).toMatchObject({ exitCode: 1 })
    const raw = snapshot(); raw.authorities[0].hashNormalization = 'raw-bytes'
    expect(await api.importGoalEvidence(request(raw), { store })).toMatchObject({ exitCode: 0 })
    const detail = await api.readGoalEvidence({ id: raw.inventoryId }, { store })
    expect(detail.goals[0].gaps).toContain('authority-version-conflict')
    expect(detail.snapshot.authorities[0].hashNormalization).toBe('raw-bytes')
  } finally { cleanup() }
})
