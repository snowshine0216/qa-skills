import { describe, it, expect } from 'vitest'
import { PROFILES_DIR, schedulerProfilesDir } from '../../lib/runstate/loadProfile.mjs'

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
