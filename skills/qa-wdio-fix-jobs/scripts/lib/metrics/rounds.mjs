// wdio_fix_run rounds (SPEC-fixjobs-metrics) — PURE.
// A round is one approved fix plan, keyed by the first 8 hex digits of approval.authorization_digest in
// work/fix_plan.json; a new digest is a new round, and the work before the first approval is round `draft`.
// fix_plan.json holds only the current approval, so earlier ones come from `prior` ([{ digest, approvedAt }],
// e.g. the plan_digest/approved_at context of the folder's earlier records). Approvals split time: a round
// is (start, end], start the round's own approval (null for draft), end the next approval (null when last),
// so every moment, usage entry and effort entry falls in exactly one round.
const DIGEST = /^(?:sha256:)?([a-f0-9]{8})(?:[a-f0-9]{56})?$/
export const DRAFT = 'draft'

const ms = (iso) => Date.parse(iso)
const isTime = (v) => typeof v === 'string' && Number.isFinite(ms(v))

/** A canonical sha256:<64 hex> digest, or its 8-digit form → the 8 digits; null for anything else. */
export const digest8Of = (digest) => (typeof digest === 'string' ? DIGEST.exec(digest)?.[1] ?? null : null)

const currentApproval = (plan) => {
  const approval = plan?.approval
  if (approval?.approved !== true) return []
  return [{ digest: approval.authorization_digest, approvedAt: approval.approved_at }]
}

const approvalOf = ({ digest, approvedAt }) => {
  const key = digest8Of(digest)
  return key && isTime(approvedAt) ? [{ key, digest, approvedAt }] : []
}

// The earliest approval of each digest; a full digest wins over a short one for the same key.
const keepEarliest = (list, a) => {
  const at = list.findIndex((b) => b.key === a.key)
  if (at === -1) return [...list, a]
  const kept = list[at]
  const digest = kept.digest.length >= a.digest.length ? kept.digest : a.digest
  const approvedAt = ms(a.approvedAt) < ms(kept.approvedAt) ? a.approvedAt : kept.approvedAt
  return list.map((b, i) => (i === at ? { key: a.key, digest, approvedAt } : b))
}

/** plan (parsed fix_plan.json or null), prior approvals → [{ key, digest, approvedAt }] in time order, one per digest. */
export const approvalsOf = ({ plan, prior = [] }) => [...prior, ...currentApproval(plan)]
  .flatMap(approvalOf)
  .reduce(keepEarliest, [])
  .sort((a, b) => ms(a.approvedAt) - ms(b.approvedAt))

/** approvals (approvalsOf) → the rounds [{ key, digest, approvedAt, start, end }], draft first. */
export const fixRounds = (approvals) => {
  const draft = { key: DRAFT, digest: null, approvedAt: null, start: null, end: approvals[0]?.approvedAt ?? null }
  return [draft, ...approvals.map((a, i) => ({ ...a, start: a.approvedAt, end: approvals[i + 1]?.approvedAt ?? null }))]
}

/** Is the ISO moment inside the round's (start, end]? */
export const inRound = (round, iso) => {
  if (!isTime(iso)) return false
  const t = ms(iso)
  return (round.start === null || t > ms(round.start)) && (round.end === null || t <= ms(round.end))
}

export const roundIdOf = (folder, round) => `${folder}@${round.key}`
export const taskIdOf = (folder, round) => `wdio_fix:${folder}:${round.key}`

/**
 * The qa-human-effort/v1 entries of one round: those naming its id, plus those naming no known round
 * (null, or another folder's) whose `at` is inside it. ids: every round id of the folder.
 */
export const effortIn = ({ round, id, ids, entries }) => entries
  .filter((e) => e.round === id || (!ids.includes(e.round) && inRound(round, e.at)))
