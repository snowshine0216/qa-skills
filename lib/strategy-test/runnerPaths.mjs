// lib/strategy-test/runnerPaths.mjs
const CONTROL_CHARS = /[\x00-\x1F\x7F]/
const RUN_ID_MAX = 120

function runnerError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

export function validateRunId(runId) {
  if (typeof runId !== 'string') {
    throw runnerError('INVALID_RUN_ID', 'run_id must be a string')
  }
  const trimmed = runId.trim()
  if (!trimmed) throw runnerError('INVALID_RUN_ID', 'run_id must not be empty')
  if (trimmed.length > RUN_ID_MAX) {
    throw runnerError('INVALID_RUN_ID', `run_id exceeds ${RUN_ID_MAX} characters`)
  }
  if (CONTROL_CHARS.test(trimmed)) {
    throw runnerError('INVALID_RUN_ID', 'run_id contains control characters')
  }
  if (trimmed.includes('/') || trimmed.includes('\\')) {
    throw runnerError('INVALID_RUN_ID', 'run_id must not contain path separators')
  }
  // Only the bare '..' segment causes directory traversal; slashes are already blocked above,
  // so embedded dots ('foo..bar', '..foo') stay within runsRoot and are valid run IDs.
  if (trimmed === '..') {
    throw runnerError('INVALID_RUN_ID', 'run_id must not be ".."')
  }
  if (trimmed.startsWith('/')) {
    throw runnerError('INVALID_RUN_ID', 'run_id must not be an absolute path')
  }
  return trimmed
}

export function resolveRunDir({ runId, runsRoot }) {
  const root = runsRoot ?? 'output/strategy-test/runs'
  return `${root}/${runId}`
}

export function validateDestinationFragment(fragment) {
  if (typeof fragment !== 'string' || !fragment.trim()) {
    throw runnerError('INVALID_DESTINATION', 'proposed_destination must be a non-empty string')
  }
  if (fragment.includes('\\')) {
    throw runnerError('INVALID_DESTINATION', 'proposed_destination must use forward slashes')
  }
  if (fragment.startsWith('/')) {
    throw runnerError('INVALID_DESTINATION', 'proposed_destination must not be absolute')
  }
  if (!fragment.endsWith('.md')) {
    throw runnerError('INVALID_DESTINATION', 'proposed_destination must end in .md')
  }
  const parts = fragment.split('/')
  if (parts.some((part) => part === '..')) {
    throw runnerError('INVALID_DESTINATION', 'proposed_destination must not contain ".."')
  }
  return fragment
}

export function resolveDestinationPath(fragment) {
  const normalized = validateDestinationFragment(fragment)
  return `skills/strategy-test/${normalized}`
}
