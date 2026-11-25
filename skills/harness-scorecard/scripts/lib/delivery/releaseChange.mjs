// A change to the tracked releases (SPEC-feature-delivery §3.1): the page's POST /api/delivery/releases
// and `run.sh delivery-release add|remove` validate the same way and append the same line. Pure.
import { isReleaseName } from './releases.mjs'

const ACTIONS = Object.freeze(['add', 'remove'])

// The HTTP status of each refusal (the CLI exits 1 for all of them).
export const CHANGE_STATUS = Object.freeze({ BAD_ACTION: 400, BAD_RELEASE: 400, ALREADY_TRACKED: 409, NOT_TRACKED: 409 })

const refuse = (error) => ({ ok: false, error })

// request: { action: 'add' | 'remove', release }; tracked: the current tracked list.
export const validateReleaseChange = (request, tracked) => {
  if (request === null || typeof request !== 'object' || !ACTIONS.includes(request.action)) return refuse('BAD_ACTION')
  if (!isReleaseName(request.release)) return refuse('BAD_RELEASE')
  const isTracked = tracked.includes(request.release)
  if (request.action === 'add' && isTracked) return refuse('ALREADY_TRACKED')
  if (request.action === 'remove' && !isTracked) return refuse('NOT_TRACKED')
  return { ok: true }
}

// The Jira feature check's answer ({ ok, found } | { ok: false, code }) → the refusal of an add, or null.
export const featureCheckRefusal = (check, release) => {
  if (check.ok) return check.found ? null : { error: 'NO_FEATURES', release }
  if (check.code === 'CONFIG_INVALID') return { error: 'CONFIG_INVALID' }
  return { error: 'JIRA_UNREACHABLE', code: check.code }
}

// The delivery-releases.jsonl line of an accepted change; nothing else from the request is kept.
export const releaseChangeLine = ({ action, release }, at) => ({ at, action, release })
