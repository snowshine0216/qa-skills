// Tests for bumpTaskPhaseRound — the per-round task.json mutator used by the
// retry loop. A corrupt or hand-edited task.json can carry a non-numeric
// <phaseId>_round value; the bumper must treat that as round 0 and write a
// finite integer back, never NaN.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bumpTaskPhaseRound } from '../run-eval.mjs'

function makeRunDirWithTask(task) {
  const dir = mkdtempSync(join(tmpdir(), 'bump-round-test-'))
  writeFileSync(join(dir, 'task.json'), JSON.stringify(task), 'utf8')
  return dir
}

describe('bumpTaskPhaseRound', () => {
  it('advances the numeric round by 1 when already a finite integer', async () => {
    const dir = makeRunDirWithTask({ feature_id: 'FEAT1', phase4a_round: 2 })
    try {
      await bumpTaskPhaseRound(dir, 'phase4a')
      const updated = JSON.parse(readFileSync(join(dir, 'task.json'), 'utf8'))
      expect(updated.phase4a_round).toBe(3)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('treats a missing round key as 0 and writes 1', async () => {
    const dir = makeRunDirWithTask({ feature_id: 'FEAT1' })
    try {
      await bumpTaskPhaseRound(dir, 'phase4a')
      const updated = JSON.parse(readFileSync(join(dir, 'task.json'), 'utf8'))
      expect(updated.phase4a_round).toBe(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('treats a non-numeric string round value as 0 and writes 1 (never NaN)', async () => {
    const dir = makeRunDirWithTask({ feature_id: 'FEAT1', phase4a_round: 'oops' })
    try {
      await bumpTaskPhaseRound(dir, 'phase4a')
      const updated = JSON.parse(readFileSync(join(dir, 'task.json'), 'utf8'))
      expect(updated.phase4a_round).toBe(1)
      expect(Number.isFinite(updated.phase4a_round)).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('treats a null round value as 0 and writes 1', async () => {
    const dir = makeRunDirWithTask({ feature_id: 'FEAT1', phase4a_round: null })
    try {
      await bumpTaskPhaseRound(dir, 'phase4a')
      const updated = JSON.parse(readFileSync(join(dir, 'task.json'), 'utf8'))
      expect(updated.phase4a_round).toBe(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
