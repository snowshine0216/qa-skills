// Profile file read (I/O) + pure validation. Unknown ids never touch the disk.
import { readdir, readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isProfileId, validateProfile } from './profile.mjs'
import { profilesDirOf } from '../../../../../lib/qa-review/testSeams.mjs'

export const PROFILES_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../profiles')

/**
 * The profiles folder of the scheduler's helpers (schedule due, scripts/scheduled.mjs): the committed one,
 * or AUTOMATION_REVIEW_TEST_PROFILES_DIR, a TEST SEAM honoured only under AUTOMATION_REVIEW_TEST_SEAMS=1
 * (scheduled.sh --trigger terminal --test-seams; tests/automation_review_scheduled.sh gives a profile
 * handoff.jira there, which no committed profile has until the owner sets it).
 */
export const schedulerProfilesDir = (env) => profilesDirOf(env, PROFILES_DIR)

const fail = (error, errors) => ({ ok: false, error, errors })

const readText = (path) => readFile(path, 'utf8').then((text) => ({ text }), () => ({ text: null }))

const parseJson = (text) => {
  try {
    return { value: JSON.parse(text) }
  } catch (error) {
    return { error: error.message }
  }
}

/** @returns {{ ok: true, profile } | { ok: false, error: 'UNKNOWN_PROFILE'|'INVALID_PROFILE', errors: string[] }} */
export const loadProfile = async (id, dir = PROFILES_DIR) => {
  if (!isProfileId(id)) return fail('UNKNOWN_PROFILE', [`profile id "${id}" is not a valid id`])
  const { text } = await readText(join(dir, `${id}.json`))
  if (text === null) return fail('UNKNOWN_PROFILE', [`no profile ${id}.json in ${dir}`])
  const parsed = parseJson(text)
  if (parsed.error) return fail('INVALID_PROFILE', [`profile: not JSON (${parsed.error})`])
  const { ok, errors } = validateProfile(parsed.value, id)
  return ok ? { ok: true, profile: parsed.value } : fail('INVALID_PROFILE', errors)
}

const profileIdsIn = async (dir) =>
  (await readdir(dir)).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5)).sort()

/**
 * Every other committed profile, used to tell which MultiJob children another profile reviews.
 * An unreadable profile is skipped with a warning; it never fails this run.
 */
export const loadOtherProfiles = async (currentId, dir = PROFILES_DIR) => {
  const ids = (await profileIdsIn(dir)).filter((id) => id !== currentId)
  const loaded = await Promise.all(ids.map(async (id) => ({ id, result: await loadProfile(id, dir) })))
  return {
    profiles: loaded.filter((l) => l.result.ok).map((l) => l.result.profile),
    warnings: loaded.filter((l) => !l.result.ok).map((l) => `coverage: profile ${l.id} skipped (${l.result.errors[0]})`),
  }
}
