// I/O: GET each feature by key (`issue <KEY> <fields>`, jira-read.sh allowlist) with bounded
// concurrency → feature rows (spec §4.8). A failed fetch is a note, never a crash, and never a
// receipt warning or quarantine entry: the feature lane is display-only, so a missing feature must
// not mark the Jira metrics partial. The stored row of a feature that failed is re-emitted
// unchanged, so the complete Jira read does not retire it (an unchanged digest writes nothing).
import { mapLimit } from './client.mjs'
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { FEATURE_FETCH_FIELDS, FEATURE_LANE, featureRow } from './features.mjs'
import { KEY_RE } from './query.mjs'

const CONCURRENCY = 4

const fetchOne = async (invoke, key) => {
  try {
    return await invoke(['issue', key, FEATURE_FETCH_FIELDS])
  } catch {
    return { ok: false, code: 'RUNTIME' }
  }
}

const outcomeOf = (key, fetch, readAt) => {
  if (!fetch.ok) return { key, error: fetch.code }
  const built = featureRow(key, fetch.body, readAt)
  return built.ok ? { key, row: built.row } : { key, error: built.reason }
}

const withoutRevision = ({ revision: _revision, ...row }) => row

// keys: feature keys (any order, may repeat); stored: the ledger's latest feature rows.
export const readFeatures = async (invoke, { keys = [], stored = [], readAt }) => {
  const wanted = [...new Set(keys.filter((key) => typeof key === 'string' && KEY_RE.test(key)))].sort()
  const fetched = await mapLimit(wanted, CONCURRENCY, async (key) => outcomeOf(key, await fetchOne(invoke, key), readAt))
  const storedById = new Map(stored.map((r) => [r.id, r]))
  const failed = fetched.filter((f) => f.error)
  const carried = failed.map((f) => storedById.get(rowId(FEATURE_LANE, f.key))).filter(Boolean).map(withoutRevision)
  const fresh = fetched.filter((f) => f.row).map((f) => f.row)
  return {
    rows: [...fresh, ...carried].sort((a, b) => a.id.localeCompare(b.id)),
    notes: { requested: wanted.length, fetched: fresh.length, carried: carried.length, failed: failed.map(({ key, error }) => ({ key, error })) },
  }
}
