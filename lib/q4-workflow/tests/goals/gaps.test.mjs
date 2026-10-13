import { expect, test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as api from '../../goals/api.mjs'
import { createEvidenceReader } from '../../review/integrity.mjs'
import { request, setup, unknown, asOf } from './fixtures/inventory.mjs'
import { domainSnapshot } from './fixtures/measures.mjs'
const review = detail => ({ id: detail.id, expectedRevision: detail.headRevisionId, revisionId: detail.resultRevisionId, digest: detail.digest,
  action: 'accept', reviewer: 'fixture-steward', sourceKey: 'fixture:gaps-review', reviewedAt: '2026-10-13T10:04:00+08:00' })

test.each([
  ['partial source', p => { p.sources[0].status = 'partial'; p.sources[0].coverage.omissions = ['uncaptured-unit'] }, 'incomplete-source-coverage'],
  ['unknown membership', p => { p.goals[1].units[0].membership = unknown('Membership unavailable') }, 'unknown-unit-membership-or-applicability'],
  ['source conflict', p => { p.goals[1].conflicts = [{ id: 'conflict-1', field: 'freeze', sourceIds: ['register'], values: ['unknown', asOf] }] }, 'source-conflict'],
  ['authority mismatch', p => { p.authorities[3].sha256 = '0'.repeat(64) }, 'authority-version-conflict'],
  ['unknown source as-of', p => { p.sources[0].asOf = unknown('Historical as-of unknown') }, 'source-version-or-asof-unknown'],
])('%s survives exact review but withholds source-supported ratios and claims', async (_, change, gap) => {
  const { store, cleanup } = setup()
  try {
    const p = domainSnapshot(); change(p)
    expect(await api.importGoalEvidence(request(p), { store })).toMatchObject({ exitCode: 0 })
    const d = await api.readGoalEvidence({ id: p.inventoryId }, { store })
    const accepted = await api.reviewGoalEvidence(review(d), { store })
    expect(accepted.review.state).toBe('accepted')
    expect(accepted.goals[1].gaps).toContain(gap)
    expect(accepted.goals[1].metrics[0].ratio.value).toBeNull()
    expect(accepted.goals[1].metrics[0].claims[0].supportedStatus).toBe('withheld')
    expect(accepted.snapshot).toEqual(p)
  } finally { cleanup() }
})

test('shared expense identity retains every goal link and conflicting allocation without adding expense totals', async () => {
  const { store, cleanup } = setup()
  try {
    const p = domainSnapshot(); p.goals[1].units[0].resourceRefs[0].version = 'different-source-version'
    await api.importGoalEvidence(request(p), { store })
    const detail = await api.readGoalEvidence({ id: p.inventoryId }, { store })
    expect(detail.identities.resources).toHaveLength(1)
    expect(detail.identities.resources[0]).toMatchObject({ identity: 'shared-call', state: 'conflicting', links: expect.any(Array) })
    expect(detail.identities.resources[0].links).toHaveLength(6)
    expect(detail.identities.resources[0]).not.toHaveProperty('total')
    expect(detail.goals[1].gaps).toContain('shared-resource-conflict:shared-call')
  } finally { cleanup() }
})

test('actual retained source-byte drift stales current review without erasing the saved source snapshot', async () => {
  const { store, root, cleanup } = setup()
  try {
    const p = domainSnapshot(), reference = p.sources[0].evidence[0]
    writeFileSync(join(root, 'inventory.txt'), reference.content)
    reference.path = 'inventory.txt'
    const evidenceReader = createEvidenceReader({ root })
    await api.importGoalEvidence(request(p), { store, evidenceReader })
    const d = await api.readGoalEvidence({ id: p.inventoryId }, { store, evidenceReader })
    expect((await api.reviewGoalEvidence(review(d), { store, evidenceReader })).review.state).toBe('accepted')
    writeFileSync(join(root, 'inventory.txt'), 'Different supplied source bytes')
    const stale = await api.readGoalEvidence({ id: p.inventoryId }, { store, evidenceReader })
    expect(stale.review.state).toBe('stale')
    expect(stale.snapshot).toEqual(p)
    expect(await api.reviewGoalEvidence({ ...review(d), sourceKey: 'new:drift' }, { store, evidenceReader }))
      .toMatchObject({ exitCode: 1, status: 'reconciliation-required' })
  } finally { cleanup() }
})
