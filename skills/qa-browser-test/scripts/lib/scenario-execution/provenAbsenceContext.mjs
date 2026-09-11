const EDITOR_ROUTE = /https?:\/\/[^\s"']*\/edit(?:\/|\b)|(?:^|[\s"'])\/[^\s"']*edit(?:\/|\b)/i

export const CONTEXT_FIELDS = Object.freeze([
  'surface',
  'mode',
  'object_id_or_name',
  'permissions_or_account',
  'build_identity',
])

function textOf(value) {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(textOf).join(' ')
  if (!value || typeof value !== 'object') return ''
  return Object.values(value).map(textOf).join(' ')
}

function dispatchedBody(scenario) {
  return ['title', 'operation', 'steps', 'setup_steps', 'checks']
    .map((field) => textOf(scenario?.[field]))
    .join(' ')
}

export function absenceContext(scenario) {
  const v3 = scenario?.v3 ?? {}
  const mode = v3.mode ?? (EDITOR_ROUTE.test(dispatchedBody(scenario)) ? 'edit' : 'consumption')
  return {
    surface: v3.surface ?? null,
    mode,
    object_id_or_name: v3.object_id_or_name ?? v3.fixture ?? null,
    permissions_or_account: v3.permissions_or_account ?? v3.account ?? null,
    build_identity: v3.build_identity ?? v3.build ?? null,
  }
}

export function contextFingerprint(context) {
  return JSON.stringify(CONTEXT_FIELDS.map((field) => context?.[field] ?? null))
}

export function isCompleteContext(context) {
  const objectId = context?.object_id_or_name
  return typeof objectId === 'string' && objectId.trim() !== ''
}

export function contextsMatch(left, right) {
  return contextFingerprint(left) === contextFingerprint(right)
}

export function keepOnlyContextsMatch(left, right) {
  return isCompleteContext(left) && isCompleteContext(right) && contextsMatch(left, right)
}
