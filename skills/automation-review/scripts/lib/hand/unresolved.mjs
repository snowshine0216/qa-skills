// Unresolved inputs of a hand check (owner decision B, 2026-11-19), pure. Only the account blocks a
// check (nothing to log in with). An unresolved open URL, or a later step holding an UNRESOLVED
// marker (an object GUID the script did not give), is dispatched with a warning: the spec's
// Actions open, locate or create the object the way the script does, and when the agent cannot
// reach it the verdict is INCONCLUSIVE (unresolved <field>), not BLOCKED.
import { isResolved } from '../../../../../lib/qa-review/index.mjs'

const MARKER = /UNRESOLVED — (.+)$/
const GUID_FIELDS = Object.freeze(['project', 'object'])

/** 'account' | null: the one field a hand check cannot start without. */
export const blockingField = (kase) =>
  (isResolved(kase.account?.user) && isResolved(kase.account?.password) ? null : 'account')

// The open URL's reason, plus the reason of each GUID it names ("need object.guid" → why that is missing).
const openUrlMissing = (kase) => {
  const reason = kase.openUrl?.unresolved ?? 'no open URL in the case'
  const guids = GUID_FIELDS
    .filter((k) => reason.includes(`${k}.guid`) && kase[k]?.guid && !isResolved(kase[k].guid))
    .map((k) => `${k}.guid: ${kase[k].guid.unresolved}`)
  return [reason, ...guids].join('; ')
}

const stepInputs = (packet) => packet.body.steps.slice(1).flatMap((step, i) => {
  const m = MARKER.exec(String(step))
  return m ? [{ field: `step ${i + 1}`, missing: m[1].trim() }] : []
})

/** The script's REST setup provides the open URL (SPEC-hand-check F1 shape (b)): setup steps and a base URL to call. */
export const hasSetup = (kase, packet) => Array.isArray(packet?.setup) && packet.setup.length > 0 && isResolved(kase.baseUrl)

/** The check opens what hand-setup.sh creates (the open URL is not in the script). */
export const usesSetup = (kase, packet) => !isResolved(kase.openUrl) && hasSetup(kase, packet)

/** The inputs a check is dispatched without: [{ field: 'openUrl' | 'step <n>', missing }]. */
export const unresolvedInputs = (kase, packet) => [
  ...(isResolved(kase.openUrl) || hasSetup(kase, packet) ? [] : [{ field: 'openUrl', missing: openUrlMissing(kase) }]),
  ...stepInputs(packet),
]

/** One plain warning line per unresolved input. */
export const unresolvedWarnings = (inputs) => inputs.map((u) => `unresolved ${u.field}: ${u.missing}`)

const projectNote = (kase) => {
  const guid = kase.project?.guid
  if (!isResolved(guid)) return ''
  const name = isResolved(kase.project.name) ? `${kase.project.name.value}, ` : ''
  return ` (the object is in project ${name}${guid.value})`
}

/** The open line when the open URL is unresolved: the best known start, never a broken URL. */
export const startLine = (kase) => (isResolved(kase.baseUrl)
  ? `Open: start at the Library home ${kase.baseUrl.value}${projectNote(kase)}`
  : 'Open: start at Library home')

/** The task's explicit block for one unresolved input. */
export const unresolvedBlock = ({ field, missing }) =>
  `UNRESOLVED ${field} — ${missing}. Follow the spec's Actions in order (they open, locate or create the object the way the script does; creating it is allowed, no approval needed) to reach it; if you cannot reach it, the verdict is INCONCLUSIVE (unresolved ${field}), not BLOCKED.`
