import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadOtherProfiles } from '../../lib/runstate/loadProfile.mjs'

describe('loadOtherProfiles', () => {
  it('loads every committed profile except the current one', async () => {
    const { profiles, warnings } = await loadOtherProfiles('afternoon')
    expect(profiles.map((p) => p.id)).toEqual(['reporteditor'])
    expect(warnings).toEqual([])
  })

  it('skips an invalid profile file with a warning instead of failing the run', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ar-profiles-'))
    writeFileSync(join(dir, 'broken.json'), '{ not json')
    writeFileSync(join(dir, 'notes.txt'), 'ignored')
    const { profiles, warnings } = await loadOtherProfiles('afternoon', dir)
    expect(profiles).toEqual([])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^coverage: profile broken skipped/)
  })
})
