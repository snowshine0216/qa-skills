// Shared sections of the handoff markdown (markdown.mjs), pure. Login text: only the qa-test
// packet fills `user / password` (render/login.mjs fillLogin); every other packet shows the user
// and says the password is not in it.
import { display, fieldsNotNeeded, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { LOGIN_TOKEN, fillLogin } from '../render/login.mjs'

export const NO_PASSWORD = '(password not in this packet)'

const FIELD_PATHS = Object.freeze([
  ['title'], ['spec'], ['baseUrl'], ['openUrl'], ['project', 'name'], ['project', 'guid'], ['object', 'name'], ['object', 'guid'],
  ['account', 'user'], ['testRepo', 'commit'], ['actions'], ['expected'], ['actual'],
])

/** `user / password` in the qa-test packet; `user / (password not in this packet)` elsewhere. */
export const loginFor = (kase, withPassword) => (text) =>
  (withPassword ? fillLogin(text, kase.account) : String(text).replaceAll(LOGIN_TOKEN, `${display(kase.account?.user ?? { unresolved: 'need the account' })} / ${NO_PASSWORD}`))

export const section = (heading, lines) => ['', `## ${heading}`, '', ...lines]

export const bullets = (items, empty = '- none') => (items.length > 0 ? items.map((i) => `- ${i}`) : [empty])

export const titleLine = (label, kase) => `# ${label}: ${kase.tcId} — ${display(kase.title)}`

export const gateLine = (gate) => {
  if (gate.required.length === 0) return 'Gate: none (ready)'
  if (gate.ready) return `Gate: ready (${gate.satisfied.join(', ')})`
  const waiting = gate.required.filter((g) => !gate.satisfied.includes(g))
  return `Gate: waiting for ${waiting.join(', ')} (satisfied: ${gate.satisfied.join(', ') || 'none'})`
}

export const factLines = (kase, packet, gate) => [
  `Case: \`${kase.caseId}\``,
  `Run: ${packet.runId ?? 'unknown'} · Job: ${kase.job} #${kase.build?.number ?? '?'} · Class: ${kase.decision?.class ?? 'undecided'}`,
  gateLine(gate),
]

export const stepLines = (packet, login) => packet.body.steps.map(login)

export const evidenceLines = (kase) => bullets([
  ...(kase.build?.consoleUrl ? [`console: ${kase.build.consoleUrl}`] : []),
  ...(kase.evidence ?? []).map((e) => `${e.kind}: ${e.url ?? e.path}`),
])

export const handLine = (hand) => (hand
  ? `Hand verdict: ${hand.verdict} (${hand.when}, ${hand.runId ?? hand.source ?? 'unknown source'})`
  : 'Hand verdict: none')

const fieldAt = (kase, path) => path.reduce((v, k) => v?.[k], kase)

/** `path: UNRESOLVED — need …` for each unresolved case Field. */
// Fields the open path does not need (a script that stays on the Library home: project, object) are left out.
export const unresolvedLines = (kase) => FIELD_PATHS
  .map((path) => ({ path: path.join('.'), field: fieldAt(kase, path) }))
  .filter(({ path }) => !fieldsNotNeeded(kase).includes(path))
  .filter(({ field }) => field && !isResolved(field) && typeof field.unresolved === 'string')
  .map(({ path, field }) => `${path}: ${display(field)}`)

export const expectActual = (packet, login) => [
  ...section('Expected', [login(packet.body.expect)]),
  ...section('Actual', [login(packet.body.actual)]),
]

export const notesLines = (packet, login) => (packet.body.notes ? section('Notes', [login(packet.body.notes)]) : [])
