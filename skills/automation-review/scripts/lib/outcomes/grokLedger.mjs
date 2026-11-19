// Grok open calls from the harness-scorecard ledger, READ-ONLY (SPEC-outcomes). The ledger file
// (`output/harness-scorecard/ledger.sqlite`, path from the scorecard's dataPaths) is opened with
// readOnly: no migration, no write, no lock taken for writing. The latest revision of each
// `pipeline-tc` row dated on or after `since` becomes a Grok call (openCalls.grokCallOf). Owner
// corrections come from the scorecard's corrections.jsonl through its own reader (read only).
// Missing, unreadable or locked → { ok: false, reason } with no calls; the caller keeps going with
// this skill's calls only and notes GROK_OPEN_CALLS_UNAVAILABLE. Never throws.
import { existsSync } from 'node:fs'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { dataPaths } from '../../../../harness-scorecard/scripts/lib/cli/paths.mjs'
import { readCorrections } from '../../../../harness-scorecard/scripts/lib/ledger/correctionsFile.mjs'
import { grokCallOf } from './openCalls.mjs'

export const GROK_UNAVAILABLE = 'GROK_OPEN_CALLS_UNAVAILABLE'

const LATEST_PIPELINE_ROWS = `SELECT r.body FROM rows r
  JOIN (SELECT id, MAX(revision) AS m FROM rows WHERE lane = 'pipeline-tc' GROUP BY id) l ON r.id = l.id AND r.revision = l.m
  WHERE r.date >= ? ORDER BY r.id`

const queryRows = (path, since) => {
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    return db.prepare(LATEST_PIPELINE_ROWS).all(since).map((r) => JSON.parse(r.body))
  } finally {
    db.close()
  }
}

const ownerCorrections = (path) => {
  try {
    return readCorrections(path).corrections
  } catch {
    return []
  }
}

/** @returns {{ ok: true, calls, corrections } | { ok: false, reason, calls: [], corrections }} (corrections are read either way) */
export const readGrokLedger = (dataRoot, { since }) => {
  const paths = dataPaths(dataRoot)
  const corrections = ownerCorrections(paths.corrections)
  if (!existsSync(paths.store)) return { ok: false, reason: 'ledger missing', calls: [], corrections }
  try {
    return { ok: true, calls: queryRows(paths.store, since).map(grokCallOf).filter(Boolean), corrections }
  } catch (error) {
    return { ok: false, reason: `ledger unreadable or locked (${String(error.message).split('\n')[0]})`, calls: [], corrections }
  }
}
