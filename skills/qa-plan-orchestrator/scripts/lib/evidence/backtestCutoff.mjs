// PURE: which members of a feature's Jira tree existed yet at a replay date.
//
// A backtest replays a feature the pipeline has already planned, to calibrate
// what the planner WOULD have produced at the time. Defects filed against that
// feature after it shipped are precisely the things the plan was supposed to
// catch, so feeding them into phase 1 hands the planner the answer key. That is
// look-ahead leakage, and it inflates every score derived from the run.
//
// It is not hypothetical. On 2026-07-31 BCIN-8194's live tree carried
// BCIN-9138 (2026-07-20) and BCIN-9165 (2026-07-21), both attached through the
// PARENT field, plus DOC-832 (2026-07-21) via linkedIssues — all three after
// the last implementing story (2026-07-15). The 2026-07-28 run's traceability
// table already keys PR-23950 and PR-23969 to BCIN-9138, so two of the 21 ids
// in the golden change set were found BECAUSE a defect was filed.
//
// Two design points that the obvious implementation gets wrong:
//
// 1. `relation` is the wrong axis. Both defects attach through the parent
//    field, so in `## Linked Key Inventory` terms they are `child` rows — a
//    filter on `relation = linked_internal_defect` matches NEITHER of them.
//
// 2. `type = Defect` is a fallback, not the primitive. It catches the two
//    defects but misses DOC-832, a post-release STORY, and it misfires on any
//    feature whose implementation genuinely is keyed to a defect. The
//    principled backtest question is not "is this a defect" but "did this
//    exist yet", so the date cutoff leads and the type switch backs it up.
//
// Everything here matches on NORMALIZED values, never on literals. The real
// artifacts write `child (parent field)` and `linked customer defect` against a
// contract demanding exact underscored tokens, and there is no validator on
// that column. A filter that silently matches nothing produces a leaky
// backtest that LOOKS clean, which is worse than no filter at all.

const DEFECT_TYPES = new Set(['defect', 'bug'])

const normalizeKey = (value) => String(value ?? '').replace(/`/g, '').trim().toUpperCase()

const normalizeType = (value) => String(value ?? '').trim().toLowerCase()

/** The calendar day of an ISO timestamp, for a human-readable reason string. */
const dayOf = (iso) => String(iso ?? '').slice(0, 10)

/**
 * Pure: resolve the operator's `--as-of` value.
 *
 * A bare date pins to the END of that day, so `--as-of 2026-07-19` includes
 * everything filed ON the 19th. Reading it as midnight-starting would silently
 * drop a whole day of legitimate evidence, and silence is the failure mode this
 * module exists to prevent.
 *
 * Absent is distinguished from invalid: no cutoff is a normal (non-backtest)
 * run, a malformed one is an operator error that must not degrade to "off".
 *
 * @returns {{ok: boolean, iso: string|null, epochMs: number|null, absent: boolean, reason: string|null}}
 */
export function parseAsOf(value) {
  const raw = String(value ?? '').trim()
  if (raw === '') {
    return { ok: false, iso: null, epochMs: null, absent: true, reason: null }
  }
  const bareDate = /^\d{4}-\d{2}-\d{2}$/.test(raw)
  const epochMs = Date.parse(bareDate ? `${raw}T23:59:59.999Z` : raw)
  if (!Number.isFinite(epochMs)) {
    return {
      ok: false,
      iso: null,
      epochMs: null,
      absent: false,
      reason: `--as-of value "${raw}" is not an ISO date (expected YYYY-MM-DD or a full ISO timestamp)`,
    }
  }
  return { ok: true, iso: bareDate ? raw : raw, epochMs, absent: false, reason: null }
}

/** Pure: the verdict for one tree member under the active switches. */
function verdictFor(member, { cutoff, excludeDefects, featureKey }) {
  const key = normalizeKey(member.key)
  if (key === featureKey) {
    return { excluded: false, reason: null, note: 'feature under test — never excluded' }
  }
  const createdMs = member.created ? Date.parse(member.created) : NaN
  if (cutoff.ok && Number.isFinite(createdMs)) {
    if (createdMs > cutoff.epochMs) {
      return {
        excluded: true,
        reason: `created ${dayOf(member.created)}, after the ${cutoff.iso} cutoff`,
        note: null,
      }
    }
    return { excluded: false, reason: null, note: null }
  }
  if (excludeDefects && DEFECT_TYPES.has(normalizeType(member.type))) {
    return { excluded: true, reason: `type "${String(member.type).trim()}" excluded by --exclude-defects`, note: null }
  }
  if (cutoff.ok) {
    return { excluded: false, reason: null, note: 'no created date resolved — retained, and NOT verified against the cutoff' }
  }
  return { excluded: false, reason: null, note: null }
}

/** Pure: the run-level status the artifact and the console line both report. */
function statusFor({ cutoff, excludeDefects, unresolved }) {
  if (!cutoff.ok && !excludeDefects) return 'off'
  if (cutoff.ok && unresolved.length > 0) return 'partial'
  return 'ok'
}

/**
 * Pure: classify every member of a feature's tree against the replay date.
 *
 * EVERY member comes back in `rows`, excluded ones included, each carrying its
 * verdict and reason. Silently shrinking the set would make a leaky run and a
 * clean run indistinguishable after the fact.
 *
 * A member whose created date could not be resolved is RETAINED and listed in
 * `unresolved`, and the run status drops to `partial`. Dropping it would shrink
 * the evidence over a fetch failure; excluding nothing and saying nothing would
 * be the silent leak. Neither is acceptable, so it is kept and reported.
 *
 * @param {{members: Array, cutoff: object, featureId: string, excludeDefects?: boolean}} input
 */
export function classifyTreeByCutoff({ members = [], cutoff, featureId = '', excludeDefects = false } = {}) {
  const featureKey = normalizeKey(featureId)
  const rows = members.map((member) => {
    const { excluded, reason, note } = verdictFor(member, { cutoff, excludeDefects, featureKey })
    return {
      key: normalizeKey(member.key),
      type: member.type ?? null,
      created: member.created ?? null,
      excluded,
      reason,
      note,
    }
  })
  const unresolved = rows.filter((row) => !row.created && row.key !== featureKey).map((row) => row.key)
  return {
    rows,
    included: rows.filter((row) => !row.excluded).map((row) => row.key),
    excluded: rows.filter((row) => row.excluded),
    unresolved,
    status: statusFor({ cutoff, excludeDefects, unresolved }),
    cutoffIso: cutoff?.ok ? cutoff.iso : null,
    excludeDefects: Boolean(excludeDefects),
  }
}

/** Pure: just the excluded keys, for a prompt literal or a set difference. */
export const excludedKeysOf = (result) => (result?.excluded ?? []).map((row) => row.key)

/**
 * Pure: `keys` minus `excludedKeys`, order preserved.
 *
 * Normalized on both sides. The key column of a real artifact carries
 * backticks and stray spaces, and an exclusion that fails to match is the one
 * outcome that looks identical to a correct clean run.
 */
export function applyKeyExclusions(keys = [], excludedKeys = []) {
  const excluded = new Set((excludedKeys ?? []).map(normalizeKey))
  if (excluded.size === 0) return [...keys]
  return keys.filter((key) => !excluded.has(normalizeKey(key)))
}

/**
 * Pure: the exclusion ledger as a markdown table — the on-disk record that
 * distinguishes a backtest run from a normal one after the fact.
 */
export function renderExclusionTable(result) {
  const header = ['| key | type | created | verdict | reason |', '| --- | --- | --- | --- | --- |']
  const rows = (result?.rows ?? []).map((row) => {
    const verdict = row.excluded ? 'excluded' : 'included'
    const reason = row.reason ?? row.note ?? '—'
    return `| ${row.key} | ${row.type ?? '—'} | ${dayOf(row.created) || '—'} | ${verdict} | ${reason} |`
  })
  return [...header, ...rows].join('\n')
}
