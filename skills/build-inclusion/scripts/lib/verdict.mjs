// Pure verdict and next-action rules (SPEC "Verdicts and next action").

const INCLUDED_STATUSES = new Set(['ahead', 'identical'])
const EXCLUDED_STATUSES = new Set(['behind', 'diverged'])

// Precedence when PRs disagree. Waiting is required whatever else is unknown;
// an unknown keeps an upgrade or install from looking like the whole answer.
export const ACTION_PRECEDENCE = Object.freeze([
  'WAITING_FOR_BUILD',
  'UNKNOWN',
  'AWAIT_ENV_UPGRADE',
  'INSTALL_APP',
  'CONFIRM_IN_UI',
  'VERIFY',
])

// GitHub compare `<merge>...<deployed>`: deployed ahead of (or equal to) the
// merge commit means the merge commit is an ancestor of the deployed commit.
export function verdictFromCompareStatus(status) {
  if (INCLUDED_STATUSES.has(status)) return 'included'
  if (EXCLUDED_STATUSES.has(status)) return 'not-included'
  return 'unknown'
}

// `ui`: the route has no build evidence by design and the served UI is the check.
export function prAction({ current, latest, mobile = false, ui = false }) {
  if (current === 'included') return 'VERIFY'
  if (current === 'unknown' && ui) return 'CONFIRM_IN_UI'
  if (current !== 'not-included') return 'UNKNOWN'
  if (latest === 'included') return mobile ? 'INSTALL_APP' : 'AWAIT_ENV_UPGRADE'
  if (latest === 'not-included') return 'WAITING_FOR_BUILD'
  return 'UNKNOWN'
}

export function keyVerdict(verdicts) {
  if (verdicts.length === 0) return 'unknown'
  if (verdicts.every((v) => v === 'included')) return 'included'
  if (verdicts.includes('not-included')) return 'not-included'
  return 'unknown'
}

export function keyNextAction(actions) {
  if (actions.length === 0) return 'UNKNOWN'
  return ACTION_PRECEDENCE.find((action) => actions.includes(action)) ?? 'UNKNOWN'
}
