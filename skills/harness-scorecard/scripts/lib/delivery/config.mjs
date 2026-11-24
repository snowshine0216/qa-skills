// The Feature delivery config (skills/harness-scorecard/config/feature-delivery.json, SPEC §2). Pure:
// validates an already-parsed object; reading the file is the caller's I/O.
import { isOwnerId } from './jql.mjs'
import { isReleaseName } from './releases.mjs'

const LOGIN_RE = /^[A-Za-z0-9_-]+$/
const LABEL_RE = /^[A-Za-z0-9_.-]+$/
const GH_OWNER_RE = /^[A-Za-z0-9_.-]+$/

const listOf = (value, holds) => Array.isArray(value) && value.length > 0 && value.every(holds)
const matches = (re) => (value) => typeof value === 'string' && re.test(value)

const CHECKS = [
  ['defaultReleases', (c) => listOf(c.defaultReleases, isReleaseName)],
  ['owners', (c) => listOf(c.owners, isOwnerId)],
  ['mossLogin', (c) => matches(LOGIN_RE)(c.mossLogin)],
  ['mossLabel', (c) => matches(LABEL_RE)(c.mossLabel)],
  ['githubOwners', (c) => listOf(c.githubOwners, matches(GH_OWNER_RE))],
]

export const parseDeliveryConfig = (raw) => {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['config'] }
  const errors = CHECKS.filter(([, holds]) => !holds(raw)).map(([field]) => field)
  if (errors.length) return { ok: false, errors }
  const config = Object.freeze(Object.fromEntries(CHECKS.map(([field]) => [field, Array.isArray(raw[field]) ? Object.freeze([...raw[field]]) : raw[field]])))
  return { ok: true, config }
}
