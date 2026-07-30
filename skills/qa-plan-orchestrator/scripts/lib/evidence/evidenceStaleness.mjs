// PURE: is carried-forward evidence still true? The copy policy is in
// evidenceReuseContract.mjs; this is the freshness verdict over it, and the I/O
// that fetches the live timestamps is in evidenceFreshness.mjs.
//
// Split out for the module-size ratchet. The reasoning is unchanged.

// ---------------------------------------------------------------------------
// Staleness (P1.4). Reuse was STAMPED, not FRESH.
//
// SKILL.md:81 promises the reuse is recorded, and it is — `evidence_reused_from`
// and a per-file manifest land in run.json. What nothing ever asked was whether
// the evidence was still TRUE. `context/jira_issue_BCIN-8194.md` states its own
// provenance: fetched 2026-07-17, issue `updated 2026-07-15`. The run reusing it
// was 2026-07-28, eleven days later, and that run's own GitHub evidence named
// the casualty in as many words: BCIN-9138 has `parent = BCIN-8194`, was created
// 2026-07-20 — three days after the artifact was fetched — and is absent from
// it. A child issue that does not exist in the evidence cannot produce a
// scenario, and nothing in the run said the evidence was old.
//
// This never blocks. A stale artifact is usually still mostly right, and halting
// a backtest cohort over an eleven-day-old Jira fetch would cost far more than
// the drift does. It is recorded as a `failed` step — which since Stage 2 counts
// toward `errors_recorded` and colours the phase card — so the operator sees it
// on the run they are reading, and can re-fetch or pass --allow-stale-evidence
// deliberately.

/** The step name a stale family records under. */
export const EVIDENCE_STALE_STEP = 'evidence_reuse_stale'

/** Where each family's live `updated` timestamp comes from. */
export const FAMILY_FRESHNESS_SOURCE = Object.freeze({
  jira: 'jira fields.updated',
  confluence: 'confluence version.when',
})

// The artifacts state their own fetch date in prose, in the form the phase-1
// requirements produce: "Fetched via `skills/jira-cli` … on 2026-07-17." Parsed
// rather than taken from the file's mtime, because a carried-forward copy has
// the mtime of the COPY — which is always "now", and would report every reused
// artifact as freshly fetched.
const FETCHED_ON = /\bfetched\b[^\n]*?\bon\s+(\d{4}-\d{2}-\d{2})/i
const ISO_DATE = /\b(\d{4}-\d{2}-\d{2})\b/

/**
 * Pure: the date an artifact says it was fetched, as `YYYY-MM-DD`, or null.
 *
 * Only the FIRST provenance line is consulted: a Jira artifact quotes dozens of
 * dates (created, updated, fix version, comment stamps) and any of them would
 * match a bare date scan taken over the whole document.
 */
export function extractFetchedDate(markdown) {
  const head = String(markdown ?? '').split('\n').slice(0, 12).join('\n')
  const explicit = head.match(FETCHED_ON)
  if (explicit) return explicit[1]
  const line = head.split('\n').find((text) => /\bfetched\b/i.test(text))
  return line?.match(ISO_DATE)?.[1] ?? null
}

const DAY_MS = 24 * 60 * 60 * 1000
const asTime = (value) => {
  const time = Date.parse(String(value ?? ''))
  return Number.isFinite(time) ? time : null
}

/**
 * Pure: is a reused artifact still current?
 *
 * `unknown` is a distinct verdict from `fresh` on purpose. "We could not tell"
 * and "we checked and it is current" are different facts, and collapsing the
 * first into the second is how a check stops meaning anything the moment a
 * fetch fails.
 *
 * @returns {{ status: 'fresh'|'stale'|'unknown', family, fetchedAt, sourceUpdatedAt, deltaDays, reason }}
 */
export function classifyReuseFreshness({ family, artifact, fetchedAt, sourceUpdatedAt } = {}) {
  const label = artifact ? `${family} (${artifact})` : String(family ?? 'evidence')
  const verdict = (status, reason, deltaDays = null) =>
    ({ status, family, artifact: artifact ?? null, fetchedAt: fetchedAt ?? null, sourceUpdatedAt: sourceUpdatedAt ?? null, deltaDays, reason })

  const fetched = asTime(fetchedAt)
  const updated = asTime(sourceUpdatedAt)
  if (fetched === null) {
    return verdict('unknown', `${label}: the carried-forward artifact states no fetch date, so its freshness cannot be judged`)
  }
  if (updated === null) {
    return verdict('unknown', `${label}: could not read the live ${FAMILY_FRESHNESS_SOURCE[family] ?? 'updated'} timestamp, so its freshness cannot be judged`)
  }

  const deltaDays = Math.round((updated - fetched) / DAY_MS)
  return updated > fetched
    ? verdict('stale', `${label}: evidence fetched ${fetchedAt}, source ${FAMILY_FRESHNESS_SOURCE[family] ?? 'updated'} ${sourceUpdatedAt} — ${deltaDays} day(s) of drift the reused artifact does not contain`, deltaDays)
    : verdict('fresh', `${label}: evidence fetched ${fetchedAt}, source last updated ${sourceUpdatedAt} — no drift`, deltaDays)
}
