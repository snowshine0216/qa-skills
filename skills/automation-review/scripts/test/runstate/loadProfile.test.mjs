import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PROFILES_DIR, loadOtherProfiles, schedulerProfilesDir } from '../../lib/runstate/loadProfile.mjs'

describe('loadOtherProfiles', () => {
  it('loads every committed profile except the current one', async () => {
    const { profiles, warnings } = await loadOtherProfiles('customapp')
    expect(profiles.map((p) => p.id)).toEqual(['grid', 'libraryhome', 'reporteditor', 'subscription'])
    expect(warnings).toEqual([])
  })

  it('skips an invalid profile file with a warning instead of failing the run', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ar-profiles-'))
    writeFileSync(join(dir, 'broken.json'), '{ not json')
    writeFileSync(join(dir, 'notes.txt'), 'ignored')
    const { profiles, warnings } = await loadOtherProfiles('customapp', dir)
    expect(profiles).toEqual([])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^coverage: profile broken skipped/)
  })
})

describe('schedulerProfilesDir (the test seam of schedule due and scheduled.mjs)', () => {
  it('is the committed folder unless AUTOMATION_REVIEW_TEST_PROFILES_DIR names another', () => {
    expect(schedulerProfilesDir({})).toBe(PROFILES_DIR)
    expect(schedulerProfilesDir({ AUTOMATION_REVIEW_TEST_PROFILES_DIR: '' })).toBe(PROFILES_DIR)
    expect(schedulerProfilesDir({ AUTOMATION_REVIEW_TEST_PROFILES_DIR: '/t/profiles', AUTOMATION_REVIEW_TEST_SEAMS: '1' })).toBe('/t/profiles')
  })

  // Security audit: the seam is honoured only under AUTOMATION_REVIEW_TEST_SEAMS=1 (scheduled.sh --test-seams).
  it('ignores AUTOMATION_REVIEW_TEST_PROFILES_DIR without AUTOMATION_REVIEW_TEST_SEAMS=1', () => {
    expect(schedulerProfilesDir({ AUTOMATION_REVIEW_TEST_PROFILES_DIR: '/t/profiles' })).toBe(PROFILES_DIR)
    expect(schedulerProfilesDir({ AUTOMATION_REVIEW_TEST_PROFILES_DIR: '/t/profiles', AUTOMATION_REVIEW_TEST_SEAMS: 'yes' })).toBe(PROFILES_DIR)
  })
})
