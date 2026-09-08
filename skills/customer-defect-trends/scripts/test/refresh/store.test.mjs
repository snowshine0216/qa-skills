import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { assessmentPath, createSnapshotId, evidencePath, snapshotDir } from '../../lib/refresh/store.mjs'

describe('snapshot store', () => {
  it('createSnapshotId is deterministic when now is injected', () => {
    const stamp = '2026-09-07T12:00:00.000Z'
    expect(createSnapshotId(() => stamp)).toBe(createSnapshotId(stamp))
    expect(createSnapshotId(stamp)).not.toContain(':')
  })

  it('snapshotDir nests under snapshots/<id>', () => {
    expect(snapshotDir('/tmp/out', 'abc')).toBe(join('/tmp/out', 'snapshots', 'abc'))
  })

  it('evidencePath and assessmentPath nest under snapshot sidecars', () => {
    expect(evidencePath('/tmp/snap', 'BCFR-S001')).toBe(join('/tmp/snap', 'evidence', 'BCFR-S001.json'))
    expect(assessmentPath('/tmp/snap', 'BCFR-S001')).toBe(join('/tmp/snap', 'assessments', 'BCFR-S001.json'))
  })
})
