import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

const actions = new Map([['repro', 'submit-prompt'], ['regression-1', 'filter-results'], ['regression-2', 'reset-results']])
const exact = (a, b) => digestValue(a ?? null) === digestValue(b ?? null)
const nonempty = value => typeof value === 'string' && value.trim().length > 0

export function readinessGap(input, library) {
  if (library?.adapter !== 'Library' || library.mode !== 'controlled-fixture') return 'Only explicitly authorized controlled Library fixtures are supported'
  let url
  try { url = new URL(library.url) } catch { return 'Controlled origin missing' }
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return 'Unsafe controlled origin'
  const authority = library.authority
  if (authority?.permitted !== true || authority.readiness !== 'verified-fixture' || !nonempty(authority.source)) return 'Fixture authority/readiness missing'
  if (!['artifact', 'environment', 'configuration'].every(key => nonempty(input.target?.[key])) || !exact(authority.target, input.target) || authority.origin !== url.origin) return 'Exact target/configuration authority missing or mismatched'
  if (!exact(authority.data, library.data) || authority.dataSet !== 'synthetic-regions/v1' || !['North', 'South'].includes(library.data?.prompt) || !['North', 'South'].includes(library.data?.filter)) return 'Authorized synthetic data missing'
  if (!exact(input.checks.map(check => check.id), [...actions.keys()]) || input.checks.some(check =>
    check.action !== actions.get(check.id) || check.required !== true || check.applicable !== true ||
    check.purpose !== (check.id === 'repro' ? 'original-symptom' : 'regression'))) return 'Required/applicable Library check/action scope invalid'
  if (!exact(authority.checkIds, input.checks.map(check => check.id)) || !exact(authority.actions, input.checks.map(check => check.action))) return 'Check/action authority mismatch'
  const oracles = ['Prompt accepted: ' + library.data.prompt, 'Rows: ' + library.data.filter, 'Rows: North, South']
  if (input.checks.some((check, index) => check.oracle !== oracles[index]) || input.expectedBehavior !== oracles[0] || !nonempty(input.symptom) || !nonempty(input.scope)) return 'Original symptom or authorized oracle missing/mismatched'
  if (![{ width: 1440, height: 900 }, { width: 390, height: 844 }].some(viewport => exact(viewport, library.viewport))) return 'Representative viewport not authorized'
  return null
}

export function bindProgram(input, library) {
  const program = { adapter: 'Library', mode: library?.mode ?? null, url: library?.url ?? null,
    data: library?.data ?? null, viewport: library?.viewport ?? null, driver: 'controlled-library-sdk/v1' }
  return { ...input, checks: input.checks.map(check => ({ ...check, program: { ...program, action: check.action ?? null } })),
    executionFingerprint: digestValue(program), evidenceFingerprint: 'library-text-manifest-png/v1',
    limitations: ['Synthetic controlled fixture only; no customer fix confirmation or actual principal readiness'] }
}
