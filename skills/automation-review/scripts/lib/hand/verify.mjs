// The hand manifest as hand-resume trusts it (Checkpoint D), pure. `hand` records the sha256 of
// hand/manifest.json in run.json (`hand.manifestSha256`); hand-resume refuses a manifest whose sha
// differs, refuses a request whose caseId `hand` did not select (and a selected check with no
// request), and rebuilds every path from the caseId (handPaths(slug(caseId))): nothing the
// manifest names decides where hand-resume reads or writes. A run that predates the recorded sha
// is accepted with a warning (its requests still pass the selection and path checks).
// Batches (Clarified 2026-11-22): the manifest read is the one of the batch awaiting outputs
// (batch.mjs; its sha is hand.manifestSha256) and holds exactly that batch's checks.
import { createHash } from 'node:crypto'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { batchCaseIds, batchInfo, batchManifestFile } from './batch.mjs'
import { handPaths } from './manifest.mjs'

/** sha256 (hex) of the manifest file text. */
export const manifestSha = (text) => createHash('sha256').update(text).digest('hex')

const isStrings = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string')
const isSteps = (v) => Array.isArray(v) && v.every((n) => Number.isInteger(n?.step ?? n))

const auditOf = (a) => (a && isStrings(a.allowedActions) && isSteps(a.needsPermission) && isSteps(a.approvedSteps)
  ? { allowedActions: [...a.allowedActions], needsPermission: a.needsPermission.map(({ step, action }) => ({ step, action: String(action) })), approvedSteps: [...a.approvedSteps] }
  : null)

// The unresolved field names `hand` recorded for the check (owner decision B), from run.json only.
const unresolvedOf = (sel) => {
  const fields = Array.isArray(sel.unresolved) ? sel.unresolved.filter((f) => typeof f === 'string') : []
  return fields.length > 0 ? { unresolved: fields } : {}
}

const requestOf = (selected, inBatch, index) => (r) => {
  const sel = selected.find((s) => s.caseId === r?.caseId)
  if (!sel) return { error: `request ${JSON.stringify(r?.caseId)} was not selected by hand` }
  if (!inBatch.has(sel.caseId)) return { error: `request ${JSON.stringify(sel.caseId)} is not in hand batch ${index}` }
  const audit = auditOf(r.audit)
  if (!audit) return { error: `request ${sel.caseId}: audit is malformed` }
  const s = slug(sel.caseId)
  return { request: { caseId: sel.caseId, tcId: sel.tcId, slug: s, origin: sel.origin, siblings: [...sel.siblings], output: handPaths(s).output, audit, ...unresolvedOf(sel) } }
}

const shaErrors = (expected, text, file) => {
  if (typeof expected !== 'string') return []
  return manifestSha(text) === expected ? [] : [`${file} sha256 differs from the one recorded at hand: refused`]
}

/**
 * @param {{ text: string|null, manifest: object|null, hand: object (run.json hand) }} input
 * @returns {{ ok: true, requests: object[], warnings: string[] } | { ok: false, errors: string[] }}
 */
export const verifyHandManifest = ({ text, manifest, hand }) => {
  const { index } = batchInfo(hand)
  const file = batchManifestFile(index)
  if (text === null || manifest?.kind !== 'HandManifest' || !Array.isArray(manifest.requests)) return { ok: false, errors: [`${file} is missing or not a HandManifest`] }
  const sha = shaErrors(hand.manifestSha256, text, file)
  if (sha.length > 0) return { ok: false, errors: sha }
  const selected = hand.selection?.selected ?? []
  const inBatch = new Set(batchCaseIds(hand))
  const read = manifest.requests.map(requestOf(selected, inBatch, index))
  const unrequested = [...inBatch].filter((id) => !manifest.requests.some((r) => r?.caseId === id)).map((id) => `selected check ${id} has no request`)
  const errors = [...read.filter((r) => r.error).map((r) => r.error), ...unrequested]
  if (errors.length > 0) return { ok: false, errors }
  const warnings = typeof hand.manifestSha256 === 'string' ? [] : [`${file} not verified: the run predates the recorded sha256`]
  return { ok: true, requests: read.map((r) => r.request), warnings }
}
