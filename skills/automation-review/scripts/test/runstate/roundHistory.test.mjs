import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reviewedBuilds, reviewedFrom } from '../../lib/runstate/roundHistory.mjs'

const run = (roundId, reviewed) => ({ apiVersion: 'automation-review/v1', round: { roundId, reviewed } })

describe('reviewedFrom (pure)', () => {
  it('a clean round\'s passed builds count as reviewed, so the next fire of that round is already-reviewed', () => {
    const runs = [{ round: { roundId: 'sub@1', reviewed: [], passed: [{ job: 'P', build: 4 }] } }]
    expect(reviewedFrom(runs, 'sub@1')).toEqual([{ job: 'P', build: 4 }])
  })
  it('the union of the reviewed builds of the runs of this round, once each; other rounds and legacy runs ignored', () => {
    const runs = [
      run('grid@1', [{ job: 'A', build: 1 }, { job: 'B', build: 2 }]),
      run('grid@1', [{ job: 'B', build: 2 }, { job: 'C', build: 3 }]),
      run('grid@2', [{ job: 'Z', build: 9 }]),
      { apiVersion: 'automation-review/v1' },
      null,
    ]
    expect(reviewedFrom(runs, 'grid@1')).toEqual([{ job: 'A', build: 1 }, { job: 'B', build: 2 }, { job: 'C', build: 3 }])
  })
})

describe('reviewedBuilds (reads the own profile only)', () => {
  it('reads run.json of the profile folder, not another profile', async () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-round-'))
    try {
      const plant = (profile, folder, value) => {
        const dir = join(root, 'output/automation-review', profile, folder)
        mkdirSync(dir, { recursive: true })
        writeFileSync(join(dir, 'run.json'), JSON.stringify(value))
      }
      plant('grid', '2026-11-26', run('grid@1', [{ job: 'A', build: 1 }]))
      plant('grid', '2026-11-26-2', run('grid@1', [{ job: 'B', build: 2 }]))
      plant('afternoon', '2026-11-26', run('grid@1', [{ job: 'Q', build: 7 }]))
      expect(await reviewedBuilds({ profileDir: join(root, 'output/automation-review/grid'), roundId: 'grid@1' })).toEqual([{ job: 'A', build: 1 }, { job: 'B', build: 2 }])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
  it('no profile folder yet is an empty list', async () => {
    expect(await reviewedBuilds({ profileDir: '/nonexistent-root-xyz/grid', roundId: 'grid@1' })).toEqual([])
  })
})
