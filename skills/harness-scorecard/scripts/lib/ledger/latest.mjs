// Pure helpers over stored row revisions.
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

// Digest of everything that makes a row's content meaningful. readAt and revision are
// excluded: re-reading identical content must not create a new revision.
export const contentDigest = (row) =>
  sha256Bytes(canonicalLeanJson({
    id: row.id, lane: row.lane, date: row.date,
    project: row.project, view: row.view, job: row.job, model: row.model,
    facts: row.facts,
    ...(row.retired === true ? { retired: true } : {}), // only when set, so existing digests are unchanged
    source: { kind: row.source.kind, ref: row.source.ref, hash: row.source.hash },
  }))

// Highest revision per id, ordered by id. Input is not mutated.
export const latestRevisions = (rows) => {
  const best = rows.reduce((acc, row) => (acc.has(row.id) && acc.get(row.id).revision >= row.revision ? acc : new Map(acc).set(row.id, row)), new Map())
  return [...best.values()].sort((a, b) => a.id.localeCompare(b.id))
}
